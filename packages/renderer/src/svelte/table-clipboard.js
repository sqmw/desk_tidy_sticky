import { createTable, validateTable, TABLE_LIMITS, parseTsv } from '../table/index.js';
import { renderTable } from '../document-renderer.js';
import { renderTableInline, escapeTableLiteral } from '../table-inline.js';
import { escapeHtml } from '../markdown/index.js';
import { cloneJsonData } from '../json-data.js';
import { inlineMarkdown } from './html-table-paste.js';

export const TABLE_CLIPBOARD_MIME = 'application/x-folio-table+json';
// Read-only backward compatibility for clipboard snapshots copied before the Folio rename.
const LEGACY_TABLE_CLIPBOARD_MIMES = Object.freeze(['application/x-desk-tidy-table+json']);
const TABLE_HTML_ATTR = 'data-folio-table';
const LEGACY_TABLE_HTML_ATTR = 'data-desk-tidy-table';
const MAX_CLIPBOARD_CHARACTERS = 8 * 1024 * 1024;
/** @typedef {import('../table/index.js').Table} Table */
/** @typedef {{ text: string, html: string, internal: string }} TableClipboard */

/** @param {DataTransfer | null | undefined} clipboardData @returns {boolean} */
export function hasTableClipboardData(clipboardData) {
  const types = clipboardData?.types;
  if (!types) return false;
  return types.includes(TABLE_CLIPBOARD_MIME) || LEGACY_TABLE_CLIPBOARD_MIMES.some(mime => types.includes(mime));
}

/** @param {DataTransfer | null | undefined} clipboardData @returns {string} */
export function getInternalTableClipboardData(clipboardData) {
  if (!clipboardData) return '';
  const direct = clipboardData.getData(TABLE_CLIPBOARD_MIME);
  if (direct) return direct;
  for (const mime of LEGACY_TABLE_CLIPBOARD_MIMES) {
    const legacy = clipboardData.getData(mime);
    if (legacy) return legacy;
  }
  return '';
}

/** @param {string} value */
function checkedSource(value) {
  if (value.length > MAX_CLIPBOARD_CHARACTERS) throw new Error('剪贴板内容过大，请分批操作。');
  return value;
}

/** @param {Node} node @returns {string} */
function plainNode(node) {
  if (node.nodeType === 3) return node.textContent ?? '';
  if (node.nodeType === 1 && /** @type {Element} */ (node).tagName === 'BR') return '\n';
  if (node.nodeType === 1 && /** @type {Element} */ (node).tagName === 'IMG') return /** @type {Element} */ (node).getAttribute('alt') ?? '';
  return [...node.childNodes].map(plainNode).join('');
}

/** Copy visible text for other apps and a validated structured snapshot for us.
 * @param {Table} table @returns {TableClipboard}
 */
export function tableClipboard(table) {
  const internal = checkedSource(JSON.stringify(cloneJsonData(validateTable(table))));
  const rows = table.rows.map(row => row.cells.map(cell => {
    const template = document.createElement('template');
    template.innerHTML = cell ? renderTableInline(cell.content) : '';
    const text = plainNode(template.content);
    return /[\t\n\r"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }).join('\t')).join('\n');
  const html = renderTable(table).replace('<table ', `<table ${TABLE_HTML_ATTR}="${escapeHtml(internal)}" `);
  return { internal, text: rows, html: checkedSource(html) };
}

/** @param {string[][]} matrix @returns {Table} */
function matrixTable(matrix) {
  if (!matrix.length) throw new Error('剪贴板没有可粘贴的单元格。');
  const columns = Math.max(...matrix.map(row => row.length));
  const table = createTable(matrix.length, columns);
  matrix.forEach((row, r) => row.forEach((text, c) => { const cell = table.rows[r].cells[c]; if (cell) cell.content = escapeTableLiteral(text); }));
  return validateTable(table);
}

/** @param {string} encoded @returns {Table} */
function decodeInternal(encoded) {
  try { return cloneJsonData(validateTable(JSON.parse(checkedSource(encoded)))); }
  catch (error) { throw new Error(`表格剪贴板无效，原内容保持不变。${error instanceof Error ? error.message : ''}`); }
}

/** External HTML supports bounded, non-overlapping merged cells.
 * @param {string} html @returns {Table | null}
 */
export function htmlClipboardTable(html) {
  if (!html || !/<table[\s>]/i.test(html)) return null;
  const parsed = new DOMParser().parseFromString(checkedSource(html), 'text/html');
  const tables = parsed.querySelectorAll('table');
  if (tables.length !== 1) throw new Error('一次只能粘贴一张表格，不能包含嵌套表格。');
  const source = tables[0];
  const internal = source.getAttribute(TABLE_HTML_ATTR) ?? source.getAttribute(LEGACY_TABLE_HTML_ATTR);
  if (internal) return decodeInternal(internal);
  const rows = [...source.rows];
  if (!rows.length || rows.length > TABLE_LIMITS.maxRows) throw new Error('HTML 表格行数超出范围。');
  /** @type {Array<Array<boolean>>} */
  const occupied = rows.map(() => []);
  /** @type {Array<{row:number,column:number,rowSpan:number,colSpan:number,content:string}>} */
  const anchors = [];
  let width = 0;
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of [...row.cells]) {
      while (occupied[r][c]) c++;
      const spans = ['rowspan', 'colspan'].map(name => {
        const raw = cell.getAttribute(name) ?? '1';
        if (!/^\d+$/.test(raw.trim())) throw new Error('HTML 合并跨度不是有效整数。');
        return Number(raw);
      });
      const [rowSpan, colSpan] = spans;
      if (rowSpan < 1 || colSpan < 1 || r + rowSpan > rows.length || c + colSpan > TABLE_LIMITS.maxColumns) throw new Error('HTML 合并单元格超出表格范围。');
      for (let rr = r; rr < r + rowSpan; rr++) for (let cc = c; cc < c + colSpan; cc++) {
        if (occupied[rr][cc]) throw new Error('HTML 表格包含重叠的合并单元格。');
        occupied[rr][cc] = true;
      }
      anchors.push({ row: r, column: c, rowSpan, colSpan, content: inlineMarkdown(cell) });
      width = Math.max(width, c + colSpan); c += colSpan;
    }
  });
  const table = createTable(rows.length, width);
  for (const anchor of anchors) {
    const cell = table.rows[anchor.row].cells[anchor.column];
    if (!cell) throw new Error('HTML 单元格位置无效。');
    Object.assign(cell, { content: anchor.content, rowSpan: anchor.rowSpan, colSpan: anchor.colSpan });
    for (let r = anchor.row; r < anchor.row + anchor.rowSpan; r++) for (let c = anchor.column; c < anchor.column + anchor.colSpan; c++) {
      if (r !== anchor.row || c !== anchor.column) table.rows[r].cells[c] = null;
    }
  }
  [...source.querySelectorAll('col')].slice(0, width).forEach((column, index) => {
    const value = Number.parseFloat(column.style.width || column.getAttribute('width') || '');
    if (Number.isFinite(value)) table.columns[index].width = Math.min(TABLE_LIMITS.maxColumnWidth, Math.max(TABLE_LIMITS.minColumnWidth, value));
  });
  table.headerRows = rows[0].cells.length && [...rows[0].cells].every(cell => cell.tagName === 'TH') ? 1 : 0;
  return validateTable(table);
}

/** @param {{internal?:string,html?:string,text?:string}} data @returns {Table | null} */
export function readTableClipboard({ internal = '', html = '', text = '' }) {
  if (internal) return decodeInternal(internal);
  const fromHtml = htmlClipboardTable(html);
  if (fromHtml) return fromHtml;
  if (!text) return null;
  return matrixTable(parseTsv(checkedSource(text)));
}

/** @param {ClipboardEvent} event @param {TableClipboard} data */
export function setCopyEvent(event, data) {
  if (!event.clipboardData) throw new Error('浏览器没有提供剪贴板，请使用复制按钮。');
  event.clipboardData.setData('text/plain', data.text);
  event.clipboardData.setData('text/html', data.html);
  event.clipboardData.setData(TABLE_CLIPBOARD_MIME, data.internal);
  event.preventDefault();
}

/** @param {TableClipboard} data @returns {Promise<boolean>} True includes structure. */
export async function writeTableClipboard(data) {
  if (globalThis.ClipboardItem && navigator.clipboard?.write) {
    await navigator.clipboard.write([new ClipboardItem({
      'text/plain': new Blob([data.text], { type: 'text/plain' }),
      'text/html': new Blob([data.html], { type: 'text/html' }),
    })]);
    return true;
  }
  if (!navigator.clipboard?.writeText) throw new Error('浏览器不允许直接复制，请使用 Ctrl/⌘ + C。');
  await navigator.clipboard.writeText(data.text);
  return false;
}

/** @returns {Promise<Table | null>} */
export async function readSystemTableClipboard() {
  if (navigator.clipboard?.read) {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const html = item.types.includes('text/html') ? await (await item.getType('text/html')).text() : '';
      const text = item.types.includes('text/plain') ? await (await item.getType('text/plain')).text() : '';
      const result = readTableClipboard({ html, text });
      if (result) return result;
    }
    return null;
  }
  if (!navigator.clipboard?.readText) throw new Error('浏览器不允许直接读取，请使用 Ctrl/⌘ + V。');
  return readTableClipboard({ text: await navigator.clipboard.readText() });
}
