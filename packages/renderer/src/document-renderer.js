import { renderNoteMarkdown, escapeHtml } from './markdown/index.js';
import { renderTableInline } from './table-inline.js';
import { validateTable } from './table/index.js';
import { validateMediaBlock, formatMediaSize, MEDIA_KIND_LABELS } from './media/model.js';
import { validateDocument } from './document.js';

/** @param {string} url @returns {boolean} */
function isSafeRenderedMediaUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\s]/.test(trimmed)) return false;
  if (/^blob:/i.test(trimmed)) return true;
  try {
    return new URL(trimmed).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * @param {any} block
 * @param {{ resolveMediaUrl?: (block: any) => string | null | undefined }} [options]
 */
export function renderMedia(block, options = {}) {
  const valid = validateMediaBlock(block);
  const rawUrl = valid.source === 'url' ? valid.url : options.resolveMediaUrl?.(valid);
  const safeUrl = rawUrl && isSafeRenderedMediaUrl(rawUrl) ? rawUrl : null;
  const nameHtml = escapeHtml(valid.name);
  const captionHtml = valid.caption ? `<figcaption>${escapeHtml(valid.caption)}</figcaption>` : '';
  const sizeText = valid.size ? formatMediaSize(valid.size) : '';
  const kindLabel = MEDIA_KIND_LABELS[valid.kind] || '附件';

  if (!safeUrl) {
    const meta = [kindLabel, nameHtml, sizeText ? escapeHtml(sizeText) : ''].filter(Boolean).join(' · ');
    return `<figure class="dtr-media dtr-media-missing" data-media-kind="${escapeHtml(valid.kind)}"><div class="dtr-media-placeholder">${meta}</div>${captionHtml}</figure>`;
  }

  const srcAttr = escapeHtml(safeUrl);
  const altAttr = escapeHtml(valid.alt || valid.caption || valid.name);
  if (valid.kind === 'image') {
    const widthStyle = valid.widthPct && valid.widthPct < 100 ? ` style="width:${Math.round(valid.widthPct)}%;max-width:100%"` : '';
    return `<figure class="dtr-media dtr-media-image" data-align="${escapeHtml(valid.align || 'center')}"><img src="${srcAttr}" alt="${altAttr}" referrerpolicy="no-referrer"${widthStyle}/>${captionHtml}</figure>`;
  }
  if (valid.kind === 'video') {
    return `<figure class="dtr-media dtr-media-video"><video controls preload="metadata" src="${srcAttr}" aria-label="${altAttr}"></video>${captionHtml}</figure>`;
  }
  if (valid.kind === 'audio') {
    return `<figure class="dtr-media dtr-media-audio"><div class="dtr-media-meta">${nameHtml}${sizeText ? ` · ${escapeHtml(sizeText)}` : ''}</div><audio controls preload="metadata" src="${srcAttr}" aria-label="${altAttr}"></audio>${captionHtml}</figure>`;
  }
  return `<figure class="dtr-media dtr-media-file"><a href="${srcAttr}" target="_blank" rel="noopener noreferrer" download="${nameHtml}">${nameHtml}${sizeText ? ` (${escapeHtml(sizeText)})` : ''}</a>${captionHtml}</figure>`;
}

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

/**
 * @param {import('./document.js').RendererDocument} document
 * @param {{ resolveMediaUrl?: (block: any) => string | null | undefined }} [options]
 */
export function renderDocument(document, options = {}) {
  validateDocument(document);
  return document.blocks.map(block => {
    if (block.type === 'markdown') return renderNoteMarkdown(block.text);
    if (block.type === 'table') return renderTable(block);
    if (block.type === 'media') return renderMedia(block, options);
    return `<aside class="dtr-unknown">暂不支持 ${escapeHtml(block.type)} 区块，原数据已保留。</aside>`;
  }).join('\n');
}
