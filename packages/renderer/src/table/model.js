import { cloneJsonData } from '../json-data.js';

/** @typedef {{ id: string, content: string, rowSpan: number, colSpan: number }} Cell */
/** @typedef {{ id: string, width: number }} Column */
/** @typedef {{ id: string, cells: (Cell | null)[] }} Row */
/** @typedef {{ type: 'table', version: 1, id: string, columns: Column[], rows: Row[], headerRows: 0 | 1, headerColumns: 0 | 1 }} Table */
/** @typedef {{ top: number, left: number, bottom: number, right: number }} Rect */
/** @typedef {{ cell: Cell, row: number, column: number }} CellPosition */

/** Conservative bounds shared by validation, clipboard input and host UI. */
export const TABLE_LIMITS = Object.freeze({
  maxRows: 500,
  maxColumns: 100,
  maxCells: 20_000,
  maxCellCharacters: 100_000,
  maxTotalCharacters: 1_000_000,
  minColumnWidth: 64,
  maxColumnWidth: 1200,
  defaultColumnWidth: 180,
});

let idSequence = 0;

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @param {number} minimum @param {number} maximum @param {string} label */
export function assertInteger(value, minimum, maximum, label) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${label}必须是 ${minimum}–${maximum} 范围内的整数`);
  }
}

/** @param {unknown} value @param {Set<string>} ids */
function claimId(value, ids) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)) {
    throw new Error('表格、行、列与单元格 ID 必须是 1–128 位字母、数字或安全分隔符');
  }
  if (ids.has(value)) throw new Error(`表格包含重复 ID：${value}`);
  ids.add(value);
}

/** @param {number} rows @param {number} columns */
export function assertDimensions(rows, columns) {
  assertInteger(rows, 1, TABLE_LIMITS.maxRows, '行数');
  assertInteger(columns, 1, TABLE_LIMITS.maxColumns, '列数');
  if (rows * columns > TABLE_LIMITS.maxCells) throw new Error(`表格位置总数不能超过 ${TABLE_LIMITS.maxCells}`);
}

/** Validate the entire serialized model before any operation. @param {unknown} value @returns {Table} */
export function validateTable(value) {
  if (!isRecord(value) || value.type !== 'table' || value.version !== 1) throw new Error('不支持的表格类型或版本');
  if (!Array.isArray(value.rows) || !Array.isArray(value.columns)) throw new Error('表格必须包含行数组和列数组');
  assertDimensions(value.rows.length, value.columns.length);
  if (![0, 1].includes(/** @type {number} */ (value.headerRows)) || ![0, 1].includes(/** @type {number} */ (value.headerColumns))) {
    throw new Error('表头行与表头列只能为 0 或 1');
  }
  const ids = new Set();
  claimId(value.id, ids);
  for (const column of value.columns) {
    if (!isRecord(column)) throw new Error('列结构无效');
    claimId(column.id, ids);
    if (typeof column.width !== 'number' || !Number.isFinite(column.width) || column.width < TABLE_LIMITS.minColumnWidth || column.width > TABLE_LIMITS.maxColumnWidth) {
      throw new Error(`列宽必须在 ${TABLE_LIMITS.minColumnWidth}–${TABLE_LIMITS.maxColumnWidth} 之间`);
    }
  }
  let characters = 0;
  for (const row of value.rows) {
    if (!isRecord(row) || !Array.isArray(row.cells) || row.cells.length !== value.columns.length) throw new Error('表格每行必须具有相同列数');
    claimId(row.id, ids);
    for (const cell of row.cells) {
      if (cell === null) continue;
      if (!isRecord(cell)) throw new Error('单元格结构无效');
      claimId(cell.id, ids);
      if (typeof cell.content !== 'string' || cell.content.length > TABLE_LIMITS.maxCellCharacters) throw new Error(`单元格内容必须是最多 ${TABLE_LIMITS.maxCellCharacters} 字符的字符串`);
      characters += cell.content.length;
      if (characters > TABLE_LIMITS.maxTotalCharacters) throw new Error(`表格总内容不能超过 ${TABLE_LIMITS.maxTotalCharacters} 字符`);
      assertInteger(cell.rowSpan, 1, value.rows.length, '跨行数');
      assertInteger(cell.colSpan, 1, value.columns.length, '跨列数');
    }
  }
  const table = /** @type {Table} */ (/** @type {unknown} */ (value));
  const occupied = new Uint8Array(table.rows.length * table.columns.length);
  for (let row = 0; row < table.rows.length; row += 1) {
    for (let column = 0; column < table.columns.length; column += 1) {
      const cell = table.rows[row].cells[column];
      if (cell === null) continue;
      if (row + cell.rowSpan > table.rows.length || column + cell.colSpan > table.columns.length) throw new Error('合并单元格跨度超出表格边界');
      for (let r = row; r < row + cell.rowSpan; r += 1) {
        for (let c = column; c < column + cell.colSpan; c += 1) {
          const index = r * table.columns.length + c;
          if (occupied[index]) throw new Error('合并单元格跨度发生重叠');
          if ((r !== row || c !== column) && table.rows[r].cells[c] !== null) throw new Error('合并覆盖位置必须为空占位');
          occupied[index] = 1;
        }
      }
    }
  }
  if (occupied.some((position) => position === 0)) throw new Error('表格存在没有合并锚点的空占位');
  return table;
}

/** A fully detached snapshot, including every row, column and cell. @param {Table} table @returns {Table} */
export function cloneTable(table) {
  // Keep version-compatible extension data without sharing nested references.
  return cloneJsonData(table);
}

/** @param {Table} table @returns {Set<string>} */
export function collectIds(table) {
  const ids = new Set([table.id, ...table.columns.map((column) => column.id)]);
  for (const row of table.rows) {
    ids.add(row.id);
    for (const cell of row.cells) if (cell) ids.add(cell.id);
  }
  return ids;
}

/** IDs are generated once and never recomputed from content or position. @param {string} prefix @param {Set<string>} ids */
export function freshId(prefix, ids) {
  let id;
  do {
    idSequence += 1;
    // No host or DOM dependency: works in browsers and Node, including older runtimes.
    id = `${prefix}-${Date.now().toString(36)}-${idSequence.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  } while (ids.has(id));
  ids.add(id);
  return id;
}

/** @param {Set<string>} ids @param {string} [content] @returns {Cell} */
export function newCell(ids, content = '') {
  return { id: freshId('cell', ids), content, rowSpan: 1, colSpan: 1 };
}

/** @param {number} [rowCount] @param {number} [columnCount] @returns {Table} */
export function createTable(rowCount = 3, columnCount = 3) {
  assertDimensions(rowCount, columnCount);
  const ids = new Set();
  return {
    type: 'table', version: 1, id: freshId('table', ids),
    columns: Array.from({ length: columnCount }, () => ({ id: freshId('column', ids), width: TABLE_LIMITS.defaultColumnWidth })),
    rows: Array.from({ length: rowCount }, () => ({ id: freshId('row', ids), cells: Array.from({ length: columnCount }, () => newCell(ids)) })),
    headerRows: 0, headerColumns: 0,
  };
}

/** @param {Table} table @param {number} row @param {number} column */
export function assertPosition(table, row, column) {
  assertInteger(row, 0, table.rows.length - 1, '行位置');
  assertInteger(column, 0, table.columns.length - 1, '列位置');
}

/** Internal lookup after validation. @param {Table} table @param {number} row @param {number} column @returns {CellPosition} */
export function resolveCell(table, row, column) {
  const direct = table.rows[row].cells[column];
  if (direct) return { cell: direct, row, column };
  for (let r = row; r >= 0; r -= 1) {
    for (let c = column; c >= 0; c -= 1) {
      const cell = table.rows[r].cells[c];
      if (cell && r + cell.rowSpan > row && c + cell.colSpan > column) return { cell, row: r, column: c };
    }
  }
  throw new Error('没有找到单元格的合并锚点');
}

/** Resolve covered positions to their anchor; callers receive a detached cell. @param {Table} table @param {number} row @param {number} column @returns {CellPosition} */
export function getCellAt(table, row, column) {
  validateTable(table);
  assertPosition(table, row, column);
  const result = resolveCell(table, row, column);
  return { ...result, cell: cloneJsonData(result.cell) };
}
