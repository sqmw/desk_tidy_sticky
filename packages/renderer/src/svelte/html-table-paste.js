import { escapeTableLiteral } from '../table-inline.js';

/** Only a real, single unmerged HTML table is handled here. No source attributes
 * or raw HTML are copied into Markdown. Non-table clipboard HTML returns null.
 * @param {string} html @returns {string[][] | null}
 */
export function parseHtmlTable(html) {
  if (!html || !/<table[\s>]/i.test(html)) return null;
  if (html.length > 2_000_000) throw new Error('粘贴的 HTML 表格过大，请分批粘贴。');
  const document = new DOMParser().parseFromString(html, 'text/html');
  const tables = document.querySelectorAll('table');
  if (!tables.length) return null;
  if (tables.length !== 1) throw new Error('一次只能粘贴一张表格，暂不支持嵌套表格。');
  const rows = [...tables[0].rows];
  if (!rows.length) throw new Error('这张 HTML 表格没有可粘贴的行。');
  if (rows.length > 500) throw new Error('表格最多支持 500 行，请分批粘贴。');
  const matrix = rows.map((row) => {
    const cells = [...row.cells];
    if (!cells.length || cells.length > 100) throw new Error('每行需要 1 到 100 个单元格。');
    return cells.map((cell) => {
      if (['rowspan', 'colspan'].some((name) => cell.hasAttribute(name) && cell.getAttribute(name)?.trim() !== '1')) {
        throw new Error('暂不支持粘贴含合并单元格的 HTML 表格。请先在来源中拆分，内容尚未写入。');
      }
      return inlineMarkdown(cell);
    });
  });
  const width = Math.max(...matrix.map((row) => row.length));
  return matrix.map((row) => [...row, ...Array(width - row.length).fill('')]);
}

const omitted = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'INPUT', 'TEXTAREA', 'BUTTON', 'SELECT', 'NOSCRIPT']);
const blocks = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

/** @param {Node} node @returns {string} */
export function inlineMarkdown(node) {
  if (node.nodeType === 3) return escapeTableLiteral(node.textContent ?? '');
  if (node.nodeType !== 1) return '';
  const element = /** @type {Element} */ (node);
  if (omitted.has(element.tagName)) return '';
  if (element.tagName === 'BR') return '\n';
  if (element.tagName === 'IMG') return escapeTableLiteral(element.getAttribute('alt') ?? '');
  let text = '';
  for (const child of element.childNodes) {
    if (child.nodeType === 1 && blocks.has(/** @type {Element} */ (child).tagName) && text && !text.endsWith('\n')) text += '\n';
    text += inlineMarkdown(child);
    if (child.nodeType === 1 && blocks.has(/** @type {Element} */ (child).tagName) && child.nextSibling && !text.endsWith('\n')) text += '\n';
  }
  if (element.tagName === 'B' || element.tagName === 'STRONG') return text ? `**${text}**` : '';
  if (element.tagName === 'I' || element.tagName === 'EM') return text ? `*${text}*` : '';
  if (element.tagName === 'U') return text ? `<u>${text}</u>` : '';
  if (element.tagName === 'DEL' || element.tagName === 'S' || element.tagName === 'STRIKE') return text ? `~~${text}~~` : '';
  if (element.tagName === 'CODE') return text && !text.includes('`') && !text.includes('\n') ? `\`${text}\`` : text;
  if (element.tagName === 'A') {
    const raw = element.getAttribute('href') ?? '';
    if (/^https?:\/\//i.test(raw) && !/[\u0000-\u0020\u007f]/.test(raw)) {
      try {
        const url = new URL(raw);
        if (url.protocol === 'https:' || url.protocol === 'http:') {
          const href = url.href.replaceAll('(', '%28').replaceAll(')', '%29');
          if (text.includes('\n')) return `${text} (${href})`;
          return `[${text}](${href})`;
        }
      } catch { /* Invalid or unsafe links become plain text. */ }
    }
  }
  return text;
}
