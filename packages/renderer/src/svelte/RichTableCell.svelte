<script lang="ts">
  import { onDestroy } from 'svelte';
  import { renderTableInline } from '../table-inline.js';
  import {
    readInlineDom, containsInlineRange, selectedInlineRange, selectInlineRange,
    inlineRangeHasFormat, formatInlineRange, insertInlineText, inlineRangeAtBoundary,
    safeInlineFragment, insertInlineFragment, ensureInlineCaret, collapseInlineEnd,
  } from './inline-dom.js';
  import type { InlineFormat } from './inline-dom.js';
  import { TABLE_CLIPBOARD_MIME } from './table-clipboard.js';
  import { themeToDataAttrs } from '../theme.js';
  import { getRendererThemeContext } from './theme-context.js';

  let { content, readonly = false, label, position, tabindex = 0,
    onFocus = () => {}, onInput = () => {}, onKeydown = () => {},
    onPointerdown = () => {}, onContextmenu = () => {}, onCompositionChange = () => {}, onHistory,
  }: {
    content: string; readonly?: boolean; label: string; position: string; tabindex?: number;
    onFocus?: () => boolean | void; onInput?: (markdown: string) => void | boolean;
    onKeydown?: (event: KeyboardEvent) => void; onPointerdown?: (event: PointerEvent) => void;
    onContextmenu?: (event: MouseEvent) => void;
    onCompositionChange?: (active: boolean) => void;
    onHistory?: (direction: 'undo' | 'redo') => void;
  } = $props();

  let element: HTMLDivElement;
  const getInheritedTheme = getRendererThemeContext();
  const themeAttrs = $derived.by(() => {
    const t = getInheritedTheme?.();
    return t ? themeToDataAttrs(t) : {};
  });
  let composing = $state(false);
  let currentSource: string | undefined;
  let lastHtml = '';
  let remembered: Range | null = null;
  let compositionStart: Range | null = null;
  const pending = new Map<InlineFormat, { enabled: boolean; href?: string }>();

  $effect(() => {
    const source = content;
    if (!element || composing || source === currentSource) return;
    element.innerHTML = renderTableInline(source);
    ensureInlineCaret(element);
    currentSource = source;
    lastHtml = element.innerHTML;
    remembered = null;
    pending.clear();
  });

  let selectionListening = false;
  function remember() {
    const range = element && selectedInlineRange(element);
    if (range) remembered = range.cloneRange();
  }
  function attachSelectionListener() {
    if (selectionListening || !element) return;
    element.ownerDocument.addEventListener('selectionchange', remember);
    selectionListening = true;
  }
  function detachSelectionListener() {
    if (!selectionListening || !element) return;
    element.ownerDocument.removeEventListener('selectionchange', remember);
    selectionListening = false;
  }
  onDestroy(() => {
    detachSelectionListener();
    if (composing) onCompositionChange(false);
  });

  function notifyInput() {
    if (!element || composing || element.innerHTML === lastHtml) return;
    ensureInlineCaret(element);
    const next = readInlineDom(element);
    lastHtml = element.innerHTML;
    if (next !== currentSource) {
      const previous = currentSource;
      currentSource = next;
      let accepted;
      try { accepted = onInput(next); }
      catch (error) { restoreSource(previous ?? content); throw error; }
      if (accepted === false) { restoreSource(previous ?? content); return; }
    }
    remember();
  }
  function restoreSource(source: string) {
    element.innerHTML = renderTableInline(source); ensureInlineCaret(element);
    currentSource = source; lastHtml = element.innerHTML; remembered = null;
  }
  function acceptFocus() {
    element.focus({ preventScroll: true });
    return element.ownerDocument.activeElement === element;
  }

  function usableRange() {
    const live = selectedInlineRange(element);
    if (live) return live.cloneRange();
    if (containsInlineRange(element, remembered)) return remembered!.cloneRange();
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element); range.collapse(false);
    return range;
  }

  export function focus(where?: 'start' | 'end') {
    if (!element) return;
    const range = usableRange();
    if (!acceptFocus()) return;
    if (where) { range.selectNodeContents(element); range.collapse(where === 'start'); }
    selectInlineRange(element, range); remember();
  }
  export function read() {
    // No input means the caller receives the exact original source, including its
    // syntax choices. Merely focusing a cell must never manufacture an edit.
    return !element || element.innerHTML === lastHtml ? currentSource ?? content : readInlineDom(element);
  }
  export function hasTextSelection() {
    const range = element && selectedInlineRange(element);
    return !!range && !range.collapsed;
  }
  export function isAtBoundary(direction: 'start' | 'end') {
    const range = element && selectedInlineRange(element);
    return !!range && inlineRangeAtBoundary(element, range, direction);
  }

  export function format(kind: InlineFormat, href?: string) {
    if (readonly || composing || !element) return;
    if (kind === 'link' && href !== undefined && href !== '' && !/^https?:\/\/[^\s]+$/i.test(href)) return;
    let range = usableRange();
    if (kind === 'link' && href === undefined && !inlineRangeHasFormat(element, range, kind)) return;
    if (!acceptFocus()) return;
    if (range.collapsed) {
      const enabled = pending.get(kind)?.enabled ?? inlineRangeHasFormat(element, range, kind);
      pending.set(kind, { enabled: kind === 'link' && href !== undefined ? !!href : !enabled, href });
    } else {
      range = formatInlineRange(element, range, kind, href);
      pending.clear();
      notifyInput();
    }
    selectInlineRange(element, range); remember();
  }

  function applyPending(range: Range) {
    for (const [kind, value] of pending) {
      const common = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer as Element : range.commonAncestorContainer.parentElement;
      const changeHref = kind === 'link' && value.href && common?.closest('a')?.getAttribute('href') !== value.href;
      if (inlineRangeHasFormat(element, range, kind) !== value.enabled || changeHref) {
        range = formatInlineRange(element, range, kind, value.enabled ? value.href : undefined);
      }
    }
    return range;
  }

  export function insertText(text: string) {
    if (readonly || composing || !element) return;
    const range = usableRange();
    if (!acceptFocus()) return;
    const inserted = applyPending(insertInlineText(element, range, text));
    collapseInlineEnd(inserted); selectInlineRange(element, inserted);
    notifyInput(); remember();
  }

  function beforeInput(event: InputEvent) {
    if (readonly || event.isComposing || composing || event.defaultPrevented) return;
    if (onHistory && (event.inputType === 'historyUndo' || event.inputType === 'historyRedo')) {
      event.preventDefault(); onHistory(event.inputType === 'historyUndo' ? 'undo' : 'redo');
    } else if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
      event.preventDefault(); insertText('\n');
    } else if (pending.size && event.inputType === 'insertText' && event.data !== null) {
      event.preventDefault(); insertText(event.data);
    }
  }
  function keydown(event: KeyboardEvent) {
    onKeydown(event);
    if (event.defaultPrevented || readonly || composing || event.isComposing) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (mod && !event.altKey && !event.shiftKey && ['b', 'i', 'u', 'e'].includes(key)) {
      event.preventDefault();
      format(key === 'b' ? 'bold' : key === 'i' ? 'italic' : key === 'u' ? 'underline' : 'code');
    } else if (mod && !event.altKey && event.shiftKey && key === 'x') {
      event.preventDefault(); format('strike');
    } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) pending.clear();
  }
  function paste(event: ClipboardEvent) {
    if (readonly || !event.clipboardData || event.defaultPrevented) return;
    if (composing) { event.preventDefault(); return; }
    const text = event.clipboardData.getData('text/plain');
    const html = event.clipboardData.getData('text/html');
    if (event.clipboardData.types.includes(TABLE_CLIPBOARD_MIME) || text.includes('\t') || /<table[\s>]/i.test(html)) return;
    event.preventDefault();
    if (html) {
      if (!acceptFocus()) return;
      const range = usableRange();
      const fragment = safeInlineFragment(element, html);
      if (fragment.childNodes.length) {
        const inserted = applyPending(insertInlineFragment(element, range, fragment));
        collapseInlineEnd(inserted); selectInlineRange(element, inserted);
        notifyInput(); remember();
      } else insertText(text);
    } else insertText(text);
  }
  function compositionEnd() {
    composing = false;
    const end = selectedInlineRange(element);
    if (pending.size && compositionStart && end && containsInlineRange(element, compositionStart)) {
      const range = compositionStart.cloneRange();
      range.setEnd(end.endContainer, end.endOffset);
      if (!range.collapsed) { const result = applyPending(range); collapseInlineEnd(result); selectInlineRange(element, result); }
    }
    compositionStart = null;
    notifyInput();
    onCompositionChange(false);
  }
</script>

<div bind:this={element} class="rich-cell" class:readonly contenteditable={!readonly}
  role="textbox" aria-multiline="true" aria-readonly={readonly} aria-label={label}
  data-cell-position={position} {...themeAttrs} {tabindex} spellcheck="false"
  onfocus={() => {
    attachSelectionListener();
    if (!readonly && onFocus() === false) element.blur();
  }}
  onblur={() => { remember(); detachSelectionListener(); }}
  oninput={notifyInput} onbeforeinput={beforeInput} onkeydown={keydown}
  onpointerdown={(event) => { pending.clear(); onPointerdown(event); }}
  oncontextmenu={onContextmenu} onpaste={paste}
  oncompositionstart={() => { composing = true; compositionStart = usableRange(); onCompositionChange(true); }}
  oncompositionend={compositionEnd}
  ondragover={(event) => { if (!readonly) event.preventDefault(); }}
  ondrop={(event) => { if (!readonly) { event.preventDefault(); insertText(event.dataTransfer?.getData('text/plain') || ''); } }}
  onclick={(event) => { if (!readonly && event.target instanceof Element && event.target.closest('a')) event.preventDefault(); }}
></div>

<style>
  .rich-cell { display: block; box-sizing: border-box; width: 100%; min-height: 41px; padding: 10px 14px; margin: 0; border: 0; border-radius: 0; background: transparent; color: inherit; font: inherit; font-synthesis: weight style; font-synthesis-style: auto; font-synthesis-weight: auto; line-height: inherit; text-align: inherit; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; outline: none; }
  .rich-cell :global(em), .rich-cell :global(i), .rich-cell :global([style*='italic']) { font-style: italic; font-synthesis: weight style; font-synthesis-style: auto; }
  .rich-cell :global(u) { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1.35px; }
  .rich-cell :global(del), .rich-cell :global(s) { text-decoration: line-through; text-decoration-color: color-mix(in srgb, currentColor 70%, transparent); opacity: .78; }
  .rich-cell :global(.rt-c-gray) { color: #5c665f; } .rich-cell :global(.rt-c-red) { color: #ba2f28; } .rich-cell :global(.rt-c-amber) { color: #945008; }
  .rich-cell :global(.rt-c-green) { color: #216341; } .rich-cell :global(.rt-c-blue) { color: #2250b0; } .rich-cell :global(.rt-c-purple) { color: #6d3ab0; }
  .rich-cell :global([class*='rt-bg-']) { padding: 0.04em 0.22em; border-radius: 3px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .rich-cell :global(.rt-bg-yellow) { background-color: #f9eab0; } .rich-cell :global(.rt-bg-green) { background-color: #daf1e1; } .rich-cell :global(.rt-bg-blue) { background-color: #dbeafb; }
  .rich-cell :global(.rt-bg-pink) { background-color: #fbe0e3; } .rich-cell :global(.rt-bg-purple) { background-color: #ece0fd; } .rich-cell :global(.rt-bg-gray) { background-color: #e8ece8; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-c-gray) { color: #9aa8a0; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-c-red) { color: #f28b82; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-c-amber) { color: #f0b35a; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-c-green) { color: #6fd19f; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-c-blue) { color: #85b1ff; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-c-purple) { color: #c59bff; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-bg-yellow) { background-color: #3c3318; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-bg-green) { background-color: #1b392a; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-bg-blue) { background-color: #1d304b; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-bg-pink) { background-color: #43242a; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-bg-purple) { background-color: #342549; }
  .rich-cell[data-renderer-appearance='dark'] :global(.rt-bg-gray) { background-color: #2c333a; }
  .rich-cell:focus { outline: 2px solid var(--table-accent, var(--renderer-accent, #2f6b4e)); outline-offset: -2px; }
  .rich-cell:empty::before { content: '\200b'; }
  .rich-cell.readonly { cursor: default; }
  .rich-cell :global(a) { color: var(--renderer-link, var(--table-accent, #286448)); text-underline-offset: 3px; text-decoration-color: color-mix(in srgb, currentColor 48%, transparent); }
  .rich-cell :global(a:hover) { text-decoration-color: currentColor; }
  :where(.rich-cell[data-render-link='subtle']) :global(a) { text-decoration: none; }
  :where(.rich-cell[data-render-link='subtle']) :global(a:hover) { text-decoration: underline; text-decoration-color: currentColor; }
  :where(.rich-cell[data-render-link='dotted']) :global(a) { text-decoration-style: dotted; text-decoration-color: color-mix(in srgb, currentColor 70%, transparent); }
  :where(.rich-cell[data-render-link='dotted']) :global(a:hover) { text-decoration-style: solid; }
  .rich-cell :global(code) { background: var(--renderer-code-inline-bg, #eef1ea); color: var(--renderer-code-text, inherit); font-family: var(--renderer-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); padding: 1px 4px; border-radius: 4px; font-size: .93em; }
  :where(.rich-cell[data-render-inline-code='pill']) :global(code) { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 28%, var(--renderer-border, #dce4d8)); color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 76%, var(--renderer-code-text, inherit)); }
  :where(.rich-cell[data-render-inline-code='plain']) :global(code) { background: transparent; padding: 0 2px; color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 70%, var(--renderer-code-text, inherit)); }
  :where(.rich-cell[data-render-emphasis='accent']) :global(strong) { color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 72%, var(--renderer-heading, inherit)); }
  :where(.rich-cell[data-render-emphasis='marker']) :global(strong) { background: linear-gradient(transparent 58%, color-mix(in srgb, var(--renderer-accent, #2f6b4e) 18%, transparent) 58%); padding: 0 2px; border-radius: 2px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  :where(.rich-cell[data-render-density='compact']) { min-height: 35px; padding: 7px 11px; }
  :where(.rich-cell[data-render-density='airy']) { min-height: 46px; padding: 12px 15px; }
  .rich-cell :global(img) { max-width: 100%; height: auto; }
  .rich-cell :global(p), .rich-cell :global(div) { margin: 0; }
</style>
