/**
 * Shared 16x16 stroke SVG path maps and lightweight UI helpers for media blocks
 * and insertion menus. Keeps DocumentBlockMenu, MediaBlock, and dialogs aligned.
 */
import { fileExtension } from '../media/model.js';

import { TABLE_CLIPBOARD_MIME } from './table-clipboard.js';

export const MEDIA_ICONS = Object.freeze({
  image: Object.freeze([
    'M2.5 3.5h11v9h-11z',
    'M5.5 6.8a1 1 0 1 0 0-.01',
    'M3 11.2l3.1-3.1 2.3 2.2 1.9-1.9 2.7 2.8',
  ]),
  video: Object.freeze([
    'M2.2 4h8.2v8H2.2z',
    'M10.4 6.5l3.4-2v7l-3.4-2z',
  ]),
  audio: Object.freeze([
    'M6.2 11.5V4.2l6.2-1.4v7.3',
    'M4.8 11.5a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z',
    'M11 10.1a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z',
  ]),
  file: Object.freeze([
    'M4 2.2h5.2L12.5 5.5v8.3H4z',
    'M9.2 2.2v3.3h3.3',
    'M6 8.5h4.5',
    'M6 11h3',
  ]),
  upload: Object.freeze([
    'M8 10.5v-7',
    'M5.3 6.2L8 3.5l2.7 2.7',
    'M3 11.2v1.3a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1.3',
  ]),
  download: Object.freeze([
    'M8 2.8v7',
    'M5.3 7.2L8 9.9l2.7-2.7',
    'M3 11.5v1a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1',
  ]),
  expand: Object.freeze([
    'M9.5 2.8h3.7v3.7',
    'M6.5 13.2H2.8V9.5',
    'M13.2 2.8L9.2 6.8',
    'M2.8 13.2l4-4',
  ]),
  replace: Object.freeze([
    'M12.5 6.8A4.8 4.8 0 0 0 4.3 4.8L3 6.1',
    'M3 3.2v2.9h2.9',
    'M3.5 9.2a4.8 4.8 0 0 0 8.2 2L13 9.9',
    'M13 12.8V9.9h-2.9',
  ]),
  trash: Object.freeze([
    'M3 4.2h10',
    'M6 4.2V2.8h4v1.4',
    'M4.5 4.2l.7 9h5.6l.7-9',
  ]),
  play: Object.freeze(['M5.2 3.5l7.2 4.5-7.2 4.5z']),
  pause: Object.freeze(['M5.2 3.5h2v9h-2z', 'M9.2 3.5h2v9h-2z']),
  volume: Object.freeze([
    'M3 6.3h2.4l3-2.5v8.4l-3-2.5H3z',
    'M10.8 6a3 3 0 0 1 0 4',
    'M12.4 4.5a5.2 5.2 0 0 1 0 7',
  ]),
  muted: Object.freeze([
    'M3 6.3h2.4l3-2.5v8.4l-3-2.5H3z',
    'M10.6 6.2l3.2 3.6',
    'M13.8 6.2l-3.2 3.6',
  ]),
  alignLeft: Object.freeze(['M2.5 4h11', 'M2.5 8h7', 'M2.5 12h9']),
  alignCenter: Object.freeze(['M2.5 4h11', 'M4.5 8h7', 'M3.5 12h9']),
  alignRight: Object.freeze(['M2.5 4h11', 'M6.5 8h7', 'M4.5 12h9']),
  external: Object.freeze(['M9.2 3h3.8v3.8', 'M13 3L7.5 8.5', 'M11.5 9.2V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1h2.8']),
  close: Object.freeze(['M4 4l8 8', 'M12 4l-8 8']),
  alert: Object.freeze(['M8 2.5L14 13H2z', 'M8 6.5v3.2', 'M8 11.4h.01']),
});

/** @param {string} name @param {string} [mimeType] */
export function classifyFileBadge(name, mimeType = '') {
  const ext = fileExtension(name);
  const mime = (mimeType || '').toLowerCase();
  if (ext === 'pdf' || mime === 'application/pdf') return { label: 'PDF', category: 'pdf', desc: 'PDF 文档' };
  if (['zip', 'tar', 'gz', 'tgz', 'rar', '7z'].includes(ext) || /zip|compressed|tar/.test(mime)) {
    return { label: (ext || 'ZIP').toUpperCase().slice(0, 4), category: 'archive', desc: '压缩包' };
  }
  if (['doc', 'docx', 'rtf', 'odt'].includes(ext)) return { label: ext.toUpperCase().slice(0, 4), category: 'doc', desc: '文字文档' };
  if (['xls', 'xlsx', 'csv', 'ods'].includes(ext)) return { label: ext.toUpperCase().slice(0, 4), category: 'sheet', desc: '电子表格' };
  if (['ppt', 'pptx', 'key', 'odp'].includes(ext)) return { label: ext.toUpperCase().slice(0, 4), category: 'slide', desc: '演示文稿' };
  if (['md', 'markdown', 'txt', 'json', 'yaml', 'yml', 'js', 'ts', 'rs', 'py'].includes(ext) || mime.startsWith('text/')) {
    return { label: (ext || 'TXT').toUpperCase().slice(0, 4), category: 'code', desc: '文本/代码' };
  }
  if (ext === 'svg' || ext === 'svgz' || mime === 'image/svg+xml') {
    return { label: 'SVG', category: 'archive', desc: '矢量文件（仅下载）' };
  }
  return { label: (ext || 'FILE').toUpperCase().slice(0, 4), category: 'generic', desc: '附件文件' };
}

/** Generate a readable timestamped filename for pasted clipboard screenshots.
 * @param {File} file
 */
export function normalizePastedFile(file) {
  const raw = (file.name || '').trim();
  const isGeneric = !raw || /^image\.(png|jpe?g|webp|gif)$/i.test(raw);
  if (!isGeneric) return file;
  const now = new Date();
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const ext = (file.type?.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') || 'png';
  try {
    return new File([file], `截屏-${stamp}.${ext}`, { type: file.type || 'image/png', lastModified: Date.now() });
  } catch {
    return file;
  }
}

/**
 * Guard spreadsheet pastes (Excel/Numbers/Google Sheets) that include BOTH an
 * image snapshot AND an HTML <table> on the clipboard.
 * @param {DataTransfer | null | undefined} clipboardData
 * @returns {boolean}
 */
export function isClipboardMediaOnlyPaste(clipboardData) {
  if (!clipboardData) return false;
  const files = clipboardData.files;
  if (!files || files.length === 0) return false;
  const html = clipboardData.getData('text/html') || '';
  if (clipboardData.types?.includes(TABLE_CLIPBOARD_MIME)) return false;
  if (/<table\b/i.test(html)) return false;
  const text = (clipboardData.getData('text/plain') || '').trim();
  if (text && !html) return false;
  if (text && html) {
    // Allow browser "Copy Image" (short/empty plain text + <img> HTML), reject rich prose/table copy.
    if (!/<img\b/i.test(html) || text.length > 160) return false;
  }
  return true;
}
