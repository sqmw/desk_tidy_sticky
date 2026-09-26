import { createDocumentSession, createDocument } from '../../../packages/renderer/src/index.js';
import { duplicateDocument } from './data/records.js';

/** Application workflows depend on an async repository, never on storage globals.
 * Repository: list(), get(id), create(document), save(document, expectedRevision, metadata?).
 */
export function createWorkspace(repository, notify = () => {}) {
  let active = null, session = null, records = [], busy = false, error = '', pendingSave = null;
  const snapshot = () => ({ active: active && { ...active, document: session.document }, records: [...records], busy, error, dirty: session?.dirty ?? false, saving: session?.saving ?? false });
  const emit = () => notify(snapshot());
  const fail = reason => { error = reason instanceof Error ? reason.message : '操作未完成。'; emit(); return false; };
  function install(record) {
    active = record;
    session = createDocumentSession(record.document, { save: async document => {
      const next = await repository.save(document, active.revision);
      active = next; records = records.map(item => item.id === next.id ? next : item); emit();
    } });
    error = ''; emit();
  }
  async function save() {
    if (!session || !session.dirty) return true;
    if (pendingSave) return pendingSave;
    const saving = session.save(); emit();
    pendingSave = saving.then(ok => { error = ok ? '' : session.error; emit(); return ok; }).finally(() => { pendingSave = null; });
    return pendingSave;
  }
  async function transition(action) {
    if (busy) return false;
    busy = true; error = ''; emit();
    try { if (!await save()) return false; if (session?.dirty && !await save()) return false; return await action(); }
    catch (reason) { return fail(reason); }
    finally { busy = false; emit(); }
  }
  return {
    snapshot,
    async init(id) {
      return transition(async () => { records = await repository.list(); if (id) { const target = records.find(record => record.id === id); if (target) install(target); else error = '链接中的文档不存在或不属于此浏览器。'; } return true; });
    },
    update(document) {
      if (busy || !session || active.trashed) return false;
      try { session.update(document); error = ''; emit(); return true; } catch (reason) { return fail(reason); }
    },
    save,
    open(id) { return transition(async () => { const record = await repository.get(id); if (!record) throw new Error('文档不存在。'); install(record); return true; }); },
    create(document = createDocument()) { return transition(async () => { const record = await repository.create(document); records = [record, ...records]; install(record); return true; }); },
    close() { return transition(async () => { active = null; session = null; return true; }); },
    refresh() { return transition(async () => { records = await repository.list(); return true; }); },
    metadata(patch) { return transition(async () => { if (!active) return false; const record = await repository.save(session.document, active.revision, patch); records = records.map(item => item.id === record.id ? record : item); install(record); return true; }); },
    async saveCopy() {
      if (!session || busy) return false;
      busy = true; emit();
      try {
        // A failed original save must not prevent recovering the draft into a new identity.
        if (pendingSave) await pendingSave;
        const record = await repository.create(duplicateDocument(session.document));
        records = [record, ...records]; install(record); return true;
      } catch (reason) { return fail(reason); }
      finally { busy = false; emit(); }
    },
  };
}
