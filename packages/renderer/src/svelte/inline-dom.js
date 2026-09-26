import { renderTableInline, escapeTableLiteral } from '../table-inline.js';
import { escapeHtml, isSafeUrl } from '../markdown/renderer.js';

/** @typedef {'bold'|'italic'|'code'|'link'} InlineFormat */
/** @typedef {{ bold?: boolean, italic?: boolean, code?: boolean, href?: string, classes: string[], styles: Record<string,string> }} Marks */
/** @typedef {{ text?: string, image?: string, marks: Marks }} Part */

const blocks = new Set(['DIV', 'P', 'LI', 'PRE', 'BLOCKQUOTE']);
const ignored = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE', 'NOSCRIPT']);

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
    if (tag === 'CODE') marks.code = true;
    if (tag === 'A') {
      const href = element.getAttribute('href') || '';
      if (/^https?:\/\/[^\s]+$/i.test(href)) marks.href = href;
    }
    if (tag === 'SPAN') {
      const attributes = spanAttributes(element);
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
  if (!(root.childNodes.length === 1 && root.firstChild?.nodeName === 'BR')) {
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

/** @param {HTMLElement} root @param {Range} range @param {InlineFormat} kind */
export function inlineRangeHasFormat(root, range, kind) {
  /** @param {Node} node */
  function marked(node) {
    let element = node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement;
    while (element && element !== root) {
      const tag = element.tagName;
      if ('style' in element) {
        const style = /** @type {HTMLElement} */ (element).style;
        if (kind === 'bold' && style.fontWeight) return /^(bold|[6-9]00)$/.test(style.fontWeight);
        if (kind === 'italic' && style.fontStyle) return /^(italic|oblique)$/.test(style.fontStyle);
      }
      if ((kind === 'bold' && /^(STRONG|B)$/.test(tag)) || (kind === 'italic' && /^(EM|I)$/.test(tag)) || (kind === 'code' && tag === 'CODE') || (kind === 'link' && tag === 'A')) return true;
      element = element.parentElement;
    }
    return false;
  }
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
  const tags = { bold: 'strong,b', italic: 'em,i', code: 'code', link: 'a' };
  for (const element of fragment.querySelectorAll(tags[kind])) element.replaceWith(...element.childNodes);
  for (const span of fragment.querySelectorAll('span')) {
    if (kind === 'bold') span.style.removeProperty('font-weight');
    if (kind === 'italic') span.style.removeProperty('font-style');
    if (!span.style.length) span.removeAttribute('style');
    if (!span.attributes.length) span.replaceWith(...span.childNodes);
  }
}

/** Toggle a nonempty real DOM range and return the still-selected result.
 * @param {HTMLElement} root @param {Range} range @param {InlineFormat} kind @param {string} [href]
 */
export function formatInlineRange(root, range, kind, href) {
  if (range.collapsed || !containsInlineRange(root, range)) return range;
  if (kind === 'link' && href !== undefined && href !== '' && !/^https?:\/\/[^\s]+$/i.test(href)) return range;
  const remove = kind === 'link' && href !== undefined ? !href : inlineRangeHasFormat(root, range, kind);
  if (kind === 'link' && !remove && !href) return range;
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
    const wrapper = document.createElement({ bold: 'strong', italic: 'em', code: 'code', link: 'a' }[kind]);
    if (kind === 'link') { wrapper.setAttribute('href', href || ''); wrapper.setAttribute('target', '_blank'); wrapper.setAttribute('rel', 'noreferrer'); }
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

/** Text and images count as content; an empty inline wrapper never blocks navigation.
 * @param {HTMLElement} root @param {Range} range @param {'start'|'end'} direction
 */
export function inlineRangeAtBoundary(root, range, direction) {
  if (!range.collapsed) return false;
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
