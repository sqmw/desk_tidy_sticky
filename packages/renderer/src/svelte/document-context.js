import { getContext, setContext } from 'svelte';

const DOCUMENT_ROOT_CONTEXT_KEY = Symbol('desk-tidy-renderer-document-root');

/**
 * @typedef {import('../media/model.js').MediaBlock} MediaBlockData
 * @typedef {import('../media/model.js').MediaKind} MediaKind
 * @typedef {{
 *   mode: 'insert' | 'replace',
 *   kind: MediaKind | 'any',
 *   tab: 'upload' | 'url',
 *   replaceBlock?: MediaBlockData,
 *   onCommitInsert?: (created: MediaBlockData[], label: string) => boolean,
 *   onCommitReplace?: (updated: MediaBlockData) => boolean,
 * }} MediaDialogRequest
 * @typedef {{
 *   travel: (direction: 'undo' | 'redo') => boolean,
 *   getHistoryState: () => { canUndo: boolean, canRedo: boolean, undoLabel: string, redoLabel: string },
 *   openMediaDialog: (request: MediaDialogRequest) => void,
 *   insertMediaFiles: (files: File[] | FileList, preferredKind: MediaKind | 'any', onCommit: (created: MediaBlockData[], label: string) => boolean) => Promise<boolean>,
 *   getActiveSelectionScope: () => string | null,
 *   claimSelection: (scopeId: string) => void,
 *   releaseSelection: (scopeId: string) => void,
 *   getActiveMenuScope: () => string | null,
 *   claimMenu: (scopeId: string) => void,
 *   getActiveDragScope: () => string | null,
 *   setActiveDragScope: (scopeId: string | null) => void,
 *   getActiveFileDropScope: () => string | null,
 *   setActiveFileDropScope: (scopeId: string | null) => void,
 *   flushAll: () => boolean,
 *   reportError: (message: string) => void,
 *   getResetEpoch: () => number,
 * }} DocumentRootContext
 */

/** @param {DocumentRootContext} ctx */
export function setDocumentRootContext(ctx) {
  setContext(DOCUMENT_ROOT_CONTEXT_KEY, ctx);
}

/** @returns {DocumentRootContext | undefined} */
export function getDocumentRootContext() {
  return getContext(DOCUMENT_ROOT_CONTEXT_KEY);
}
