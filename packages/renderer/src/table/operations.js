import { TABLE_LIMITS, assertDimensions, assertInteger, assertPosition, cloneTable, collectIds, freshId, newCell, resolveCell, validateTable } from './model.js';
import { validateMatrix } from './clipboard.js';

/** @typedef {import('./model.js').Table} Table */
/** @typedef {import('./model.js').Rect} Rect */

/** @param {Table} table @param {number} row @param {number} column @param {string} content @returns {Table} */
export function setCellContent(table, row, column, content) {
  validateTable(table);
  assertPosition(table, row, column);
  if (typeof content !== 'string') throw new Error('单元格内容必须是字符串');
  const next = cloneTable(table);
  resolveCell(next, row, column).cell.content = content;
  return validateTable(next);
}

/** @param {Table} table @param {number} column @param {number} width @returns {Table} */
export function setColumnWidth(table, column, width) {
  validateTable(table);
  assertInteger(column, 0, table.columns.length - 1, '列位置');
  const next = cloneTable(table);
  next.columns[column].width = width;
  return validateTable(next);
}

/** @param {Table} table @param {{ headerRows: 0 | 1, headerColumns: 0 | 1 }} headers @returns {Table} */
export function setTableHeaders(table, headers) {
  validateTable(table);
  if (!headers || typeof headers !== 'object') throw new Error('表头设置无效');
  const next = cloneTable(table);
  next.headerRows = headers.headerRows;
  next.headerColumns = headers.headerColumns;
  return validateTable(next);
}

/** Refuse operations that would require inferring how merged content should move. @param {Table} table @param {'row' | 'column'} axis @param {number} index @param {'insert' | 'delete' | 'move'} action */
function assertMergeBoundary(table, axis, index, action) {
  for (let row = 0; row < table.rows.length; row += 1) {
    for (let column = 0; column < table.columns.length; column += 1) {
      const cell = table.rows[row].cells[column];
      if (!cell || (cell.rowSpan === 1 && cell.colSpan === 1)) continue;
      const start = axis === 'row' ? row : column;
      const end = start + (axis === 'row' ? cell.rowSpan : cell.colSpan) - 1;
      if (action === 'move' || (action === 'insert' ? start < index && end >= index : start <= index && end >= index)) {
        throw new Error(action === 'move' ? '含合并单元格的表格需先拆分，才能移动行列' : '该操作会穿过或删除合并单元格，请先拆分相关单元格');
      }
    }
  }
}

/** @param {Table} table @param {number} index @returns {Table} */
export function insertRow(table, index) {
  validateTable(table);
  assertInteger(index, 0, table.rows.length, '插入行位置');
  assertDimensions(table.rows.length + 1, table.columns.length);
  assertMergeBoundary(table, 'row', index, 'insert');
  const next = cloneTable(table);
  const ids = collectIds(next);
  next.rows.splice(index, 0, { id: freshId('row', ids), cells: next.columns.map(() => newCell(ids)) });
  return validateTable(next);
}

/** @param {Table} table @param {number} index @returns {Table} */
export function deleteRow(table, index) {
  validateTable(table);
  assertInteger(index, 0, table.rows.length - 1, '删除行位置');
  if (table.rows.length === 1) throw new Error('表格至少需要保留一行');
  assertMergeBoundary(table, 'row', index, 'delete');
  const next = cloneTable(table);
  next.rows.splice(index, 1);
  return validateTable(next);
}

/** The destination is the final zero-based position. @param {Table} table @param {number} from @param {number} to @returns {Table} */
export function moveRow(table, from, to) {
  validateTable(table);
  assertInteger(from, 0, table.rows.length - 1, '移动源行');
  assertInteger(to, 0, table.rows.length - 1, '移动目标行');
  if (from !== to) assertMergeBoundary(table, 'row', from, 'move');
  const next = cloneTable(table);
  const [row] = next.rows.splice(from, 1);
  next.rows.splice(to, 0, row);
  return validateTable(next);
}

/** @param {Table} table @param {number} index @returns {Table} */
export function insertColumn(table, index) {
  validateTable(table);
  assertInteger(index, 0, table.columns.length, '插入列位置');
  assertDimensions(table.rows.length, table.columns.length + 1);
  assertMergeBoundary(table, 'column', index, 'insert');
  const next = cloneTable(table);
  const ids = collectIds(next);
  next.columns.splice(index, 0, { id: freshId('column', ids), width: TABLE_LIMITS.defaultColumnWidth });
  for (const row of next.rows) row.cells.splice(index, 0, newCell(ids));
  return validateTable(next);
}

/** @param {Table} table @param {number} index @returns {Table} */
export function deleteColumn(table, index) {
  validateTable(table);
  assertInteger(index, 0, table.columns.length - 1, '删除列位置');
  if (table.columns.length === 1) throw new Error('表格至少需要保留一列');
  assertMergeBoundary(table, 'column', index, 'delete');
  const next = cloneTable(table);
  next.columns.splice(index, 1);
  for (const row of next.rows) row.cells.splice(index, 1);
  return validateTable(next);
}

/** The destination is the final zero-based position. @param {Table} table @param {number} from @param {number} to @returns {Table} */
export function moveColumn(table, from, to) {
  validateTable(table);
  assertInteger(from, 0, table.columns.length - 1, '移动源列');
  assertInteger(to, 0, table.columns.length - 1, '移动目标列');
  if (from !== to) assertMergeBoundary(table, 'column', from, 'move');
  const next = cloneTable(table);
  const [column] = next.columns.splice(from, 1);
  next.columns.splice(to, 0, column);
  for (const row of next.rows) {
    const [cell] = row.cells.splice(from, 1);
    row.cells.splice(to, 0, cell);
  }
  return validateTable(next);
}

/** @param {Table} table @param {Rect} rect */
function assertRect(table, rect) {
  if (!rect || typeof rect !== 'object') throw new Error('合并范围无效');
  assertPosition(table, rect.top, rect.left);
  assertPosition(table, rect.bottom, rect.right);
  if (rect.bottom < rect.top || rect.right < rect.left) throw new Error('合并范围必须是从左上到右下的矩形');
}

/** Merge contents in row order; whitespace-only cells are content. @param {Table} table @param {Rect} rect @returns {Table} */
export function mergeCells(table, rect) {
  validateTable(table);
  assertRect(table, rect);
  /** @type {string[]} */
  const contents = [];
  const anchors = new Set();
  for (let row = rect.top; row <= rect.bottom; row += 1) {
    for (let column = rect.left; column <= rect.right; column += 1) {
      const anchor = resolveCell(table, row, column);
      if (anchor.row < rect.top || anchor.column < rect.left || anchor.row + anchor.cell.rowSpan - 1 > rect.bottom || anchor.column + anchor.cell.colSpan - 1 > rect.right) {
        throw new Error('合并范围只覆盖了已有合并单元格的一部分');
      }
      if (!anchors.has(anchor.cell.id)) {
        anchors.add(anchor.cell.id);
        if (anchor.cell.content !== '') contents.push(anchor.cell.content);
      }
    }
  }
  const next = cloneTable(table);
  const anchor = resolveCell(next, rect.top, rect.left).cell;
  anchor.content = contents.join('\n');
  anchor.rowSpan = rect.bottom - rect.top + 1;
  anchor.colSpan = rect.right - rect.left + 1;
  for (let row = rect.top; row <= rect.bottom; row += 1) {
    for (let column = rect.left; column <= rect.right; column += 1) {
      if (row !== rect.top || column !== rect.left) next.rows[row].cells[column] = null;
    }
  }
  return validateTable(next);
}

/** Splitting cannot recover prior distributions; undo performs that operation. @param {Table} table @param {number} row @param {number} column @returns {Table} */
export function splitCell(table, row, column) {
  validateTable(table);
  assertPosition(table, row, column);
  const next = cloneTable(table);
  const anchor = resolveCell(next, row, column);
  const ids = collectIds(next);
  for (let r = anchor.row; r < anchor.row + anchor.cell.rowSpan; r += 1) {
    for (let c = anchor.column; c < anchor.column + anchor.cell.colSpan; c += 1) {
      if (r !== anchor.row || c !== anchor.column) next.rows[r].cells[c] = newCell(ids);
    }
  }
  anchor.cell.rowSpan = 1;
  anchor.cell.colSpan = 1;
  return validateTable(next);
}

/** Grow first, then paste as one transaction. Any merged collision rejects the entire paste. @param {Table} table @param {number} row @param {number} column @param {string[][]} matrix @returns {Table} */
export function pasteCells(table, row, column, matrix) {
  validateTable(table);
  assertPosition(table, row, column);
  validateMatrix(matrix);
  const height = Math.max(table.rows.length, row + matrix.length);
  const width = Math.max(table.columns.length, column + matrix[0].length);
  assertDimensions(height, width);
  for (let r = row; r < Math.min(row + matrix.length, table.rows.length); r += 1) {
    for (let c = column; c < Math.min(column + matrix[0].length, table.columns.length); c += 1) {
      const anchor = resolveCell(table, r, c);
      if (anchor.cell.rowSpan > 1 || anchor.cell.colSpan > 1) throw new Error('粘贴范围与合并单元格相交，请先拆分相关单元格');
    }
  }
  const next = cloneTable(table);
  const ids = collectIds(next);
  while (next.columns.length < width) next.columns.push({ id: freshId('column', ids), width: TABLE_LIMITS.defaultColumnWidth });
  for (const current of next.rows) while (current.cells.length < width) current.cells.push(newCell(ids));
  while (next.rows.length < height) next.rows.push({ id: freshId('row', ids), cells: Array.from({ length: width }, () => newCell(ids)) });
  for (let r = 0; r < matrix.length; r += 1) {
    for (let c = 0; c < matrix[0].length; c += 1) {
      const cell = next.rows[row + r].cells[column + c];
      if (!cell) throw new Error('粘贴位置无有效单元格');
      cell.content = matrix[r][c];
    }
  }
  return validateTable(next);
}
