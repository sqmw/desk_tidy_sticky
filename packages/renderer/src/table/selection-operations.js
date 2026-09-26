import { cloneJsonData } from '../json-data.js';
import { assertDimensions, assertInteger, assertPosition, cloneTable, collectIds, freshId, newCell, validateTable } from './model.js';

/** @typedef {import('./model.js').Table} Table */
/** @typedef {import('./model.js').Rect} Rect */

/** @param {Table} table @param {Rect} rect */
function assertRect(table, rect) {
  if (!rect || typeof rect !== 'object') throw new Error('单元格选区无效');
  assertPosition(table, rect.top, rect.left);
  assertPosition(table, rect.bottom, rect.right);
  if (rect.bottom < rect.top || rect.right < rect.left) throw new Error('单元格选区必须是从左上到右下的矩形');
}

/** Scan anchors once, including those outside the selection that cover it.
 * @param {Table} table @param {Rect} rect
 */
function assertCompleteMerges(table, rect) {
  for (let row = 0; row < table.rows.length; row += 1) {
    for (let column = 0; column < table.columns.length; column += 1) {
      const cell = table.rows[row].cells[column];
      if (!cell) continue;
      const bottom = row + cell.rowSpan - 1;
      const right = column + cell.colSpan - 1;
      if (bottom < rect.top || row > rect.bottom || right < rect.left || column > rect.right) continue;
      if (row < rect.top || column < rect.left || bottom > rect.bottom || right > rect.right) {
        throw new Error('选区只覆盖了合并单元格的一部分，请完整选择合并区域或先拆分');
      }
    }
  }
}

/** Clear text without changing spans, identities or extension data.
 * @param {Table} table @param {Rect} rect @returns {Table}
 */
export function clearCells(table, rect) {
  validateTable(table);
  assertRect(table, rect);
  assertCompleteMerges(table, rect);
  const next = cloneTable(table);
  for (let row = rect.top; row <= rect.bottom; row += 1) {
    for (let column = rect.left; column <= rect.right; column += 1) {
      const cell = next.rows[row].cells[column];
      if (cell) cell.content = '';
    }
  }
  return validateTable(next);
}

/** @param {Table} table @param {'row'|'column'} axis @param {number} index */
function assertDuplicableAxis(table, axis, index) {
  for (let row = 0; row < table.rows.length; row += 1) {
    for (let column = 0; column < table.columns.length; column += 1) {
      const cell = table.rows[row].cells[column];
      if (!cell) continue;
      const start = axis === 'row' ? row : column;
      const span = axis === 'row' ? cell.rowSpan : cell.colSpan;
      if (span > 1 && start <= index && index < start + span) {
        throw new Error(axis === 'row' ? '复制行与跨行合并相交，请先拆分相关单元格' : '复制列与跨列合并相交，请先拆分相关单元格');
      }
    }
  }
}

/** Insert the duplicated row immediately after index; horizontal spans survive.
 * @param {Table} table @param {number} index @returns {Table}
 */
export function duplicateRow(table, index) {
  validateTable(table);
  assertInteger(index, 0, table.rows.length - 1, '复制行位置');
  assertDimensions(table.rows.length + 1, table.columns.length);
  assertDuplicableAxis(table, 'row', index);
  const next = cloneTable(table);
  const ids = collectIds(next);
  const row = cloneJsonData(next.rows[index]);
  row.id = freshId('row', ids);
  for (const cell of row.cells) if (cell) cell.id = freshId('cell', ids);
  next.rows.splice(index + 1, 0, row);
  return validateTable(next);
}

/** Insert the duplicated column immediately after index; vertical spans survive.
 * @param {Table} table @param {number} index @returns {Table}
 */
export function duplicateColumn(table, index) {
  validateTable(table);
  assertInteger(index, 0, table.columns.length - 1, '复制列位置');
  assertDimensions(table.rows.length, table.columns.length + 1);
  assertDuplicableAxis(table, 'column', index);
  const next = cloneTable(table);
  const ids = collectIds(next);
  const column = cloneJsonData(next.columns[index]);
  column.id = freshId('column', ids);
  next.columns.splice(index + 1, 0, column);
  for (const row of next.rows) {
    const cell = cloneJsonData(row.cells[index]);
    if (cell) cell.id = freshId('cell', ids);
    row.cells.splice(index + 1, 0, cell);
  }
  return validateTable(next);
}

/** A standard Table clipboard payload, detached from the source. Source entity
 * IDs remain useful provenance; paste always remaps newly inserted cell IDs.
 * @param {Table} table @param {Rect} rect @returns {Table}
 */
export function copyTableSelection(table, rect) {
  validateTable(table);
  assertRect(table, rect);
  assertCompleteMerges(table, rect);
  const next = cloneTable(table);
  next.id = freshId('table', collectIds(table));
  next.columns = next.columns.slice(rect.left, rect.right + 1);
  next.rows = next.rows.slice(rect.top, rect.bottom + 1);
  for (const row of next.rows) row.cells = row.cells.slice(rect.left, rect.right + 1);
  next.headerRows = rect.top === 0 ? next.headerRows : 0;
  next.headerColumns = rect.left === 0 ? next.headerColumns : 0;
  return validateTable(next);
}

/** Paste a Table payload as one transaction, retaining source cell extensions
 * and spans. Existing target table/row/column metadata stays unchanged; new axes
 * inherit the corresponding source metadata. Fully covered target merges are
 * replaced; partial coverage rejects the entire operation, including expansion.
 * @param {Table} table @param {number} row @param {number} column @param {Table} source @returns {Table}
 */
export function pasteTableSelection(table, row, column, source) {
  validateTable(table);
  assertPosition(table, row, column);
  validateTable(source);
  const height = Math.max(table.rows.length, row + source.rows.length);
  const width = Math.max(table.columns.length, column + source.columns.length);
  assertDimensions(height, width);
  assertCompleteMerges(table, {
    top: row, left: column,
    bottom: row + source.rows.length - 1, right: column + source.columns.length - 1,
  });
  const payload = cloneTable(source);
  const next = cloneTable(table);
  const ids = collectIds(next);
  // A source may be copied from this target. Reserve both sets before allocating.
  for (const id of collectIds(payload)) ids.add(id);
  while (next.columns.length < width) {
    const sourceColumn = cloneJsonData(payload.columns[next.columns.length - column]);
    sourceColumn.id = freshId('column', ids);
    next.columns.push(sourceColumn);
  }
  for (const current of next.rows) while (current.cells.length < width) current.cells.push(newCell(ids));
  while (next.rows.length < height) {
    const sourceRow = cloneJsonData(payload.rows[next.rows.length - row]);
    sourceRow.id = freshId('row', ids);
    sourceRow.cells = Array.from({ length: width }, () => newCell(ids));
    next.rows.push(sourceRow);
  }
  for (let r = 0; r < payload.rows.length; r += 1) {
    for (let c = 0; c < payload.columns.length; c += 1) {
      const cell = payload.rows[r].cells[c];
      if (cell) cell.id = freshId('cell', ids);
      next.rows[row + r].cells[column + c] = cell;
    }
  }
  return validateTable(next);
}
