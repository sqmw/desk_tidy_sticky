import { createRecord, updateRecord, validateRecord } from './records.js';

export const DATABASE_NAME = 'desk-tidy-web-v1';
/** Local repository. Each compare-and-write happens in one IDB transaction across tabs. */
export function openLocalRepository(factory = globalThis.indexedDB, name = DATABASE_NAME) {
  return new Promise((resolve, reject) => {
    if (!factory) { reject(new Error('当前浏览器不支持本地数据库，请换用支持 IndexedDB 的浏览器。')); return; }
    const request = factory.open(name, 1);
    let abandoned = false;
    request.onupgradeneeded = () => request.result.createObjectStore('documents', { keyPath: 'id' });
    request.onerror = () => reject(new Error('无法打开本地资料库，请检查浏览器存储权限。'));
    request.onblocked = () => { abandoned = true; reject(new Error('资料库升级被其他页面阻挡，请关闭旧版页面后重试。')); };
    request.onsuccess = () => {
      const database = request.result;
      if (abandoned) { database.close(); return; }
      database.onversionchange = () => database.close();
      function transaction(mode, work) {
        return new Promise((accept, fail) => {
          let tx;
          try { tx = database.transaction('documents', mode); } catch { fail(new Error('资料库连接已关闭，请导出草稿后刷新页面。')); return; }
          const store = tx.objectStore('documents');
          let result, error;
          const abort = reason => { error = reason; tx.abort(); };
          tx.oncomplete = () => accept(result);
          tx.onabort = () => fail(error?.name === 'QuotaExceededError' || tx.error?.name === 'QuotaExceededError'
            ? new Error('浏览器存储空间不足，草稿仍保留。请导出副本。')
            : error || new Error('存储操作未完成，草稿仍保留。请重试或导出。'));
          tx.onerror = () => {};
          try { work(store, value => { result = value; }, abort); } catch (reason) { abort(reason); }
        });
      }
      resolve({
        list: () => transaction('readonly', (store, done, abort) => {
          const query = store.getAll(); query.onsuccess = () => { try { done(query.result.map(validateRecord)); } catch (error) { abort(error); } };
        }),
        get: id => transaction('readonly', (store, done, abort) => {
          const query = store.get(id); query.onsuccess = () => { try { done(query.result ? validateRecord(query.result) : null); } catch (error) { abort(error); } };
        }),
        create: document => transaction('readwrite', (store, done) => { const record = createRecord(document); store.add(record); done(record); }),
        save: (document, expectedRevision, metadata = {}) => transaction('readwrite', (store, done, abort) => {
          const query = store.get(document.id);
          query.onsuccess = () => {
            try {
              if (!query.result) throw new Error('原文档不存在，当前草稿仍保留，请另存副本。');
              const next = updateRecord(query.result, document, expectedRevision, metadata);
              store.put(next); done(next);
            } catch (error) { abort(error); }
          };
        }),
        close: () => database.close(),
      });
    };
  });
}
