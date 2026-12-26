<script lang="ts">
  // Notion-style block editor: one block per line-level unit, WYSIWYG
  // contenteditable inline content, Enter splits, Backspace merges,
  // markdown shortcuts and slash menu convert, handle drags/multi-selects.
  // Storage stays Markdown (parse on load, serialize on commit); block
  // semantics live in ../block-document.js, this file is interaction only.
  import { tick, untrack, onDestroy } from 'svelte';
  import {
    parseBlocks, serializeBlocks, createBlock, splitBlock, mergeBlockBackward,
    convertBlock, indentBlock, setBlockText, toggleTodoBlock, markdownShortcut,
    moveBlocks, shiftBlocks, convertBlocks, indentBlocks, setTodosChecked, findContiguousSameTypeRun,
  } from '../block-document.js';
  import type { Block, BlockType } from '../block-document.js';
  import { renderTableInline } from '../table-inline.js';
  import { DEFAULT_QUICK_HIGHLIGHT_ID } from '../inline-palette.js';
  import {
    readInlineDom, selectedInlineRange, selectInlineRange, containsInlineRange,
    formatInlineRange, clearInlineFormatRange, inspectInlineSelection,
    captureInlineBookmark, restoreInlineBookmark, normalizeInlineHref,
    inlineRangeAtBoundary, isEmptyInlineDom, inlinePlainLength,
    safeInlineFragment, insertInlineFragment, ensureInlineCaret,
  } from './inline-dom.js';
  import type { InlineBookmark, InlineFormat, InlineSelectionState } from './inline-dom.js';
  import TextSelectionToolbar from './TextSelectionToolbar.svelte';
  import type { BlockTurnKey } from './TextSelectionToolbar.svelte';
  import { autosizeTextarea } from './autosize-textarea.js';
  import { resolveRendererTheme, themeToStyleString, themeToDataAttrs } from '../theme.js';
  import type { RendererTheme, RendererThemeInput } from '../theme.js';
  import type { MediaKind } from '../media/model.js';
  import { getRendererThemeContext } from './theme-context.js';
  import { isClipboardMediaOnlyPaste, normalizePastedFile } from './media-icons.js';
  import { setInstanceLinkHighlight, clearInstanceLinkHighlight } from './link-highlight.js';

  type MarkdownSplit = { beforeText: string; afterText: string };
  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false, onInsertTable = null, onInsertToggle = null, toggleDisabled = false, onInsertMedia = null, onPasteMedia = null, onHistoryTravel = null, onBackspaceAtStart = null, onRemoveSection = null, onNavigateBoundary = null, leadingFlush = true, theme = null, class: className = '', style: customStyle = '' }:
    { value: string; onChange?: (next: string) => void | boolean; onDraftChange?: (dirty: boolean) => void;
      readonly?: boolean; onInsertTable?: ((split?: MarkdownSplit) => void) | null;
      onInsertToggle?: ((split?: MarkdownSplit) => void) | null;
      toggleDisabled?: boolean;
      onInsertMedia?: ((kind: MediaKind, split?: MarkdownSplit) => void) | null;
      onPasteMedia?: ((files: File[], split?: MarkdownSplit) => void) | null;
      onHistoryTravel?: ((direction: 'undo' | 'redo') => boolean) | null;
      onBackspaceAtStart?: ((liveBlocks: Block[], repeat: boolean) => boolean) | null;
      onRemoveSection?: (() => boolean) | null;
      onNavigateBoundary?: ((direction: 'up' | 'down', offset: 'start' | 'end' | number) => boolean) | null;
      leadingFlush?: boolean;
      theme?: string | RendererTheme | RendererThemeInput | null;
      class?: string;
      style?: string } = $props();
  const getInheritedTheme = getRendererThemeContext();
  const ownTheme = $derived(theme == null ? null : resolveRendererTheme(theme));
  const activeTheme = $derived(ownTheme ?? getInheritedTheme?.() ?? null);
  const themeStyle = $derived(ownTheme ? themeToStyleString(ownTheme, { includeTableCompat: false }) : undefined);
  const rootStyle = $derived([themeStyle, customStyle].filter(Boolean).join(';') || undefined);
  const themeAttrs = $derived(activeTheme ? themeToDataAttrs(activeTheme) : {});
  const linkHighlightOwner = Symbol('block-editor-link');

  let blocks = $state<Block[]>(untrack(() => parseBlocks(value)));
  let lastEmitted = untrack(() => serializeBlocks(blocks));
  let dirty = $state(false);
  let composing = $state(false);
  let rootEl = $state<HTMLDivElement>();
  // Only the smallest unit being edited enters edit state. Every other
  // block stays a static rendering: no placeholder, no caret, no chrome.
  let activeId = $state<string | null>(null);
  let selected = $state<string[]>([]);
  let anchor = $state<string | null>(null);
  let selectionFocusId = $state<string | null>(null);
  let isBlockRangeDragging = $state(false);
  let dragIds = $state<string[] | null>(null);
  let dropTarget = $state<{ id: string; after: boolean } | null>(null);
  type Menu = { kind: 'slash' | 'turn' | 'batch'; blockId: string; query: string; index: number; top: number; left: number };
  type ToolbarMode = 'format' | 'turn' | 'color' | 'link';
  type ToolbarState = {
    blockId: string;
    top: number;
    left: number;
    placement: 'above' | 'below';
    bookmark: InlineBookmark;
    marks: InlineSelectionState;
    mode: ToolbarMode;
  };
  type GroupOverlay = { key: string; ids: string[]; top: number; height: number; showCount: boolean };
  const EMPTY_MARKS: InlineSelectionState = {
    bold: false, italic: false, underline: false, strike: false, code: false,
    link: false, hasLink: false, href: '', textColor: '', highlight: '', hasAnyFormat: false,
  };
  const NON_INLINE_TYPES = new Set<BlockType>(['code', 'raw', 'divider']);
  const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
    paragraph: '段落', heading: '标题', bullet: '无序列表', numbered: '有序列表',
    todo: '待办', quote: '引用', code: '代码块', divider: '分割线', callout: '提示框', raw: '原始区块',
  };
  let menu = $state<Menu | null>(null);
  let menuEl = $state<HTMLDivElement | undefined>(undefined);
  let toolbar = $state<ToolbarState | null>(null);
  let toolbarEl = $state<HTMLDivElement | undefined>(undefined);
  let linkInputEl = $state<HTMLInputElement | undefined>(undefined);
  let linkDraft = $state('');
  let linkError = $state('');
  let lastHighlightId = $state(DEFAULT_QUICK_HIGHLIGHT_ID);
  let groupOverlays = $state<GroupOverlay[]>([]);
  let pointerSelecting = false;
  let dragSelect = {
    phase: 'idle' as 'idle' | 'tracking' | 'block-range',
    pointerId: -1,
    startBlockId: '',
    startIndex: -1,
    startX: 0,
    startY: 0,
    lastHoverIndex: -1,
  };
  let repositionRaf = 0;
  let destroyed = false;
  let commitTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => {
    destroyed = true;
    clearTimeout(commitTimer);
    if (repositionRaf) cancelAnimationFrame(repositionRaf);
    clearLinkHighlight();
  });

  const selectedSet = $derived(new Set(selected));
  const selectedBlocks = $derived(blocks.filter(b => selectedSet.has(b.id)));
  const selectedHasList = $derived(selectedBlocks.some(b => ['bullet', 'numbered', 'todo'].includes(b.type)));
  const selectedAllTodo = $derived(selectedBlocks.length > 0 && selectedBlocks.every(b => b.type === 'todo'));
  const selectedAllTodoChecked = $derived(selectedAllTodo && selectedBlocks.every(b => !!b.checked));
  const singleMenuRun = $derived(menu?.kind === 'turn' ? findContiguousSameTypeRun(blocks, menu.blockId) : []);
  const singleMenuBlock = $derived(menu?.kind === 'turn' ? blocks.find(b => b.id === menu!.blockId) : undefined);

  function measureGroupOverlays() {
    if (!rootEl || selected.length < 2) {
      if (groupOverlays.length) groupOverlays = [];
      return;
    }
    const sel = new Set(selected);
    const runs: string[][] = [];
    let currentRun: string[] = [];
    for (const block of blocks) {
      if (sel.has(block.id)) {
        currentRun.push(block.id);
      } else if (currentRun.length) {
        runs.push(currentRun);
        currentRun = [];
      }
    }
    if (currentRun.length) runs.push(currentRun);

    const next: GroupOverlay[] = [];
    for (let r = 0; r < runs.length; r++) {
      const ids = runs[r];
      const firstEl = rootEl.querySelector<HTMLElement>(`:scope > .block-row[data-block-id="${CSS.escape(ids[0])}"]`);
      const lastEl = rootEl.querySelector<HTMLElement>(`:scope > .block-row[data-block-id="${CSS.escape(ids[ids.length - 1])}"]`);
      if (!firstEl || !lastEl) continue;
      const top = firstEl.offsetTop;
      const height = Math.max(28, (lastEl.offsetTop + lastEl.offsetHeight) - top);
      next.push({ key: `${ids[0]}:${ids[ids.length - 1]}`, ids, top, height, showCount: r === 0 });
    }
    groupOverlays = next;
  }

  function clearBlockSelection() {
    selected = [];
    anchor = null;
    selectionFocusId = null;
    groupOverlays = [];
  }

  function clearLinkHighlight() {
    clearInstanceLinkHighlight(linkHighlightOwner);
  }
  function setLinkHighlight(range: Range) {
    setInstanceLinkHighlight(linkHighlightOwner, range);
  }
  function dismissToolbar() {
    clearLinkHighlight();
    toolbar = null;
    linkDraft = '';
    linkError = '';
  }

  $effect(() => {
    const next = value;
    untrack(() => {
      if (next === lastEmitted) return;
      // External load/update replaces the block list; local drafts are only
      // kept while the host echoes our own serialization back.
      blocks = parseBlocks(next);
      lastEmitted = serializeBlocks(blocks);
      clearBlockSelection();
      menu = null; dirty = false; activeId = null;
      dismissToolbar();
    });
  });
  $effect(() => onDraftChange(dirty || composing));
  $effect(() => {
    void selected;
    void blocks;
    void activeTheme;
    if (selected.length < 2) {
      if (groupOverlays.length) groupOverlays = [];
      return;
    }
    void tick().then(measureGroupOverlays);
    if (!rootEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureGroupOverlays());
    ro.observe(rootEl);
    return () => ro.disconnect();
  });
  $effect(() => {
    if (!toolbar) return;
    const onViewportChange = () => {
      if (repositionRaf) return;
      repositionRaf = requestAnimationFrame(() => {
        repositionRaf = 0;
        repositionToolbar();
      });
    };
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });
    window.addEventListener('resize', onViewportChange, { passive: true });
    return () => {
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
      if (repositionRaf) { cancelAnimationFrame(repositionRaf); repositionRaf = 0; }
    };
  });

  const numbers = $derived.by(() => {
    const map = new Map<string, number>();
    const counters = new Map<number, number>();
    for (const block of blocks) {
      if (block.type === 'numbered') {
        const key = block.indent || 0;
        counters.set(key, (counters.get(key) || 0) + 1);
        for (const k of [...counters.keys()]) if (k > key) counters.delete(k);
        map.set(block.id, counters.get(key)!);
      } else if (!['bullet', 'todo'].includes(block.type)) counters.clear();
    }
    return map;
  });

  type SlashInsertType = BlockType | 'table' | 'toggle' | MediaKind;
  const SLASH_ONLY_TYPES = new Set<SlashInsertType>(['table', 'toggle', 'image', 'video', 'audio', 'file']);
  const MENU_ITEMS: Array<{ type: SlashInsertType; icon: string; label: string; hint: string; keywords: string }> = [
    { type: 'paragraph', icon: 'T', label: '文本', hint: '普通段落', keywords: 'text paragraph wenben' },
    { type: 'heading', icon: 'H1', label: '一级标题', hint: '# 空格', keywords: 'heading h1 biaoti' },
    { type: 'bullet', icon: '•', label: '无序列表', hint: '- 空格', keywords: 'bullet list liebiao' },
    { type: 'numbered', icon: '1.', label: '有序列表', hint: '1. 空格', keywords: 'numbered ordered liebiao' },
    { type: 'todo', icon: '☑', label: '待办', hint: '- [ ] 空格', keywords: 'todo task daiban' },
    { type: 'quote', icon: '❝', label: '引用', hint: '> 空格', keywords: 'quote yinyong' },
    { type: 'callout', icon: '💡', label: '提示框', hint: '突出显示', keywords: 'callout tishi' },
    { type: 'code', icon: '</>', label: '代码块', hint: '``` 回车', keywords: 'code daima' },
    { type: 'divider', icon: '—', label: '分割线', hint: '--- 回车', keywords: 'divider fenge' },
    { type: 'table', icon: '▦', label: '表格', hint: '结构化表格', keywords: 'table biaoge' },
    { type: 'toggle', icon: '▸', label: '折叠块', hint: '可展开收起，支持嵌套', keywords: 'toggle collapse fold expand zhedie zd accordion 折叠 收起 展开' },
    { type: 'image', icon: '▣', label: '图片', hint: '上传或网络图片', keywords: 'image img photo pic tupian tp' },
    { type: 'video', icon: '▷', label: '视频', hint: '上传或网络视频', keywords: 'video movie clip shipin sp mp4' },
    { type: 'audio', icon: '♫', label: '音频', hint: '上传或网络音频', keywords: 'audio sound music yinpin yp mp3' },
    { type: 'file', icon: '◫', label: '附件', hint: 'PDF / ZIP 等文件', keywords: 'file attachment fujian fj pdf zip doc' },
  ];
  const menuItems = $derived.by(() => {
    const current = menu;
    if (!current) return [];
    const query = current.query.toLowerCase();
    return MENU_ITEMS
      .filter(item =>
        (current.kind === 'slash' || !SLASH_ONLY_TYPES.has(item.type)) &&
        (item.type !== 'toggle' || Boolean(onInsertToggle)) &&
        (!query || item.label.toLowerCase().includes(query) || item.keywords.includes(query))
      )
      .map(item => item.type === 'toggle' && toggleDisabled
        ? { ...item, hint: '已达最大 6 层嵌套', disabled: true }
        : { ...item, disabled: false }
      );
  });

  function editableOf(id: string) {
    return rootEl?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] .editable`);
  }
  function syncBlock(id: string) {
    const el = editableOf(id);
    const block = blocks.find(b => b.id === id);
    if (!el || !block || block.type === 'code' || block.type === 'raw') return;
    const text = readInlineDom(el).replace(/\n$/, '');
    // Mark the DOM as already showing this markdown so the render action
    // does not rewrite innerHTML under the caret while typing.
    el.dataset.md = text;
    if (text !== block.text) blocks = setBlockText(blocks, id, text);
  }
  function commit() {
    clearTimeout(commitTimer);
    if (destroyed || (rootEl && !rootEl.isConnected)) return false;
    const text = serializeBlocks(blocks);
    if (text === lastEmitted) { dirty = false; return true; }
    try {
      if (onChange(text) === false) { dirty = true; return false; }
      lastEmitted = text; dirty = false; return true;
    } catch { dirty = true; return false; }
  }
  function scheduleCommit() {
    dirty = true;
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, 700);
  }
  function detachForSectionRemoval() {
    clearTimeout(commitTimer);
    lastEmitted = serializeBlocks(blocks);
    dirty = false;
    activeId = null;
    clearBlockSelection();
    dismissToolbar();
    menu = null;
  }
  export function flush() { if (composing) return false; return commit(); }
  export function hasDraft() { return dirty || composing; }
  export function getBlocks() { return blocks.map(b => ({ ...b })); }
  export async function focus(where?: 'start' | 'end') {
    if (!blocks.length) return;
    if (where === 'end') await focusBlock(blocks[blocks.length - 1].id, 'end');
    else if (where === 'start') await focusBlock(blocks[0].id, 'start');
    else await focusBlock(blocks[0].id, 'end');
  }
  export async function focusAt(blockIndex: number, offset: 'start' | 'end' | number = 'end') {
    await tick();
    if (!blocks.length) return;
    const raw = blockIndex < 0 ? blocks.length + blockIndex : blockIndex;
    let idx = raw;
    let targetOffset = offset;
    if (raw < 0) { idx = 0; targetOffset = 'start'; }
    else if (raw >= blocks.length) { idx = blocks.length - 1; targetOffset = 'end'; }
    await focusBlock(blocks[idx].id, targetOffset);
  }
  export function appendEmptyLine() {
    if (readonly) return false;
    if (activeId) syncBlock(activeId);
    const last = blocks.at(-1);
    if (last && last.type === 'paragraph' && last.text === '') {
      void focusBlock(last.id, 'start');
      return true;
    }
    const snapshot = blocks;
    const created = createBlock('paragraph', '');
    blocks = [...blocks, created];
    if (!commit()) {
      blocks = snapshot;
      return false;
    }
    void focusBlock(created.id, 'start');
    return true;
  }

  async function focusBlock(id: string, where: 'start' | 'end' | number = 'start') {
    const target = blocks.find(b => b.id === id);
    if (target?.type === 'raw') {
      activeId = null;
      selected = [id];
      anchor = id;
      selectionFocusId = id;
      await tick();
      rootEl?.focus({ preventScroll: true });
      return;
    }
    activeId = id;
    await tick();
    const el = editableOf(id) ||
      rootEl?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"] textarea, [data-block-id="${CSS.escape(id)}"] .divider`);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (el instanceof HTMLTextAreaElement) {
      const len = el.value.length;
      const pos = where === 'end' ? len : where === 'start' ? 0 : Math.max(0, Math.min(len, where));
      el.setSelectionRange(pos, pos);
      return;
    }
    if (!el.classList.contains('editable')) return;
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    const toStart = where === 'start' || where === 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let remaining = where === 'end' ? Infinity : where === 'start' ? 0 : where;
    let node: Node | null = null;
    let lastText: Text | null = null;
    while ((node = walker.nextNode())) {
      const textNode = node as Text;
      lastText = textNode;
      const length = textNode.data.length;
      if (remaining <= length) { range.setStart(textNode, remaining); break; }
      remaining -= length;
    }
    if (!node) {
      if (!toStart && lastText && !el.querySelector('img')) {
        range.setStart(lastText, lastText.data.length);
        range.collapse(true);
      } else {
        range.selectNodeContents(el);
        range.collapse(toStart);
      }
    } else {
      range.collapse(true);
    }
    selection.removeAllRanges();
    selection.addRange(range);
  }
  function caretPlainOffset(el: HTMLElement) {
    const range = selectedInlineRange(el);
    if (!range) return 0;
    const probe = document.createRange();
    probe.selectNodeContents(el);
    probe.setEnd(range.startContainer, range.startOffset);
    return probe.toString().length;
  }
  function splitAtCaret(block: Block, el: HTMLElement) {
    const range = selectedInlineRange(el);
    if (!range) return;
    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(el);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const afterRange = document.createRange();
    afterRange.selectNodeContents(el);
    afterRange.setStart(range.endContainer, range.endOffset);
    const wrap = (r: Range) => {
      const div = document.createElement('div');
      div.append(r.cloneContents());
      return readInlineDom(div).replace(/\n$/, '');
    };
    const result = splitBlock(blocks, block.id, wrap(beforeRange), wrap(afterRange));
    blocks = result.blocks;
    commit();
    void focusBlock(result.focusId, 'start');
  }
  function openMenu(kind: Menu['kind'], block: Block, anchorEl: HTMLElement) {
    dismissToolbar();
    const rootRect = rootEl!.getBoundingClientRect();
    const rect = anchorEl.getBoundingClientRect();
    const menuWidth = Math.min(280, Math.max(180, window.innerWidth - 24));
    const desiredLeft = rect.left - rootRect.left;
    const maxLeft = window.innerWidth - 12 - menuWidth - rootRect.left;
    menu = {
      kind,
      blockId: block.id,
      query: '',
      index: 0,
      top: rect.bottom - rootRect.top + 4,
      left: Math.max(-rootRect.left + 12, Math.min(desiredLeft, maxLeft)),
    };
  }
  function splitAroundBlock(blockId: string, dropCurrent: boolean): MarkdownSplit | undefined {
    const idx = blocks.findIndex(b => b.id === blockId);
    if (idx < 0) return undefined;
    const before = dropCurrent ? blocks.slice(0, idx) : blocks.slice(0, idx + 1);
    const after = blocks.slice(idx + 1);
    return {
      beforeText: before.length ? serializeBlocks(before) : '',
      afterText: after.length ? serializeBlocks(after) : '',
    };
  }
  function chooseMenu(item: (typeof MENU_ITEMS)[number] & { disabled?: boolean }) {
    if (item.disabled) return;
    const target = menu;
    menu = null;
    if (!target) return;
    syncBlock(target.blockId);
    if (item.type === 'table') {
      const split = onInsertTable ? splitAroundBlock(target.blockId, true) : undefined;
      if (split) {
        onInsertTable?.(split);
      } else {
        blocks = setBlockText(blocks, target.blockId, '');
        commit();
        onInsertTable?.();
      }
      return;
    }
    if (item.type === 'toggle') {
      const split = onInsertToggle ? splitAroundBlock(target.blockId, true) : undefined;
      if (split) {
        onInsertToggle?.(split);
      } else {
        blocks = setBlockText(blocks, target.blockId, '');
        commit();
        onInsertToggle?.();
      }
      return;
    }
    if (item.type === 'image' || item.type === 'video' || item.type === 'audio' || item.type === 'file') {
      const split = splitAroundBlock(target.blockId, true);
      if (onInsertMedia) {
        onInsertMedia(item.type, split);
      }
      return;
    }
    const props = item.type === 'heading' ? { level: 1 } : {};
    blocks = convertBlock(blocks, target.blockId, item.type, props);
    if (target.kind === 'slash') blocks = setBlockText(blocks, target.blockId, '');
    commit();
    void focusBlock(target.blockId, 'end');
  }
  function insertBelow(block: Block) {
    syncBlock(block.id);
    const index = blocks.findIndex(b => b.id === block.id);
    const created = createBlock('paragraph', '');
    blocks = [...blocks.slice(0, index + 1), created, ...blocks.slice(index + 1)];
    commit();
    void focusBlock(created.id, 'start');
  }
  function removeBlocks(ids: string[]) {
    if (!ids.length) return;
    const idSet = new Set(ids);
    const firstIndex = Math.min(...ids.map(id => blocks.findIndex(b => b.id === id)).filter(i => i >= 0));
    const remaining = blocks.filter(b => !idSet.has(b.id));
    if (!remaining.length && onRemoveSection?.()) {
      detachForSectionRemoval();
      return;
    }
    blocks = remaining.length ? remaining : [createBlock('paragraph', '')];
    clearBlockSelection();
    commit();
    void focusBlock(blocks[Math.min(firstIndex, blocks.length - 1)].id, 'start');
  }
  function duplicateBlocks(ids: string[]) {
    if (!ids.length) return;
    const ordered = normalizeSelectedIds(ids);
    const lastIndex = Math.max(...ordered.map(id => blocks.findIndex(b => b.id === id)));
    const orderedSet = new Set(ordered);
    const copies = blocks.filter(b => orderedSet.has(b.id)).map(b => ({ ...b, id: createBlock('paragraph').id }));
    blocks = [...blocks.slice(0, lastIndex + 1), ...copies, ...blocks.slice(lastIndex + 1)];
    selected = copies.map(b => b.id);
    anchor = copies[0]?.id ?? null;
    selectionFocusId = copies.at(-1)?.id ?? null;
    commit();
    void tick().then(measureGroupOverlays);
  }

  function onInput(block: Block, event: Event) {
    if (composing) return;
    const el = event.currentTarget as HTMLElement;
    ensureInlineCaret(el);
    syncBlock(block.id);
    const current = blocks.find(b => b.id === block.id)!;
    // Slash menu: '/' as the whole block opens it, following text filters.
    if (current.type === 'paragraph' && current.text.startsWith('/')) {
      if (!menu || menu.blockId !== block.id) openMenu('slash', block, el);
      if (menu) { menu.query = current.text.slice(1); menu.index = 0; }
      scheduleCommit();
      return;
    }
    if (menu?.kind === 'slash') menu = null;
    // Markdown shortcut conversion, e.g. "# " becomes a heading.
    if (current.type === 'paragraph') {
      const shortcut = markdownShortcut(el.textContent || '');
      if (shortcut && shortcut.type !== 'divider' && shortcut.type !== 'code') {
        blocks = setBlockText(convertBlock(blocks, block.id, shortcut.type, shortcut.props), block.id, '');
        commit();
        void focusBlock(block.id, 'start');
        return;
      }
    }
    scheduleCommit();
  }

  function onKeydown(block: Block, event: KeyboardEvent) {
    if (readonly || event.isComposing || composing || event.keyCode === 229) return;
    const el = event.currentTarget as HTMLElement;
    const mod = event.metaKey || event.ctrlKey;
    if (menu) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        menu.index = (menu.index + delta + menuItems.length) % Math.max(1, menuItems.length);
        return;
      }
      if (event.key === 'Enter' && menuItems[menu.index]) { event.preventDefault(); chooseMenu(menuItems[menu.index]); return; }
      if (event.key === 'Escape') { event.preventDefault(); menu = null; return; }
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (toolbar && (toolbar.mode === 'turn' || toolbar.mode === 'color')) {
        toolbar = { ...toolbar, mode: 'format' };
        return;
      }
      syncBlock(block.id);
      commit();
      activeId = null;
      dismissToolbar();
      el.blur();
      return;
    }
    if (mod && (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y') && onHistoryTravel) {
      event.preventDefault();
      syncBlock(block.id);
      onHistoryTravel(event.key.toLowerCase() === 'y' || event.shiftKey ? 'redo' : 'undo');
      return;
    }
    // Two-stage Cmd/Ctrl+A: 1st selects block text natively; 2nd selects all blocks in this editor
    if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'a') {
      const range = selectedInlineRange(el);
      const totalLen = (el.textContent || '').length;
      const bm = range ? captureInlineBookmark(el, range) : null;
      if (totalLen === 0 || (bm && bm.start === 0 && bm.end >= totalLen)) {
        event.preventDefault();
        syncBlock(block.id);
        commit();
        activeId = null;
        el.blur();
        window.getSelection()?.removeAllRanges();
        dismissToolbar();
        selected = blocks.map(b => b.id);
        anchor = blocks[0]?.id ?? null;
        selectionFocusId = blocks[blocks.length - 1]?.id ?? null;
        rootEl?.focus({ preventScroll: true });
        void tick().then(measureGroupOverlays);
      }
      return;
    }
    const lowerKey = event.key.toLowerCase();
    if (mod && !event.shiftKey && !event.altKey && ['b', 'i', 'u', 'e'].includes(lowerKey)) {
      event.preventDefault();
      applyInlineFormat(block.id, lowerKey === 'b' ? 'bold' : lowerKey === 'i' ? 'italic' : lowerKey === 'u' ? 'underline' : 'code');
      return;
    }
    if (mod && event.shiftKey && !event.altKey && lowerKey === 'x') {
      event.preventDefault();
      applyInlineFormat(block.id, 'strike');
      return;
    }
    if (mod && event.shiftKey && !event.altKey && lowerKey === 'h') {
      event.preventDefault();
      applyInlineFormat(block.id, 'highlight', lastHighlightId);
      return;
    }
    if (mod && !event.shiftKey && !event.altKey && event.key === '\\') {
      const range = selectedInlineRange(el);
      if (range && !range.collapsed) {
        event.preventDefault();
        clearFormatFromToolbar();
      }
      return;
    }
    if (mod && !event.shiftKey && !event.altKey && lowerKey === 'k') {
      const range = selectedInlineRange(el);
      if (range && !range.collapsed) {
        event.preventDefault();
        void openLinkEditor(block.id);
      }
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      syncBlock(block.id);
      const current = blocks.find(b => b.id === block.id)!;
      const shortcut = current.type === 'paragraph' ? markdownShortcut(current.text) : null;
      if (shortcut && (shortcut.type === 'divider' || shortcut.type === 'code')) {
        blocks = setBlockText(convertBlock(blocks, block.id, shortcut.type, shortcut.props), block.id, '');
        if (shortcut.type === 'divider') {
          const created = createBlock('paragraph', '');
          const index = blocks.findIndex(b => b.id === block.id);
          blocks = [...blocks.slice(0, index + 1), created, ...blocks.slice(index + 1)];
          commit();
          void focusBlock(created.id, 'start');
        } else { commit(); void focusBlock(block.id, 'start'); }
        return;
      }
      if (block.type === 'code') return; // textarea handles its own Enter
      splitAtCaret(block, el);
      return;
    }
    if (event.key === 'Backspace') {
      const range = selectedInlineRange(el);
      const atStart = range ? inlineRangeAtBoundary(el, range, 'start') : isEmptyInlineDom(el);
      if (atStart) {
        event.preventDefault();
        syncBlock(block.id);
        const index = blocks.findIndex(b => b.id === block.id);
        const current = blocks[index];
        const prev = index > 0 ? blocks[index - 1] : null;
        if (prev && (prev.type === 'code' || prev.type === 'divider' || prev.type === 'raw') && event.repeat) {
          return;
        }
        const result = mergeBlockBackward(blocks, block.id);
        if (result) {
          const focusTarget = result.blocks.find(b => b.id === result.focusId);
          const targetWhere =
            result.focusId === block.id
              ? 'start'
              : (current?.text === '' || focusTarget?.type === 'code')
                ? 'end'
                : inlinePlainLength(result.caretText);
          blocks = result.blocks;
          commit();
          void focusBlock(result.focusId, targetWhere);
        } else if (prev?.type === 'raw' && !event.repeat) {
          activeId = null;
          el.blur();
          selected = [prev.id];
          anchor = prev.id;
          selectionFocusId = prev.id;
          rootEl?.focus({ preventScroll: true });
        } else if (index === 0 && onBackspaceAtStart) {
          if (onBackspaceAtStart(blocks.map(b => ({ ...b })), event.repeat)) {
            detachForSectionRemoval();
          }
        }
      }
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      syncBlock(block.id);
      const offset = caretPlainOffset(el);
      blocks = indentBlock(blocks, block.id, event.shiftKey ? -1 : 1);
      commit();
      void focusBlock(block.id, offset);
      return;
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !event.shiftKey && !event.altKey && !mod) {
      const range = selectedInlineRange(el);
      const isLeft = event.key === 'ArrowLeft';
      const atEdge = range
        ? inlineRangeAtBoundary(el, range, isLeft ? 'start' : 'end')
        : isEmptyInlineDom(el);
      if (atEdge) {
        const index = blocks.findIndex(b => b.id === block.id);
        const target = isLeft ? blocks[index - 1] : blocks[index + 1];
        if (target) {
          event.preventDefault();
          syncBlock(block.id);
          void focusBlock(target.id, isLeft ? 'end' : 'start');
        } else if (onNavigateBoundary) {
          syncBlock(block.id);
          commit();
          if (onNavigateBoundary(isLeft ? 'up' : 'down', isLeft ? 'end' : 'start')) {
            event.preventDefault();
          }
        }
      }
      return;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const range = selectedInlineRange(el);
      if (!range) return;
      const index = blocks.findIndex(b => b.id === block.id);
      if (event.shiftKey) {
        const bm = captureInlineBookmark(el, range);
        const totalLen = (el.textContent || '').length;
        const hitBoundary = event.key === 'ArrowUp'
          ? (bm !== null && bm.start === 0)
          : (bm !== null && bm.end >= totalLen);
        const adj = event.key === 'ArrowUp' ? blocks[index - 1] : blocks[index + 1];
        if (hitBoundary && adj) {
          event.preventDefault();
          syncBlock(block.id);
          commit();
          activeId = null;
          el.blur();
          window.getSelection()?.removeAllRanges();
          dismissToolbar();
          anchor = block.id;
          selectionFocusId = adj.id;
          selected = event.key === 'ArrowUp' ? [adj.id, block.id] : [block.id, adj.id];
          rootEl?.focus({ preventScroll: true });
          void tick().then(measureGroupOverlays);
        }
        return;
      }
      if (!range.collapsed) return;
      const isEmpty = isEmptyInlineDom(el);
      const caretRect = range.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const lineHeight = Math.max(
        caretRect.height || 0,
        parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 15) * 1.35 || 24,
      );
      const padTop = parseFloat(cs.paddingTop) || 0;
      const padBottom = parseFloat(cs.paddingBottom) || 0;
      const zeroCaret = caretRect.top === 0 && caretRect.bottom === 0 && caretRect.height === 0;
      const atFirstLine = isEmpty || zeroCaret || (caretRect.top - (elRect.top + padTop) < lineHeight * 0.7);
      const atLastLine = isEmpty || zeroCaret || ((elRect.bottom - padBottom) - caretRect.bottom < lineHeight * 0.7);
      const target = event.key === 'ArrowUp' ? (atFirstLine ? blocks[index - 1] : null) : (atLastLine ? blocks[index + 1] : null);
      if (target) {
        event.preventDefault();
        syncBlock(block.id);
        void focusBlock(target.id, caretPlainOffset(el));
      } else if (onNavigateBoundary && ((event.key === 'ArrowUp' && atFirstLine && index === 0) || (event.key === 'ArrowDown' && atLastLine && index === blocks.length - 1))) {
        const offset = caretPlainOffset(el);
        syncBlock(block.id);
        commit();
        if (onNavigateBoundary(event.key === 'ArrowUp' ? 'up' : 'down', offset)) {
          event.preventDefault();
        }
      }
    }
  }

  function onPaste(block: Block, event: ClipboardEvent) {
    if (readonly || block.type === 'code') return;
    if (onPasteMedia && isClipboardMediaOnlyPaste(event.clipboardData)) {
      event.preventDefault();
      event.stopPropagation();
      syncBlock(block.id);
      const currentBlock = blocks.find(b => b.id === block.id);
      const dropCurrent = Boolean(currentBlock && currentBlock.type === 'paragraph' && currentBlock.text === '');
      const files = Array.from(event.clipboardData?.files || []).map(normalizePastedFile);
      if (files.length) {
        onPasteMedia(files, splitAroundBlock(block.id, dropCurrent));
      }
      return;
    }
    const text = event.clipboardData?.getData('text/plain') || '';
    const html = event.clipboardData?.getData('text/html') || '';
    const el = event.currentTarget as HTMLElement;
    const range = selectedInlineRange(el);
    if (!range) return;
    event.preventDefault();
    if (text.includes('\n')) {
      // Multi-line paste becomes real blocks, not one blob.
      syncBlock(block.id);
      const pasted = parseBlocks(text);
      const index = blocks.findIndex(b => b.id === block.id);
      const current = blocks[index];
      const replacement = current.text === '' ? pasted : [current, ...pasted];
      blocks = [...blocks.slice(0, index), ...replacement, ...blocks.slice(index + 1)];
      commit();
      void focusBlock(pasted.at(-1)!.id, 'end');
      return;
    }
    if (html) {
      const result = insertInlineFragment(el, range, safeInlineFragment(el, html));
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(result);
    } else {
      document.execCommand('insertText', false, text);
    }
    syncBlock(block.id);
    scheduleCommit();
  }

  function blockTurnKey(block: Block | undefined): BlockTurnKey {
    if (!block) return 'paragraph';
    if (block.type === 'heading') {
      const level = Math.min(3, Math.max(1, block.level || 1));
      return `heading-${level}` as BlockTurnKey;
    }
    if (block.type === 'bullet' || block.type === 'numbered' || block.type === 'todo' || block.type === 'quote' || block.type === 'callout') {
      return block.type;
    }
    return 'paragraph';
  }

  function resolveEditableSelection(selection: Selection | null): { blockId: string; el: HTMLElement; range: Range } | null {
    if (!rootEl || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
    const rawRange = selection.getRangeAt(0);
    if (rawRange.collapsed) return null;
    if (!rootEl.contains(rawRange.startContainer) || !rootEl.contains(rawRange.endContainer)) return null;

    const editableOfNode = (node: Node | null): HTMLElement | null => {
      if (!node) return null;
      const elem = node.nodeType === 1 ? (node as Element) : node.parentElement;
      const found = elem?.closest?.('.editable') as HTMLElement | null;
      return found && rootEl!.contains(found) ? found : null;
    };

    const startEditable = editableOfNode(rawRange.startContainer);
    const endEditable = editableOfNode(rawRange.endContainer);
    if (startEditable && startEditable === endEditable && containsInlineRange(startEditable, rawRange)) {
      const blockId = startEditable.closest<HTMLElement>('[data-block-id]')?.dataset.blockId;
      const block = blockId ? blocks.find(b => b.id === blockId) : undefined;
      if (!block || NON_INLINE_TYPES.has(block.type)) return null;
      return { blockId: block.id, el: startEditable, range: rawRange };
    }

    // Normalize single-block triple-click ranges whose endContainer lands at offset 0 of the next sibling block,
    // while strictly rejecting genuine cross-block selections and code/raw blocks.
    const hits: Array<{ el: HTMLElement; first: Text; last: Text; startOffset: number; endOffset: number }> = [];
    for (const candidate of rootEl.querySelectorAll<HTMLElement>('.editable, pre.code-static, pre.raw, textarea.code')) {
      if (candidate.tagName === 'TEXTAREA') {
        if (rawRange.intersectsNode(candidate)) return null;
        continue;
      }
      const walker = document.createTreeWalker(candidate, NodeFilter.SHOW_TEXT);
      let first: Text | null = null;
      let last: Text | null = null;
      let startOffset = 0;
      let endOffset = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node as Text;
        if (!text.data.length || !rawRange.intersectsNode(text)) continue;
        if (text === rawRange.startContainer && rawRange.startOffset === text.data.length) continue;
        if (text === rawRange.endContainer && rawRange.endOffset === 0) continue;
        if (!first) {
          first = text;
          startOffset = text === rawRange.startContainer ? rawRange.startOffset : 0;
        }
        last = text;
        endOffset = text === rawRange.endContainer ? rawRange.endOffset : text.data.length;
      }
      if (!first || !last) continue;
      if (!candidate.classList.contains('editable')) return null;
      hits.push({ el: candidate, first, last, startOffset, endOffset });
      if (hits.length > 1) return null;
    }
    if (hits.length !== 1) return null;
    const hit = hits[0];
    const blockId = hit.el.closest<HTMLElement>('[data-block-id]')?.dataset.blockId;
    const block = blockId ? blocks.find(b => b.id === blockId) : undefined;
    if (!block || NON_INLINE_TYPES.has(block.type)) return null;
    const clamped = document.createRange();
    clamped.setStart(hit.first, hit.startOffset);
    clamped.setEnd(hit.last, hit.endOffset);
    if (clamped.collapsed) return null;
    return { blockId: block.id, el: hit.el, range: clamped };
  }

  function computeToolbarPosition(range: Range, mode: ToolbarMode): { top: number; left: number; placement: 'above' | 'below' } | null {
    const union = range.getBoundingClientRect();
    if (union.width === 0 && union.height === 0) return null;
    if (union.bottom < 0 || union.top > window.innerHeight) return null;

    const rawRects = Array.from(range.getClientRects()).filter(r => r.width > 0.5 || r.height > 0.5);
    const rects = rawRects.length ? rawRects : [union];
    const firstLineTop = rects[0].top;
    const lastLineBottom = rects[rects.length - 1].bottom;
    const topLine = rects.filter(r => Math.abs(r.top - firstLineTop) <= 4);
    const bottomLine = rects.filter(r => Math.abs(r.bottom - lastLineBottom) <= 4);
    const centerOf = (line: DOMRect[]) => {
      const minLeft = Math.min(...line.map(r => r.left));
      const maxRight = Math.max(...line.map(r => r.right));
      return (minLeft + maxRight) / 2;
    };

    const EDGE = 10;
    const GAP = 8;
    let clipTop = EDGE;
    let clipBottom = window.innerHeight - EDGE;
    for (let anc = rootEl?.parentElement; anc; anc = anc.parentElement) {
      const oy = getComputedStyle(anc).overflowY;
      if (oy === 'auto' || oy === 'scroll' || oy === 'hidden' || oy === 'clip') {
        const ar = anc.getBoundingClientRect();
        clipTop = Math.max(clipTop, ar.top + EDGE);
        clipBottom = Math.min(clipBottom, ar.bottom - EDGE);
      }
    }

    const barW = toolbarEl?.offsetWidth || (mode === 'link' ? 324 : 386);
    const barH = toolbarEl?.offsetHeight || 36;
    const spaceAbove = union.top - clipTop;
    const spaceBelow = clipBottom - union.bottom;
    const placeBelow = spaceAbove < barH + GAP && spaceBelow >= spaceAbove;
    const rawTop = placeBelow ? union.bottom + GAP : union.top - barH - GAP;
    const anchorX = placeBelow ? centerOf(bottomLine) : centerOf(topLine);
    const rootRect = rootEl?.getBoundingClientRect();
    const minX = rootRect ? Math.max(EDGE, Math.min(rootRect.left, window.innerWidth - barW - EDGE)) : EDGE;
    const maxX = Math.max(minX, window.innerWidth - barW - EDGE);
    const top = Math.max(EDGE, Math.min(rawTop, window.innerHeight - barH - EDGE));
    const left = Math.max(minX, Math.min(anchorX - barW / 2, maxX));
    return { top, left, placement: placeBelow ? 'below' : 'above' };
  }

  function repositionToolbar() {
    const current = toolbar;
    if (!current || !rootEl) return;
    const el = editableOf(current.blockId);
    if (!el) { dismissToolbar(); return; }
    let range: Range | null = null;
    if (current.mode === 'format') {
      range = resolveEditableSelection(window.getSelection())?.range ?? restoreInlineBookmark(el, current.bookmark);
    } else {
      range = restoreInlineBookmark(el, current.bookmark);
    }
    if (!range || range.collapsed) {
      if (current.mode === 'format') dismissToolbar();
      return;
    }
    const pos = computeToolbarPosition(range, current.mode);
    if (!pos) {
      if (current.mode === 'format') dismissToolbar();
      return;
    }
    if (
      Math.abs(pos.top - current.top) > 0.5 ||
      Math.abs(pos.left - current.left) > 0.5 ||
      pos.placement !== current.placement
    ) {
      toolbar = { ...current, top: pos.top, left: pos.left, placement: pos.placement };
    }
  }

  function syncToolbarFromSelection() {
    if (readonly || composing || menu || !rootEl) {
      if (toolbar) dismissToolbar();
      return;
    }
    if (toolbar && (toolbar.mode !== 'format' || toolbarEl?.contains(document.activeElement))) return;
    const resolved = resolveEditableSelection(window.getSelection());
    if (!resolved) {
      if (toolbar) dismissToolbar();
      return;
    }
    const pos = computeToolbarPosition(resolved.range, 'format');
    const bookmark = captureInlineBookmark(resolved.el, resolved.range);
    if (!pos || !bookmark) {
      if (toolbar) dismissToolbar();
      return;
    }
    const marks = inspectInlineSelection(resolved.el, resolved.range);
    const wasHidden = !toolbar;
    toolbar = {
      blockId: resolved.blockId,
      top: pos.top,
      left: pos.left,
      placement: pos.placement,
      bookmark,
      marks,
      mode: 'format',
    };
    if (wasHidden) void tick().then(repositionToolbar);
  }

  function activateAndFocusBlock(blockId: string, el: HTMLElement) {
    if (activeId !== blockId) {
      activeId = blockId;
      // Synchronously unlock contenteditable so focus + selection restoration stay in the same user gesture turn.
      el.contentEditable = 'true';
      el.tabIndex = 0;
    }
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
  }

  function refreshToolbarAfterMutation(blockId: string, el: HTMLElement, range: Range, nextMode: ToolbarMode = 'format') {
    const bookmark = captureInlineBookmark(el, range);
    const pos = computeToolbarPosition(range, nextMode);
    if (!bookmark || !pos) { dismissToolbar(); return; }
    toolbar = {
      blockId,
      top: pos.top,
      left: pos.left,
      placement: pos.placement,
      bookmark,
      marks: inspectInlineSelection(el, range),
      mode: nextMode,
    };
    void tick().then(repositionToolbar);
  }

  function applyInlineFormat(blockId: string, kind: InlineFormat, arg?: string, explicitRange?: Range | null, keepMode?: ToolbarMode) {
    if (readonly) return;
    const block = blocks.find(b => b.id === blockId);
    const el = editableOf(blockId);
    if (!block || !el || NON_INLINE_TYPES.has(block.type)) return;
    const live = resolveEditableSelection(window.getSelection());
    const range = explicitRange ?? (live?.blockId === blockId ? live.range : null) ?? restoreInlineBookmark(el, toolbar?.bookmark);
    if (!range || range.collapsed) return;
    if (kind === 'highlight' && arg) lastHighlightId = arg;
    const result = formatInlineRange(el, range, kind, arg);
    ensureInlineCaret(el);
    syncBlock(blockId);
    commit();
    activateAndFocusBlock(blockId, el);
    selectInlineRange(el, result);
    clearLinkHighlight();
    linkDraft = '';
    linkError = '';
    refreshToolbarAfterMutation(blockId, el, result, keepMode ?? 'format');
  }

  function clearFormatFromToolbar() {
    const current = toolbar;
    if (readonly || !current) return;
    const block = blocks.find(b => b.id === current.blockId);
    const el = editableOf(current.blockId);
    if (!block || !el || NON_INLINE_TYPES.has(block.type)) return;
    const live = resolveEditableSelection(window.getSelection());
    const range = (live?.blockId === current.blockId ? live.range : null) ?? restoreInlineBookmark(el, current.bookmark);
    if (!range || range.collapsed) return;
    const result = clearInlineFormatRange(el, range);
    ensureInlineCaret(el);
    syncBlock(current.blockId);
    commit();
    activateAndFocusBlock(current.blockId, el);
    selectInlineRange(el, result);
    refreshToolbarAfterMutation(current.blockId, el, result);
  }

  async function openLinkEditor(targetBlockId?: string) {
    if (readonly) return;
    const live = resolveEditableSelection(window.getSelection());
    const blockId = targetBlockId ?? live?.blockId ?? toolbar?.blockId;
    if (!blockId) return;
    const el = editableOf(blockId);
    if (!el) return;
    const range = (live?.blockId === blockId ? live.range : null) ?? restoreInlineBookmark(el, toolbar?.bookmark);
    if (!range || range.collapsed) return;
    const bookmark = captureInlineBookmark(el, range);
    const pos = computeToolbarPosition(range, 'link');
    if (!bookmark || !pos) return;
    const marks = inspectInlineSelection(el, range);
    setLinkHighlight(range);
    linkDraft = marks.href;
    linkError = '';
    toolbar = {
      blockId,
      top: pos.top,
      left: pos.left,
      placement: pos.placement,
      bookmark,
      marks,
      mode: 'link',
    };
    await tick();
    repositionToolbar();
    linkInputEl?.focus({ preventScroll: true });
    linkInputEl?.select();
  }

  function submitLinkEditor() {
    const current = toolbar;
    if (!current || current.mode !== 'link') return;
    const trimmed = linkDraft.trim();
    if (!trimmed) {
      if (current.marks.hasLink) {
        removeLinkEditor();
        return;
      }
      linkError = '请输入链接地址';
      linkInputEl?.focus({ preventScroll: true });
      return;
    }
    const normalized = normalizeInlineHref(trimmed);
    if (!normalized) {
      linkError = '请输入有效的 https:// 或 http:// 链接';
      linkInputEl?.focus({ preventScroll: true });
      return;
    }
    const el = editableOf(current.blockId);
    if (!el) { dismissToolbar(); return; }
    const restored = restoreInlineBookmark(el, current.bookmark);
    if (!restored || restored.collapsed) { dismissToolbar(); return; }
    applyInlineFormat(current.blockId, 'link', normalized, restored);
  }

  function removeLinkEditor() {
    const current = toolbar;
    if (!current) return;
    const el = editableOf(current.blockId);
    if (!el) { dismissToolbar(); return; }
    const restored = restoreInlineBookmark(el, current.bookmark);
    if (!restored || restored.collapsed) { dismissToolbar(); return; }
    applyInlineFormat(current.blockId, 'link', '', restored);
  }

  function cancelLinkEditor() {
    const current = toolbar;
    clearLinkHighlight();
    linkError = '';
    if (!current) return;
    const el = editableOf(current.blockId);
    if (!el) { dismissToolbar(); return; }
    const restored = restoreInlineBookmark(el, current.bookmark);
    if (activeId === current.blockId) el.focus({ preventScroll: true });
    if (restored && !restored.collapsed) {
      selectInlineRange(el, restored);
      const pos = computeToolbarPosition(restored, 'format');
      if (pos) {
        toolbar = { ...current, mode: 'format', top: pos.top, left: pos.left, placement: pos.placement };
        void tick().then(repositionToolbar);
        return;
      }
    }
    dismissToolbar();
  }

  function toggleTurnMenuFromToolbar() {
    const current = toolbar;
    if (!current) return;
    toolbar = { ...current, mode: current.mode === 'turn' ? 'format' : 'turn' };
  }

  function toggleColorMenuFromToolbar() {
    const current = toolbar;
    if (!current) return;
    toolbar = { ...current, mode: current.mode === 'color' ? 'format' : 'color' };
  }

  function quickHighlightFromToolbar() {
    const current = toolbar;
    if (!current) return;
    const nextArg = current.marks.highlight ? '' : lastHighlightId;
    applyInlineFormat(current.blockId, 'highlight', nextArg, null, 'format');
  }

  async function turnBlockFromToolbar(key: BlockTurnKey) {
    const current = toolbar;
    if (readonly || !current) return;
    const blockId = current.blockId;
    const bookmark = current.bookmark;
    const type: BlockType = key.startsWith('heading-') ? 'heading' : (key as BlockType);
    const props: Partial<Block> = key.startsWith('heading-') ? { level: Number(key.slice(8)) } : {};
    syncBlock(blockId);
    blocks = convertBlock(blocks, blockId, type, props);
    commit();
    activeId = blockId;
    await tick();
    const el = editableOf(blockId);
    if (!el) { dismissToolbar(); return; }
    el.focus({ preventScroll: true });
    const restored = restoreInlineBookmark(el, bookmark);
    if (restored && !restored.collapsed) {
      selectInlineRange(el, restored);
      refreshToolbarAfterMutation(blockId, el, restored);
    } else {
      dismissToolbar();
    }
  }

  function onToolbarFocusOut(event: FocusEvent) {
    const current = toolbar;
    if (!current) return;
    const next = event.relatedTarget;
    if (next instanceof Node && toolbarEl?.contains(next)) return;
    const row = rootEl?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(current.blockId)}"]`);
    if (next instanceof Node && row?.contains(next)) return;
    if (activeId === current.blockId) {
      syncBlock(current.blockId);
      commit();
      activeId = null;
    }
    dismissToolbar();
  }

  function onSelectionChange() {
    if (pointerSelecting || dragSelect.phase === 'block-range' || isBlockRangeDragging) return;
    syncToolbarFromSelection();
  }

  function normalizeSelectedIds(ids: string[]) {
    const set = new Set(ids);
    return blocks.filter(b => set.has(b.id)).map(b => b.id);
  }

  function rowRects() {
    if (!rootEl) return [];
    return Array.from(rootEl.querySelectorAll<HTMLElement>(':scope > .block-row')).map((el, index) => {
      const rect = el.getBoundingClientRect();
      return { id: el.dataset.blockId || '', index, top: rect.top, bottom: rect.bottom };
    });
  }

  function exactRowIndexAtY(rects: Array<{ top: number; bottom: number }>, y: number) {
    for (let i = 0; i < rects.length; i++) {
      if (y >= rects[i].top && y <= rects[i].bottom) return i;
    }
    return -1;
  }

  function nearestRowIndexAtY(rects: Array<{ top: number; bottom: number }>, y: number) {
    if (!rects.length) return -1;
    if (y < rects[0].top) return 0;
    if (y > rects[rects.length - 1].bottom) return rects.length - 1;
    for (let i = 0; i < rects.length; i++) {
      if (y <= rects[i].bottom) return i;
      if (i + 1 < rects.length && y < rects[i + 1].top) {
        return y - rects[i].bottom <= rects[i + 1].top - y ? i : i + 1;
      }
    }
    return rects.length - 1;
  }

  function flushActiveBlock() {
    if (!activeId) return;
    const prevId = activeId;
    syncBlock(prevId);
    commit();
    const activeEl = editableOf(prevId) ||
      rootEl?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(prevId)}"] textarea, [data-block-id="${CSS.escape(prevId)}"] .divider`);
    activeEl?.blur();
    activeId = null;
  }

  function onEditorPointerDown(event: PointerEvent) {
    const target = event.target as Element | null;
    if (target && (toolbarEl?.contains(target) || menuEl?.contains(target) || target.closest('.handle, .group-handle'))) return;
    if (event.button !== 0) return;

    pointerSelecting = true;
    if (toolbar?.mode === 'format') dismissToolbar();

    if (readonly || !event.isPrimary) return;
    const row = target?.closest<HTMLElement>('.block-row');
    if (!row || !rootEl?.contains(row)) {
      if (selected.length) clearBlockSelection();
      return;
    }
    const rowId = row.dataset.blockId;
    if (!rowId) return;
    const interactiveChild = target?.closest('input, button, a, textarea');
    if (interactiveChild) return;

    if (event.shiftKey) {
      const baseId = anchor ?? activeId;
      if (baseId && (baseId !== rowId || selected.length >= 2)) {
        event.preventDefault();
        flushActiveBlock();
        window.getSelection()?.removeAllRanges();
        dismissToolbar();
        menu = null;
        const from = blocks.findIndex(b => b.id === baseId);
        const to = blocks.findIndex(b => b.id === rowId);
        if (from >= 0 && to >= 0) {
          selected = blocks.slice(Math.min(from, to), Math.max(from, to) + 1).map(b => b.id);
          anchor = baseId;
          selectionFocusId = rowId;
          pointerSelecting = false;
          rootEl.focus({ preventScroll: true });
          void tick().then(measureGroupOverlays);
        }
        return;
      }
    }

    if (selected.length && !event.metaKey && !event.ctrlKey) {
      clearBlockSelection();
    }

    if (event.detail < 2) {
      const startIndex = blocks.findIndex(b => b.id === rowId);
      if (startIndex >= 0) {
        dragSelect = {
          phase: 'tracking',
          pointerId: event.pointerId,
          startBlockId: rowId,
          startIndex,
          startX: event.clientX,
          startY: event.clientY,
          lastHoverIndex: startIndex,
        };
      }
    }
  }

  function onGlobalPointerMove(event: PointerEvent) {
    if (dragSelect.phase === 'idle' || event.pointerId !== dragSelect.pointerId) return;
    if ((event.buttons & 1) === 0) {
      onGlobalPointerUp();
      return;
    }
    const rects = rowRects();
    if (!rects.length) return;

    if (dragSelect.phase === 'tracking') {
      if (Math.hypot(event.clientX - dragSelect.startX, event.clientY - dragSelect.startY) <= 6) return;
      const startRect = rects[dragSelect.startIndex];
      if (!startRect) return;
      if (event.clientY >= startRect.top && event.clientY <= startRect.bottom) return;
      const hit = exactRowIndexAtY(rects, event.clientY);
      if (hit === -1 || hit === dragSelect.startIndex) return;

      dragSelect.phase = 'block-range';
      dragSelect.lastHoverIndex = hit;
      isBlockRangeDragging = true;
      flushActiveBlock();
      window.getSelection()?.removeAllRanges();
      dismissToolbar();
      menu = null;
      anchor = blocks[dragSelect.startIndex]?.id ?? null;
      selectionFocusId = blocks[hit]?.id ?? null;
      selected = blocks.slice(Math.min(dragSelect.startIndex, hit), Math.max(dragSelect.startIndex, hit) + 1).map(b => b.id);
      void tick().then(measureGroupOverlays);
      return;
    }

    event.preventDefault();
    const nextHit = nearestRowIndexAtY(rects, event.clientY);
    if (nextHit !== -1 && nextHit !== dragSelect.lastHoverIndex) {
      dragSelect.lastHoverIndex = nextHit;
      selectionFocusId = blocks[nextHit]?.id ?? null;
      selected = blocks.slice(Math.min(dragSelect.startIndex, nextHit), Math.max(dragSelect.startIndex, nextHit) + 1).map(b => b.id);
      void tick().then(measureGroupOverlays);
    }
  }

  function onDocumentPointerDown(event: PointerEvent) {
    const target = event.target as Node | null;
    if (toolbar && toolbar.mode !== 'format' && target && !toolbarEl?.contains(target)) {
      dismissToolbar();
    }
    if (menu && target && !menuEl?.contains(target)) {
      const elem = target instanceof Element ? target : target.parentElement;
      if (!elem?.closest('.grip, .group-grip')) {
        menu = null;
      }
    }
    if (selected.length && target && rootEl && !rootEl.contains(target)) {
      clearBlockSelection();
    }
  }

  function onGlobalPointerUp() {
    const wasBlockRange = dragSelect.phase === 'block-range';
    dragSelect.phase = 'idle';
    dragSelect.pointerId = -1;
    isBlockRangeDragging = false;
    downAt = null;
    if (wasBlockRange) {
      pointerSelecting = false;
      window.getSelection()?.removeAllRanges();
      rootEl?.focus({ preventScroll: true });
      void tick().then(measureGroupOverlays);
      return;
    }
    if (!pointerSelecting) return;
    pointerSelecting = false;
    queueMicrotask(() => syncToolbarFromSelection());
  }

  let downAt: { x: number; y: number } | null = null;
  async function activate(block: Block, event: PointerEvent) {
    if (readonly || activeId === block.id || dragSelect.phase === 'block-range' || isBlockRangeDragging) return;
    if (block.type === 'divider' || block.type === 'raw') return;
    if ((event.target as Element).closest('a, input, button, .handle, .group-handle, .format-bar')) return;
    // A drag is text selection in the static rendering, not an edit click.
    if (downAt && Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 4) return;
    if (!window.getSelection()?.isCollapsed) return;
    if (selected.length >= 2) return;
    activeId = block.id;
    await tick();
    const el = editableOf(block.id);
    if (!el) {
      rootEl?.querySelector<HTMLTextAreaElement>(`[data-block-id="${CSS.escape(block.id)}"] textarea`)?.focus({ preventScroll: true });
      return;
    }
    // Guard fast double-click race: if the browser already created a word selection inside this block, preserve it.
    const existingSelection = window.getSelection();
    if (existingSelection && !existingSelection.isCollapsed && existingSelection.rangeCount > 0) {
      const existingRange = existingSelection.getRangeAt(0);
      if (containsInlineRange(el, existingRange)) {
        const preserved = existingRange.cloneRange();
        el.focus({ preventScroll: true });
        selectInlineRange(el, preserved);
        syncToolbarFromSelection();
        return;
      }
    }
    el.focus({ preventScroll: true });
    const doc = document as any;
    const range = doc.caretRangeFromPoint?.(event.clientX, event.clientY) ||
      (() => { const pos = doc.caretPositionFromPoint?.(event.clientX, event.clientY);
        if (!pos) return null;
        const r = document.createRange(); r.setStart(pos.offsetNode, pos.offset); return r; })();
    if (range && el.contains(range.startContainer)) {
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    } else if (!selectedInlineRange(el)) {
      const fallback = document.createRange();
      fallback.selectNodeContents(el);
      fallback.collapse(isEmptyInlineDom(el));
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(fallback);
    }
  }
  function deactivate(block: Block, event: FocusEvent) {
    if (destroyed || !rootEl?.isConnected || !(event.currentTarget as HTMLElement)?.isConnected) return;
    const row = (event.currentTarget as HTMLElement).closest('.block-row');
    const related = event.relatedTarget;
    if (related instanceof Node && (row?.contains(related) || toolbarEl?.contains(related) || menuEl?.contains(related))) return;
    if (menu?.blockId === block.id) return;
    if (toolbar?.blockId === block.id && toolbar.mode !== 'format') return;
    const finish = () => {
      if (destroyed || !rootEl?.isConnected) return;
      commit();
      if (activeId === block.id) activeId = null;
      if (toolbar?.blockId === block.id) dismissToolbar();
    };
    syncBlock(block.id);
    if (related === null) {
      // Blink fires blur synchronously inside removeChild before isConnected flips or onDestroy runs.
      queueMicrotask(finish);
      return;
    }
    finish();
  }

  function selectSameTypeRun(blockId: string) {
    const run = findContiguousSameTypeRun(blocks, blockId);
    if (!run.length) return;
    flushActiveBlock();
    window.getSelection()?.removeAllRanges();
    dismissToolbar();
    menu = null;
    selected = run;
    anchor = run[0];
    selectionFocusId = run[run.length - 1];
    rootEl?.focus({ preventScroll: true });
    void tick().then(measureGroupOverlays);
  }

  function openBatchMenu(event: MouseEvent) {
    if (readonly || selected.length < 2 || !rootEl) return;
    dismissToolbar();
    const rootRect = rootEl.getBoundingClientRect();
    const gripRect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const estH = 385;
    const spaceBelow = window.innerHeight - event.clientY - 12;
    const rawTop = spaceBelow < estH && event.clientY > estH
      ? event.clientY - rootRect.top - estH
      : Math.min(event.clientY - rootRect.top + 8, Math.max(0, rootRect.height - 40));
    const top = Math.max(-rootRect.top + 10, rawTop);
    const left = Math.max(0, gripRect.right - rootRect.left + 8);
    menu = { kind: 'batch', blockId: selected[0], query: '', index: 0, top, left };
  }

  const BATCH_CONVERT_ITEMS: Array<{ key: string; label: string; type: BlockType; props?: Partial<Block> }> = [
    { key: 'paragraph', label: '正文', type: 'paragraph' },
    { key: 'heading-1', label: 'H1', type: 'heading', props: { level: 1 } },
    { key: 'heading-2', label: 'H2', type: 'heading', props: { level: 2 } },
    { key: 'heading-3', label: 'H3', type: 'heading', props: { level: 3 } },
    { key: 'bullet', label: '无序', type: 'bullet' },
    { key: 'numbered', label: '有序', type: 'numbered' },
    { key: 'todo', label: '待办', type: 'todo' },
    { key: 'quote', label: '引用', type: 'quote' },
    { key: 'callout', label: '提示', type: 'callout' },
  ];

  function batchConvert(type: BlockType, props: Partial<Block> = {}) {
    menu = null;
    const ordered = normalizeSelectedIds(selected);
    if (!ordered.length) return;
    const next = convertBlocks(blocks, ordered, type, props);
    if (next !== blocks) {
      blocks = next;
      commit();
    }
    selected = ordered;
    rootEl?.focus({ preventScroll: true });
    void tick().then(measureGroupOverlays);
  }

  function batchIndent(delta: -1 | 1) {
    menu = null;
    const ordered = normalizeSelectedIds(selected);
    if (!ordered.length) return;
    const next = indentBlocks(blocks, ordered, delta);
    if (next !== blocks) {
      blocks = next;
      commit();
    }
    selected = ordered;
    rootEl?.focus({ preventScroll: true });
    void tick().then(measureGroupOverlays);
  }

  function batchShift(delta: -1 | 1) {
    menu = null;
    const ordered = normalizeSelectedIds(selected);
    if (!ordered.length) return;
    const next = shiftBlocks(blocks, ordered, delta);
    if (next !== blocks) {
      blocks = next;
      commit();
    }
    selected = ordered;
    rootEl?.focus({ preventScroll: true });
    void tick().then(measureGroupOverlays);
  }

  function batchToggleTodos() {
    menu = null;
    const ordered = normalizeSelectedIds(selected);
    if (!ordered.length) return;
    const next = setTodosChecked(blocks, ordered, !selectedAllTodoChecked);
    if (next !== blocks) {
      blocks = next;
      commit();
    }
    selected = ordered;
    rootEl?.focus({ preventScroll: true });
    void tick().then(measureGroupOverlays);
  }

  function copySelectedBlocks(event?: ClipboardEvent) {
    const ordered = normalizeSelectedIds(selected);
    if (!ordered.length) return '';
    const orderedSet = new Set(ordered);
    const md = serializeBlocks(blocks.filter(b => orderedSet.has(b.id)));
    if (event?.clipboardData) {
      event.preventDefault();
      event.clipboardData.setData('text/plain', md);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(md).catch(() => {});
    }
    return md;
  }

  function cutSelectedBlocks(event?: ClipboardEvent) {
    const ordered = normalizeSelectedIds(selected);
    if (!ordered.length) return;
    copySelectedBlocks(event);
    removeBlocks(ordered);
  }

  function gripClick(event: MouseEvent, block: Block) {
    if (event.detail === 2) {
      const run = findContiguousSameTypeRun(blocks, block.id);
      if (run.length >= 2) {
        selectSameTypeRun(block.id);
        return;
      }
    }
    if (event.shiftKey && anchor) {
      flushActiveBlock();
      const from = blocks.findIndex(b => b.id === anchor);
      const to = blocks.findIndex(b => b.id === block.id);
      if (from >= 0 && to >= 0) {
        selected = blocks.slice(Math.min(from, to), Math.max(from, to) + 1).map(b => b.id);
        selectionFocusId = block.id;
        menu = null;
        rootEl?.focus({ preventScroll: true });
        void tick().then(measureGroupOverlays);
      }
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      flushActiveBlock();
      const next = selected.includes(block.id) ? selected.filter(id => id !== block.id) : [...selected, block.id];
      selected = normalizeSelectedIds(next);
      anchor = block.id;
      selectionFocusId = block.id;
      menu = null;
      rootEl?.focus({ preventScroll: true });
      void tick().then(measureGroupOverlays);
      return;
    }
    selected = [block.id];
    anchor = block.id;
    selectionFocusId = block.id;
    openMenu('turn', block, event.currentTarget as HTMLElement);
  }

  function dragStart(event: DragEvent, block: Block) {
    event.stopPropagation();
    if (readonly) { event.preventDefault(); return; }
    flushActiveBlock();
    if (!selected.includes(block.id)) {
      selected = [block.id];
      anchor = block.id;
      selectionFocusId = block.id;
    }
    const ordered = normalizeSelectedIds(selected);
    selected = ordered;
    dragIds = ordered;
    event.dataTransfer?.setData('text/plain', ordered.join('\n'));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  function groupDragStart(event: DragEvent) {
    event.stopPropagation();
    if (readonly || selected.length < 2) { event.preventDefault(); return; }
    flushActiveBlock();
    menu = null;
    dismissToolbar();
    const ordered = normalizeSelectedIds(selected);
    selected = ordered;
    dragIds = ordered;
    event.dataTransfer?.setData('text/plain', ordered.join('\n'));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  function dragOver(event: DragEvent, block: Block) {
    if (!dragIds) return;
    event.preventDefault();
    event.stopPropagation();
    if (dragIds.includes(block.id)) {
      dropTarget = null;
      return;
    }
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    dropTarget = { id: block.id, after: event.clientY > rect.top + rect.height / 2 };
  }

  function drop(event: DragEvent) {
    if (!dragIds) return;
    event.preventDefault();
    event.stopPropagation();
    const ids = dragIds, target = dropTarget;
    dragIds = null; dropTarget = null;
    if (!ids?.length || !target) return;
    const next = moveBlocks(blocks, ids, target.id, target.after);
    if (next === blocks) return;
    blocks = next;
    selected = normalizeSelectedIds(ids);
    commit();
    rootEl?.focus({ preventScroll: true });
    void tick().then(measureGroupOverlays);
  }

  function handleToolbarShortcuts(event: KeyboardEvent) {
    if (!toolbar || toolbar.mode === 'link') return false;
    const mod = event.metaKey || event.ctrlKey;
    const lower = event.key.toLowerCase();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (toolbar.mode === 'turn' || toolbar.mode === 'color') toolbar = { ...toolbar, mode: 'format' };
      else dismissToolbar();
      return true;
    }
    if (mod && !event.shiftKey && !event.altKey && ['b', 'i', 'u', 'e'].includes(lower)) {
      event.preventDefault();
      applyInlineFormat(toolbar.blockId, lower === 'b' ? 'bold' : lower === 'i' ? 'italic' : lower === 'u' ? 'underline' : 'code');
      return true;
    }
    if (mod && event.shiftKey && !event.altKey && lower === 'x') {
      event.preventDefault();
      applyInlineFormat(toolbar.blockId, 'strike');
      return true;
    }
    if (mod && event.shiftKey && !event.altKey && lower === 'h') {
      event.preventDefault();
      applyInlineFormat(toolbar.blockId, 'highlight', lastHighlightId);
      return true;
    }
    if (mod && !event.shiftKey && !event.altKey && event.key === '\\') {
      event.preventDefault();
      clearFormatFromToolbar();
      return true;
    }
    if (mod && !event.shiftKey && !event.altKey && lower === 'k') {
      event.preventDefault();
      void openLinkEditor(toolbar.blockId);
      return true;
    }
    return false;
  }

  function navigateFromBlock(blockId: string, direction: 'up' | 'down', offset: 'start' | 'end' | number) {
    const index = blocks.findIndex(b => b.id === blockId);
    if (index < 0) return false;
    const target = blocks[index + (direction === 'up' ? -1 : 1)];
    if (target) {
      clearBlockSelection();
      void focusBlock(target.id, offset);
      return true;
    }
    if (onNavigateBoundary) {
      commit();
      if (onNavigateBoundary(direction, offset)) {
        clearBlockSelection();
        return true;
      }
    }
    return false;
  }

  function onRootKeydown(event: KeyboardEvent) {
    if (readonly || event.isComposing || event.keyCode === 229) return;
    if ((event.target as Element)?.closest?.('textarea, input, [contenteditable="true"]')) return;
    if (handleToolbarShortcuts(event)) { event.stopPropagation(); return; }
    const mod = event.metaKey || event.ctrlKey;
    const lower = event.key.toLowerCase();

    if (event.key === 'Escape') {
      if (menu) { event.preventDefault(); event.stopPropagation(); menu = null; return; }
      if (selected.length) { event.preventDefault(); event.stopPropagation(); clearBlockSelection(); return; }
      return;
    }
    if (mod && !event.altKey && (lower === 'z' || lower === 'y') && onHistoryTravel) {
      event.preventDefault();
      event.stopPropagation();
      onHistoryTravel(lower === 'y' || event.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (mod && !event.shiftKey && !event.altKey && lower === 'a') {
      event.preventDefault();
      event.stopPropagation();
      selected = blocks.map(b => b.id);
      anchor = blocks[0]?.id ?? null;
      selectionFocusId = blocks[blocks.length - 1]?.id ?? null;
      void tick().then(measureGroupOverlays);
      return;
    }
    if (!selected.length) return;

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      removeBlocks(normalizeSelectedIds(selected));
      return;
    }
    if (mod && !event.shiftKey && !event.altKey && lower === 'd') {
      event.preventDefault();
      event.stopPropagation();
      duplicateBlocks(normalizeSelectedIds(selected));
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      batchIndent(event.shiftKey ? -1 : 1);
      return;
    }
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      event.stopPropagation();
      batchShift(event.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (event.shiftKey && !mod && !event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      event.stopPropagation();
      const baseId = anchor ?? selected[0];
      const focusId = selectionFocusId ?? selected[selected.length - 1];
      const from = blocks.findIndex(b => b.id === baseId);
      const cur = blocks.findIndex(b => b.id === focusId);
      if (from < 0 || cur < 0) return;
      const nextIdx = Math.max(0, Math.min(blocks.length - 1, cur + (event.key === 'ArrowUp' ? -1 : 1)));
      anchor = baseId;
      selectionFocusId = blocks[nextIdx].id;
      selected = blocks.slice(Math.min(from, nextIdx), Math.max(from, nextIdx) + 1).map(b => b.id);
      void tick().then(measureGroupOverlays);
      return;
    }
    if (!event.shiftKey && !event.altKey && !mod && (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const isBack = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
      const ordered = normalizeSelectedIds(selected);
      const edgeId = isBack ? ordered[0] : ordered[ordered.length - 1];
      if (edgeId && navigateFromBlock(edgeId, isBack ? 'up' : 'down', isBack ? 'end' : 'start')) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    if (event.key === 'Enter' && !mod && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      const firstId = normalizeSelectedIds(selected)[0];
      clearBlockSelection();
      if (firstId) void focusBlock(firstId, 'end');
    }
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (readonly || !toolbar || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if ((event.target as Element)?.closest?.('textarea, input, [contenteditable="true"]')) return;
    const target = event.target as Node | null;
    const sel = window.getSelection();
    const ownsSelection = !!(sel && !sel.isCollapsed && sel.anchorNode && rootEl?.contains(sel.anchorNode));
    const ownsTarget = !!(target && (rootEl?.contains(target) || toolbarEl?.contains(target) || menuEl?.contains(target)));
    if (!ownsSelection && !ownsTarget && toolbar.mode !== 'link') return;
    handleToolbarShortcuts(event);
  }

  function onRootCopy(event: ClipboardEvent) {
    if (readonly || !selected.length) return;
    if ((event.target as Element)?.closest?.('textarea, input, [contenteditable="true"]')) return;
    copySelectedBlocks(event);
  }

  function onRootCut(event: ClipboardEvent) {
    if (readonly || !selected.length) return;
    if ((event.target as Element)?.closest?.('textarea, input, [contenteditable="true"]')) return;
    cutSelectedBlocks(event);
  }
  // Render inline HTML only when the stored markdown changes from outside
  // the caret's own typing, so the caret never jumps mid-edit.
  function inlineHtml(el: HTMLElement, text: string) {
    const apply = (next: string) => {
      if (el.dataset.md !== next) {
        el.innerHTML = renderTableInline(next);
        el.dataset.md = next;
        ensureInlineCaret(el);
      }
    };
    apply(text);
    return { update: apply };
  }
</script>

<svelte:document onselectionchange={onSelectionChange} onpointerdown={onDocumentPointerDown} />
<svelte:window onkeydown={onWindowKeydown} onpointermove={onGlobalPointerMove} onpointerup={onGlobalPointerUp} onpointercancel={onGlobalPointerUp} ondragend={onGlobalPointerUp} onblur={onGlobalPointerUp} />
<div class={['block-editor', className].filter(Boolean).join(' ')} role="list" tabindex="-1" bind:this={rootEl}
  onpointerdown={onEditorPointerDown}
  onkeydown={onRootKeydown}
  oncopy={onRootCopy}
  oncut={onRootCut}
  class:readonly
  class:leading-flush={leadingFlush}
  class:has-multi-select={selected.length >= 2}
  class:is-range-selecting={isBlockRangeDragging}
  {...themeAttrs} style={rootStyle}>
  {#if !readonly && selected.length >= 2}
    {#each groupOverlays as overlay (overlay.key)}
      <div class="group-handle" style:top="{overlay.top}px" style:height="{overlay.height}px">
        <button type="button" class="group-grip" draggable="true"
          aria-label="已选 {selected.length} 个区块，拖动整组排序或点击打开批量菜单"
          title="拖动整组排序 · 点击批量操作（已选 {selected.length} 项）"
          onclick={openBatchMenu}
          ondragstart={groupDragStart}
          ondragend={() => { dragIds = null; dropTarget = null; }}>
          <span class="group-grip-inner">
            <svg class="group-dots" width="13" height="19" viewBox="0 0 13 19" fill="currentColor" aria-hidden="true">
              <circle cx="3.2" cy="3.2" r="1.75" /><circle cx="9.8" cy="3.2" r="1.75" />
              <circle cx="3.2" cy="9.5" r="1.75" /><circle cx="9.8" cy="9.5" r="1.75" />
              <circle cx="3.2" cy="15.8" r="1.75" /><circle cx="9.8" cy="15.8" r="1.75" />
            </svg>
            {#if overlay.showCount && overlay.height >= 48}
              <span class="group-count">{selected.length}</span>
            {/if}
          </span>
        </button>
      </div>
    {/each}
  {/if}
  {#each blocks as block, idx (block.id)}
    {@const isSelected = selectedSet.has(block.id)}
    {@const selPrev = isSelected && idx > 0 && selectedSet.has(blocks[idx - 1].id)}
    {@const selNext = isSelected && idx < blocks.length - 1 && selectedSet.has(blocks[idx + 1].id)}
    <div class="block-row" role="listitem" data-block-id={block.id} data-type={block.type} data-level={block.type === 'heading' ? (block.level || 1) : undefined}
      class:selected={isSelected}
      class:sel-prev={selPrev}
      class:sel-next={selNext}
      class:active={activeId === block.id}
      onpointerdown={event => downAt = { x: event.clientX, y: event.clientY }}
      onpointerup={event => activate(block, event)}
      class:drop-before={dropTarget?.id === block.id && !dropTarget.after}
      class:drop-after={dropTarget?.id === block.id && dropTarget.after}
      class:dragging={dragIds?.includes(block.id)}
      style:--renderer-block-indent={block.indent || 0}
      ondragover={event => dragOver(event, block)} ondrop={drop}>
      {#if !readonly}<div class="handle">
        <button aria-label="在下方插入" title="插入" onclick={() => insertBelow(block)}>＋</button>
        <button class="grip" draggable="true" aria-label="拖动排序，Shift 多选，双击选连续同类，点击转换" title="拖动排序 · Shift 多选 · 双击选连续同类 · 点击转换"
          onclick={event => gripClick(event, block)}
          ondragstart={event => dragStart(event, block)}
          ondragend={() => { dragIds = null; dropTarget = null; }}>⠿</button>
      </div>{/if}
      {#if block.type === 'divider'}
        <div class="divider" role="button" tabindex={readonly ? -1 : 0} aria-label="分割线，退格删除"
          onkeydown={event => {
            if (event.key === 'Backspace' || event.key === 'Delete') { event.preventDefault(); removeBlocks([block.id]); return; }
            if (!event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey && (event.key === 'ArrowUp' || event.key === 'ArrowLeft' || event.key === 'ArrowDown' || event.key === 'ArrowRight')) {
              const isBack = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
              if (navigateFromBlock(block.id, isBack ? 'up' : 'down', isBack ? 'end' : 'start')) event.preventDefault();
            }
          }}><hr><span class="divider-mark" aria-hidden="true"></span></div>
      {:else if block.type === 'code'}
        <div class="code-wrap">
          <div class="code-chrome" class:has-lang={!!block.language} aria-hidden="true">
            <span class="code-dots"><i></i><i></i><i></i></span>
            <span class="code-lang">{block.language || 'code'}</span>
          </div>
          {#if activeId !== block.id}
            <pre class="code-static" aria-label="代码块，点击编辑">{block.text || ' '}</pre>
          {:else}
          <textarea class="code" use:autosizeTextarea={block.text} rows={Math.max(1, block.text.split('\n').length)} value={block.text} {readonly}
            aria-label="代码块" spellcheck="false"
            oninput={event => { blocks = setBlockText(blocks, block.id, (event.currentTarget as HTMLTextAreaElement).value); scheduleCommit(); }}
            onkeydown={event => {
              const ta = event.currentTarget as HTMLTextAreaElement;
              if (event.key === 'Backspace' && !ta.value) {
                event.preventDefault();
                const result = mergeBlockBackward(blocks, block.id);
                if (result) { blocks = result.blocks; commit(); void focusBlock(result.focusId, 'end'); }
                return;
              }
              if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || ta.selectionStart !== ta.selectionEnd) return;
              const pos = ta.selectionStart;
              const val = ta.value;
              if (event.key === 'ArrowLeft' && pos === 0) {
                if (navigateFromBlock(block.id, 'up', 'end')) event.preventDefault();
              } else if (event.key === 'ArrowRight' && pos === val.length) {
                if (navigateFromBlock(block.id, 'down', 'start')) event.preventDefault();
              } else if (event.key === 'ArrowUp' && !val.slice(0, pos).includes('\n')) {
                if (navigateFromBlock(block.id, 'up', pos)) event.preventDefault();
              } else if (event.key === 'ArrowDown' && !val.slice(pos).includes('\n')) {
                const lineStart = val.lastIndexOf('\n', pos - 1) + 1;
                if (navigateFromBlock(block.id, 'down', pos - lineStart)) event.preventDefault();
              }
            }}
            onblur={event => {
              if (destroyed || !rootEl?.isConnected) return;
              const finish = () => {
                if (destroyed || !rootEl?.isConnected) return;
                commit();
                if (activeId === block.id) activeId = null;
              };
              if (event.relatedTarget === null) queueMicrotask(finish);
              else finish();
            }}></textarea>
          {/if}
        </div>
      {:else if block.type === 'raw'}
        <pre class="raw" title="原始 Markdown，保存时原样保留">{block.text}</pre>
      {:else}
        {#if block.type === 'heading'}<span class="heading-ornament" aria-hidden="true"></span>
        {:else if block.type === 'bullet'}<span class="marker marker-bullet" data-indent={block.indent || 0} aria-hidden="true"></span>
        {:else if block.type === 'numbered'}<span class="marker marker-num" aria-hidden="true"><span class="num-val">{numbers.get(block.id)}</span><span class="num-dot">.</span></span>
        {:else if block.type === 'todo'}<input type="checkbox" class="todo-check" checked={block.checked} disabled={readonly}
          aria-label="待办完成状态" onchange={() => { blocks = toggleTodoBlock(blocks, block.id); commit(); }}>
        {:else if block.type === 'quote'}<span class="quote-bar" aria-hidden="true"></span>
        {:else if block.type === 'callout'}<span class="callout-mark" aria-hidden="true"></span>
        {/if}
        <div class="editable type-{block.type} level-{block.level || 1}" class:checked={block.type === 'todo' && block.checked} class:empty={block.text === ''}
          contenteditable={!readonly && activeId === block.id} role="textbox" aria-multiline="true" tabindex={activeId === block.id ? 0 : undefined}
          aria-label="区块" data-placeholder={block.type === 'paragraph' ? '输入 / 打开菜单' : ''}
          use:inlineHtml={block.text}
          oninput={event => onInput(block, event)}
          onkeydown={event => onKeydown(block, event)}
          onpaste={event => onPaste(block, event)}
          onfocus={() => { activeId = block.id; if (selected.length) clearBlockSelection(); }}
          onblur={event => deactivate(block, event)}
          oncompositionstart={() => composing = true}
          oncompositionend={event => { composing = false; onInput(block, event); }}></div>
      {/if}
    </div>
  {/each}
  {#if toolbar && !readonly}
    {@const activeToolbarBlock = blocks.find(b => b.id === toolbar?.blockId)}
    <TextSelectionToolbar
      bind:barEl={toolbarEl}
      bind:linkInputEl={linkInputEl}
      top={toolbar?.top ?? 0}
      left={toolbar?.left ?? 0}
      placement={toolbar?.placement ?? 'above'}
      mode={toolbar?.mode ?? 'format'}
      appearance={activeTheme?.appearance ?? 'light'}
      activeBlockKey={blockTurnKey(activeToolbarBlock)}
      marks={toolbar?.marks ?? EMPTY_MARKS}
      {lastHighlightId}
      {linkDraft}
      {linkError}
      onFormat={kind => { if (toolbar) applyInlineFormat(toolbar.blockId, kind); }}
      onTextColor={id => { if (toolbar) applyInlineFormat(toolbar.blockId, 'textColor', id, null, 'color'); }}
      onHighlight={id => { if (toolbar) applyInlineFormat(toolbar.blockId, 'highlight', id, null, 'color'); }}
      onQuickHighlight={quickHighlightFromToolbar}
      onClearFormat={clearFormatFromToolbar}
      onToggleTurnMenu={toggleTurnMenuFromToolbar}
      onToggleColorMenu={toggleColorMenuFromToolbar}
      onTurnInto={turnBlockFromToolbar}
      onOpenLink={() => { if (toolbar) void openLinkEditor(toolbar.blockId); }}
      onLinkDraft={val => { linkDraft = val; if (linkError) linkError = ''; }}
      onLinkSubmit={submitLinkEditor}
      onLinkRemove={removeLinkEditor}
      onLinkCancel={cancelLinkEditor}
      onFocusOut={onToolbarFocusOut}
    />
  {/if}
  {#if menu}
    {#if menu.kind === 'batch'}
      <div bind:this={menuEl} class="menu batch-menu" style:top="{menu.top}px" style:left="{menu.left}px" role="menu" aria-label="批量区块操作">
        <div class="menu-title">已选 {selected.length} 个区块</div>
        {#if selectedAllTodo}
          <button type="button" class="menu-item" role="menuitem" onmousedown={event => { event.preventDefault(); batchToggleTodos(); }}>
            <span class="menu-icon">{selectedAllTodoChecked ? '☐' : '☑'}</span>
            <span class="menu-label">{selectedAllTodoChecked ? '全部取消完成' : '全部标记完成'}</span>
          </button>
        {/if}
        {#if selectedHasList}
          <div class="batch-row-actions">
            <button type="button" class="batch-chip" role="menuitem" onmousedown={event => { event.preventDefault(); batchIndent(1); }}>增加缩进</button>
            <button type="button" class="batch-chip" role="menuitem" onmousedown={event => { event.preventDefault(); batchIndent(-1); }}>减少缩进</button>
          </div>
        {/if}
        <div class="batch-row-actions">
          <button type="button" class="batch-chip" role="menuitem" onmousedown={event => { event.preventDefault(); batchShift(-1); }}>↑ 上移</button>
          <button type="button" class="batch-chip" role="menuitem" onmousedown={event => { event.preventDefault(); batchShift(1); }}>↓ 下移</button>
        </div>
        <div class="menu-sep" role="separator"></div>
        <div class="menu-title">批量转换为</div>
        <div class="batch-convert-grid">
          {#each BATCH_CONVERT_ITEMS as item (item.key)}
            <button type="button" class="batch-chip" role="menuitem"
              onmousedown={event => { event.preventDefault(); batchConvert(item.type, item.props); }}>{item.label}</button>
          {/each}
        </div>
        <div class="menu-sep" role="separator"></div>
        <button type="button" class="menu-item" role="menuitem" onmousedown={event => { event.preventDefault(); copySelectedBlocks(); menu = null; }}>
          <span class="menu-icon">⎘</span>
          <span class="menu-label">复制为 Markdown</span>
        </button>
        <button type="button" class="menu-item" role="menuitem" onmousedown={event => { event.preventDefault(); const ids = normalizeSelectedIds(selected); menu = null; duplicateBlocks(ids); }}>
          <span class="menu-icon">⧉</span>
          <span class="menu-label">创建副本</span>
        </button>
        <button type="button" class="menu-item danger" role="menuitem" onmousedown={event => { event.preventDefault(); const ids = normalizeSelectedIds(selected); menu = null; removeBlocks(ids); }}>
          <span class="menu-icon">−</span>
          <span class="menu-label">删除 {selected.length} 个区块</span>
        </button>
      </div>
    {:else}
      <div bind:this={menuEl} class="menu" style:top="{menu.top}px" style:left="{menu.left}px" role="menu" aria-label={menu.kind === 'slash' ? '插入区块' : '转换为'}>
        {#if menu.kind === 'turn' && singleMenuRun.length >= 2 && singleMenuBlock}
          <button type="button" class="menu-item run-select-item" role="menuitem"
            onmousedown={event => { event.preventDefault(); selectSameTypeRun(singleMenuBlock.id); }}>
            <span class="menu-icon">⠿</span>
            <span class="menu-label">选中连续{BLOCK_TYPE_LABELS[singleMenuBlock.type]}（共 {singleMenuRun.length} 项）</span>
          </button>
          <div class="menu-sep" role="separator"></div>
        {/if}
        <div class="menu-title">{menu.kind === 'slash' ? '插入区块' : '转换为'}</div>
        {#each menuItems as item, i (item.type + item.label)}
          <button class="menu-item" class:active={i === menu.index} role="menuitem" disabled={item.disabled}
            onmousedown={event => { event.preventDefault(); if (!item.disabled) chooseMenu(item); }}
            onmouseenter={() => { if (menu && !item.disabled) menu.index = i; }}>
            <span class="menu-icon">{item.icon}</span>
            <span class="menu-label">{item.label}</span>
            <span class="menu-hint">{item.hint}</span>
          </button>
        {:else}<div class="menu-empty">没有匹配的区块</div>{/each}
        {#if menu.kind === 'turn'}
          <button class="menu-item danger" role="menuitem" onmousedown={event => { event.preventDefault(); const id = menu!.blockId; menu = null; removeBlocks(selected.includes(id) ? selected : [id]); }}>
            <span class="menu-icon">−</span><span class="menu-label">删除区块</span>
          </button>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .block-editor { position: relative; min-width: 0; outline: none; line-height: var(--renderer-line-height, 1.65); color: var(--renderer-text, inherit); font-family: var(--renderer-font-body, inherit); color-scheme: var(--renderer-color-scheme, light); font-synthesis: weight style; font-synthesis-style: auto; font-synthesis-weight: auto; }
  .block-editor.is-range-selecting { user-select: none; -webkit-user-select: none; }
  .block-editor[data-renderer-theme] { background: var(--renderer-surface, transparent); }
  .block-row { position: relative; display: flex; align-items: flex-start; gap: 6px; padding: 2px 0; padding-left: calc(var(--renderer-block-indent, 0) * 24px); border-radius: calc(var(--renderer-radius, 8px) * 0.75); }
  .block-row[data-type='paragraph'] + .block-row[data-type='paragraph'] { margin-top: 4px; }
  .block-row[data-type='heading'][data-level='1'] { margin: 18px 0 2px; }
  .block-row[data-type='heading'][data-level='2'] { margin: 14px 0 2px; }
  .block-row[data-type='heading'][data-level='3'] { margin: 12px 0 2px; }
  .block-row[data-type='quote'] { margin: 6px 0; background: var(--renderer-quote-bg, transparent); padding: 4px 10px 4px 0; border-radius: 3px var(--renderer-radius, 8px) var(--renderer-radius, 8px) 3px; }
  .block-row[data-type='quote'] + .block-row[data-type='quote'] { margin-top: -6px; border-top-left-radius: 0; border-top-right-radius: 0; }
  .block-row[data-type='quote']:has(+ .block-row[data-type='quote']) { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
  .block-row[data-type='callout'] { margin: 8px 0; padding: 10px 14px; background: var(--renderer-callout-bg, #fbf5e6); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 65%, transparent); border-radius: var(--renderer-radius, 8px); gap: 9px; }
  .block-row[data-type='code'] { margin: 8px 0; }
  .block-editor.leading-flush > .block-row:first-child { margin-top: 0; }

  /* Density rhythm */
  :where(.block-editor[data-render-density='compact']) .block-row { padding-top: 1px; padding-bottom: 1px; }
  :where(.block-editor[data-render-density='compact']) .block-row[data-type='paragraph'] + .block-row[data-type='paragraph'] { margin-top: 2px; }
  :where(.block-editor[data-render-density='compact']) .block-row[data-type='heading'][data-level='1'] { margin: 14px 0 2px; }
  :where(.block-editor[data-render-density='compact']) .block-row[data-type='heading'][data-level='2'] { margin: 11px 0 2px; }
  :where(.block-editor[data-render-density='compact']) .block-row[data-type='heading'][data-level='3'] { margin: 9px 0 1px; }
  :where(.block-editor[data-render-density='airy']) .block-row[data-type='paragraph'] + .block-row[data-type='paragraph'] { margin-top: 8px; }
  :where(.block-editor[data-render-density='airy']) .block-row[data-type='heading'][data-level='1'] { margin: 24px 0 5px; }
  :where(.block-editor[data-render-density='airy']) .block-row[data-type='heading'][data-level='2'] { margin: 18px 0 4px; }
  :where(.block-editor[data-render-density='airy']) .block-row[data-type='heading'][data-level='3'] { margin: 15px 0 3px; }
  :where(.block-editor[data-render-density='airy']) .block-row[data-type='quote'] { margin: 10px 0; }
  :where(.block-editor[data-render-density='airy']) .block-row[data-type='quote'] + .block-row[data-type='quote'] { margin-top: -10px; }

  /* Interactive states (always higher precedence than :where variant rules) */
  .block-row.selected { background: var(--renderer-selected, #e6f0e6); box-shadow: inset 2.5px 0 0 color-mix(in srgb, var(--renderer-accent, #2f6b4e) 68%, transparent), 0 0 0 1px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 30%, transparent) inset; }
  .block-row.selected:not([data-type='callout']) { margin-left: -5px; margin-right: -5px; padding-left: calc(var(--renderer-block-indent, 0) * 24px + 5px); padding-right: 5px; }
  .block-row.selected.sel-prev { border-top-left-radius: 0; border-top-right-radius: 0; }
  .block-row.selected.sel-next { border-bottom-left-radius: 0; border-bottom-right-radius: 0; }
  .block-row.selected.sel-prev, .block-row.selected.sel-next { box-shadow: inset 2.5px 0 0 color-mix(in srgb, var(--renderer-accent, #2f6b4e) 74%, transparent); }
  .block-row.dragging { opacity: .45; }
  .block-row.drop-before::before, .block-row.drop-after::after { content: ''; position: absolute; left: 0; right: 0; height: 3px; border-radius: 2px; background: var(--renderer-accent, #2f6b4e); z-index: 5; }
  .block-row.drop-before::before { top: -2px; }
  .block-row.drop-after::after { bottom: -2px; }
  .handle { position: absolute; left: -38px; top: 0; bottom: 0; width: 38px; padding: 3px 4px 0 0; box-sizing: border-box; display: flex; align-items: flex-start; justify-content: flex-end; opacity: 0; transition: opacity .12s; user-select: none; }
  .block-row:hover .handle, .block-row.active .handle, .handle:focus-within { opacity: 1; }
  .block-editor.has-multi-select .block-row .handle { opacity: 0; pointer-events: none; }
  .block-editor .handle button { font: inherit; border: 0; background: transparent; color: var(--renderer-text-muted, #5f7063); cursor: pointer; width: 17px; height: 24px; padding: 0; border-radius: 4px; font-size: 14px; }
  .block-editor .handle button:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: transparent; color: var(--renderer-accent, #2f6b4e); }
  .block-editor .handle button:focus-visible { outline: 2px solid var(--renderer-accent, #2f6b4e); outline-offset: 1px; }
  .grip { cursor: grab; }
  .grip:active { cursor: grabbing; }

  /* Spanning outer group grip for multi-selected block runs */
  .group-handle { position: absolute; left: -38px; width: 34px; z-index: 6; box-sizing: border-box; padding-right: 4px; pointer-events: none; user-select: none; }
  .block-editor .group-grip {
    pointer-events: auto;
    width: 100%;
    height: 100%;
    min-height: 28px;
    padding: 4px 0;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 42%, var(--renderer-border, #dce4d8));
    border-radius: calc(var(--renderer-radius, 8px) * 0.95);
    background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 12%, var(--renderer-surface-elevated, #ffffff));
    color: var(--renderer-accent, #2f6b4e);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 12%, transparent);
    cursor: grab;
    transition: background .12s, border-color .12s, box-shadow .12s, color .12s;
  }
  .block-editor .group-grip:hover:not(:disabled) {
    background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 20%, var(--renderer-surface-elevated, #ffffff));
    border-color: var(--renderer-accent, #2f6b4e);
    color: var(--renderer-accent, #2f6b4e);
    box-shadow: 0 4px 12px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 18%, transparent);
  }
  .block-editor .group-grip:active { cursor: grabbing; }
  .block-editor .group-grip:focus-visible { outline: 2px solid var(--renderer-accent, #2f6b4e); outline-offset: 2px; }
  .group-grip-inner { position: sticky; top: 18px; bottom: 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; pointer-events: none; }
  .group-dots { display: block; flex: none; }
  .group-count { font-size: 10.5px; font-weight: 700; line-height: 1; padding: 2px 4px; min-width: 16px; text-align: center; border-radius: 999px; background: var(--renderer-accent, #2f6b4e); color: var(--renderer-surface, #ffffff); font-variant-numeric: tabular-nums; }

  /* Heading ornaments & variants */
  .heading-ornament { display: none; flex: none; user-select: none; pointer-events: none; }
  .type-heading { font-weight: 700; line-height: 1.3; color: var(--renderer-heading, inherit); font-family: var(--renderer-font-heading, inherit); letter-spacing: -0.015em; }
  .type-heading.level-1 { font-size: 1.7em; }
  .type-heading.level-2 { font-size: 1.38em; }
  .type-heading.level-3 { font-size: 1.16em; }
  :where(.block-editor[data-render-heading='underline']) .block-row[data-type='heading'][data-level='1'] { padding-bottom: 6px; border-bottom: 1.5px solid var(--renderer-border, #dce4d8); }
  :where(.block-editor[data-render-heading='underline']) .block-row[data-type='heading'][data-level='2'] { padding-bottom: 4px; border-bottom: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 72%, transparent); }
  :where(.block-editor[data-render-heading='accent-bar']) .block-row[data-type='heading'][data-level='1'] { padding-bottom: 5px; border-bottom: 2px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 42%, var(--renderer-border, #dce4d8)); }
  :where(.block-editor[data-render-heading='accent-bar']) .block-row[data-type='heading'][data-level='2'] .heading-ornament { display: block; align-self: stretch; width: 3.5px; margin: 4px 4px 4px 0; border-radius: 99px; background: var(--renderer-accent, #2f6b4e); }
  :where(.block-editor[data-render-heading='accent-bar']) .block-row[data-type='heading'][data-level='3'] .heading-ornament { display: block; width: 6px; height: 6px; margin: 0.62em 2px 0 0; border-radius: 99px; background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 78%, transparent); }
  :where(.block-editor[data-render-heading='editorial']) .type-heading { font-weight: 600; letter-spacing: 0.02em; }
  :where(.block-editor[data-render-heading='editorial']) .block-row[data-type='heading'][data-level='1'] { padding-bottom: 7px; border-bottom: 1.5px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 35%, var(--renderer-border, #dce4d8)); }
  :where(.block-editor[data-render-heading='editorial']) .block-row[data-type='heading'][data-level='2'] { padding-bottom: 4px; border-bottom: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 55%, transparent); }
  :where(.block-editor[data-render-heading='editorial']) .type-heading.level-3 { font-size: 1.08em; letter-spacing: 0.04em; color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 42%, var(--renderer-heading, inherit)); }

  /* Bullet & Numbered markers (optically line-1 centered across all line heights) */
  .marker { flex: none; user-select: none; pointer-events: none; color: var(--renderer-text-muted, #5f7063); height: calc(1em * var(--renderer-line-height, 1.65)); display: inline-flex; align-items: center; }
  .marker-bullet { width: 20px; justify-content: center; }
  .marker-bullet::before { content: ''; display: block; width: 5px; height: 5px; border-radius: 999px; background: var(--renderer-text-muted, #5f7063); }
  .marker-bullet[data-indent='1']::before, .marker-bullet[data-indent='4']::before { background: transparent; box-shadow: inset 0 0 0 1.5px var(--renderer-text-muted, #5f7063); }
  .marker-bullet[data-indent='2']::before, .marker-bullet[data-indent='3']::before, .marker-bullet[data-indent='5']::before { width: 4.5px; height: 4.5px; border-radius: 1px; background: color-mix(in srgb, var(--renderer-text-muted, #5f7063) 82%, transparent); }
  :where(.block-editor[data-render-bullet='dash']) .marker-bullet::before { width: 9px; height: 1.5px; border-radius: 99px; background: var(--renderer-text-muted, #5f7063); box-shadow: none; }
  :where(.block-editor[data-render-bullet='dash']) .marker-bullet[data-indent='1']::before,
  :where(.block-editor[data-render-bullet='dash']) .marker-bullet[data-indent='4']::before { width: 3.5px; height: 3.5px; border-radius: 999px; background: var(--renderer-text-muted, #5f7063); box-shadow: none; }
  :where(.block-editor[data-render-bullet='dash']) .marker-bullet[data-indent='2']::before,
  :where(.block-editor[data-render-bullet='dash']) .marker-bullet[data-indent='3']::before,
  :where(.block-editor[data-render-bullet='dash']) .marker-bullet[data-indent='5']::before { width: 6px; height: 1px; border-radius: 0; }
  :where(.block-editor[data-render-bullet='accent-dot']) .marker-bullet::before { width: 5.5px; height: 5.5px; border-radius: 999px; background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 86%, transparent); box-shadow: none; }
  :where(.block-editor[data-render-bullet='accent-dot']) .marker-bullet[data-indent='1']::before,
  :where(.block-editor[data-render-bullet='accent-dot']) .marker-bullet[data-indent='4']::before { background: transparent; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 84%, transparent); }
  :where(.block-editor[data-render-bullet='accent-dot']) .marker-bullet[data-indent='2']::before,
  :where(.block-editor[data-render-bullet='accent-dot']) .marker-bullet[data-indent='3']::before,
  :where(.block-editor[data-render-bullet='accent-dot']) .marker-bullet[data-indent='5']::before { width: 7px; height: 1.5px; border-radius: 99px; background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 62%, var(--renderer-text-muted, #5f7063)); box-shadow: none; }
  :where(.block-editor[data-render-bullet='square']) .marker-bullet::before { width: 4.5px; height: 4.5px; border-radius: 1px; background: var(--renderer-text-muted, #5f7063); box-shadow: none; }
  :where(.block-editor[data-render-bullet='square']) .marker-bullet[data-indent='1']::before,
  :where(.block-editor[data-render-bullet='square']) .marker-bullet[data-indent='4']::before { width: 5px; height: 5px; border-radius: 1px; background: transparent; box-shadow: inset 0 0 0 1.4px var(--renderer-text-muted, #5f7063); }

  .marker-num { min-width: 22px; justify-content: flex-end; font-variant-numeric: tabular-nums; font-size: 0.94em; font-weight: 500; }
  :where(.block-editor[data-render-numbered='serif']) .marker-num { font-family: var(--renderer-font-heading, Georgia, serif); color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 45%, var(--renderer-text-muted, #5f7063)); }
  :where(.block-editor[data-render-numbered='mono']) .marker-num { font-family: var(--renderer-font-mono, ui-monospace, monospace); font-size: 0.84em; color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 76%, var(--renderer-text-muted, #5f7063)); }
  :where(.block-editor[data-render-numbered='badge']) .marker-num { justify-content: center; }
  :where(.block-editor[data-render-numbered='badge']) .marker-num .num-dot { display: none; }
  :where(.block-editor[data-render-numbered='badge']) .marker-num .num-val { display: inline-flex; align-items: center; justify-content: center; min-width: 19px; height: 19px; padding: 0 4px; box-sizing: border-box; border-radius: 999px; background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 14%, var(--renderer-surface, #fff)); color: var(--renderer-accent, #2f6b4e); font-size: 11px; font-weight: 600; line-height: 1; }

  /* Quote bar & variants */
  .quote-bar { flex: none; align-self: stretch; width: var(--renderer-quote-bar-width, 3px); margin: 2px 6px 2px 0; border-radius: var(--renderer-quote-bar-radius, 2px); background: var(--renderer-quote-bar, #678b6f); user-select: none; pointer-events: none; }
  .type-quote { color: var(--renderer-quote-text, #4a5e50); }
  :where(.block-editor[data-render-quote='hairline']) .block-row[data-type='quote'] { background: transparent; padding: 3px 8px 3px 0; }
  :where(.block-editor[data-render-quote='hairline']) .quote-bar { width: 1.5px; border-radius: 0; margin: 2px 10px 2px 2px; background: color-mix(in srgb, var(--renderer-quote-bar, #678b6f) 76%, var(--renderer-border, #dce4d8)); }
  :where(.block-editor[data-render-quote='card']) .block-row[data-type='quote'] { background: var(--renderer-quote-tint, #f1f6f1); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 62%, transparent); padding: 9px 14px 9px 12px; border-radius: var(--renderer-radius, 8px); }
  :where(.block-editor[data-render-quote='card']) .block-row[data-type='quote'] + .block-row[data-type='quote'] { border-top: 0; padding-top: 2px; }
  :where(.block-editor[data-render-quote='card']) .block-row[data-type='quote']:has(+ .block-row[data-type='quote']) { border-bottom: 0; padding-bottom: 4px; }
  :where(.block-editor[data-render-quote='card']) .quote-bar { width: 3.5px; border-radius: 99px; margin: 1px 6px 1px 0; background: var(--renderer-accent, #2f6b4e); }
  :where(.block-editor[data-render-quote='editorial']) .block-row[data-type='quote'] { background: transparent; padding: 6px 12px 6px 0; }
  :where(.block-editor[data-render-quote='editorial']) .quote-bar { position: relative; width: 24px; margin: 0 6px 0 0; border-radius: 0; background: transparent; display: flex; justify-content: center; }
  :where(.block-editor[data-render-quote='editorial']) .quote-bar::before { content: '“'; font-family: Georgia, 'Noto Serif SC', serif; font-size: 30px; line-height: 0.92; color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 44%, var(--renderer-quote-bar, #678b6f)); }
  :where(.block-editor[data-render-quote='editorial']) .quote-bar::after { content: ''; position: absolute; left: 50%; top: 24px; bottom: 2px; width: 1px; background: color-mix(in srgb, var(--renderer-border, #dce4d8) 72%, transparent); }
  :where(.block-editor[data-render-quote='editorial']) .block-row[data-type='quote'] + .block-row[data-type='quote'] .quote-bar::before { content: ''; }
  :where(.block-editor[data-render-quote='editorial']) .block-row[data-type='quote'] + .block-row[data-type='quote'] .quote-bar::after { top: 0; }

  /* Native accessible custom-drawn Todo checkbox (pure CSS checkmark, CSP & dark-mode safe) */
  .todo-check {
    position: relative;
    appearance: none;
    -webkit-appearance: none;
    flex: none;
    box-sizing: border-box;
    width: 16px;
    height: 16px;
    margin: calc((1em * var(--renderer-line-height, 1.65) - 16px) / 2) 2px 0 2px;
    border: 1.5px solid color-mix(in srgb, var(--renderer-text-muted, #5f7063) 68%, var(--renderer-border, #dce4d8));
    border-radius: 4.5px;
    background: transparent;
    cursor: pointer;
    transition: background .12s, border-color .12s;
  }
  .todo-check:hover:not(:disabled) { border-color: var(--renderer-accent, #2f6b4e); }
  .todo-check:focus-visible { outline: 2px solid var(--renderer-accent, #2f6b4e); outline-offset: 2px; }
  .todo-check:checked { background: var(--renderer-accent, #2f6b4e); border-color: var(--renderer-accent, #2f6b4e); }
  .todo-check:checked::after { content: ''; position: absolute; left: 4.5px; top: 1.5px; width: 4px; height: 8px; border: solid var(--renderer-surface, #fff); border-width: 0 1.8px 1.8px 0; transform: rotate(42deg); }
  .todo-check:disabled { cursor: default; opacity: .75; }
  .editable.checked { color: var(--renderer-text-muted, #5f7063); text-decoration: line-through; text-decoration-color: color-mix(in srgb, currentColor 55%, transparent); }
  :where(.block-editor[data-render-todo='circle']) .todo-check { border-radius: 999px; }
  :where(.block-editor[data-render-todo='sharp']) .todo-check { width: 15px; height: 15px; border-radius: 2px; }
  :where(.block-editor[data-render-todo='sharp']) .todo-check:checked::after { left: 4px; top: 1px; }
  :where(.block-editor[data-render-todo='soft-fade']) .todo-check:checked { background: var(--renderer-selected, #e6f0e6); border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 60%, var(--renderer-border, #dce4d8)); }
  :where(.block-editor[data-render-todo='soft-fade']) .todo-check:checked::after { border-color: var(--renderer-accent, #2f6b4e); }
  :where(.block-editor[data-render-todo='soft-fade']) .editable.checked { text-decoration: none; opacity: 0.56; }

  /* Callout mark & variants (padding/border live on .block-row so ArrowUp/Down never break) */
  .callout-mark { flex: none; width: 18px; height: calc(1em * var(--renderer-line-height, 1.65)); display: inline-flex; align-items: center; justify-content: center; user-select: none; pointer-events: none; color: var(--renderer-accent, #2f6b4e); }
  .callout-mark::before { content: '✦'; font-size: 12px; line-height: 1; opacity: .88; }
  .type-callout { background: transparent; border: 0; padding: 0; color: var(--renderer-text, inherit); }
  :where(.block-editor[data-render-callout='accent-strip']) .block-row[data-type='callout'] { border-left: 3.5px solid var(--renderer-accent, #2f6b4e); border-radius: 3px var(--renderer-radius, 8px) var(--renderer-radius, 8px) 3px; }
  :where(.block-editor[data-render-callout='accent-strip']) .callout-mark::before { content: 'i'; font-family: Georgia, serif; font-weight: 700; font-size: 11px; width: 16px; height: 16px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 15%, var(--renderer-surface, #fff)); }
  :where(.block-editor[data-render-callout='hairline']) .block-row[data-type='callout'] { background: color-mix(in srgb, var(--renderer-surface-subtle, #f5f7f3) 45%, var(--renderer-surface, #fff)); border: 1px solid var(--renderer-border, #dce4d8); border-top: 2px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 65%, var(--renderer-border, #dce4d8)); }
  :where(.block-editor[data-render-callout='hairline']) .callout-mark::before { content: '§'; font-family: Georgia, serif; font-size: 13px; }
  :where(.block-editor[data-render-callout='elevated']) .block-row[data-type='callout'] { background: var(--renderer-surface-elevated, #fff); border: 1px solid var(--renderer-border, #dce4d8); box-shadow: 0 3px 14px color-mix(in srgb, var(--renderer-text, #2c3e35) 7%, transparent); }
  :where(.block-editor[data-render-callout='elevated']) .callout-mark { width: 22px; }
  :where(.block-editor[data-render-callout='elevated']) .callout-mark::before { content: '✦'; font-size: 11px; width: 20px; height: 20px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; background: var(--renderer-selected, #e6f0e6); }

  /* Editable & Inline style variants */
  .editable { flex: 1; min-width: 0; outline: none; white-space: pre-wrap; overflow-wrap: anywhere; padding: 1px 0; border-radius: 4px; cursor: text; color: inherit; }
  .block-row.active .editable.empty::before { content: attr(data-placeholder); color: var(--renderer-text-muted, #5f7063); opacity: .7; pointer-events: none; float: left; height: 0; }
  .editable :global(strong) { font-weight: 650; color: var(--renderer-heading, inherit); }
  .editable :global(em), .editable :global(i), .editable :global([style*='italic']) { font-style: italic; font-synthesis: weight style; font-synthesis-style: auto; }
  .editable :global(u) { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1.35px; }
  .editable :global(del), .editable :global(s) { text-decoration: line-through; text-decoration-color: color-mix(in srgb, currentColor 70%, transparent); opacity: .78; }
  .editable :global(.rt-c-gray) { color: #5c665f; }
  .editable :global(.rt-c-red) { color: #ba2f28; }
  .editable :global(.rt-c-amber) { color: #945008; }
  .editable :global(.rt-c-green) { color: #216341; }
  .editable :global(.rt-c-blue) { color: #2250b0; }
  .editable :global(.rt-c-purple) { color: #6d3ab0; }
  .editable :global([class*='rt-bg-']) { padding: 0.04em 0.22em; border-radius: 3px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .editable :global(.rt-bg-yellow) { background-color: #f9eab0; }
  .editable :global(.rt-bg-green) { background-color: #daf1e1; }
  .editable :global(.rt-bg-blue) { background-color: #dbeafb; }
  .editable :global(.rt-bg-pink) { background-color: #fbe0e3; }
  .editable :global(.rt-bg-purple) { background-color: #ece0fd; }
  .editable :global(.rt-bg-gray) { background-color: #e8ece8; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-c-gray) { color: #9aa8a0; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-c-red) { color: #f28b82; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-c-amber) { color: #f0b35a; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-c-green) { color: #6fd19f; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-c-blue) { color: #85b1ff; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-c-purple) { color: #c59bff; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-bg-yellow) { background-color: #3c3318; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-bg-green) { background-color: #1b392a; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-bg-blue) { background-color: #1d304b; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-bg-pink) { background-color: #43242a; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-bg-purple) { background-color: #342549; }
  .block-editor[data-renderer-appearance='dark'] .editable :global(.rt-bg-gray) { background-color: #2c333a; }
  :where(.block-editor[data-render-emphasis='accent']) .editable :global(strong) { color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 72%, var(--renderer-heading, inherit)); }
  :where(.block-editor[data-render-emphasis='marker']) .editable :global(strong) { background: linear-gradient(transparent 58%, color-mix(in srgb, var(--renderer-accent, #2f6b4e) 18%, transparent) 58%); padding: 0 2px; border-radius: 2px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .editable :global(code) { background: var(--renderer-code-inline-bg, #eef1ea); color: var(--renderer-code-text, inherit); font-family: var(--renderer-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); padding: 1px 5px; border-radius: 4px; font-size: .92em; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  :where(.block-editor[data-render-inline-code='pill']) .editable :global(code) { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 28%, var(--renderer-border, #dce4d8)); color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 76%, var(--renderer-code-text, inherit)); }
  :where(.block-editor[data-render-inline-code='plain']) .editable :global(code) { background: transparent; padding: 0 2px; color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 70%, var(--renderer-code-text, inherit)); }
  .editable :global(a) { color: var(--renderer-link, #286448); text-underline-offset: 3px; text-decoration-color: color-mix(in srgb, currentColor 48%, transparent); }
  .editable :global(a:hover) { text-decoration-color: currentColor; }
  :where(.block-editor[data-render-link='subtle']) .editable :global(a) { text-decoration: none; }
  :where(.block-editor[data-render-link='subtle']) .editable :global(a:hover) { text-decoration: underline; text-decoration-color: currentColor; }
  :where(.block-editor[data-render-link='dotted']) .editable :global(a) { text-decoration-style: dotted; text-decoration-color: color-mix(in srgb, currentColor 70%, transparent); }
  :where(.block-editor[data-render-link='dotted']) .editable :global(a:hover) { text-decoration-style: solid; }
  .editable :global(img) { display: inline-block; max-width: 100%; }

  /* Divider & variants */
  .divider { flex: 1; min-height: 22px; display: flex; align-items: center; justify-content: center; padding: 8px 2px; box-sizing: border-box; outline: none; border-radius: 4px; }
  .divider hr { width: 100%; border: 0; border-top: 1px solid var(--renderer-border, #dce4d8); margin: 0; }
  .divider-mark { display: none; user-select: none; pointer-events: none; }
  .divider:focus-visible { outline: 2px solid var(--renderer-accent, #2f6b4e); outline-offset: 2px; }
  .divider:focus hr { border-top-color: var(--renderer-accent, #2f6b4e); }
  :where(.block-editor[data-render-divider='short']) .divider hr { width: 56px; border-top-width: 2px; border-radius: 99px; border-top-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 44%, var(--renderer-border, #dce4d8)); }
  :where(.block-editor[data-render-divider='dashed']) .divider hr { border-top-style: dashed; }
  :where(.block-editor[data-render-divider='dots']) .divider hr { display: none; }
  :where(.block-editor[data-render-divider='dots']) .divider-mark { display: block; color: var(--renderer-text-muted, #5f7063); opacity: .72; font-size: 14px; letter-spacing: 10px; padding-left: 10px; line-height: 1; }
  :where(.block-editor[data-render-divider='dots']) .divider-mark::before { content: '···'; }

  /* Code block chrome & variants (identical <pre> / <textarea> geometry prevents edit jump) */
  .code-wrap { flex: 1; min-width: 0; position: relative; background: var(--renderer-code-bg, #f3f4ef); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 65%, transparent); border-radius: var(--renderer-radius, 8px); overflow: hidden; }
  .code-chrome { position: absolute; top: 6px; right: 10px; display: flex; align-items: center; gap: 8px; pointer-events: none; user-select: none; }
  .code-chrome:not(.has-lang) .code-lang { display: none; }
  .code-dots { display: none; align-items: center; gap: 5px; }
  .code-dots i { display: block; width: 7px; height: 7px; border-radius: 999px; background: color-mix(in srgb, var(--renderer-text-muted, #5f7063) 42%, transparent); }
  .code-lang { font-family: var(--renderer-font-mono, ui-monospace, monospace); font-size: 11px; color: var(--renderer-text-muted, #5f7063); }
  .code-static { display: block; box-sizing: border-box; margin: 0; padding: 14px 16px; color: var(--renderer-code-text, inherit); font-family: var(--renderer-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 13.5px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; }
  .code { display: block; box-sizing: border-box; width: 100%; margin: 0; border: 0; background: transparent; color: var(--renderer-code-text, inherit); padding: 14px 16px; font-family: var(--renderer-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 13.5px; line-height: 1.6; resize: none; overflow: hidden; outline: none; }
  :where(.block-editor[data-render-code='framed']) .code-chrome { position: static; justify-content: space-between; padding: 6px 12px; background: var(--renderer-surface-subtle, #f5f7f3); border-bottom: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 72%, transparent); }
  :where(.block-editor[data-render-code='framed']) .code-chrome .code-lang { display: inline; text-transform: uppercase; letter-spacing: 0.06em; font-size: 10.5px; }
  :where(.block-editor[data-render-code='terminal']) .code-chrome { position: static; justify-content: space-between; padding: 7px 12px; background: var(--renderer-surface-subtle, #f5f7f3); border-bottom: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 72%, transparent); }
  :where(.block-editor[data-render-code='terminal']) .code-dots { display: inline-flex; }
  :where(.block-editor[data-render-code='terminal']) .code-chrome .code-lang { display: inline; font-size: 11px; opacity: .82; }
  :where(.block-editor[data-render-code='accent-edge']) .code-wrap { border: 0; border-left: 3px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 62%, var(--renderer-border, #dce4d8)); border-radius: 0 var(--renderer-radius, 8px) var(--renderer-radius, 8px) 0; }

  .raw { flex: 1; min-width: 0; margin: 0; padding: 10px 14px; background: var(--renderer-surface-subtle, #f5f7f3); color: var(--renderer-code-text, inherit); border: 1px dashed var(--renderer-border, #dce4d8); border-radius: var(--renderer-radius, 8px); overflow-x: auto; font-size: 13px; font-family: var(--renderer-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); }
  :global(::highlight(desk-tidy-link-target)) { background: var(--renderer-selected, #e6f0e6); }
  .menu { box-sizing: border-box; position: absolute; z-index: var(--renderer-z-menu, 40); width: min(280px, calc(100vw - 24px)); max-height: 340px; overflow-y: auto; background: var(--renderer-surface-elevated, #fff); color: var(--renderer-text, inherit); border: 1px solid var(--renderer-border, #dce4d8); border-radius: calc(var(--renderer-radius, 8px) + 4px); box-shadow: var(--renderer-shadow, 0 16px 44px rgba(30,45,35,.18)); padding: 6px; user-select: none; }
  .block-editor .menu .menu-item:disabled { opacity: .45; cursor: not-allowed; }
  .menu-title { font-size: 11.5px; color: var(--renderer-text-muted, #5f7063); padding: 6px 10px 4px; }
  .block-editor .menu .menu-item { display: flex; align-items: center; gap: 10px; width: 100%; font: inherit; text-align: left; border: 0; background: transparent; color: var(--renderer-text, inherit); padding: 8px 10px; border-radius: var(--renderer-radius, 8px); cursor: pointer; font-size: 14px; }
  .block-editor .menu .menu-item:hover:not(:disabled), .block-editor .menu .menu-item.active { background: var(--renderer-selected, #e6f0e6); border-color: transparent; color: var(--renderer-text, inherit); }
  .block-editor .menu .menu-item.danger { color: var(--renderer-danger, #b3352b); }
  .menu-icon { flex: none; width: 34px; height: 34px; display: grid; place-items: center; border: 1px solid var(--renderer-border, #dce4d8); border-radius: var(--renderer-radius, 8px); font-size: 13px; background: var(--renderer-surface-subtle, #f5f7f3); color: var(--renderer-text, inherit); }
  .menu-label { flex: 1; }
  .menu-hint { font-size: 11.5px; color: var(--renderer-text-muted, #5f7063); }
  .menu-empty { padding: 12px; color: var(--renderer-text-muted, #5f7063); font-size: 13px; }
  .menu-sep { height: 1px; margin: 5px 6px; background: var(--renderer-border, #dce4d8); }
  .batch-menu { width: 256px; max-height: 480px; }
  .block-editor .batch-menu .menu-item { padding: 6px 8px; gap: 8px; font-size: 13.5px; }
  .batch-menu .menu-icon { width: 28px; height: 28px; font-size: 12.5px; }
  .batch-row-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; padding: 3px 6px; }
  .batch-convert-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 3px 6px 6px; }
  .block-editor .menu .batch-chip {
    font: inherit;
    font-size: 12.5px;
    padding: 5px 6px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: calc(var(--renderer-radius, 8px) * 0.75);
    background: var(--renderer-surface-subtle, #f5f7f3);
    color: var(--renderer-text, inherit);
    cursor: pointer;
    text-align: center;
    transition: background .12s, border-color .12s, color .12s;
  }
  .block-editor .menu .batch-chip:hover:not(:disabled) {
    background: var(--renderer-selected, #e6f0e6);
    border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 45%, var(--renderer-border, #dce4d8));
    color: var(--renderer-accent, #2f6b4e);
  }
  .block-editor .menu .run-select-item { font-weight: 500; color: var(--renderer-accent, #2f6b4e); }
  .block-editor .menu .run-select-item .menu-icon { color: var(--renderer-accent, #2f6b4e); border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 38%, var(--renderer-border, #dce4d8)); }
  @media (hover: none) { .handle { opacity: 1; } }
  @media (max-width: 760px) { .handle { left: -36px; width: 36px; padding-right: 2px; } .group-handle { left: -36px; width: 32px; padding-right: 2px; } }
</style>
