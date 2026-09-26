import { parseDocument, serializeDocument } from './document.js';

/** Host persistence boundary. The core has no storage or network dependency.
 * @param {import('./document.js').RendererDocument} initial
 * @param {{ save: (snapshot: import('./document.js').RendererDocument) => Promise<unknown> | unknown, saved?: boolean }} options
 */
export function createDocumentSession(initial, options) {
  let current = parseDocument(serializeDocument(initial));
  let persisted = options.saved === false ? null : serializeDocument(current);
  /** @type {Promise<boolean> | null} */
  let pending = null;
  let error = '';
  return {
    get document() { return parseDocument(serializeDocument(current)); },
    get dirty() { return serializeDocument(current) !== persisted; },
    get saving() { return pending !== null; },
    get error() { return error; },
    /** @param {import('./document.js').RendererDocument} next */
    update(next) {
      const copy = parseDocument(serializeDocument(next));
      if (copy.id !== current.id) throw new Error('切换文档请使用 load，不能覆盖当前文档身份。');
      current = copy;
    },
    /** @param {import('./document.js').RendererDocument} next @param {{ discard?: boolean, saved?: boolean }} [settings] */
    load(next, settings = {}) {
      if (pending) throw new Error('保存尚未完成，请稍后切换。');
      if (serializeDocument(current) !== persisted && !settings.discard) throw new Error('当前修改尚未保存。');
      const copy = parseDocument(serializeDocument(next));
      current = copy;
      persisted = settings.saved === false ? null : serializeDocument(copy);
      error = '';
    },
    save() {
      if (pending) return pending;
      const encoded = serializeDocument(current);
      // Defer invocation so synchronous host exceptions also clear the in-flight state.
      pending = Promise.resolve().then(() => options.save(parseDocument(encoded))).then(result => {
        if (result === false) throw new Error('保存未成功，修改仍保留在当前页面。');
        persisted = encoded;
        error = '';
        return true;
      }).catch(reason => {
        error = reason instanceof Error ? reason.message : '保存失败，修改仍保留。';
        return false;
      }).finally(() => { pending = null; });
      return pending;
    },
  };
}
