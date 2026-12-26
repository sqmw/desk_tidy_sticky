import { parseTaskLine } from "./task-list.js";
import { isSafeInlineColor } from "./inline-style.js";

/**
 * @param {string} text
 */
export function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * @param {string} value
 */
function isSafeFontSize(value) {
  return /^(?:\d+(?:\.\d+)?)(px|rem|em|%)$/.test(value.trim());
}

/**
 * @param {string} value
 */
function isSafeLineHeight(value) {
  const v = value.trim();
  return /^(normal|\d+(?:\.\d+)?|\d+(?:\.\d+)?(px|rem|em|%))$/.test(v);
}

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpe?g|gif|webp|avif|bmp|ico|x-icon);base64,[a-zA-Z0-9+/=\s]+$/i;

/**
 * Validate a URL for safe rendering.
 * By default only `https://` and `http://` are accepted; `file://`/`asset://`
 * require explicit `allowLocalSchemes: true`, and `data:image/svg+xml` is always blocked.
 * @param {string} raw
 * @param {{ allowRelative?: boolean; allowDataImage?: boolean; allowLocalSchemes?: boolean; urlPolicy?: (url: string) => boolean }} [options]
 */
export function isSafeUrl(raw, options = {}) {
  const value = String(raw ?? "").trim();
  if (!value) return false;
  const lower = value.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) return false;
  if (options.urlPolicy) return Boolean(options.urlPolicy(value));
  if (options.allowDataImage && SAFE_DATA_IMAGE_RE.test(value)) {
    return true;
  }
  if (/^https?:\/\/[^\s]+$/i.test(value)) return true;
  if (options.allowLocalSchemes && /^file:\/\/[^\s]+$/i.test(value)) return true;
  if (options.allowLocalSchemes && /^asset:\/\/[^\s]+$/i.test(value)) return true;
  if (options.allowRelative && /^(?:\/|\.\/|\.\.\/|[a-zA-Z0-9._-]+\/)[^\s]*$/.test(value)) return true;
  return false;
}

/**
 * @param {string} raw
 */
function parseImageSizeValue(raw) {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (/^\d+(?:\.\d+)?%$/.test(value)) {
    const n = Number.parseFloat(value);
    if (n > 0 && n <= 100) return `${n}%`;
    return null;
  }
  if (/^\d+(?:\.\d+)?(px)?$/.test(value)) {
    const n = Number.parseFloat(value);
    if (n > 0 && n <= 4096) return `${n}px`;
    return null;
  }
  return null;
}

/**
 * @param {string | undefined} raw
 */
function parseImageMeta(raw) {
  if (!raw) return { width: null, height: null };
  let width = null;
  let height = null;
  const pairs = String(raw)
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim().toLowerCase();
    const value = parseImageSizeValue(pair.slice(idx + 1));
    if (!value) continue;
    if (key === "w" || key === "width") width = value;
    if (key === "h" || key === "height") height = value;
  }
  return { width, height };
}

/**
 * @param {{ alt: string; src: string; title?: string; meta?: string }} options
 */
export function buildImageTag(options) {
  const safeAlt = escapeHtml(options.alt ?? "");
  const safeSrc = escapeHtml(options.src ?? "");
  const titleAttr = options.title ? ` title="${escapeHtml(options.title)}"` : "";
  const meta = parseImageMeta(options.meta);
  let styleAttr = "";
  if (meta.width || meta.height) {
    const styles = [];
    if (meta.width) styles.push(`width: ${meta.width}`);
    if (meta.height) styles.push(`height: ${meta.height}`);
    styleAttr = ` style="${escapeHtml(styles.join("; "))}"`;
  }
  return `<img src="${safeSrc}" alt="${safeAlt}" loading="eager" decoding="async"${titleAttr}${styleAttr} />`;
}

/**
 * @param {string} raw
 */
function sanitizeSpanAttributes(raw) {
  const attrs = String(raw ?? "");
  const classMatch = /\bclass\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
  const styleMatch = /\bstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
  let classAttr = "";
  let styleAttr = "";

  if (classMatch) {
    const classRaw = (classMatch[2] ?? classMatch[3] ?? "")
      .split(/\s+/)
      .filter((c) => /^[a-zA-Z0-9_-]{1,32}$/.test(c))
      .join(" ")
      .trim();
    if (classRaw) {
      classAttr = ` class="${escapeHtml(classRaw)}"`;
    }
  }

  if (styleMatch) {
    const styleRaw = styleMatch[2] ?? styleMatch[3] ?? "";
    /** @type {string[]} */
    const safePairs = [];
    for (const part of styleRaw.split(";")) {
      const idx = part.indexOf(":");
      if (idx < 0) continue;
      let prop = part.slice(0, idx).trim().toLowerCase();
      const value = part.slice(idx + 1).trim();
      if (!value) continue;
      // tolerate common typos and common alias for better UX
      if (prop === "backgroud") prop = "background";
      if (prop === "background") prop = "background-color";
      if ((prop === "color" || prop === "background-color") && isSafeInlineColor(value)) {
        safePairs.push(`${prop}: ${value}`);
        continue;
      }
      if (prop === "font-weight" && /^(normal|bold|[1-9]00)$/.test(value)) {
        safePairs.push(`${prop}: ${value}`);
        continue;
      }
      if (prop === "font-style" && /^(normal|italic|oblique)$/.test(value)) {
        safePairs.push(`${prop}: ${value}`);
        continue;
      }
      if (prop === "text-decoration" && /^(none|underline|line-through|overline)$/.test(value)) {
        safePairs.push(`${prop}: ${value}`);
        continue;
      }
      if (prop === "font-size" && isSafeFontSize(value)) {
        safePairs.push(`${prop}: ${value}`);
        continue;
      }
      if (prop === "line-height" && isSafeLineHeight(value)) {
        safePairs.push(`${prop}: ${value}`);
      }
    }
    if (safePairs.length > 0) {
      styleAttr = ` style="${escapeHtml(safePairs.join("; "))}"`;
    }
  }

  return `${classAttr}${styleAttr}`;
}

/**
 * @param {string} inline
 * @param {boolean} allowSafeUnderline
 * @param {{ allowLocalSchemes?: boolean }} [urlOptions]
 */
function extractSafeSpanTokens(inline, allowSafeUnderline, urlOptions = {}) {
  /** @type {Map<string, string>} */
  const tokenMap = new Map();
  let idx = 0;
  const masked = String(inline ?? "").replace(
    /<span\b([^>]*)>([\s\S]*?)<\/span>/gi,
    (_all, rawAttrs, rawContent) => {
      const attrs = sanitizeSpanAttributes(rawAttrs);
      const content = renderInlineCore(rawContent, false, allowSafeUnderline, urlOptions);
      const token = `@@SPAN_TOKEN_${idx}@@`;
      idx += 1;
      tokenMap.set(token, `<span${attrs}>${content}</span>`);
      return token;
    },
  );
  return { masked, tokenMap };
}

/**
 * Strictly extract attribute-less `<u>...</u>` tags only; tags with any attributes
 * (e.g. `<u onclick=...>`) are intentionally ignored and remain HTML-escaped.
 * @param {string} inline
 * @param {{ allowLocalSchemes?: boolean }} [urlOptions]
 */
function extractSafeUnderlineTokens(inline, urlOptions = {}) {
  /** @type {Map<string, string>} */
  const tokenMap = new Map();
  let idx = 0;
  const masked = String(inline ?? "").replace(
    /<u>([\s\S]*?)<\/u>/gi,
    (_all, rawContent) => {
      const content = renderInlineCore(rawContent, false, false, urlOptions);
      const token = `@@U_TOKEN_${idx}@@`;
      idx += 1;
      tokenMap.set(token, `<u>${content}</u>`);
      return token;
    },
  );
  return { masked, tokenMap };
}

/**
 * @param {string} inline
 * @param {boolean} allowSafeSpan
 * @param {boolean} [allowSafeUnderline]
 * @param {{ allowLocalSchemes?: boolean }} [urlOptions]
 */
function renderInlineCore(inline, allowSafeSpan, allowSafeUnderline = true, urlOptions = {}) {
  let out = String(inline ?? "");
  /** @type {Map<string, string>} */
  let tokenMap = new Map();
  /** @type {Map<string, string>} */
  let underlineTokens = new Map();
  if (allowSafeSpan) {
    const extracted = extractSafeSpanTokens(out, allowSafeUnderline, urlOptions);
    out = extracted.masked;
    tokenMap = extracted.tokenMap;
  }
  if (allowSafeUnderline) {
    const extractedU = extractSafeUnderlineTokens(out, urlOptions);
    out = extractedU.masked;
    underlineTokens = extractedU.tokenMap;
  }
  out = escapeHtml(out);
  // Decode only the entities emitted by escapeHtml, then encode attributes once.
  /** @param {string | undefined} value */
  const originalText = (value) => String(value ?? "").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&");
  /** @type {Map<string, string>} */
  const imageTokens = new Map();
  out = out.replace(
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([\s\S]*?)&quot;)?\)(?:\{([^}]*)\})?/g,
    (_all, alt, src, title, meta) => {
      const originalSrc = originalText(src);
      if (!isSafeUrl(originalSrc, { allowRelative: true, allowDataImage: true, allowLocalSchemes: !!urlOptions.allowLocalSchemes })) return _all;
      const token = `@@IMAGE_TOKEN_${imageTokens.size}@@`;
      imageTokens.set(token, buildImageTag({ alt: originalText(alt), src: originalSrc, title: originalText(title), meta: originalText(meta) }));
      return token;
    },
  );
  /** @type {Map<string, string>} */
  const codeTokens = new Map();
  out = out.replace(/`([^`]+)`/g, (_all, codeBody) => {
    const token = `@@CODE_TOKEN_${codeTokens.size}@@`;
    codeTokens.set(token, `<code>${codeBody}</code>`);
    return token;
  });
  out = out.replace(/~~((?:[^~]|~(?!~))+)~~/g, "<del>$1</del>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  out = out.replace(/(?<!["'(>])(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noreferrer">$1</a>');
  for (const [token, html] of codeTokens.entries()) {
    out = out.replaceAll(token, html);
  }
  for (const [token, html] of underlineTokens.entries()) {
    out = out.replaceAll(token, html);
  }
  for (const [token, html] of tokenMap.entries()) {
    out = out.replaceAll(token, html);
  }
  for (const [token, html] of imageTokens.entries()) {
    out = out.replaceAll(token, html);
  }
  return out;
}

/**
 * @param {string} inline
 * @param {{ allowLocalSchemes?: boolean }} [options]
 */
export function renderInline(inline, options = {}) {
  return renderInlineCore(inline, true, true, options);
}

/**
 * @param {string[]} lines
 * @param {number} i
 * @param {{ allowLocalSchemes?: boolean }} [options]
 */
export function tryRenderTable(lines, i, options = {}) {
  const header = lines[i] ?? "";
  const splitter = lines[i + 1] ?? "";
  if (!header.includes("|")) return null;
  if (!/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(splitter)) return null;

  /** @param {string} line */
  const sliceRow = (line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((/** @type {string} */ x) => x.trim());

  const headerCells = sliceRow(header);
  if (headerCells.length === 0) return null;

  /** @type {string[]} */
  const bodyRows = [];
  let cursor = i + 2;
  while (cursor < lines.length && lines[cursor].includes("|") && lines[cursor].trim()) {
    bodyRows.push(lines[cursor]);
    cursor += 1;
  }

  const thead = `<thead><tr>${headerCells.map((/** @type {string} */ c) => `<th>${renderInline(c, options)}</th>`).join("")}</tr></thead>`;
  const tbody = `<tbody>${bodyRows
    .map((row) => {
      const cols = sliceRow(row);
      return `<tr>${headerCells
        .map((/** @type {string} */ _, /** @type {number} */ idx) => `<td>${renderInline(cols[idx] ?? "", options)}</td>`)
        .join("")}</tr>`;
    })
    .join("")}</tbody>`;

  return {
    html: `<table>${thead}${tbody}</table>`,
    nextIndex: cursor,
  };
}

/**
 * @param {string[]} lines
 * @param {number} i
 * @param {{ interactiveTasks: boolean; lineOffset?: number; allowLocalSchemes?: boolean }} options
 */
export function tryRenderTaskList(lines, i, options) {
  if (!parseTaskLine(lines[i] ?? "")) return null;
  const lineOffset = Number(options.lineOffset) || 0;
  /** @type {string[]} */
  const items = [];
  let cursor = i;
  while (cursor < lines.length && parseTaskLine(lines[cursor])) {
    const parsed = parseTaskLine(lines[cursor]);
    if (!parsed) break;
    const checked = parsed.checked;
    const content = renderInline(parsed.content, options);
    const checkedAttr = checked ? " checked" : "";
    const disabledAttr = options.interactiveTasks ? "" : " disabled";
    const taskClass = checked ? "task-item is-done" : "task-item";
    const sourceLine = cursor + lineOffset;
    items.push(
      `<li class="${taskClass}" data-task-line="${sourceLine}"><label class="task-row"><input type="checkbox" data-task-action="toggle" data-task-line="${sourceLine}"${checkedAttr}${disabledAttr}/> <span class="task-text">${content || "&nbsp;"}</span></label></li>`,
    );
    cursor += 1;
  }
  if (!options.interactiveTasks) {
    return {
      html: `<ul class="task-list">${items.join("")}</ul>`,
      nextIndex: cursor,
    };
  }
  const appendControl = `<button type="button" class="task-add" data-task-action="append" data-task-line="${cursor - 1 + lineOffset}" aria-label="Add todo">+</button>`;
  return {
    html: `<div class="task-block"><ul class="task-list">${items.join("")}</ul>${appendControl}</div>`,
    nextIndex: cursor,
  };
}
