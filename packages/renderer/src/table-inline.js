import { renderInline, escapeHtml } from './markdown/index.js';

/** Encode clipboard text as literal content instead of interpreting its Markdown.
 * @param {string} text
 */
export function escapeTableLiteral(text) {
  return text.replace(/[\\`*_\[\]!<>~]/g, '\\$&');
}

/** Table-only literal escapes; the legacy document renderer keeps its behavior.
 * @param {string} content
 */
export function renderTableInline(content) {
  let prefix = '\uE000FOLIOLITERAL';
  while (content.includes(prefix)) prefix += 'X';
  /** @type {string[]} */
  const literals = [];
  const masked = content.replace(/\\([\\`*_\[\]!<>~])/g, (_, symbol) => {
    const index = literals.push(symbol) - 1;
    return `${prefix}${index}\uE001`;
  });
  let html = renderInline(masked);
  literals.forEach((symbol, index) => { html = html.replaceAll(`${prefix}${index}\uE001`, escapeHtml(symbol)); });
  return html;
}
