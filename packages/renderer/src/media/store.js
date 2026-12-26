/**
 * Pluggable media storage contract, pure in-memory fallback store, and
 * ref-counted objectURL cache that prevents both flicker and memory leaks.
 */
import { createBlockId } from '../document.js';
import { normalizeMediaMime, sanitizeMediaName } from './model.js';

/** @typedef {{ blob: Blob, name: string, mimeType: string, assetId?: string }} MediaPutInput */
/** @typedef {{ assetId: string, name: string, mimeType: string, size: number }} MediaPutResult */
/** @typedef {MediaPutResult & { blob: Blob, createdAt: number }} MediaAssetRecord */
/** @typedef {{ url: string, revoke?: () => void }} MediaResolvedSource */
/**
 * @typedef {object} MediaStore
 * @property {(input: MediaPutInput) => Promise<MediaPutResult>} put
 * @property {(assetId: string) => Promise<MediaAssetRecord | null>} get
 * @property {(assetId: string) => Promise<boolean>} [has]
 * @property {(assetId: string) => Promise<MediaResolvedSource | null>} resolveUrl
 * @property {(assetId: string) => Promise<void>} [remove]
 * @property {boolean} [ephemeral]
 * @property {() => void} [close]
 */

export class MediaStorageError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'MediaStorageError';
    this.code = code;
  }
}

/** Pure in-memory fallback MediaStore (works in Node tests and restricted browsers).
 * @param {{ ephemeral?: boolean }} [options]
 * @returns {MediaStore}
 */
export function createMemoryMediaStore(options = {}) {
  /** @type {Map<string, MediaAssetRecord>} */
  const records = new Map();
  return {
    ephemeral: options.ephemeral ?? true,
    async put(input) {
      if (!input?.blob) throw new MediaStorageError('INVALID_BLOB', '缺少媒体文件内容。');
      const assetId = input.assetId || `media-${createBlockId()}`;
      const name = sanitizeMediaName(input.name);
      const mimeType = normalizeMediaMime(input.mimeType || input.blob.type, name) || 'application/octet-stream';
      const size = input.blob.size;
      const record = { assetId, name, mimeType, size, blob: input.blob, createdAt: Date.now() };
      records.set(assetId, record);
      return { assetId, name, mimeType, size };
    },
    async get(assetId) {
      return records.get(assetId) ?? null;
    },
    async has(assetId) {
      return records.has(assetId);
    },
    async resolveUrl(assetId) {
      const record = records.get(assetId);
      if (!record) return null;
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(record.blob);
        return { url, revoke: () => URL.revokeObjectURL(url) };
      }
      return null;
    },
    async remove(assetId) {
      records.delete(assetId);
    },
    close() {
      records.clear();
    },
  };
}

/**
 * Ref-counted, promise-deduplicated URL cache scoped to one DocumentEditor.
 * Prevents flicker during reorders/caption edits and revokes objectURLs cleanly
 * after idle grace expiration or immediately on dispose().
 * @param {MediaStore} store
 * @param {{ graceMs?: number, maxIdle?: number }} [options]
 */
export function createMediaUrlCache(store, options = {}) {
  const graceMs = options.graceMs ?? 3000;
  const maxIdle = options.maxIdle ?? 48;
  let disposed = false;

  /**
   * @typedef {{
   *   refs: number,
   *   resolved: MediaResolvedSource | null,
   *   promise: Promise<string | null> | null,
   *   timer: ReturnType<typeof setTimeout> | null,
   * }} CacheEntry
   */
  /** @type {Map<string, CacheEntry>} */
  const entries = new Map();

  /** @param {string} assetId */
  function revokeEntry(assetId) {
    const entry = entries.get(assetId);
    if (!entry) return;
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.resolved?.revoke?.();
    entry.resolved = null;
    entries.delete(assetId);
  }

  function trimIdle() {
    let idleCount = 0;
    for (const [id, entry] of entries) {
      if (entry.refs === 0 && entry.resolved) idleCount += 1;
      void id;
    }
    if (idleCount <= maxIdle) return;
    for (const [id, entry] of entries) {
      if (idleCount <= maxIdle) break;
      if (entry.refs === 0 && entry.resolved) {
        revokeEntry(id);
        idleCount -= 1;
      }
    }
  }

  /** @param {string} assetId @returns {Promise<string | null>} */
  function acquire(assetId) {
    if (disposed || !assetId) return Promise.resolve(null);
    let entry = entries.get(assetId);
    if (!entry) {
      entry = { refs: 0, resolved: null, promise: null, timer: null };
      entries.set(assetId, entry);
    }
    entry.refs += 1;
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    if (entry.resolved) return Promise.resolve(entry.resolved.url);
    if (entry.promise) return entry.promise;

    const current = entry;
    current.promise = Promise.resolve()
      .then(() => store.resolveUrl(assetId))
      .then(result => {
        current.promise = null;
        if (disposed || !result) {
          result?.revoke?.();
          if (entries.get(assetId) === current && current.refs === 0) entries.delete(assetId);
          return null;
        }
        if (entries.get(assetId) !== current) {
          result.revoke?.();
          return null;
        }
        current.resolved = result;
        if (current.refs === 0) {
          current.timer = setTimeout(() => {
            if (current.refs === 0) revokeEntry(assetId);
          }, graceMs);
          trimIdle();
        }
        return result.url;
      })
      .catch(() => {
        current.promise = null;
        if (entries.get(assetId) === current && current.refs === 0) entries.delete(assetId);
        return null;
      });
    return current.promise;
  }

  /** @param {string} assetId */
  function release(assetId) {
    const entry = entries.get(assetId);
    if (!entry) return;
    entry.refs = Math.max(0, entry.refs - 1);
    if (entry.refs === 0) {
      if (disposed) {
        revokeEntry(assetId);
      } else if (entry.resolved && entry.timer === null) {
        entry.timer = setTimeout(() => {
          if (entry.refs === 0) revokeEntry(assetId);
        }, graceMs);
        trimIdle();
      }
    }
  }

  function dispose() {
    disposed = true;
    for (const id of [...entries.keys()]) {
      revokeEntry(id);
    }
  }

  /** Return current number of cached entries (useful for testing/diagnostics). */
  function size() {
    return entries.size;
  }

  return { acquire, release, dispose, size };
}
