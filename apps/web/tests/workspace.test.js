import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, createTable, createAssetMediaBlock, createToggleBlock } from '../../../packages/renderer/src/index.js';
import { createRecord, updateRecord, RevisionConflict, duplicateDocument, selectRecords, validateRecord } from '../src/data/records.js';
import { createWorkspace } from '../src/workspace.js';
import { importFile } from '../src/files.js';

function memoryRepository() {
  const records = new Map();
  return {
    list: async () => structuredClone([...records.values()]),
    get: async id => structuredClone(records.get(id)),
    create: async doc => { if (records.has(doc.id)) throw new Error('duplicate'); const record = createRecord(doc); records.set(doc.id, record); return structuredClone(record); },
    save: async (doc, revision, metadata) => { const record = updateRecord(records.get(doc.id), doc, revision, metadata); records.set(doc.id, record); return structuredClone(record); },
  };
}

test('record revisions reject stale writes; trash is reversible and preserves unknown data', () => {
  const doc = createDocument('original'); doc.extension = { retained: ['yes'] };
  const original = createRecord(doc);
  assert.throws(() => validateRecord({ ...original, updatedAt: 1e100 }), /记录无效/);
  const trash = updateRecord(original, doc, 1, { trashed: true });
  assert.throws(() => updateRecord(trash, createDocument(), 1), RevisionConflict);
  assert.throws(() => updateRecord(trash, doc, 1), RevisionConflict);
  const restored = updateRecord(trash, doc, 2, { trashed: false });
  assert.equal(restored.revision, 3); assert.deepEqual(restored.document, doc); assert.equal(restored.trashed, false);
  assert.throws(() => updateRecord(restored, doc, 3, { starred: 'yes' }), /状态/);
});

test('failed save blocks navigation and recovery copy preserves the local draft', async () => {
  const repository = memoryRepository();
  const app = createWorkspace(repository); await app.init(); await app.create(createDocument('first'));
  const original = app.snapshot().active;
  const target = await repository.create(createDocument('second'));
  await repository.save({ ...original.document, title: 'other tab' }, original.revision);
  app.update({ ...original.document, title: 'local draft' });
  assert.equal(await app.open(target.id), false);
  assert.equal(app.snapshot().active.id, original.id); assert.equal(app.snapshot().dirty, true);
  assert.match(app.snapshot().error, /其他页面/);
  assert.equal(await app.saveCopy(), true);
  assert.notEqual(app.snapshot().active.id, original.id);
  assert.match(app.snapshot().active.document.title, /local draft/);
  assert.equal((await repository.get(original.id)).document.title, 'other tab');
});

test('navigation waits for captured save and saves newer edits before leaving', async () => {
  const repository = memoryRepository();
  const app = createWorkspace(repository); await app.create(createDocument());
  const original = app.snapshot().active;
  const target = await repository.create(createDocument('target'));
  const realSave = repository.save;
  let release;
  repository.save = async (...args) => { await new Promise(resolve => release = resolve); return realSave(...args); };
  app.update({ ...original.document, title: 'first' });
  const pending = app.save(); await Promise.resolve();
  app.update({ ...original.document, title: 'newer' });
  const navigating = app.open(target.id);
  assert.equal(app.snapshot().busy, true);
  repository.save = realSave; release();
  await pending;
  assert.equal(await navigating, true);
  assert.equal((await repository.get(original.id)).document.title, 'newer');
  assert.equal(app.snapshot().active.id, target.id);
});

test('invalid edits leave accepted document unchanged and trash forbids edits', async () => {
  const app = createWorkspace(memoryRepository()); await app.create(createDocument('kept'));
  const doc = app.snapshot().active.document;
  assert.equal(app.update({ ...doc, version: 999 }), false);
  assert.deepEqual(app.snapshot().active.document, doc);
  await app.metadata({ trashed: true });
  assert.equal(app.update({ ...doc, title: 'rejected' }), false);
  await app.metadata({ trashed: false }); assert.equal(app.update({ ...doc, title: 'restored' }), true);
});

test('import creates a new identity, preserves extensions and rejects future versions', async () => {
  const doc = createDocument('markdown'); doc.future = { items: ['untouched'] };
  const file = (text, name = 'document.json') => ({ name, size: text.length, text: async () => text });
  const imported = await importFile(file(JSON.stringify(doc)));
  assert.notEqual(imported.id, doc.id); assert.deepEqual(imported.blocks, doc.blocks); assert.deepEqual(imported.future, doc.future);
  await assert.rejects(() => importFile(file(JSON.stringify({ ...doc, version: 2 }))), /版本/);
  const md = await importFile(file('# heading\n正文', '笔记.md')); assert.equal(md.title, '笔记'); assert.equal(md.blocks[0].text, '# heading\n正文');
});

test('search includes table text, media metadata, nested toggle content, excludes trash and filters favorites', () => {
  const doc = createDocument('正文');
  doc.blocks.push(createTable(1, 1));
  doc.blocks[1].rows[0].cells[0].content = '单元格线索';
  doc.blocks.push(createAssetMediaBlock({
    id: 'm1', kind: 'file', assetId: 'asset-1', name: '年度计划.pdf', mimeType: 'application/pdf', size: 2048, caption: '财务附录',
  }));
  const nestedTable = createTable(1, 1);
  nestedTable.rows[0].cells[0].content = '折叠内表格暗号';
  doc.blocks.push(createToggleBlock({
    title: '折叠专题标题',
    collapsed: true,
    blocks: [
      { id: 't-md-1', type: 'markdown', text: '折叠内正文关键字' },
      createToggleBlock({
        title: '二级折叠标题',
        collapsed: true,
        blocks: [
          nestedTable,
          createAssetMediaBlock({
            id: 't-m1', kind: 'file', assetId: 'asset-nested', name: '折叠附件.pdf', mimeType: 'application/pdf', size: 512, caption: '深层说明',
          }),
        ],
      }),
    ],
  }));
  const record = createRecord(doc);
  assert.equal(selectRecords([record], { query: '线索' }).length, 1);
  assert.equal(selectRecords([record], { query: '年度计划' }).length, 1);
  assert.equal(selectRecords([record], { query: '财务附录' }).length, 1);
  assert.equal(selectRecords([record], { query: '折叠专题标题' }).length, 1);
  assert.equal(selectRecords([record], { query: '折叠内正文关键字' }).length, 1);
  assert.equal(selectRecords([record], { query: '折叠内表格暗号' }).length, 1);
  assert.equal(selectRecords([record], { query: '折叠附件' }).length, 1);
  assert.equal(selectRecords([record], { query: '深层说明' }).length, 1);
  assert.equal(selectRecords([record], { view: 'starred' }).length, 0);
  const trash = { ...record, trashed: true };
  assert.equal(selectRecords([trash]).length, 0); assert.equal(selectRecords([trash], { view: 'trash' }).length, 1);
  assert.notEqual(duplicateDocument(doc).id, doc.id);
});
