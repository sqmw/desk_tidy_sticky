import { parseDocument, serializeDocument } from './document.js';

/** @typedef {import('./document.js').RendererDocument} RendererDocument */
/** @typedef {{ limit?: number, maxBytes?: number }} DocumentHistoryOptions */
/** @typedef {{ json: string, bytes: number, label: string }} Entry */
/**
 * @typedef {{
 *   readonly current: RendererDocument,
 *   readonly canUndo: boolean, readonly canRedo: boolean,
 *   readonly undoLabel: string, readonly redoLabel: string,
 *   readonly undoTarget: RendererDocument | null,
 *   readonly redoTarget: RendererDocument | null,
 *   commit: (next: RendererDocument, label?: string) => RendererDocument,
 *   undo: () => RendererDocument, redo: () => RendererDocument,
 *   reset: (next: RendererDocument) => RendererDocument,
 * }} DocumentHistory
 */

export const DOCUMENT_HISTORY_DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const encoder = new TextEncoder();

/**
 * One transaction history for a whole document: markdown edits, table
 * structure/content edits and block insert/move/remove all commit here, so a
 * single undo walks back across block kinds in the order they happened.
 *
 * Snapshots are the serialized document (validated on the way in, unknown
 * blocks/fields preserved verbatim). `commit` is the transaction boundary:
 * callers commit once per accepted user operation, never per keystroke.
 * Committing content identical to the current snapshot is a no-op, so
 * flush-style saves cannot pollute the stack. `limit` bounds undo
 * transactions and `maxBytes` bounds their serialized size; the current
 * state is retained even when one snapshot exceeds the budget.
 *
 * Hosts that must accept a change before it counts (onChange returning
 * false) should read `undoTarget`/`redoTarget`, offer it to the host, and
 * only call `undo()`/`redo()` after acceptance — a rejected travel then
 * leaves the cursor untouched.
 *
 * @param {RendererDocument} initial
 * @param {DocumentHistoryOptions} [options]
 * @returns {DocumentHistory}
 */
export function createDocumentHistory(initial, { limit = 100, maxBytes = DOCUMENT_HISTORY_DEFAULT_MAX_BYTES } = {}) {
  if (!Number.isInteger(limit) || limit < 0 || limit > 10_000) throw new Error('撤销历史数量无效。');
  if (!Number.isInteger(maxBytes) || maxBytes < 1) throw new Error('历史容量预算无效。');
  /** @param {RendererDocument} document @param {string} label @returns {Entry} */
  const snapshot = (document, label) => {
    const json = serializeDocument(document);
    return { json, bytes: encoder.encode(json).length, label: String(label || '') };
  };
  /** @type {Entry[]} */
  let entries = [snapshot(initial, '')];
  let cursor = 0;
  const current = () => parseDocument(entries[cursor].json);
  return {
    get current() { return current(); },
    get canUndo() { return cursor > 0; },
    get canRedo() { return cursor < entries.length - 1; },
    get undoLabel() { return cursor > 0 ? entries[cursor].label : ''; },
    get redoLabel() { return cursor < entries.length - 1 ? entries[cursor + 1].label : ''; },
    get undoTarget() { return cursor > 0 ? parseDocument(entries[cursor - 1].json) : null; },
    get redoTarget() { return cursor < entries.length - 1 ? parseDocument(entries[cursor + 1].json) : null; },
    commit(next, label = '') {
      // Validation happens before history changes, including the redo side.
      const entry = snapshot(next, label);
      if (entry.json === entries[cursor].json) return current();
      const kept = entries.slice(0, cursor + 1);
      kept.push(entry);
      let bytes = kept.reduce((total, item) => total + item.bytes, 0);
      while (kept.length > 1 && (kept.length > limit + 1 || bytes > maxBytes)) {
        const oldest = kept.shift();
        if (oldest) bytes -= oldest.bytes;
      }
      entries = kept;
      cursor = entries.length - 1;
      return current();
    },
    undo() {
      if (cursor > 0) cursor -= 1;
      return current();
    },
    redo() {
      if (cursor < entries.length - 1) cursor += 1;
      return current();
    },
    reset(next) {
      entries = [snapshot(next, '')];
      cursor = 0;
      return current();
    },
  };
}
