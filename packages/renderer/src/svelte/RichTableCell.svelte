<script lang="ts">
  import { onMount } from 'svelte';
  import { renderTableInline } from '../table-inline.js';
  import {
    readInlineDom, containsInlineRange, selectedInlineRange, selectInlineRange,
    inlineRangeHasFormat, formatInlineRange, insertInlineText, inlineRangeAtBoundary,
    safeInlineFragment, insertInlineFragment, ensureInlineCaret, collapseInlineEnd,
  } from './inline-dom.js';
  import type { InlineFormat } from './inline-dom.js';
  import { TABLE_CLIPBOARD_MIME } from './table-clipboard.js';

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

  function remember() {
    const range = element && selectedInlineRange(element);
    if (range) remembered = range.cloneRange();
  }
  onMount(() => {
    const document = element.ownerDocument;
    document.addEventListener('selectionchange', remember);
    return () => { document.removeEventListener('selectionchange', remember); if (composing) onCompositionChange(false); };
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
    if ((event.metaKey || event.ctrlKey) && !event.altKey && ['b', 'i'].includes(event.key.toLowerCase())) {
      event.preventDefault(); format(event.key.toLowerCase() === 'b' ? 'bold' : 'italic');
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
  data-cell-position={position} {tabindex} spellcheck="false"
  onfocus={() => { if (!readonly && onFocus() === false) element.blur(); }}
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
  .rich-cell { display: block; box-sizing: border-box; width: 100%; min-height: 48px; padding: 12px; margin: 0; border: 0; border-radius: 0; background: transparent; color: inherit; font: inherit; line-height: inherit; text-align: inherit; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; outline: none; }
  .rich-cell:focus { outline: 2px solid var(--table-accent, #2563eb); outline-offset: -2px; }
  .rich-cell:empty::before { content: '\200b'; }
  .rich-cell.readonly { cursor: default; }
  .rich-cell :global(a) { color: var(--table-accent, #2563eb); text-underline-offset: 3px; }
  .rich-cell :global(code) { background: #2634490d; padding: 1px 4px; border-radius: 4px; font-size: .93em; }
  .rich-cell :global(img) { max-width: 100%; height: auto; }
  .rich-cell :global(p), .rich-cell :global(div) { margin: 0; }
</style>
