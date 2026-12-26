import { getContext, setContext } from 'svelte';

const MEDIA_CONTEXT_KEY = Symbol('desk-tidy-renderer-media');

/**
 * @typedef {object} MediaContextValue
 * @property {() => import('../media/store.js').MediaStore} getStore
 * @property {() => ReturnType<typeof import('../media/store.js').createMediaUrlCache>} getUrlCache
 */

/** @param {MediaContextValue} value */
export function setMediaContext(value) {
  setContext(MEDIA_CONTEXT_KEY, value);
}

/** @returns {MediaContextValue | null} */
export function getMediaContext() {
  return getContext(MEDIA_CONTEXT_KEY) ?? null;
}
