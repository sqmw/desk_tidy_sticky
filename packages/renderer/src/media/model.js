/**
 * Pure media block schema, allowlists, URL validation, and helper utilities.
 * Zero DOM, Svelte, or host-storage dependencies.
 */

export const MEDIA_BLOCK_VERSION = 1;

/** @typedef {'image' | 'video' | 'audio' | 'file'} MediaKind */
/** @typedef {'asset' | 'url'} MediaSourceType */
/** @typedef {'left' | 'center' | 'right'} MediaAlign */
/**
 * @typedef {object} MediaBlock
 * @property {string} id
 * @property {'media'} type
 * @property {1} version
 * @property {MediaKind} kind
 * @property {MediaSourceType} source
 * @property {string} [assetId]
 * @property {string} [url]
 * @property {string} name
 * @property {string} mimeType
 * @property {number} [size]
 * @property {string} [caption]
 * @property {string} [alt]
 * @property {number} [widthPct]
 * @property {MediaAlign} [align]
 * @property {number} [width]
 * @property {number} [height]
 * @property {number} [duration]
 */

export const MEDIA_KINDS = Object.freeze(/** @type {const} */ (['image', 'video', 'audio', 'file']));
export const MEDIA_ALIGNS = Object.freeze(/** @type {const} */ (['left', 'center', 'right']));
export const MEDIA_MIN_WIDTH_PCT = 25;
export const MEDIA_MAX_WIDTH_PCT = 100;
export const MEDIA_MAX_URL_LENGTH = 2048;
export const MEDIA_MAX_NAME_LENGTH = 255;
export const MEDIA_MAX_CAPTION_LENGTH = 1000;
export const MEDIA_MAX_ALT_LENGTH = 500;

/** @type {Readonly<Record<MediaKind, number>>} */
export const MEDIA_LIMITS = Object.freeze({
  image: 15 * 1024 * 1024,
  audio: 30 * 1024 * 1024,
  video: 100 * 1024 * 1024,
  file: 50 * 1024 * 1024,
});

/** @type {Readonly<Record<MediaKind, string>>} */
export const MEDIA_KIND_LABELS = Object.freeze({
  image: '图片',
  video: '视频',
  audio: '音频',
  file: '附件',
});

export const ALLOWED_IMAGE_MIMES = Object.freeze([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
]);

export const ALLOWED_VIDEO_MIMES = Object.freeze([
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
]);

export const ALLOWED_AUDIO_MIMES = Object.freeze([
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/flac',
  'audio/aac',
]);

const IMAGE_MIME_SET = new Set(ALLOWED_IMAGE_MIMES);
const VIDEO_MIME_SET = new Set(ALLOWED_VIDEO_MIMES);
const AUDIO_MIME_SET = new Set(ALLOWED_AUDIO_MIMES);
const KIND_SET = new Set(MEDIA_KINDS);
const ALIGN_SET = new Set(MEDIA_ALIGNS);

/** @type {Readonly<Record<MediaKind, string>>} */
export const MEDIA_ACCEPT_ATTRS = Object.freeze({
  image: ALLOWED_IMAGE_MIMES.join(','),
  video: ALLOWED_VIDEO_MIMES.join(','),
  audio: ALLOWED_AUDIO_MIMES.join(','),
  file: '*/*',
});

const EXT_TO_MIME = new Map([
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['webp', 'image/webp'],
  ['gif', 'image/gif'], ['avif', 'image/avif'], ['bmp', 'image/bmp'],
  ['mp4', 'video/mp4'], ['m4v', 'video/mp4'], ['webm', 'video/webm'], ['ogv', 'video/ogg'], ['mov', 'video/quicktime'],
  ['mp3', 'audio/mpeg'], ['m4a', 'audio/mp4'], ['ogg', 'audio/ogg'], ['oga', 'audio/ogg'],
  ['wav', 'audio/wav'], ['flac', 'audio/flac'], ['aac', 'audio/aac'],
  ['svg', 'image/svg+xml'], ['svgz', 'image/svg+xml'],
]);

const VALID_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const MIME_RE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

/** @param {string} name */
export function fileExtension(name) {
  const clean = String(name || '').split(/[?#]/)[0].trim();
  const dot = clean.lastIndexOf('.');
  if (dot <= 0 || dot === clean.length - 1) return '';
  return clean.slice(dot + 1).toLowerCase();
}

/** @param {string} rawName */
export function sanitizeMediaName(rawName, fallback = '未命名文件') {
  const base = String(rawName || '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/^.*[\\/]/, '')
    .trim();
  if (!base) return fallback;
  return base.slice(0, MEDIA_MAX_NAME_LENGTH);
}

/** @param {string} rawMime @param {string} [name] */
export function normalizeMediaMime(rawMime, name = '') {
  const clean = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (clean && MIME_RE.test(clean)) return clean;
  const ext = fileExtension(name);
  return EXT_TO_MIME.get(ext) || '';
}

/** @param {string} name @param {string} [mimeType] @returns {MediaKind} */
export function inferMediaKind(name, mimeType = '') {
  const mime = normalizeMediaMime(mimeType, name);
  if (IMAGE_MIME_SET.has(mime)) return 'image';
  if (VIDEO_MIME_SET.has(mime)) return 'video';
  if (AUDIO_MIME_SET.has(mime)) return 'audio';
  return 'file';
}

/** @param {string} raw @returns {boolean} */
export function isSafeMediaUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MEDIA_MAX_URL_LENGTH || CONTROL_CHAR_RE.test(trimmed) || /\s/.test(trimmed)) {
    return false;
  }
  let parsed;
  try { parsed = new URL(trimmed); } catch { return false; }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  return Boolean(parsed.hostname);
}

/** Normalize user-supplied external media URL; strictly requires https://.
 * @param {string} raw @returns {string | null}
 */
export function normalizeMediaUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!isSafeMediaUrl(trimmed)) return null;
  try { return new URL(trimmed).toString(); } catch { return null; }
}

/** Derive a display name from an https URL path. @param {string} url @param {MediaKind} kind */
export function nameFromMediaUrl(url, kind) {
  try {
    const parsed = new URL(url);
    const segment = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).at(-1) || '');
    const cleaned = sanitizeMediaName(segment, '');
    if (cleaned) return cleaned;
  } catch { /* fall through */ }
  return `网络${MEDIA_KIND_LABELS[kind] || '文件'}`;
}

/** @param {number | null | undefined} bytes @returns {string} */
export function formatMediaSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** @param {number | null | undefined} seconds @returns {string} */
export function formatMediaDuration(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** @param {string} kind @param {string} mimeType */
export function isAllowedInlineMime(kind, mimeType) {
  const mime = normalizeMediaMime(mimeType);
  if (kind === 'image') return IMAGE_MIME_SET.has(mime);
  if (kind === 'video') return VIDEO_MIME_SET.has(mime);
  if (kind === 'audio') return AUDIO_MIME_SET.has(mime);
  return true;
}

/** Strictly validate a `type: 'media'` block while preserving unknown extension fields.
 * @param {unknown} input @returns {MediaBlock}
 */
export function validateMediaBlock(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('媒体区块必须是一个对象。');
  const block = /** @type {any} */ (input);
  if (block.type !== 'media' || block.version !== MEDIA_BLOCK_VERSION) throw new Error('媒体区块类型或版本无效。');
  if (typeof block.id !== 'string' || !VALID_ID_RE.test(block.id)) throw new Error('媒体区块身份无效。');
  if (typeof block.kind !== 'string' || !KIND_SET.has(/** @type {MediaKind} */ (block.kind))) throw new Error('媒体类型不受支持。');
  const kind = /** @type {MediaKind} */ (block.kind);
  if (block.source !== 'asset' && block.source !== 'url') throw new Error('媒体来源无效。');
  if (typeof block.name !== 'string' || !block.name.trim() || block.name.length > MEDIA_MAX_NAME_LENGTH || CONTROL_CHAR_RE.test(block.name)) {
    throw new Error('媒体文件名称无效。');
  }
  if (typeof block.mimeType !== 'string' || block.mimeType.length > 128) throw new Error('媒体格式标识无效。');
  if (block.mimeType && !MIME_RE.test(block.mimeType)) throw new Error('媒体格式标识格式错误。');
  if (kind === 'image' && block.mimeType === 'image/svg+xml') {
    throw new Error('出于安全原因，不支持将 SVG 作为内联图片渲染。');
  }

  if (block.source === 'asset') {
    if ('url' in block && block.url !== undefined) throw new Error('本地媒体区块不能同时包含网络链接。');
    if (typeof block.assetId !== 'string' || !VALID_ID_RE.test(block.assetId)) throw new Error('本地媒体缺少有效资源身份。');
    if (!block.mimeType) throw new Error('本地媒体缺少格式标识。');
    if (kind === 'image' && !IMAGE_MIME_SET.has(block.mimeType)) throw new Error('图片格式不在支持列表中。');
    if (!Number.isSafeInteger(block.size) || block.size <= 0 || block.size > MEDIA_LIMITS[kind]) {
      throw new Error(`本地${MEDIA_KIND_LABELS[kind]}大小无效或超过上限。`);
    }
  } else {
    if ('assetId' in block && block.assetId !== undefined) throw new Error('网络媒体区块不能同时包含本地资源身份。');
    if (!isSafeMediaUrl(block.url)) throw new Error('外部媒体链接必须是以 https:// 开头的安全地址。');
    if (block.size !== undefined && (!Number.isSafeInteger(block.size) || block.size < 0)) {
      throw new Error('媒体大小字段无效。');
    }
  }

  if (block.caption !== undefined && (typeof block.caption !== 'string' || block.caption.length > MEDIA_MAX_CAPTION_LENGTH)) {
    throw new Error('媒体说明文字无效或超过长度上限。');
  }
  if (block.alt !== undefined && (typeof block.alt !== 'string' || block.alt.length > MEDIA_MAX_ALT_LENGTH)) {
    throw new Error('图片替代文字无效或超过长度上限。');
  }
  if (block.widthPct !== undefined && (typeof block.widthPct !== 'number' || !Number.isFinite(block.widthPct) || block.widthPct < MEDIA_MIN_WIDTH_PCT || block.widthPct > MEDIA_MAX_WIDTH_PCT)) {
    throw new Error('媒体显示宽度必须在 25% 到 100% 之间。');
  }
  if (block.align !== undefined && !ALIGN_SET.has(block.align)) {
    throw new Error('媒体对齐方式无效。');
  }
  if (block.width !== undefined && (!Number.isSafeInteger(block.width) || block.width < 1 || block.width > 16384)) {
    throw new Error('媒体原始宽度无效。');
  }
  if (block.height !== undefined && (!Number.isSafeInteger(block.height) || block.height < 1 || block.height > 16384)) {
    throw new Error('媒体原始高度无效。');
  }
  if (block.duration !== undefined && (typeof block.duration !== 'number' || !Number.isFinite(block.duration) || block.duration < 0 || block.duration > 604800)) {
    throw new Error('媒体时长无效。');
  }
  return /** @type {MediaBlock} */ (block);
}

/**
 * @param {object} params
 * @param {string} params.id
 * @param {MediaKind} params.kind
 * @param {string} params.assetId
 * @param {string} params.name
 * @param {string} params.mimeType
 * @param {number} params.size
 * @param {string} [params.caption]
 * @param {string} [params.alt]
 * @param {number} [params.widthPct]
 * @param {MediaAlign} [params.align]
 * @param {number} [params.width]
 * @param {number} [params.height]
 * @param {number} [params.duration]
 * @returns {MediaBlock}
 */
export function createAssetMediaBlock(params) {
  /** @type {MediaBlock} */
  const block = {
    id: params.id,
    type: 'media',
    version: MEDIA_BLOCK_VERSION,
    kind: params.kind,
    source: 'asset',
    assetId: params.assetId,
    name: sanitizeMediaName(params.name),
    mimeType: normalizeMediaMime(params.mimeType, params.name) || 'application/octet-stream',
    size: params.size,
    caption: params.caption ?? '',
    alt: params.alt ?? '',
    widthPct: params.widthPct ?? 100,
    align: params.align ?? 'center',
  };
  if (params.width) block.width = Math.round(params.width);
  if (params.height) block.height = Math.round(params.height);
  if (typeof params.duration === 'number' && Number.isFinite(params.duration) && params.duration >= 0) {
    block.duration = Math.round(params.duration * 100) / 100;
  }
  return validateMediaBlock(block);
}

/**
 * @param {object} params
 * @param {string} params.id
 * @param {MediaKind} params.kind
 * @param {string} params.url
 * @param {string} [params.name]
 * @param {string} [params.mimeType]
 * @param {string} [params.caption]
 * @param {string} [params.alt]
 * @param {number} [params.widthPct]
 * @param {MediaAlign} [params.align]
 * @returns {MediaBlock}
 */
export function createUrlMediaBlock(params) {
  const normalizedUrl = normalizeMediaUrl(params.url);
  if (!normalizedUrl) throw new Error('请输入以 https:// 开头的安全网络链接。');
  const name = sanitizeMediaName(params.name || '', nameFromMediaUrl(normalizedUrl, params.kind));
  const mimeType = params.mimeType ? normalizeMediaMime(params.mimeType, name) : '';
  /** @type {MediaBlock} */
  const block = {
    id: params.id,
    type: 'media',
    version: MEDIA_BLOCK_VERSION,
    kind: params.kind,
    source: 'url',
    url: normalizedUrl,
    name,
    mimeType: mimeType === 'image/svg+xml' && params.kind === 'image' ? '' : mimeType,
    caption: params.caption ?? '',
    alt: params.alt ?? '',
    widthPct: params.widthPct ?? 100,
    align: params.align ?? 'center',
  };
  return validateMediaBlock(block);
}

/** @param {{ blocks?: Array<any> } | null | undefined} document @returns {string[]} */
export function collectMediaAssetIds(document) {
  if (!document || !Array.isArray(document.blocks)) return [];
  const seen = new Set();
  const visited = new Set();
  /** @param {Array<any>} list */
  function walk(list) {
    if (!Array.isArray(list) || visited.has(list)) return;
    visited.add(list);
    for (const block of list) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'media' && block.source === 'asset' && typeof block.assetId === 'string') {
        seen.add(block.assetId);
      } else if (block.type === 'toggle' && Array.isArray(block.blocks)) {
        walk(block.blocks);
      }
    }
  }
  walk(document.blocks);
  return [...seen];
}

/** @param {{ blocks?: Array<any> } | null | undefined} document @returns {boolean} */
export function hasLocalMediaAssets(document) {
  return collectMediaAssetIds(document).length > 0;
}
