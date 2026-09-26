import { renderNoteMarkdown, escapeHtml } from './markdown/index.js';
import { renderTableInline } from './table-inline.js';
import { validateTable } from './table/index.js';
import { validateDocument } from './document.js';

/** @param {any} table */
export function renderTable(table) {
  validateTable(table);
  const columns = table.columns.map((/** @type {{width:number}} */ column) => `<col style="width:${column.width}px"/>`).join('');
  const rows = table.rows.map((/** @type {any} */ row, /** @type {number} */ r) => `<tr>${row.cells.map((/** @type {any} */ cell, /** @type {number} */ c) => {
    if (!cell) return '';
    const tag = r < table.headerRows || c < table.headerColumns ? 'th' : 'td';
    const body = cell.content.split('\n').map((/** @type {string} */ line) => renderTableInline(line)).join('<br/>');
    return `<${tag} rowspan="${cell.rowSpan}" colspan="${cell.colSpan}" style="white-space:pre-wrap">${body || '<br/>'}</${tag}>`;
  }).join('')}</tr>`).join('');
  return `<table class="dtr-table"><colgroup>${columns}</colgroup><tbody>${rows}</tbody></table>`;
}

/** @param {import('./document.js').RendererDocument} document */
export function renderDocument(document) {
  validateDocument(document);
  return document.blocks.map(block => {
    if (block.type === 'markdown') return renderNoteMarkdown(block.text);
    if (block.type === 'table') return renderTable(block);
    return `<aside class="dtr-unknown">暂不支持 ${escapeHtml(block.type)} 区块，原数据已保留。</aside>`;
  }).join('\n');
}
