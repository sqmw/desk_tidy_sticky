import { renderTableInline, escapeTableLiteral } from '../table-inline.js';
import { escapeHtml, isSafeUrl } from '../markdown/renderer.js';
import {
  isInlineTextColorId, isInlineHighlightId, inlineTextColorClass, inlineHighlightClass,
  findInlineTextColorId, findInlineHighlightId,
} from '../inline-palette.js';

/** @typedef {'bold'|'italic'|'underline'|'strike'|'code'|'link'|'textColor'|'highlight'} InlineFormat */
/** @typedef {{ bold?: boolean, italic?: boolean, underline?: boolean, strike?: boolean, code?: boolean, href?: string, classes: string[], styles: Record<string,string> }} Marks */
/** @typedef {{ text?: string, image?: string, marks: Marks }} Part */
/** @typedef {{ bold: boolean, italic: boolean, underline: boolean, strike: boolean, code: boolean, link: boolean, hasLink: boolean, href: string, textColor: string, highlight: string, hasAnyFormat: boolean }} InlineSelectionState */
/** @typedef {{ start: number, end: number }} InlineBookmark */

const blocks = new Set(['DIV', 'P', 'LI', 'PRE', 'BLOCKQUOTE']);
const ignored = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE', 'NOSCRIPT']);

/** Validate and normalize a user-entered inline link URL to http(s)://, rejecting
 * unsafe schemes, whitespace, control characters, and raw markup delimiters.
 * @param {string} raw @returns {string | null}
 */
export function normalizeInlineHref(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || /[\s<>"'`\u0000-\u001f\u007f]/.test(trimmed)) return null;
  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    // Explicit http(s) URL
  } else if (/^(?:localhost(?::\d+)?|[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?)(?:[/?#].*)?$/i.test(candidate)) {
    candidate = `https://${candidate}`;
  } else {
    return null;
  }
  try {
    const parsed = new URL(candidate);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) return null;
  } catch {
    return null;
  }
  if (!/^https?:\/\/[^\s]+$/i.test(candidate) || !isSafeUrl(candidate)) return null;
  return candidate;
}

/** Keep exactly the safe span attributes already supported by the renderer.
 * @param {Element} element
 */
function spanAttributes(element) {
  const probe = element.ownerDocument.createElement('div');
  probe.innerHTML = renderTableInline(`<span class="${escapeHtml(element.getAttribute('class') || '')}" style="${escapeHtml(element.getAttribute('style') || '')}"></span>`);
  const span = probe.querySelector('span');
  /** @type {Record<string,string>} */
  const styles = {};
  if (span) for (const property of span.style) styles[property] = span.style.getPropertyValue(property);
  return { classes: (span?.className || '').split(/\s+/).filter(Boolean), styles };
}

/** @param {Element} element */
function imageMarkdown(element) {
  const source = element.getAttribute('src') || '';
  if (!isSafeUrl(source, { allowRelative: true, allowDataImage: true })) return escapeTableLiteral(element.getAttribute('alt') || '');
  const safeSource = source.replaceAll(')', '%29').replaceAll('(', '%28');
  const title = element.getAttribute('title');
  const metadata = [];
  if (element.tagName === 'IMG') {
    for (const [name, property] of [['w', 'width'], ['h', 'height']]) {
      const value = /** @type {HTMLElement} */ (element).style.getPropertyValue(property);
      if (/^\d+(?:\.\d+)?(?:px|%)$/.test(value)) metadata.push(`${name}=${value}`);
    }
  }
  return `![${escapeTableLiteral(element.getAttribute('alt') || '')}](${escapeTableLiteral(safeSource)}${title ? ` "${title}"` : ''})${metadata.length ? `{${metadata.join(',')}}` : ''}`;
}

/** Serialize only the inline structures understood by renderTableInline. Safe spans
 * are flattened and every line closes its wrappers, including for document export.
 * @param {HTMLElement} root
 */
export function readInlineDom(root) {
  /** @type {Part[]} */
  const parts = [];
  const base = { classes: [], styles: {} };
  /** @param {string} text @param {Marks} marks */
  function append(text, marks) {
    if (!text) return;
    const previous = parts.at(-1);
    if (previous?.text !== undefined && JSON.stringify(previous.marks) === JSON.stringify(marks)) previous.text += text;
    else parts.push({ text, marks });
  }
  const endsInNewline = () => parts.at(-1)?.text?.endsWith('\n') === true;
  /** @param {Node} node @param {Marks} inherited */
  function visit(node, inherited) {
    if (node.nodeType === 3) { append(node.textContent || '', inherited); return; }
    if (node.nodeType !== 1) return;
    const element = /** @type {HTMLElement} */ (node);
    const tag = element.tagName;
    if (ignored.has(tag)) return;
    const marks = { ...inherited, classes: [...inherited.classes], styles: { ...inherited.styles } };
    if (tag === 'STRONG' || tag === 'B') marks.bold = true;
    if (tag === 'EM' || tag === 'I') marks.italic = true;
    if (tag === 'U') marks.underline = true;
    if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') marks.strike = true;
    if (tag === 'CODE') marks.code = true;
    if (tag === 'A') {
      const href = element.getAttribute('href') || '';
      if (/^https?:\/\/[^\s]+$/i.test(href)) marks.href = href;
    }
    if (tag === 'SPAN') {
      const attributes = spanAttributes(element);
      const innerTextColor = findInlineTextColorId(attributes.classes);
      const innerHighlight = findInlineHighlightId(attributes.classes);
      if (innerTextColor || 'color' in attributes.styles) {
        marks.classes = marks.classes.filter(c => !c.startsWith('rt-c-'));
        if (innerTextColor) delete marks.styles.color;
      }
      if (innerHighlight || 'background-color' in attributes.styles) {
        marks.classes = marks.classes.filter(c => !c.startsWith('rt-bg-'));
        if (innerHighlight) delete marks.styles['background-color'];
      }
      marks.classes = [...new Set([...marks.classes, ...attributes.classes])];
      Object.assign(marks.styles, attributes.styles);
      // An explicit span style overrides inherited semantic bold/italic, while
      // retaining its exact allowed value (for example weight 600, not bold).
      if ('font-weight' in attributes.styles) marks.bold = false;
      if ('font-style' in attributes.styles) marks.italic = false;
    }
    if (tag === 'IMG') { parts.push({ image: imageMarkdown(element), marks }); return; }
    if (tag === 'BR') { if (!element.hasAttribute('data-inline-caret')) append('\n', inherited); return; }
    const block = blocks.has(tag);
    if (block && parts.length && !endsInNewline()) append('\n', base);
    // A lone browser-created <br> is the empty line's caret placeholder.
    const placeholder = !node.childNodes.length || (node.childNodes.length === 1 && node.firstChild?.nodeName === 'BR');
    if (!placeholder) for (const child of node.childNodes) visit(child, marks);
    if (block && node.nextSibling && (!endsInNewline() || placeholder)) append('\n', base);
  }
  if (!isEmptyInlineDom(root)) {
    for (const node of root.childNodes) visit(node, base);
  }
  return parts.map(part => {
    const { marks } = part;
    const styles = { ...marks.styles };
    const useSpan = marks.classes.length > 0 || Object.keys(styles).length > 0 || (marks.bold && marks.italic);
    if (useSpan && marks.bold) styles['font-weight'] = 'bold';
    if (useSpan && marks.italic) styles['font-style'] = 'italic';
    const attributes = `${marks.classes.length ? ` class="${escapeHtml(marks.classes.join(' '))}"` : ''}${Object.keys(styles).length ? ` style="${escapeHtml(Object.entries(styles).map(([key, value]) => `${key}: ${value}`).join('; '))}"` : ''}`;
    return (part.text ?? part.image ?? '').split('\n').map(line => {
      if (!line) return '';
      let source = part.text !== undefined ? escapeTableLiteral(line) : line;
      if (marks.code) source = `\`${source}\``;
      if (!useSpan && marks.bold) source = `**${source}**`;
      if (!useSpan && marks.italic) source = `*${source}*`;
      if (marks.strike) source = `~~${source}~~`;
      if (marks.underline) source = `<u>${source}</u>`;
      if (marks.href) source = `[${source}](${escapeTableLiteral(marks.href.replaceAll(')', '%29').replaceAll('(', '%28'))})`;
      if (attributes) source = `<span${attributes}>${source}</span>`;
      return source;
    }).join('\n');
  }).join('');
}

/** @param {HTMLElement} root @param {Range | null | undefined} range */
export function containsInlineRange(root, range) {
  return !!range && root.contains(range.startContainer) && root.contains(range.endContainer);
}

/** @param {HTMLElement} root */
export function selectedInlineRange(root) {
  const selection = root.ownerDocument.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  return containsInlineRange(root, range) ? range : null;
}

/** @param {HTMLElement} root @param {Range} range */
export function selectInlineRange(root, range) {
  if (!containsInlineRange(root, range)) return;
  const selection = root.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** @param {HTMLElement} root @param {Node} node */
function classifyNodeMarks(root, node) {
  /** @type {boolean | null} */
  let bold = null;
  /** @type {boolean | null} */
  let italic = null;
  let underline = false;
  let strike = false;
  let code = false;
  let link = false;
  let href = '';
  let textColor = '';
  let highlight = '';
  let hasSpanFormat = false;
  let element = node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement;
  while (element && element !== root) {
    const tag = element.tagName;
    if ('style' in element) {
      const style = /** @type {HTMLElement} */ (element).style;
      if (bold === null && style.fontWeight) bold = /^(bold|[6-9]00)$/.test(style.fontWeight);
      if (italic === null && style.fontStyle) italic = /^(italic|oblique)$/.test(style.fontStyle);
      const deco = style.textDecoration || style.textDecorationLine || '';
      if (deco.includes('underline')) underline = true;
      if (deco.includes('line-through')) strike = true;
    }
    if (bold === null && /^(STRONG|B)$/.test(tag)) bold = true;
    if (italic === null && /^(EM|I)$/.test(tag)) italic = true;
    if (tag === 'U') underline = true;
    if (/^(DEL|S|STRIKE)$/.test(tag)) strike = true;
    if (tag === 'CODE') code = true;
    if (tag === 'A' && !link) {
      const rawHref = element.getAttribute('href') || '';
      if (/^https?:\/\/[^\s]+$/i.test(rawHref)) { link = true; href = rawHref; }
    }
    if (tag === 'SPAN') {
      const classes = element.classList;
      if (!textColor) textColor = findInlineTextColorId(classes);
      if (!highlight) highlight = findInlineHighlightId(classes);
      if (element.getAttribute('style') || element.getAttribute('class')) hasSpanFormat = true;
    }
    element = element.parentElement;
  }
  return { bold: bold === true, italic: italic === true, underline, strike, code, link, href, textColor, highlight, hasSpanFormat };
}

/** @param {HTMLElement} root @param {Range} range @param {InlineFormat} kind @param {string} [value] */
export function inlineRangeHasFormat(root, range, kind, value) {
  /** @param {Node} node */
  const marked = node => {
    const m = classifyNodeMarks(root, node);
    if (kind === 'textColor') return value ? m.textColor === value : Boolean(m.textColor);
    if (kind === 'highlight') return value ? m.highlight === value : Boolean(m.highlight);
    return Boolean(m[kind]);
  };
  if (range.collapsed) return marked(range.startContainer);
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  let found = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node) || !node.textContent) continue;
    if (node === range.startContainer && range.startOffset === node.textContent.length) continue;
    if (node === range.endContainer && range.endOffset === 0) continue;
    found = true;
    if (!marked(node)) return false;
  }
  return found;
}

/** Inspect all inline marks across a DOM Range inside root (including post-format
 * element-boundary ranges where startContainer === root).
 * @param {HTMLElement} root @param {Range | null | undefined} range @returns {InlineSelectionState}
 */
export function inspectInlineSelection(root, range) {
  const empty = {
    bold: false, italic: false, underline: false, strike: false, code: false,
    link: false, hasLink: false, href: '', textColor: '', highlight: '', hasAnyFormat: false,
  };
  if (!range || !containsInlineRange(root, range)) return empty;
  if (range.collapsed) {
    const m = classifyNodeMarks(root, range.startContainer);
    return {
      bold: m.bold, italic: m.italic, underline: m.underline, strike: m.strike, code: m.code, link: m.link,
      hasLink: m.link, href: m.href, textColor: m.textColor, highlight: m.highlight,
      hasAnyFormat: m.bold || m.italic || m.underline || m.strike || m.code || m.link || m.hasSpanFormat,
    };
  }
  const walker = root.ownerDocument.createTreeWalker(root, 4);
  let count = 0;
  let allBold = true;
  let allItalic = true;
  let allUnderline = true;
  let allStrike = true;
  let allCode = true;
  let allLink = true;
  let hasLink = false;
  let hasAnyFormat = false;
  /** @type {Set<string>} */
  const hrefs = new Set();
  /** @type {Set<string>} */
  const textColors = new Set();
  /** @type {Set<string>} */
  const highlights = new Set();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node) || !node.textContent) continue;
    if (node === range.startContainer && range.startOffset === node.textContent.length) continue;
    if (node === range.endContainer && range.endOffset === 0) continue;
    count += 1;
    const m = classifyNodeMarks(root, node);
    if (!m.bold) allBold = false;
    if (!m.italic) allItalic = false;
    if (!m.underline) allUnderline = false;
    if (!m.strike) allStrike = false;
    if (!m.code) allCode = false;
    if (!m.link) allLink = false;
    if (m.link) { hasLink = true; if (m.href) hrefs.add(m.href); }
    textColors.add(m.textColor);
    highlights.add(m.highlight);
    if (m.bold || m.italic || m.underline || m.strike || m.code || m.link || m.hasSpanFormat) hasAnyFormat = true;
  }
  if (!count) return empty;
  return {
    bold: allBold,
    italic: allItalic,
    underline: allUnderline,
    strike: allStrike,
    code: allCode,
    link: allLink,
    hasLink,
    href: hrefs.size === 1 ? [...hrefs][0] : '',
    textColor: textColors.size === 1 ? [...textColors][0] : '',
    highlight: highlights.size === 1 ? [...highlights][0] : '',
    hasAnyFormat,
  };
}

/** Capture plain-text character offsets for a DOM range inside root so focus can
 * temporarily move to a toolbar input and restore the exact range afterwards.
 * @param {HTMLElement} root @param {Range | null | undefined} range @returns {InlineBookmark | null}
 */
export function captureInlineBookmark(root, range) {
  if (!range || !containsInlineRange(root, range)) return null;
  const doc = root.ownerDocument;
  const startProbe = doc.createRange();
  startProbe.selectNodeContents(root);
  startProbe.setEnd(range.startContainer, range.startOffset);
  const endProbe = doc.createRange();
  endProbe.selectNodeContents(root);
  endProbe.setEnd(range.endContainer, range.endOffset);
  const start = startProbe.toString().length;
  const end = endProbe.toString().length;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

/** Restore a plain-text bookmark back to a tight DOM Range inside root.
 * @param {HTMLElement} root @param {InlineBookmark | null | undefined} bookmark @returns {Range | null}
 */
export function restoreInlineBookmark(root, bookmark) {
  if (!bookmark) return null;
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4);
  /** @type {Text[]} */
  const nodes = [];
  let total = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = /** @type {Text} */ (node);
    const len = text.data.length;
    if (!len) continue;
    nodes.push(text);
    total += len;
  }
  const range = doc.createRange();
  if (!nodes.length) {
    range.selectNodeContents(root);
    range.collapse(true);
    return range;
  }
  const start = Math.max(0, Math.min(bookmark.start, total));
  const end = Math.max(start, Math.min(bookmark.end, total));
  const collapsed = start === end;
  let offset = 0;
  let startSet = false;
  let endSet = false;
  for (const text of nodes) {
    const len = text.data.length;
    if (!startSet && (collapsed ? start <= offset + len : start < offset + len)) {
      range.setStart(text, start - offset);
      startSet = true;
    }
    if (!endSet && end <= offset + len) {
      range.setEnd(text, end - offset);
      endSet = true;
      break;
    }
    offset += len;
  }
  const last = nodes[nodes.length - 1];
  if (!startSet) range.setStart(last, last.data.length);
  if (!endSet) range.setEnd(last, last.data.length);
  return range;
}

/** Strip all inline formatting wrappers (bold, italic, code, link, span) from a
 * nonempty range while preserving plain text, line breaks, and images.
 * @param {HTMLElement} root @param {Range} range
 */
export function clearInlineFormatRange(root, range) {
  if (range.collapsed || !containsInlineRange(root, range)) return range;
  const document = root.ownerDocument;
  const start = document.createElement('span');
  const end = document.createElement('span');
  const tail = range.cloneRange(); tail.collapse(false); tail.insertNode(end);
  const head = range.cloneRange(); head.collapse(true); head.insertNode(start);
  liftMarker(root, end); liftMarker(root, start);
  const isolated = document.createRange(); isolated.setStartAfter(start); isolated.setEndBefore(end);
  const fragment = isolated.extractContents();
  let wrapper = fragment.querySelector('strong,b,em,i,u,del,s,strike,code,a,span');
  while (wrapper) {
    wrapper.replaceWith(...wrapper.childNodes);
    wrapper = fragment.querySelector('strong,b,em,i,u,del,s,strike,code,a,span');
  }
  end.before(fragment);
  const result = document.createRange(); result.setStartAfter(start); result.setEndBefore(end);
  start.remove(); end.remove();
  return result;
}

/** Lift a range marker to the host, splitting inline ancestors without flattening
 * their attributes or changing the text outside the selected interval.
 * @param {HTMLElement} root @param {HTMLElement} marker
 */
function liftMarker(root, marker) {
  while (marker.parentElement && marker.parentElement !== root) {
    const parent = marker.parentElement;
    const following = parent.cloneNode(false);
    while (marker.nextSibling) following.appendChild(marker.nextSibling);
    parent.after(marker, following);
    if (!parent.hasChildNodes()) parent.remove();
    if (!following.hasChildNodes()) following.parentNode?.removeChild(following);
  }
}

/** @param {DocumentFragment} fragment @param {InlineFormat} kind */
function removeFormat(fragment, kind) {
  /** @type {Partial<Record<InlineFormat, string>>} */
  const tags = { bold: 'strong,b', italic: 'em,i', underline: 'u', strike: 'del,s,strike', code: 'code', link: 'a' };
  const selector = tags[kind];
  if (selector) {
    let el = fragment.querySelector(selector);
    while (el) {
      el.replaceWith(...el.childNodes);
      el = fragment.querySelector(selector);
    }
  }
  for (const span of [...fragment.querySelectorAll('span')]) {
    if (kind === 'bold') span.style.removeProperty('font-weight');
    if (kind === 'italic') span.style.removeProperty('font-style');
    if (kind === 'underline' || kind === 'strike') {
      const target = kind === 'underline' ? 'underline' : 'line-through';
      const tokens = (span.style.textDecoration || '').split(/\s+/).filter(t => t && t !== target);
      if (tokens.length) span.style.setProperty('text-decoration', tokens.join(' '));
      else span.style.removeProperty('text-decoration');
    }
    if (kind === 'textColor') {
      for (const cls of [...span.classList]) if (cls.startsWith('rt-c-')) span.classList.remove(cls);
      span.style.removeProperty('color');
    }
    if (kind === 'highlight') {
      for (const cls of [...span.classList]) if (cls.startsWith('rt-bg-')) span.classList.remove(cls);
      span.style.removeProperty('background-color');
    }
    if (!span.classList.length) span.removeAttribute('class');
    if (!span.style.length) span.removeAttribute('style');
    if (!span.attributes.length) span.replaceWith(...span.childNodes);
  }
}

/** Toggle a nonempty real DOM range and return the still-selected result.
 * @param {HTMLElement} root @param {Range} range @param {InlineFormat} kind @param {string} [arg]
 */
export function formatInlineRange(root, range, kind, arg) {
  if (range.collapsed || !containsInlineRange(root, range)) return range;
  if (kind === 'link' && arg !== undefined && arg !== '' && !/^https?:\/\/[^\s]+$/i.test(arg)) return range;
  if (kind === 'textColor' && arg !== undefined && arg !== '' && !isInlineTextColorId(arg)) return range;
  if (kind === 'highlight' && arg !== undefined && arg !== '' && !isInlineHighlightId(arg)) return range;

  let remove = false;
  if (kind === 'link') {
    remove = arg !== undefined ? !arg : inlineRangeHasFormat(root, range, kind);
    if (!remove && !arg) return range;
  } else if (kind === 'textColor' || kind === 'highlight') {
    if (!arg) remove = true;
    else remove = inlineRangeHasFormat(root, range, kind, arg);
  } else {
    remove = inlineRangeHasFormat(root, range, kind);
  }

  const document = root.ownerDocument;
  const start = document.createElement('span');
  const end = document.createElement('span');
  const tail = range.cloneRange(); tail.collapse(false); tail.insertNode(end);
  const head = range.cloneRange(); head.collapse(true); head.insertNode(start);
  liftMarker(root, end); liftMarker(root, start);
  const isolated = document.createRange(); isolated.setStartAfter(start); isolated.setEndBefore(end);
  const fragment = isolated.extractContents();
  removeFormat(fragment, kind);
  if (!remove) {
    /** @type {Record<InlineFormat, string>} */
    const tagMap = { bold: 'strong', italic: 'em', underline: 'u', strike: 'del', code: 'code', link: 'a', textColor: 'span', highlight: 'span' };
    const wrapper = document.createElement(tagMap[kind]);
    if (kind === 'link') {
      wrapper.setAttribute('href', arg || '');
      wrapper.setAttribute('target', '_blank');
      wrapper.setAttribute('rel', 'noreferrer');
    } else if (kind === 'textColor' && arg) {
      wrapper.className = inlineTextColorClass(arg);
    } else if (kind === 'highlight' && arg) {
      wrapper.className = inlineHighlightClass(arg);
    }
    wrapper.append(fragment); end.before(wrapper);
  } else end.before(fragment);
  const result = document.createRange(); result.setStartAfter(start); result.setEndBefore(end);
  start.remove(); end.remove();
  return result;
}

/** Insert plain text as text nodes, retaining newlines through white-space: pre-wrap.
 * @param {HTMLElement} root @param {Range} range @param {string} text
 */
export function insertInlineText(root, range, text) {
  const inserted = root.ownerDocument.createTextNode(text.replaceAll('\r\n', '\n').replaceAll('\r', '\n'));
  range.deleteContents(); range.insertNode(inserted);
  const result = root.ownerDocument.createRange(); result.selectNodeContents(inserted);
  return result;
}

/** True when a contenteditable root has no text, no images, and at most one
 * browser-inserted placeholder <br> (preserving explicit double-<br> soft breaks).
 * @param {HTMLElement} root @returns {boolean}
 */
export function isEmptyInlineDom(root) {
  if (root.textContent) return false;
  if (root.querySelector('img')) return false;
  return root.querySelectorAll('br:not([data-inline-caret])').length <= 1;
}

/** Measure rendered plain-text character length of inline Markdown so DOM
 * TreeWalker caret offsets stay exact across bold/italic/link/span syntax.
 * @param {string} markdown @param {Document} [doc] @returns {number}
 */
export function inlinePlainLength(markdown, doc = globalThis.document) {
  if (!markdown) return 0;
  if (!doc?.createElement) return markdown.length;
  const probe = doc.createElement('div');
  probe.innerHTML = renderTableInline(markdown);
  return probe.textContent?.length || 0;
}

/** Text and images count as content; an empty inline wrapper or lone browser
 * placeholder <br> never blocks boundary navigation or Backspace merging.
 * @param {HTMLElement} root @param {Range} range @param {'start'|'end'} direction
 */
export function inlineRangeAtBoundary(root, range, direction) {
  if (!range.collapsed || !containsInlineRange(root, range)) return false;
  if (isEmptyInlineDom(root)) return true;
  const probe = root.ownerDocument.createRange(); probe.selectNodeContents(root);
  if (direction === 'start') probe.setEnd(range.startContainer, range.startOffset);
  else probe.setStart(range.endContainer, range.endOffset);
  const fragment = probe.cloneContents();
  for (const caret of fragment.querySelectorAll('[data-inline-caret]')) caret.remove();
  return !fragment.textContent && !fragment.querySelector('img,br');
}

/** Parse clipboard HTML in an inert template and render only the existing inline
 * whitelist. No source DOM or executable attributes enter the editing host.
 * @param {HTMLElement} root @param {string} html
 */
export function safeInlineFragment(root, html) {
  const template = root.ownerDocument.createElement('template');
  template.innerHTML = html;
  const source = root.ownerDocument.createElement('div');
  source.append(template.content);
  const clean = root.ownerDocument.createElement('template');
  clean.innerHTML = renderTableInline(readInlineDom(source));
  return clean.content;
}

/** @param {HTMLElement} root @param {Range} range @param {DocumentFragment} fragment */
export function insertInlineFragment(root, range, fragment) {
  const first = fragment.firstChild;
  const last = fragment.lastChild;
  range.deleteContents(); range.insertNode(fragment);
  const inserted = root.ownerDocument.createRange();
  if (first && last) { inserted.setStartBefore(first); inserted.setEndAfter(last); }
  else { inserted.setStart(range.startContainer, range.startOffset); inserted.collapse(true); }
  return inserted;
}

/** A terminal newline needs a final, non-content caret line in contenteditable.
 * The sentinel exists in both reading and editing states and is never persisted.
 * @param {HTMLElement} root
 */
export function ensureInlineCaret(root) {
  const existing = root.querySelector('br[data-inline-caret]');
  if (root.textContent?.endsWith('\n')) {
    if (existing && existing === root.lastChild) return;
    existing?.remove();
    const caret = root.ownerDocument.createElement('br');
    caret.setAttribute('data-inline-caret', ''); root.append(caret);
  } else existing?.remove();
}

/** Keep a typing caret inside the final text wrapper, so subsequent code/link
 * characters extend that wrapper instead of adding a separate padded box.
 * @param {Range} range
 */
export function collapseInlineEnd(range) {
  let node = range.endContainer;
  if (node.nodeType === 1 && range.endOffset > 0) {
    node = node.childNodes[range.endOffset - 1];
    while (node.lastChild) node = node.lastChild;
    if (node.nodeType === 3) { range.setEnd(node, node.textContent?.length || 0); }
  }
  range.collapse(false);
  return range;
}
