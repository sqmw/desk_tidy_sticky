/**
 * Upload validation gate: enforces per-type byte limits, MIME allowlists, and
 * header-byte sniffing to reject disguised SVG/HTML/script files uploaded as images.
 */
import {
  MEDIA_LIMITS,
  MEDIA_KIND_LABELS,
  fileExtension,
  formatMediaSize,
  inferMediaKind,
  isAllowedInlineMime,
  normalizeMediaMime,
  sanitizeMediaName,
} from './model.js';

const ACTIVE_IMAGE_SNIFF_RE = /(?:<svg\b|<!doctype\s+html|<html\b|<script\b|<\?xml[\s\S]{0,120}<svg\b)/i;

/**
 * Validate a browser File / Blob before storing it in MediaStore.
 * @param {Blob & { name?: string }} file
 * @param {import('./model.js').MediaKind | 'any'} [preferredKind]
 * @returns {Promise<{ ok: true, kind: import('./model.js').MediaKind, name: string, mimeType: string, size: number } | { ok: false, code: string, message: string }>}
 */
export async function validateMediaUpload(file, preferredKind = 'any') {
  if (!file || typeof file.size !== 'number' || typeof file.slice !== 'function') {
    return { ok: false, code: 'INVALID_FILE', message: '无法读取所选文件。' };
  }
  const name = sanitizeMediaName(file.name || '', '未命名文件');
  const ext = fileExtension(name);
  const rawMime = normalizeMediaMime(file.type || '', name);

  if (file.size <= 0) {
    return { ok: false, code: 'EMPTY_FILE', message: `「${name}」是空文件，无法插入。` };
  }

  // Classify automatically so mis-dropped files still route to the right card type.
  /** @type {import('./model.js').MediaKind} */
  let kind = inferMediaKind(name, rawMime);
  if (rawMime === 'image/svg+xml' || ext === 'svg' || ext === 'svgz') {
    if (preferredKind === 'image') {
      return {
        ok: false,
        code: 'SVG_NOT_ALLOWED',
        message: `出于安全原因，不支持将 SVG 图片「${name}」作为内联图片。请转换为 PNG / WebP，或通过「附件」仅作下载保存。`,
      };
    }
    kind = 'file';
  }

  // Sniff first 512 bytes of images to block renamed evil.svg -> evil.png.
  if (kind === 'image') {
    if (!isAllowedInlineMime('image', rawMime)) {
      return {
        ok: false,
        code: 'UNSUPPORTED_IMAGE',
        message: `不支持图片格式「${name}」，请选择 PNG、JPEG、WebP、GIF、AVIF 或 BMP。`,
      };
    }
    try {
      const head = await file.slice(0, 512).text();
      if (ACTIVE_IMAGE_SNIFF_RE.test(head)) {
        return {
          ok: false,
          code: 'ACTIVE_CONTENT_IMAGE',
          message: `「${name}」内容包含 SVG 或脚本标记，已被安全拦截。`,
        };
      }
    } catch {
      return { ok: false, code: 'READ_ERROR', message: `无法检查文件「${name}」的内容。` };
    }
  }

  const limit = MEDIA_LIMITS[kind];
  if (file.size > limit) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: `「${name}」（${formatMediaSize(file.size)}）超过单个${MEDIA_KIND_LABELS[kind]} ${formatMediaSize(limit)} 上限，请压缩后再添加或改用 https:// 网络链接。`,
    };
  }

  const mimeType = rawMime || 'application/octet-stream';
  return { ok: true, kind, name, mimeType, size: file.size };
}
