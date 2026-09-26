import { TABLE_LIMITS, assertDimensions, validateTable } from './model.js';

/** @typedef {import('./model.js').Table} Table */

/** Matrix inputs are rectangular; TSV imports pad missing cells explicitly. @param {unknown} matrix @returns {string[][]} */
export function validateMatrix(matrix) {
  if (!Array.isArray(matrix) || !matrix.length || !Array.isArray(matrix[0])) throw new Error('粘贴内容必须是非空单元格矩阵');
  const width = matrix[0].length;
  assertDimensions(matrix.length, width);
  let characters = 0;
  for (const row of matrix) {
    if (!Array.isArray(row) || row.length !== width) throw new Error('粘贴矩阵每行必须具有相同列数');
    for (const value of row) {
      if (typeof value !== 'string' || value.length > TABLE_LIMITS.maxCellCharacters) throw new Error(`粘贴单元格必须是最多 ${TABLE_LIMITS.maxCellCharacters} 字符的字符串`);
      characters += value.length;
      if (characters > TABLE_LIMITS.maxTotalCharacters) throw new Error(`粘贴内容不能超过 ${TABLE_LIMITS.maxTotalCharacters} 字符`);
    }
  }
  return /** @type {string[][]} */ (matrix);
}

/**
 * Parse spreadsheet TSV with quoted tabs/newlines and doubled quotes.
 * No trim/filter: an ending newline denotes a final empty row; ragged text rows
 * are padded with empty cells. Unclosed/malformed quoted fields reject input.
 * @param {string} text @returns {string[][]}
 */
export function parseTsv(text) {
  if (typeof text !== 'string') throw new Error('TSV 输入必须是字符串');
  if (text.length > TABLE_LIMITS.maxTotalCharacters * 2 + TABLE_LIMITS.maxCells * 4) throw new Error('TSV 输入超过表格容量限制');
  /** @type {string[][]} */
  const matrix = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let quoted = false;
  let afterQuote = false;
  let fieldStarted = false;
  let characters = 0;
  let width = 0;
  const pushField = () => {
    if (field.length > TABLE_LIMITS.maxCellCharacters) throw new Error('TSV 单元格内容超过字符限制');
    characters += field.length;
    if (characters > TABLE_LIMITS.maxTotalCharacters) throw new Error('TSV 总内容超过字符限制');
    row.push(field);
    if (row.length > TABLE_LIMITS.maxColumns) throw new Error('TSV 列数超过表格限制');
    field = '';
    afterQuote = false;
    fieldStarted = false;
  };
  const pushRow = () => {
    pushField();
    width = Math.max(width, row.length);
    matrix.push(row);
    assertDimensions(matrix.length, width);
    row = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          afterQuote = true;
        }
      } else field += character;
    } else if (character === '\t') {
      pushField();
    } else if (character === '\n' || character === '\r') {
      pushRow();
      if (character === '\r' && text[index + 1] === '\n') index += 1;
    } else if (afterQuote) {
      throw new Error('TSV 引号字段结束后只能是制表符、换行或文本末尾');
    } else if (character === '"' && !fieldStarted) {
      quoted = true;
      fieldStarted = true;
    } else {
      field += character;
      fieldStarted = true;
    }
    if (field.length > TABLE_LIMITS.maxCellCharacters) throw new Error('TSV 单元格内容超过字符限制');
  }
  if (quoted) throw new Error('TSV 引号字段尚未闭合');
  pushRow();
  for (const current of matrix) while (current.length < width) current.push('');
  return validateMatrix(matrix);
}

/** TSV represents cell text only; merged covered positions export as empty. @param {Table} table @returns {string} */
export function toTsv(table) {
  validateTable(table);
  return table.rows.map((row) => row.cells.map((cell) => {
    const content = cell?.content ?? '';
    return /[\t\r\n"]/.test(content) ? `"${content.replaceAll('"', '""')}"` : content;
  }).join('\t')).join('\n');
}
