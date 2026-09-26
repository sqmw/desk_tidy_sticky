import { assertInteger, cloneTable, validateTable } from './model.js';

/** @typedef {import('./model.js').Table} Table */
/** @typedef {{ limit?: number, maxBytes?: number }} HistoryOptions */
/** @typedef {{ readonly current: Table, readonly canUndo: boolean, readonly canRedo: boolean, commit: (next: Table) => Table, undo: () => Table, redo: () => Table, reset: (next: Table) => Table }} TableHistory */
/** @typedef {{ value: Table, bytes: number }} Snapshot */

export const HISTORY_DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

/**
 * Immutable table snapshots. `limit` bounds undo transactions; `maxBytes`
 * bounds their serialized UTF-16 estimate (not a JS heap measurement).
 * The current state is retained even when one snapshot exceeds the budget.
 * @param {Table} initial @param {HistoryOptions} [options] @returns {TableHistory}
 */
export function createHistory(initial, { limit = 100, maxBytes = HISTORY_DEFAULT_MAX_BYTES } = {}) {
  assertInteger(limit, 0, 10_000, '撤销历史数量');
  assertInteger(maxBytes, 1, Number.MAX_SAFE_INTEGER, '历史容量预算');
  /** @param {Table} table @returns {Snapshot} */
  const snapshot = (table) => {
    validateTable(table);
    const value = cloneTable(table);
    return { value, bytes: JSON.stringify(value).length * 2 };
  };
  /** @type {Snapshot[]} */
  let entries = [snapshot(initial)];
  let cursor = 0;
  const current = () => cloneTable(entries[cursor].value);
  return {
    get current() { return current(); },
    get canUndo() { return cursor > 0; },
    get canRedo() { return cursor < entries.length - 1; },
    commit(next) {
      // Validation and cloning happen before changing history, including redo.
      const entry = snapshot(next);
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
      const entry = snapshot(next);
      entries = [entry];
      cursor = 0;
      return current();
    },
  };
}
