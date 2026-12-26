/**
 * Dedicated IndexedDB media store for examples/renderer-web so document JSON
 * stays lightweight in localStorage while images/video/audio/files persist locally.
 * Falls back transparently to session memory when IndexedDB is unavailable.
 */
import { createBlockId, createMemoryMediaStore, MediaStorageError, normalizeMediaMime, sanitizeMediaName } from '../../packages/renderer/src/index.js';

export const DEMO_MEDIA_DB_NAME = 'desk-tidy-renderer-demo-media-v1';
const STORE_NAME = 'media';

/** @param {IDBFactory | undefined} [factory] @returns {Promise<import('../../packages/renderer/src/media/store.js').MediaStore>} */
export function openDemoMediaStore(factory = globalThis.indexedDB) {
  return new Promise(resolve => {
    if (!factory) {
      resolve(createMemoryMediaStore({ ephemeral: true }));
      return;
    }
    let request;
    try {
      request = factory.open(DEMO_MEDIA_DB_NAME, 1);
    } catch {
      resolve(createMemoryMediaStore({ ephemeral: true }));
      return;
    }
    let settled = false;
    const fallback = () => {
      if (settled) return;
      settled = true;
      resolve(createMemoryMediaStore({ ephemeral: true }));
    };
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'assetId' });
      }
    };
    request.onerror = fallback;
    request.onblocked = fallback;
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      const db = request.result;
      db.onversionchange = () => db.close();

      function tx(mode, work) {
        return new Promise((accept, reject) => {
          let transaction;
          try {
            transaction = db.transaction(STORE_NAME, mode);
          } catch {
            reject(new MediaStorageError('DB_CLOSED', '本地媒体库连接已关闭，请刷新页面重试。'));
            return;
          }
          const store = transaction.objectStore(STORE_NAME);
          let result;
          let failReason = null;
          transaction.oncomplete = () => accept(result);
          transaction.onabort = () => {
            const isQuota = failReason?.name === 'QuotaExceededError' || transaction.error?.name === 'QuotaExceededError';
            reject(
              isQuota
                ? new MediaStorageError('QUOTA_EXCEEDED', '浏览器本地空间已满，无法保存此文件。可清理不需要的媒体，或改用 https:// 网络链接。')
                : failReason || new MediaStorageError('STORE_ERROR', '保存媒体文件失败，请重试。')
            );
          };
          transaction.onerror = () => {};
          try {
            work(store, v => { result = v; }, err => { failReason = err; transaction.abort(); });
          } catch (err) {
            failReason = err;
            transaction.abort();
          }
        });
      }

      resolve({
        ephemeral: false,
        async put(input) {
          if (!input?.blob) throw new MediaStorageError('INVALID_BLOB', '缺少媒体文件内容。');
          const assetId = input.assetId || `media-${createBlockId()}`;
          const name = sanitizeMediaName(input.name);
          const mimeType = normalizeMediaMime(input.mimeType || input.blob.type, name) || 'application/octet-stream';
          const size = input.blob.size;
          const record = { assetId, name, mimeType, size, blob: input.blob, createdAt: Date.now() };
          await tx('readwrite', (store, done) => {
            store.put(record);
            done({ assetId, name, mimeType, size });
          });
          return { assetId, name, mimeType, size };
        },
        get(assetId) {
          return tx('readonly', (store, done) => {
            const q = store.get(assetId);
            q.onsuccess = () => done(q.result ?? null);
          });
        },
        has(assetId) {
          return tx('readonly', (store, done) => {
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
          return tx('readwrite', (store, done) => {
            store.delete(assetId);
            done(undefined);
          });
        },
        close() {
          db.close();
        },
      });
    };
  });
}
