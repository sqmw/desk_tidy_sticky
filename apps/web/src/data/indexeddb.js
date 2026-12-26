import { createBlockId, MediaStorageError, normalizeMediaMime, sanitizeMediaName } from '../../../../packages/renderer/src/index.js';
import { createRecord, updateRecord, validateRecord } from './records.js';

export const DATABASE_NAME = 'desk-tidy-web-v1';
export const DATABASE_VERSION = 2;
const MEDIA_STORE = 'media';

/** Local repository. Each compare-and-write happens in one IDB transaction across tabs. */
export function openLocalRepository(factory = globalThis.indexedDB, name = DATABASE_NAME) {
  return new Promise((resolve, reject) => {
    if (!factory) { reject(new Error('当前浏览器不支持本地数据库，请换用支持 IndexedDB 的浏览器。')); return; }
    const request = factory.open(name, DATABASE_VERSION);
    let abandoned = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      // Preserve existing v1 'documents' store verbatim during v1 -> v2 upgrade.
      if (!db.objectStoreNames.contains('documents')) {
        db.createObjectStore('documents', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE, { keyPath: 'assetId' });
      }
    };
    request.onerror = () => reject(new Error('无法打开本地资料库，请检查浏览器存储权限。'));
    request.onblocked = () => { abandoned = true; reject(new Error('资料库升级被其他页面阻挡，请关闭旧版页面后重试。')); };
    request.onsuccess = () => {
      const database = request.result;
      if (abandoned) { database.close(); return; }
      database.onversionchange = () => database.close();
      function transaction(storeName, mode, work) {
        return new Promise((accept, fail) => {
          let tx;
          try { tx = database.transaction(storeName, mode); } catch { fail(new Error('资料库连接已关闭，请导出草稿后刷新页面。')); return; }
          const store = tx.objectStore(storeName);
          let result, error;
          const abort = reason => { error = reason; tx.abort(); };
          tx.oncomplete = () => accept(result);
          tx.onabort = () => {
            const isQuota = error?.name === 'QuotaExceededError' || tx.error?.name === 'QuotaExceededError';
            fail(isQuota
              ? new MediaStorageError('QUOTA_EXCEEDED', storeName === MEDIA_STORE
                ? '浏览器本地空间已满，无法保存此文件。可清理不需要的媒体，或改用 https:// 网络链接。'
                : '浏览器存储空间不足，草稿仍保留。请导出副本。')
              : error || new Error('存储操作未完成，草稿仍保留。请重试或导出。'));
          };
          tx.onerror = () => {};
          try { work(store, value => { result = value; }, abort); } catch (reason) { abort(reason); }
        });
      }

      const media = {
        ephemeral: false,
        async put(input) {
          if (!input?.blob) throw new MediaStorageError('INVALID_BLOB', '缺少媒体文件内容。');
          const assetId = input.assetId || `media-${createBlockId()}`;
          const name = sanitizeMediaName(input.name);
          const mimeType = normalizeMediaMime(input.mimeType || input.blob.type, name) || 'application/octet-stream';
          const size = input.blob.size;
          const record = { assetId, name, mimeType, size, blob: input.blob, createdAt: Date.now() };
          await transaction(MEDIA_STORE, 'readwrite', (store, done) => {
            store.put(record);
            done({ assetId, name, mimeType, size });
          });
          return { assetId, name, mimeType, size };
        },
        get(assetId) {
          return transaction(MEDIA_STORE, 'readonly', (store, done) => {
            const q = store.get(assetId);
            q.onsuccess = () => done(q.result ?? null);
          });
        },
        has(assetId) {
          return transaction(MEDIA_STORE, 'readonly', (store, done) => {
            const q = store.getKey(assetId);
            q.onsuccess = () => done(q.result !== undefined);
          });
        },
        async resolveUrl(assetId) {
          const record = await this.get(assetId);
          if (!record?.blob) return null;
          const url = URL.createObjectURL(record.blob);
          return { url, revoke: () => URL.revokeObjectURL(url) };
        },
        remove(assetId) {
          return transaction(MEDIA_STORE, 'readwrite', (store, done) => {
            store.delete(assetId);
            done(undefined);
          });
        },
      };

      resolve({
        list: () => transaction('documents', 'readonly', (store, done, abort) => {
          const query = store.getAll(); query.onsuccess = () => { try { done(query.result.map(validateRecord)); } catch (error) { abort(error); } };
        }),
        get: id => transaction('documents', 'readonly', (store, done, abort) => {
          const query = store.get(id); query.onsuccess = () => { try { done(query.result ? validateRecord(query.result) : null); } catch (error) { abort(error); } };
        }),
        create: document => transaction('documents', 'readwrite', (store, done) => { const record = createRecord(document); store.add(record); done(record); }),
        save: (document, expectedRevision, metadata = {}) => transaction('documents', 'readwrite', (store, done, abort) => {
          const query = store.get(document.id);
          query.onsuccess = () => {
            try {
              if (!query.result) throw new Error('原文档不存在，当前草稿仍保留，请另存副本。');
              const next = updateRecord(query.result, document, expectedRevision, metadata);
              store.put(next); done(next);
            } catch (error) { abort(error); }
          };
        }),
        media,
        close: () => database.close(),
      });
    };
  });
}
