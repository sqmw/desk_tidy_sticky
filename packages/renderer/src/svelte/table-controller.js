import {
  validateTable, getCellAt, setCellContent, createHistory,
} from '../table/index.js';

/** @typedef {import('../table/index.js').Table} Table */
/** @typedef {{row: number, column: number}} Position */
/** @typedef {{top: number, left: number, bottom: number, right: number}} Rect */
/** @typedef {Position & {cellId: string, content: string, original: string}} Draft */

/** Expand a rectangular selection to include every merged cell it touches.
 * @param {Table} table @param {Position} start @param {Position} end @returns {Rect}
 */
export function selectionRect(table, start, end) {
  const rect = {
    top: Math.min(start.row, end.row), left: Math.min(start.column, end.column),
    bottom: Math.max(start.row, end.row), right: Math.max(start.column, end.column),
  };
  let expanded = true;
  while (expanded) {
    expanded = false;
    // The history already validates this snapshot. Inspect anchors directly instead
    // of calling the validating public lookup once for every selected position.
    for (let row = 0; row < table.rows.length; row += 1) {
      for (let column = 0; column < table.columns.length; column += 1) {
        const cell = table.rows[row].cells[column];
        if (!cell) continue;
        const bottom = row + cell.rowSpan - 1;
        const right = column + cell.colSpan - 1;
        if (row > rect.bottom || bottom < rect.top || column > rect.right || right < rect.left) continue;
        if (row < rect.top || column < rect.left || bottom > rect.bottom || right > rect.right) {
          rect.top = Math.min(rect.top, row);
          rect.left = Math.min(rect.left, column);
          rect.bottom = Math.max(rect.bottom, bottom);
          rect.right = Math.max(rect.right, right);
          expanded = true;
        }
      }
    }
  }
  return rect;
}

/** Inspect anchor cells inside a selection rectangle without validating lookups.
 * @param {Table} table @param {Rect} rect
 * @returns {{cellCount: number, nonEmptyCount: number, canMerge: boolean, canSplit: boolean}}
 */
export function selectionStats(table, rect) {
  let cellCount = 0;
  let nonEmptyCount = 0;
  /** @type {Table['rows'][number]['cells'][number]} */
  let firstCell = null;
  for (let row = rect.top; row <= rect.bottom; row += 1) {
    const rowCells = table.rows[row]?.cells;
    if (!rowCells) continue;
    for (let column = rect.left; column <= rect.right; column += 1) {
      const cell = rowCells[column];
      if (!cell) continue;
      cellCount += 1;
      if (cell.content.trim().length > 0) nonEmptyCount += 1;
      if (!firstCell) firstCell = cell;
    }
  }
  const topLeft = firstCell ?? table.rows[rect.top]?.cells[rect.left] ?? null;
  const canMerge = cellCount >= 2;
  const canSplit = cellCount === 1 && !!topLeft && (topLeft.rowSpan > 1 || topLeft.colSpan > 1);
  return { cellCount, nonEmptyCount, canMerge, canSplit };
}

/** Count distinct anchor cells contained in a selection rectangle.
 * @param {Table} table @param {Rect} rect @returns {number}
 */
export function countSelectedCells(table, rect) {
  return selectionStats(table, rect).cellCount;
}

/** Component-local history and draft lifecycle, independent of DOM and persistence. */
export class TableController {
  /** @param {Table} initial @param {(next: Table) => unknown} notify */
  constructor(initial, notify) {
    validateTable(initial);
    this.history = createHistory(initial);
    this.current = this.history.current;
    this.notify = notify;
    /** @type {Draft | null} */
    this.draft = null;
    /** @type {Table | null} */
    this.pending = null;
    /** @type {string | null} */
    this.compositionCellId = null;
    this.anchor = { row: 0, column: 0 };
    this.end = { row: 0, column: 0 };
    this.error = '';
    this.notice = '';
    this.externalFingerprint = JSON.stringify(initial);
  }

  /** @param {Table} next */
  notifyChange(next) {
    if (this.notify(JSON.parse(JSON.stringify(next))) === false) throw new Error('宿主未接受修改，当前草稿仍保留。');
  }

  getSnapshot() {
    const table = this.current;
    return {
      table, draft: this.draft ? { ...this.draft } : null,
      anchor: { ...this.anchor }, end: { ...this.end },
      selection: selectionRect(table, this.anchor, this.end),
      error: this.error, notice: this.notice, pending: !!this.pending, composing: this.compositionCellId !== null,
      canUndo: this.history.canUndo, canRedo: this.history.canRedo,
    };
  }

  hasDraft() { return this.compositionCellId !== null || (!!this.draft && this.draft.content !== this.draft.original); }
  /** Composition is a live draft even before the browser commits any text.
   * @param {string} cellId @param {boolean} active
   */
  setComposition(cellId, active) {
    if (active) this.compositionCellId = cellId;
    else if (this.compositionCellId === cellId) this.compositionCellId = null;
  }
  /** @param {unknown} error */
  report(error) { this.error = error instanceof Error ? error.message : String(error); }
  /** @param {string} notice */
  announce(notice) { this.notice = notice; this.error = ''; }

  /** External echoes do not reset local history; real external changes cannot erase a draft.
   * @param {Table} value
   */
  receive(value) {
    try {
      const fingerprint = JSON.stringify(value);
      if (fingerprint === this.externalFingerprint) return;
      validateTable(value);
      this.externalFingerprint = fingerprint;
      if (fingerprint === JSON.stringify(this.current)) {
        this.pending = null;
        this.error = '';
        return;
      }
      if (this.hasDraft()) {
        this.pending = JSON.parse(fingerprint);
        this.error = '表格收到外部更新。当前草稿已保留，请选择要采用的版本。';
        return;
      }
      this.current = this.history.reset(value);
      this.draft = null;
      this.pending = null;
      this.anchor = { row: 0, column: 0 };
      this.end = { ...this.anchor };
      this.announce('已载入外部更新，撤销历史已重置。');
    } catch (error) { this.report(error); }
  }

  /** @param {Table} base @returns {Table} */
  withDraft(base) {
    if (!this.draft || this.draft.content === this.draft.original) return base;
    const owner = getCellAt(base, this.draft.row, this.draft.column);
    if (owner.cell.id !== this.draft.cellId) throw new Error('单元格位置已变化，草稿仍保留，暂不能提交。');
    return setCellContent(base, this.draft.row, this.draft.column, this.draft.content);
  }

  /** Preflight both draft and operation before changing state. A draft checkpoint
   * lets one structural undo recover text even when its row was deleted.
   * @param {(table: Table) => Table} operation @param {string} [notice]
   */
  apply(operation, notice = '') {
    try {
      if (this.compositionCellId !== null) throw new Error('请先完成当前输入法文字，草稿仍保留。');
      if (this.pending) throw new Error('请先处理外部更新；当前草稿和表格尚未改变。');
      const current = this.history.current;
      const staged = this.withDraft(current);
      const next = operation(staged);
      validateTable(next);
      const draftChanged = JSON.stringify(current) !== JSON.stringify(staged);
      const structureChanged = JSON.stringify(staged) !== JSON.stringify(next);
      if (draftChanged || structureChanged) {
        this.notifyChange(next);
        if (draftChanged && structureChanged) this.history.commit(staged);
        this.current = this.history.commit(next);
      }
      this.draft = null;
      this.clampSelection();
      this.announce(notice);
      return true;
    } catch (error) {
      this.report(error);
      return false;
    }
  }

  flush() {
    if (!this.hasDraft() && !this.pending && this.compositionCellId === null) {
      this.draft = null;
      return true;
    }
    return this.apply((table) => table, this.hasDraft() ? '单元格修改已提交。' : '');
  }

  /** Update anchor and end during live drag-selection without running validation or wiping notices.
   * Callers must flush drafts before promoting a drag gesture.
   * @param {number} anchorRow @param {number} anchorColumn @param {number} endRow @param {number} endColumn
   * @returns {boolean} True when selection endpoints changed.
   */
  setSelectionRange(anchorRow, anchorColumn, endRow, endColumn) {
    const table = this.history.current;
    const maxRow = table.rows.length - 1;
    const maxColumn = table.columns.length - 1;
    const ar = Math.max(0, Math.min(maxRow, anchorRow));
    const ac = Math.max(0, Math.min(maxColumn, anchorColumn));
    const er = Math.max(0, Math.min(maxRow, endRow));
    const ec = Math.max(0, Math.min(maxColumn, endColumn));
    const owner = getCellAt(table, ar, ac);
    if (
      this.anchor.row === owner.row && this.anchor.column === owner.column &&
      this.end.row === er && this.end.column === ec
    ) return false;
    this.anchor = { row: owner.row, column: owner.column };
    this.end = { row: er, column: ec };
    return true;
  }

  /** @param {number} row @param {number} column @param {boolean} [extend] */
  select(row, column, extend = false) {
    if (!this.flush()) return false;
    const table = this.history.current;
    const owner = getCellAt(table, row, column);
    if (!extend) this.anchor = { row: owner.row, column: owner.column };
    this.end = { row, column };
    return true;
  }

  /** @param {number} row @param {number} column */
  edit(row, column) {
    const owner = getCellAt(this.history.current, row, column);
    if (this.draft?.cellId === owner.cell.id) return true;
    if (!this.select(row, column)) return false;
    this.draft = {
      row: owner.row, column: owner.column, cellId: owner.cell.id,
      content: owner.cell.content, original: owner.cell.content,
    };
    return true;
  }

  /** @param {string} content */
  updateDraft(content) { if (this.draft) this.draft = { ...this.draft, content }; }
  cancelDraft() { this.draft = null; this.announce('已取消当前单元格草稿。'); }

  /** Move the UI selection after a successful row or column move.
   * @param {number} row @param {number} column
   */
  relocate(row, column) {
    this.anchor = { row, column };
    this.end = { row, column };
    this.clampSelection();
  }

  clampSelection() {
    const table = this.history.current;
    for (const point of [this.anchor, this.end]) {
      point.row = Math.min(point.row, table.rows.length - 1);
      point.column = Math.min(point.column, table.columns.length - 1);
    }
  }

  /** @param {'undo' | 'redo'} direction */
  travel(direction) {
    if (!this.flush()) return false;
    const old = this.history.current;
    if (!(direction === 'undo' ? this.history.canUndo : this.history.canRedo)) return false;
    const next = this.history[direction]();
    try { this.notifyChange(next); }
    catch (error) {
      this.history[direction === 'undo' ? 'redo' : 'undo']();
      this.report(error);
      return false;
    }
    this.current = next;
    if (old.id !== next.id) throw new Error('撤销不能跨越不同表格。');
    this.clampSelection();
    this.announce(direction === 'undo' ? '已撤销。' : '已重做。');
    return true;
  }

  acceptExternal() {
    if (!this.pending) return;
    this.current = this.history.reset(this.pending);
    this.pending = null;
    this.draft = null;
    this.anchor = { row: 0, column: 0 };
    this.end = { ...this.anchor };
    this.announce('已采用外部版本，原草稿已放弃。');
  }

  keepLocal() {
    if (!this.pending) return true;
    try {
      const next = this.withDraft(this.history.current);
      this.notifyChange(next);
      this.current = this.history.commit(next);
      this.pending = null;
      this.draft = null;
      this.announce('已保留当前版本并通知宿主。');
      return true;
    } catch (error) { this.report(error); return false; }
  }
}
