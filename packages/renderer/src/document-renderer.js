import { renderMarkdown, escapeHtml } from './markdown/index.js';
import { renderTableInline } from './table-inline.js';
import { validateTable } from './table/index.js';
import { validateMediaBlock, formatMediaSize, MEDIA_KIND_LABELS } from './media/model.js';
import { validateDocument, validateToggleBlock } from './document.js';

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
    return `<figure class="folio-media folio-media-missing" data-media-kind="${escapeHtml(valid.kind)}"><div class="folio-media-placeholder">${meta}</div>${captionHtml}</figure>`;
  }

  const srcAttr = escapeHtml(safeUrl);
  const altAttr = escapeHtml(valid.alt || valid.caption || valid.name);
  const alignAttr = ` data-align="${escapeHtml(valid.align || 'center')}"`;
  const widthStyle = valid.widthPct && valid.widthPct < 100 ? ` style="width:${Math.round(valid.widthPct)}%;max-width:100%"` : '';
  if (valid.kind === 'image') {
    return `<figure class="folio-media folio-media-image"${alignAttr}><img src="${srcAttr}" alt="${altAttr}" referrerpolicy="no-referrer"${widthStyle}/>${captionHtml}</figure>`;
  }
  if (valid.kind === 'video') {
    return `<figure class="folio-media folio-media-video"${alignAttr}><video controls preload="metadata" src="${srcAttr}" aria-label="${altAttr}"${widthStyle}></video>${captionHtml}</figure>`;
  }
  if (valid.kind === 'audio') {
    return `<figure class="folio-media folio-media-audio"${alignAttr}${widthStyle}><div class="folio-media-meta">${nameHtml}${sizeText ? ` · ${escapeHtml(sizeText)}` : ''}</div><audio controls preload="metadata" src="${srcAttr}" aria-label="${altAttr}"></audio>${captionHtml}</figure>`;
  }
  return `<figure class="folio-media folio-media-file"${alignAttr}${widthStyle}><a href="${srcAttr}" target="_blank" rel="noopener noreferrer" download="${nameHtml}">${nameHtml}${sizeText ? ` (${escapeHtml(sizeText)})` : ''}</a>${captionHtml}</figure>`;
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
  return `<table class="folio-table"><colgroup>${columns}</colgroup><tbody>${rows}</tbody></table>`;
}

/** @param {any} block @param {{ resolveMediaUrl?: (block: any) => string | null | undefined }} [options] @returns {string} */
function renderBlock(block, options = {}) {
  if (block.type === 'markdown') return renderMarkdown(block.text);
  if (block.type === 'table') return renderTable(block);
  if (block.type === 'media') return renderMedia(block, options);
  if (block.type === 'toggle') return renderToggleInternal(block, options);
  return `<aside class="folio-unknown">暂不支持 ${escapeHtml(block.type)} 区块，原数据已保留。</aside>`;
}

/** @param {any} block @param {{ resolveMediaUrl?: (block: any) => string | null | undefined }} [options] @returns {string} */
function renderToggleInternal(block, options = {}) {
  const openAttr = block.collapsed ? '' : ' open';
  const summaryHtml = escapeHtml(block.title || '未命名折叠块');
  const bodyHtml = block.blocks.map((/** @type {any} */ child) => renderBlock(child, options)).join('\n');
  return `<details class="folio-toggle"${openAttr}><summary class="folio-toggle-summary">${summaryHtml}</summary><div class="folio-toggle-body">${bodyHtml}</div></details>`;
}

/**
 * Render a standalone validated toggle block as semantic HTML `<details>`.
 * @param {any} block
 * @param {{ resolveMediaUrl?: (block: any) => string | null | undefined }} [options]
 */
export function renderToggle(block, options = {}) {
  const valid = validateToggleBlock(block);
  return renderToggleInternal(valid, options);
}

/**
 * @param {import('./document.js').RendererDocument} document
 * @param {{ resolveMediaUrl?: (block: any) => string | null | undefined }} [options]
 */
export function renderDocument(document, options = {}) {
  validateDocument(document);
  return document.blocks.map(block => renderBlock(block, options)).join('\n');
}
