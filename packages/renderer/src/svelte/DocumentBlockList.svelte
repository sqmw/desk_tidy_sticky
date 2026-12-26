<script lang="ts">
  import { tick, untrack } from 'svelte';
  import DocumentBlockList from './DocumentBlockList.svelte';
  import TableEditor from './TableEditor.svelte';
  import BlockEditor from './BlockEditor.svelte';
  import MediaBlock from './MediaBlock.svelte';
  import ToggleBlock from './ToggleBlock.svelte';
  import DocumentBlockMenu from './DocumentBlockMenu.svelte';
  import {
    createBlockId,
    createToggleBlock,
    MAX_TOGGLE_DEPTH,
    maxToggleSubtreeDepth,
  } from '../document.js';
  import { createTable } from '../table/index.js';
  import {
    insertBlockInList,
    replaceBlockInList,
    moveBlockInList,
    removeBlockInList,
    blockRangeInList,
    moveBlocksInList,
    removeBlocksInList,
    duplicateBlocksInList,
  } from '../document-operations.js';
  import { insertWritingBlockInList } from './document-insertion.js';
  import { parseBlocks, serializeBlocks, mergeMarkdownSectionsBackward } from '../block-document.js';
  import { inlinePlainLength } from './inline-dom.js';
  import type { MediaBlock as MediaBlockData, MediaKind } from '../media/model.js';
  import { MEDIA_ICONS, isClipboardMediaOnlyPaste, normalizePastedFile } from './media-icons.js';
  import { getDocumentRootContext } from './document-context.js';
  import { getRendererThemeContext } from './theme-context.js';
  import { themeToDataAttrs } from '../theme.js';

  let {
    scopeId,
    blocks: propBlocks,
    depth = 0,
    readonly = false,
    onCommitBlocks,
    onDraftChange = () => {},
    onExitBoundary = () => false,
    onRootRemoveRecord = null,
  }: {
    scopeId: string;
    blocks: Array<any>;
    depth?: number;
    readonly?: boolean;
    onCommitBlocks: (nextBlocks: Array<any>, label: string) => boolean;
    onDraftChange?: (dirty: boolean) => void;
    onExitBoundary?: (direction: 'up' | 'down', offset?: 'start' | 'end' | number) => boolean;
    onRootRemoveRecord?: ((block: any, index: number) => void) | null;
  } = $props();

  const rootCtx = getDocumentRootContext();
  const isNested = $derived(depth > 0);
  const atMaxToggleDepth = $derived(depth >= MAX_TOGGLE_DEPTH);

  // Synchronous mirror prevents two flushes in the same JS tick (e.g., child BlockEditor +
  // parent ToggleBlock title) from clobbering each other before Svelte propagates props.
  let lastPropBlocks = untrack(() => propBlocks);
  let localBlocks = untrack(() => propBlocks);
  function currentBlocks(): Array<any> {
    if (propBlocks !== lastPropBlocks) {
      lastPropBlocks = propBlocks;
      localBlocks = propBlocks;
    }
    return localBlocks;
  }
  function commitBlocks(nextBlocks: Array<any>, label: string): boolean {
    if (readonly) return false;
    if (!onCommitBlocks(nextBlocks, label)) return false;
    localBlocks = nextBlocks;
    return true;
  }

  type Handle = {
    flush?: () => boolean;
    hasDraft?: () => boolean;
    focus?: (where?: 'start' | 'end') => Promise<void> | void;
    focusTitle?: (where?: 'start' | 'end') => Promise<void> | void;
    focusAt?: (blockIndex: number, offset?: 'start' | 'end' | number) => Promise<void> | void;
    appendEmptyLine?: () => boolean;
    getBlocks?: () => any[];
  };
  type BodyHandle = {
    flush: () => boolean;
    hasDraft: () => boolean;
    focus: (where?: 'start' | 'end') => Promise<void>;
    appendEmptyLine: () => boolean;
  };
  type Menu = {
    kind: 'insert' | 'actions';
    anchor: HTMLElement;
    index: number;
    blockId?: string;
    reuseId?: string;
    returnId?: string;
  };

  let listEl = $state<HTMLDivElement>();
  let editors: Record<string, Handle | undefined> = Object.create(null);
  let toggleBodies: Record<string, BodyHandle | undefined> = Object.create(null);
  let blockEls: Record<string, HTMLElement> = Object.create(null);
  let drafts = $state<Record<string, boolean>>({});
  let bodyDrafts = $state<Record<string, boolean>>({});
  let menu = $state<Menu | null>(null);
  let selected = $state<string[]>([]);
  let selectionAnchor = $state<string | null>(null);
  let dragIds = $state<string[] | null>(null);
  let dropTarget = $state<{ id: string; after: boolean } | null>(null);
  let fileDragCount = $state(0);
  let fileDropLabel = $state('');

  const hist = $derived(
    rootCtx?.getHistoryState() ?? { canUndo: false, canRedo: false, undoLabel: '', redoLabel: '' }
  );
  const getInheritedTheme = getRendererThemeContext();
  const listThemeAttrs = $derived.by(() => {
    const t = getInheritedTheme?.();
    return t ? themeToDataAttrs(t) : {};
  });

  // Prune selection when blocks change or another scope claims selection/menu or external doc loads.
  $effect(() => {
    const alive = new Set(propBlocks.map(block => block.id));
    untrack(() => {
      if (selected.length) {
        const filtered = selected.filter(id => alive.has(id));
        if (filtered.length !== selected.length) {
          selected = filtered;
          if (selectionAnchor && !alive.has(selectionAnchor)) selectionAnchor = selected[0] ?? null;
          if (!selected.length) rootCtx?.releaseSelection(scopeId);
        }
      }
      if (menu?.blockId && !alive.has(menu.blockId)) menu = null;
    });
  });
  $effect(() => {
    const epoch = rootCtx?.getResetEpoch();
    void epoch;
    untrack(() => {
      clearSelection();
      menu = null;
      fileDragCount = 0;
    });
  });
  $effect(() => {
    const activeSel = rootCtx?.getActiveSelectionScope();
    if (activeSel && activeSel !== scopeId && selected.length) {
      selected = [];
      selectionAnchor = null;
    }
  });
  $effect(() => {
    const activeMenu = rootCtx?.getActiveMenuScope();
    if (activeMenu && activeMenu !== scopeId && menu) {
      menu = null;
    }
  });
  $effect(() => {
    if (readonly) {
      menu = null;
      clearSelection();
    }
  });

  function clearSelection() {
    if (!selected.length && !selectionAnchor) return;
    selected = [];
    selectionAnchor = null;
    rootCtx?.releaseSelection(scopeId);
  }
  function selectOnly(id: string) {
    selected = [id];
    selectionAnchor = id;
    rootCtx?.claimSelection(scopeId);
  }
  function reportDrafts() {
    const dirty = Object.values(drafts).some(Boolean) || Object.values(bodyDrafts).some(Boolean);
    onDraftChange(dirty);
  }

  const lastBlock = $derived(propBlocks.at(-1));
  const trailingEmpty = $derived(
    lastBlock?.type === 'markdown' && (lastBlock.text === '' || lastBlock.text.endsWith('\n\n'))
  );
  const activeMenuBlock = $derived(
    menu?.blockId ? propBlocks.find(b => b.id === menu!.blockId) : undefined
  );
  const menuItems = $derived(menu?.kind === 'insert' ? [
    { id: 'markdown', icon: 'T', label: '文字', hint: '直接书写，支持 Markdown' },
    { id: 'table', icon: '▦', label: '表格', hint: '3 × 3，之后可增删行列' },
    {
      id: 'toggle',
      icon: '▸',
      label: '折叠块',
      hint: atMaxToggleDepth ? `已达最大 ${MAX_TOGGLE_DEPTH} 层嵌套` : '展开收起，支持嵌套任意区块',
      disabled: atMaxToggleDepth,
    },
    { id: 'image', iconPaths: MEDIA_ICONS.image, groupBefore: '媒体与附件', label: '图片', hint: '上传本地或 https:// 图片' },
    { id: 'video', iconPaths: MEDIA_ICONS.video, label: '视频', hint: 'MP4 / WebM / MOV 等' },
    { id: 'audio', iconPaths: MEDIA_ICONS.audio, label: '音频', hint: 'MP3 / M4A / WAV 等' },
    { id: 'file', iconPaths: MEDIA_ICONS.file, label: '附件', hint: 'PDF / ZIP / 文档等' },
  ] : [
    ...(activeMenuBlock?.type === 'toggle' ? [
      {
        id: 'toggle-collapse',
        icon: activeMenuBlock.collapsed ? '▾' : '▸',
        label: activeMenuBlock.collapsed ? '展开内容' : '收起内容',
      },
      {
        id: 'toggle-unwrap',
        icon: '↥',
        label: '取消折叠（保留内容）',
        disabled: !activeMenuBlock.blocks?.length,
      },
    ] : []),
    { id: 'before', icon: '＋', label: '在上方插入' },
    { id: 'after', icon: '＋', label: '在下方插入' },
    { id: 'up', icon: '↑', label: '上移区块', disabled: menu?.index === 0 },
    { id: 'down', icon: '↓', label: '下移区块', disabled: menu?.index === propBlocks.length - 1 },
    { id: 'duplicate', icon: '⧉', label: '复制区块', hint: 'Ctrl/⌘ + D' },
    { id: 'remove', icon: '−', label: '移除区块', hint: '移除后可以撤销', danger: true },
  ]);

  export function hasDraft(): boolean {
    return (
      Object.values(editors).some(editor => editor?.hasDraft?.()) ||
      Object.values(toggleBodies).some(body => body?.hasDraft?.())
    );
  }
  export function flush(): boolean {
    for (const editor of Object.values(editors)) {
      if (editor?.flush?.() === false) {
        rootCtx?.reportError('有一处输入尚未完成或存在冲突，请处理后再继续。');
        return false;
      }
    }
    return true;
  }
  export async function focus(where: 'start' | 'end' = 'start') {
    if (readonly) return;
    const list = currentBlocks();
    if (!list.length) {
      if (!isNested) insert('markdown', 0);
      return;
    }
    const target = where === 'end' ? list[list.length - 1] : list[0];
    await focusBlock(target.id, where);
  }
  export function appendEmptyLine(): boolean {
    if (readonly) return false;
    const list = currentBlocks();
    const last = list.at(-1);
    if (last?.type === 'markdown' && editors[last.id]?.appendEmptyLine) {
      return editors[last.id]!.appendEmptyLine!();
    }
    return insertAccepted('markdown', list.length);
  }
  export function insertToggleBlock(index = currentBlocks().length): boolean {
    if (readonly || atMaxToggleDepth) return false;
    if (rootCtx ? !rootCtx.flushAll() : !flush()) return false;
    return insertAccepted('toggle', index);
  }
  export function insertTableBlock(rows = 3, cols = 3, index = currentBlocks().length): boolean {
    if (readonly) return false;
    if (rootCtx ? !rootCtx.flushAll() : !flush()) return false;
    const table = createTable(rows, cols);
    if (commitBlocks(insertBlockInList(currentBlocks(), table, index), '插入表格')) {
      menu = null;
      void focusBlock(table.id, 'start');
      return true;
    }
    return false;
  }
  export function insertRawBlock(block: any, index = currentBlocks().length): boolean {
    if (readonly) return false;
    if (rootCtx ? !rootCtx.flushAll() : !flush()) return false;
    if (commitBlocks(insertBlockInList(currentBlocks(), block, index), '插入区块')) {
      menu = null;
      if (block?.id) void focusBlock(block.id, 'start');
      return true;
    }
    return false;
  }

  function structural(change: () => unknown) {
    if (readonly) return;
    if (rootCtx ? !rootCtx.flushAll() : !flush()) return;
    try { change(); } catch (reason) { rootCtx?.reportError(reason instanceof Error ? reason.message : '操作未应用。'); }
  }
  function updateBlock(block: any, explicitLabel?: string): boolean {
    const label = explicitLabel ?? (
      block.type === 'table' ? '编辑表格'
      : block.type === 'media' ? '编辑媒体'
      : block.type === 'toggle' ? '编辑折叠块'
      : '编辑文字'
    );
    try {
      return commitBlocks(replaceBlockInList(currentBlocks(), block), label);
    } catch (reason) {
      rootCtx?.reportError(reason instanceof Error ? reason.message : '修改未应用。');
      return false;
    }
  }
  function patchToggleField(blockId: string, patch: Record<string, any>, label: string): boolean {
    const live = currentBlocks().find(b => b.id === blockId);
    if (!live || live.type !== 'toggle') return false;
    return updateBlock({ ...live, ...patch }, label);
  }

  function isMediaKind(id: string): id is MediaKind {
    return id === 'image' || id === 'video' || id === 'audio' || id === 'file';
  }
  function spliceBlocks(inserted: Array<any>, index: number, split?: { blockId: string; beforeText: string; afterText: string }): Array<any> {
    const copy = [...currentBlocks()];
    if (split) {
      const pos = copy.findIndex(b => b.id === split.blockId);
      if (pos >= 0) {
        const replacement: Array<any> = [];
        if (split.beforeText) replacement.push({ ...copy[pos], text: split.beforeText });
        replacement.push(...inserted);
        if (split.afterText) replacement.push({ id: createBlockId(), type: 'markdown', text: split.afterText });
        copy.splice(pos, 1, ...replacement);
        return copy;
      }
    }
    const clamped = Math.max(0, Math.min(copy.length, index));
    copy.splice(clamped, 0, ...inserted);
    return copy;
  }

  async function focusBlock(id: string, where?: 'start' | 'end') {
    await tick();
    await editors[id]?.focus?.(where);
    blockEls[id]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  async function focusBlockAt(id: string, blockIndex: number, offset: 'start' | 'end' | number = 'end') {
    await tick();
    if (editors[id]?.focusAt) await editors[id]!.focusAt!(blockIndex, offset);
    else await editors[id]?.focus?.();
    blockEls[id]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function focusSectionSelection(id: string) {
    selectOnly(id);
    void tick().then(() => {
      listEl?.focus({ preventScroll: true });
      blockEls[id]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  function insertAccepted(type: 'table' | 'markdown' | 'toggle', index: number, reuseId?: string): boolean {
    if (type === 'toggle' && atMaxToggleDepth) {
      rootCtx?.reportError(`折叠块最多支持嵌套 ${MAX_TOGGLE_DEPTH} 层。`);
      return false;
    }
    const base = currentBlocks();
    const result = insertWritingBlockInList(base, type, index, reuseId);
    const label = type === 'table' ? '插入表格' : type === 'toggle' ? '插入折叠块' : '插入文字';
    if (result.blocks === base || commitBlocks(result.blocks, label)) {
      menu = null;
      void focusBlock(result.focusId, 'start');
      return true;
    }
    return false;
  }
  function insert(type: 'table' | 'markdown' | 'toggle', index: number, reuseId?: string) {
    structural(() => insertAccepted(type, index, reuseId));
  }
  export function continueWriting(index = currentBlocks().length) {
    structural(() => {
      const list = currentBlocks();
      const candidate = list[index];
      if (candidate?.type === 'markdown' && candidate.text === '') { void focusBlock(candidate.id, 'start'); return; }
      const previous = list[index - 1];
      if (previous?.type === 'markdown' && editors[previous.id]?.appendEmptyLine) {
        if (editors[previous.id]!.appendEmptyLine!()) {
          menu = null;
          return;
        }
      }
      const last = list.at(-1);
      insertAccepted('markdown', index, index === list.length && last?.type === 'markdown' && last.text === '' ? last.id : undefined);
    });
  }

  function unwrapToggle(blockId: string): boolean {
    const list = currentBlocks();
    const index = list.findIndex(b => b.id === blockId);
    if (index < 0) return false;
    const toggle = list[index];
    if (toggle.type !== 'toggle') return false;
    const lifted = Array.isArray(toggle.blocks) ? toggle.blocks : [];
    const next = [...list.slice(0, index), ...lifted, ...list.slice(index + 1)];
    if (!commitBlocks(next, '取消折叠')) return false;
    delete editors[blockId];
    delete toggleBodies[blockId];
    delete drafts[blockId];
    delete bodyDrafts[blockId];
    menu = null;
    reportDrafts();
    const target = lifted[0] ?? next[Math.max(0, index - 1)];
    if (target) void focusBlock(target.id, 'start');
    return true;
  }

  function handleToggleEnterTitle(blockId: string) {
    const list = currentBlocks();
    const toggle = list.find(b => b.id === blockId);
    if (!toggle || toggle.type !== 'toggle') return;
    let nextBlocks = toggle.blocks;
    let needsCommit = toggle.collapsed;
    if (!nextBlocks.length) {
      nextBlocks = [{ id: createBlockId(), type: 'markdown', text: '' }];
      needsCommit = true;
    }
    if (needsCommit) {
      if (!patchToggleField(blockId, { collapsed: false, blocks: nextBlocks }, '展开折叠块')) return;
    }
    void tick().then(() => toggleBodies[blockId]?.focus('start'));
  }

  function handleToggleBackspaceEmptyTitle(blockId: string): boolean {
    const list = currentBlocks();
    const index = list.findIndex(b => b.id === blockId);
    if (index < 0) return false;
    const toggle = list[index];
    if (toggle.type !== 'toggle') return false;
    const children = Array.isArray(toggle.blocks) ? toggle.blocks : [];
    const isEmptyBody =
      children.length === 0 ||
      (children.length === 1 && children[0].type === 'markdown' && children[0].text === '');
    if (isEmptyBody) {
      if (!commitBlocks(removeBlockInList(list, blockId), '移除折叠块')) return false;
      delete editors[blockId];
      delete toggleBodies[blockId];
      delete drafts[blockId];
      delete bodyDrafts[blockId];
      reportDrafts();
      const prev = index > 0 ? currentBlocks()[index - 1] : null;
      if (prev?.type === 'markdown') void focusBlockAt(prev.id, -1, 'end');
      else if (prev) void focusBlock(prev.id, 'end');
      else onExitBoundary('up', 'end');
      return true;
    }
    if (toggle.collapsed) {
      // Never delete hidden content blindly: expand first so user sees what is inside.
      return patchToggleField(blockId, { collapsed: false }, '展开折叠块');
    }
    return unwrapToggle(blockId);
  }

  function handleToggleBodyExit(blockId: string, direction: 'up' | 'down', offset?: 'start' | 'end' | number): boolean {
    if (direction === 'up') {
      void editors[blockId]?.focusTitle?.('end');
      return true;
    }
    return handleNavigateBoundary(blockId, 'down', offset ?? 'start');
  }

  function handleMarkdownBackspaceAtStart(blockId: string, liveBlocks: any[], repeat: boolean): boolean {
    if (readonly) return false;
    let list = currentBlocks();
    let index = list.findIndex(b => b.id === blockId);
    if (index < 0) return false;
    if (index === 0) {
      // Inside a toggle, Backspace on the sole empty paragraph moves up to the toggle title cleanly.
      const first = liveBlocks[0];
      if (isNested && liveBlocks.length === 1 && first?.type === 'paragraph' && first.text === '' && !repeat) {
        return onExitBoundary('up', 'end');
      }
      return false;
    }
    let prev = list[index - 1];
    if (prev.type === 'markdown') {
      if (editors[prev.id]?.hasDraft?.() && editors[prev.id]?.flush?.() === false) return false;
      list = currentBlocks();
      index = list.findIndex(b => b.id === blockId);
      if (index <= 0) return false;
      prev = list[index - 1];
      if (prev.type !== 'markdown') return false;
      const prevBlocks = editors[prev.id]?.getBlocks?.() ?? parseBlocks(prev.text);
      const prevLast = prevBlocks.at(-1);
      if (repeat && prevLast && (prevLast.type === 'code' || prevLast.type === 'divider' || prevLast.type === 'raw')) {
        return false;
      }
      const merged = mergeMarkdownSectionsBackward(prevBlocks, liveBlocks);
      if (!merged) return false;
      const nextList = [...list];
      nextList[index - 1] = { ...prev, text: merged.markdown };
      nextList.splice(index, 1);
      if (!commitBlocks(nextList, '合并文字')) return false;
      delete editors[blockId];
      delete drafts[blockId];
      reportDrafts();
      void focusBlockAt(prev.id, merged.focusIndex, merged.toEnd ? 'end' : inlinePlainLength(merged.caretText));
      return true;
    }
    // Preceded by a table, media, toggle, or unknown block: never destroy it on Backspace.
    if (repeat) return false;
    const first = liveBlocks[0];
    const isEmptyPlainFirst = first && first.type === 'paragraph' && first.text === '';
    if (liveBlocks.length === 1 && isEmptyPlainFirst) {
      if (!commitBlocks(removeBlockInList(list, blockId), '移除空白文字区块')) return false;
      delete editors[blockId];
      delete drafts[blockId];
      reportDrafts();
      if (prev.type === 'media') focusSectionSelection(prev.id);
      else if (prev.type === 'toggle') void focusBlock(prev.id, 'end');
      else void focusBlock(prev.id);
      return true;
    }
    if (liveBlocks.length > 1 && isEmptyPlainFirst) {
      const curr = list[index];
      const nextText = serializeBlocks(liveBlocks.slice(1));
      if (nextText !== curr.text && !commitBlocks(replaceBlockInList(list, { ...curr, text: nextText }), '删除空行')) return false;
      void focusBlockAt(blockId, 0, 'start');
      return true;
    }
    if (prev.type === 'media') {
      focusSectionSelection(prev.id);
      return true;
    }
    return false;
  }

  function handleMarkdownRemoveSection(blockId: string): boolean {
    const list = currentBlocks();
    if (readonly || (!isNested && list.length <= 1)) return false;
    const index = list.findIndex(b => b.id === blockId);
    if (index < 0) return false;
    if (!commitBlocks(removeBlockInList(list, blockId), '移除区块')) return false;
    delete editors[blockId];
    delete drafts[blockId];
    reportDrafts();
    const after = currentBlocks();
    const prev = index > 0 ? after[index - 1] : null;
    const fallback = prev ?? after[0];
    if (fallback?.type === 'markdown') void focusBlockAt(fallback.id, prev ? -1 : 0, prev ? 'end' : 'start');
    else if (fallback) void focusBlock(fallback.id, prev ? 'end' : 'start');
    else if (isNested) onExitBoundary('up', 'end');
    return true;
  }

  function handleNavigateBoundary(blockId: string, direction: 'up' | 'down', offset: 'start' | 'end' | number = direction === 'up' ? 'end' : 'start'): boolean {
    const list = currentBlocks();
    const index = list.findIndex(b => b.id === blockId);
    if (index < 0) return false;
    const step = direction === 'up' ? -1 : 1;
    for (let i = index + step; i >= 0 && i < list.length; i += step) {
      const target = list[i];
      if (target.type === 'markdown') {
        clearSelection();
        void focusBlockAt(target.id, direction === 'up' ? -1 : 0, offset);
        return true;
      }
      if (target.type === 'table') {
        clearSelection();
        void focusBlock(target.id, direction === 'up' ? 'end' : 'start');
        return true;
      }
      if (target.type === 'toggle') {
        clearSelection();
        void focusBlock(target.id, direction === 'up' ? 'end' : 'start');
        return true;
      }
      if (target.type === 'media') {
        focusSectionSelection(target.id);
        return true;
      }
    }
    return onExitBoundary(direction, offset);
  }

  function removeSingleBlock(blockId: string) {
    structural(() => {
      const list = currentBlocks();
      const index = list.findIndex(block => block.id === blockId);
      if (index < 0) return;
      const block = list[index];
      if (commitBlocks(removeBlockInList(list, block.id), '移除区块')) {
        onRootRemoveRecord?.(block, index);
        menu = null;
        delete editors[block.id];
        delete toggleBodies[block.id];
        delete drafts[block.id];
        delete bodyDrafts[block.id];
        reportDrafts();
        const after = currentBlocks();
        const next = after[Math.min(index, after.length - 1)];
        if (next) void focusBlock(next.id, 'start');
        else if (isNested) onExitBoundary('up', 'end');
      }
    });
  }

  function openInsertion(anchor: HTMLElement, index: number, reuseId?: string, returnId?: string) {
    if (rootCtx ? !rootCtx.flushAll() : !flush()) return;
    rootCtx?.claimMenu(scopeId);
    menu = { kind: 'insert', anchor, index, reuseId, returnId };
  }
  function closeMenu(restore: boolean) {
    const previous = menu; menu = null;
    if (restore && previous) {
      if (previous.returnId) void focusBlock(previous.returnId);
      else previous.anchor.focus();
    }
  }
  function choose(id: string) {
    const target = menu; if (!target) return;
    if (target.kind === 'insert') {
      if (isMediaKind(id)) {
        menu = null;
        const insertIndex = target.index;
        rootCtx?.openMediaDialog({
          mode: 'insert',
          kind: id,
          tab: 'upload',
          onCommitInsert: (created, label) => commitBlocks(spliceBlocks(created, insertIndex), label),
        });
        return;
      }
      if (id === 'markdown' && !target.reuseId && currentBlocks()[target.index - 1]?.type === 'markdown') {
        menu = null;
        continueWriting(target.index);
        return;
      }
      insert(id as 'table' | 'markdown' | 'toggle', target.index, target.reuseId);
      return;
    }
    if (id === 'before' || id === 'after') { openInsertion(target.anchor, target.index + (id === 'after' ? 1 : 0)); return; }
    structural(() => {
      const list = currentBlocks();
      const index = list.findIndex(block => block.id === target.blockId);
      if (index < 0) throw new Error('区块位置已变化，请重新选择。');
      if (id === 'toggle-collapse') {
        const blk = list[index];
        menu = null;
        if (blk?.type === 'toggle') patchToggleField(blk.id, { collapsed: !blk.collapsed }, blk.collapsed ? '展开折叠块' : '收起折叠块');
      } else if (id === 'toggle-unwrap') {
        unwrapToggle(target.blockId!);
      } else if (id === 'duplicate') {
        selectOnly(target.blockId!); menu = null; duplicateSelected();
      } else if (id === 'remove') {
        removeSingleBlock(target.blockId!);
      } else if (commitBlocks(moveBlockInList(list, target.blockId!, id === 'up' ? -1 : 1), '移动区块')) {
        menu = null; void focusBlock(target.blockId!);
      }
    });
  }

  function removeSelected() {
    if (!selected.length) return;
    structural(() => {
      const list = currentBlocks();
      const firstIndex = Math.min(...selected.map(id => list.findIndex(block => block.id === id)));
      const label = selected.length > 1 ? `移除 ${selected.length} 个区块` : '移除区块';
      if (commitBlocks(removeBlocksInList(list, selected), label)) {
        for (const id of selected) {
          delete editors[id];
          delete toggleBodies[id];
          delete drafts[id];
          delete bodyDrafts[id];
        }
        clearSelection(); reportDrafts();
        const after = currentBlocks();
        const next = after[Math.min(firstIndex, after.length - 1)];
        if (next) void focusBlock(next.id);
        else if (isNested) onExitBoundary('up', 'end');
      }
    });
  }
  function duplicateSelected() {
    if (!selected.length) return;
    structural(() => {
      const list = currentBlocks();
      // Guard nesting depth before duplicating toggles inside nested lists.
      for (const id of selected) {
        const blk = list.find(b => b.id === id);
        if (blk && depth + maxToggleSubtreeDepth(blk) > MAX_TOGGLE_DEPTH) {
          throw new Error(`无法复制：嵌套深度不能超过 ${MAX_TOGGLE_DEPTH} 层。`);
        }
      }
      const before = new Set(list.map(block => block.id));
      const label = selected.length > 1 ? `复制 ${selected.length} 个区块` : '复制区块';
      if (commitBlocks(duplicateBlocksInList(list, selected), label)) {
        const after = currentBlocks();
        selected = after.filter(block => !before.has(block.id)).map(block => block.id);
        selectionAnchor = selected[0] ?? null;
        if (selected.length) rootCtx?.claimSelection(scopeId);
      }
    });
  }
  function moveSelectedBy(offset: number) {
    if (!selected.length) return;
    structural(() => {
      const list = currentBlocks();
      const positions = selected.map(id => list.findIndex(block => block.id === id)).sort((a, b) => a - b);
      const remaining = list.length - positions.length;
      const clamped = offset < 0 ? Math.max(0, positions[0] - 1) : Math.min(remaining, positions[0] + 1);
      const label = selected.length > 1 ? `移动 ${selected.length} 个区块` : '移动区块';
      if (commitBlocks(moveBlocksInList(list, selected, clamped), label)) {
        void focusBlock(selected[0]);
      }
    });
  }

  function gripClick(event: MouseEvent, block: any, index: number) {
    event.stopPropagation();
    if (event.shiftKey && selectionAnchor) {
      if (rootCtx ? !rootCtx.flushAll() : !flush()) return;
      try {
        selected = blockRangeInList(currentBlocks(), selectionAnchor, block.id);
        rootCtx?.claimSelection(scopeId);
      } catch { selectOnly(block.id); }
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      if (rootCtx ? !rootCtx.flushAll() : !flush()) return;
      selected = selected.includes(block.id) ? selected.filter(id => id !== block.id) : [...selected, block.id];
      selectionAnchor = block.id;
      if (selected.length) rootCtx?.claimSelection(scopeId);
      else rootCtx?.releaseSelection(scopeId);
      return;
    }
    selectOnly(block.id);
    if (rootCtx ? rootCtx.flushAll() : flush()) {
      rootCtx?.claimMenu(scopeId);
      menu = { kind: 'actions', anchor: event.currentTarget as HTMLElement, index, blockId: block.id };
    }
  }
  function dragStart(event: DragEvent, block: any) {
    event.stopPropagation();
    if (readonly || (rootCtx ? !rootCtx.flushAll() : !flush())) { event.preventDefault(); return; }
    if (!selected.includes(block.id)) selectOnly(block.id);
    dragIds = [...selected];
    rootCtx?.setActiveDragScope(scopeId);
    event.dataTransfer?.setData('text/plain', dragIds.join('\n'));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }
  function dragEnd() {
    dragIds = null;
    dropTarget = null;
    if (rootCtx?.getActiveDragScope() === scopeId) rootCtx.setActiveDragScope(null);
  }
  function isExternalFileDrag(event: DragEvent) {
    return !rootCtx?.getActiveDragScope() && !dragIds && !readonly && Boolean(event.dataTransfer?.types?.includes('Files'));
  }
  function onFileDragEnter(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    event.stopPropagation();
    rootCtx?.setActiveFileDropScope(scopeId);
    fileDragCount += 1;
    const count = event.dataTransfer?.items?.length || 0;
    fileDropLabel = count > 1 ? `松开以插入 ${count} 个文件` : '松开以插入媒体或附件';
  }
  function onFileDragLeave(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    event.stopPropagation();
    fileDragCount = Math.max(0, fileDragCount - 1);
    if (fileDragCount === 0 && rootCtx?.getActiveFileDropScope() === scopeId) {
      rootCtx.setActiveFileDropScope(null);
    }
  }
  function onFileDragOver(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    rootCtx?.setActiveFileDropScope(scopeId);
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }
  async function onFileDrop(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    fileDragCount = 0;
    rootCtx?.setActiveFileDropScope(null);
    const files = Array.from(event.dataTransfer?.files || []);
    const target = dropTarget;
    dropTarget = null;
    if (!files.length || !rootCtx) return;
    let index = currentBlocks().length;
    if (target) {
      const pos = currentBlocks().findIndex(b => b.id === target.id);
      if (pos >= 0) index = target.after ? pos + 1 : pos;
    }
    await rootCtx.insertMediaFiles(files, 'any', (created, label) => commitBlocks(spliceBlocks(created, index), label));
  }
  function dragOver(event: DragEvent, block: any) {
    if (isExternalFileDrag(event)) {
      event.preventDefault();
      event.stopPropagation();
      rootCtx?.setActiveFileDropScope(scopeId);
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      dropTarget = { id: block.id, after: event.clientY > rect.top + rect.height / 2 };
      return;
    }
    // Only intercept when THIS block list owns the drag; otherwise bubble to parent list!
    if (!dragIds) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    dropTarget = { id: block.id, after: event.clientY > rect.top + rect.height / 2 };
  }
  function drop(event: DragEvent) {
    if (isExternalFileDrag(event)) return;
    if (!dragIds) return;
    event.preventDefault();
    event.stopPropagation();
    const ids = dragIds, target = dropTarget;
    dragIds = null; dropTarget = null;
    if (rootCtx?.getActiveDragScope() === scopeId) rootCtx.setActiveDragScope(null);
    if (!ids?.length || !target) return;
    structural(() => {
      const list = currentBlocks();
      const without = list.filter(block => !ids.includes(block.id));
      let targetIndex = without.findIndex(block => block.id === target.id);
      if (targetIndex < 0) targetIndex = without.length;
      else if (target.after) targetIndex += 1;
      const label = ids.length > 1 ? `移动 ${ids.length} 个区块` : '移动区块';
      if (commitBlocks(moveBlocksInList(list, ids, targetIndex), label)) {
        selected = ids; selectionAnchor = ids[0];
        rootCtx?.claimSelection(scopeId);
      }
    });
  }

  function onListPaste(event: ClipboardEvent) {
    if (readonly || event.defaultPrevented) return;
    if ((event.target as Element)?.closest?.('textarea, input, select, [contenteditable="true"]')) return;
    if (!isClipboardMediaOnlyPaste(event.clipboardData)) return;
    event.preventDefault();
    event.stopPropagation();
    const files = Array.from(event.clipboardData?.files || []).map(normalizePastedFile);
    if (files.length && rootCtx) {
      const idx = currentBlocks().length;
      void rootCtx.insertMediaFiles(files, 'any', (created, label) => commitBlocks(spliceBlocks(created, idx), label));
    }
  }

  function selectionKeydown(event: KeyboardEvent) {
    if (readonly || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if ((event.target as Element)?.closest?.('textarea, input, select, [contenteditable="true"]')) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      event.stopPropagation();
      if (rootCtx ? rootCtx.flushAll() : flush()) {
        selected = currentBlocks().map(block => block.id);
        selectionAnchor = selected[0] ?? null;
        if (selected.length) rootCtx?.claimSelection(scopeId);
      }
      return;
    }
    if (!selected.length) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); clearSelection(); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault(); event.stopPropagation();
      if (event.repeat) return;
      removeSelected();
      return;
    }
    if (mod && event.key.toLowerCase() === 'd') { event.preventDefault(); event.stopPropagation(); duplicateSelected(); return; }
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault(); event.stopPropagation();
      moveSelectedBy(event.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (!event.altKey && !event.shiftKey && !mod && (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const isBack = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
      const edgeId = isBack ? selected[0] : selected[selected.length - 1];
      if (edgeId && handleNavigateBoundary(edgeId, isBack ? 'up' : 'down', isBack ? 'end' : 'start')) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  }

  const showFileDropCue = $derived(
    !readonly && fileDragCount > 0 && rootCtx?.getActiveFileDropScope() === scopeId
  );
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="block-list"
  class:nested={isNested}
  class:file-dragging={showFileDropCue}
  role="list"
  aria-label={isNested ? '折叠内容区块列表' : '文档内容区块列表'}
  data-depth={depth}
  {...listThemeAttrs}
  tabindex="-1"
  bind:this={listEl}
  onkeydown={selectionKeydown}
  ondragenter={onFileDragEnter}
  ondragleave={onFileDragLeave}
  ondragover={onFileDragOver}
  ondrop={onFileDrop}
  onpaste={onListPaste}
>
  {#if showFileDropCue}<div class="file-drop-pill" role="status">{fileDropLabel}</div>{/if}
  {#if !readonly && selected.length}
    <div class="selection-bar" role="status">
      已选 {selected.length} 个区块
      <button type="button" onclick={duplicateSelected}>复制</button>
      <button type="button" onclick={removeSelected}>删除</button>
      <button type="button" onclick={clearSelection}>取消选择</button>
    </div>
  {/if}

  {#if isNested && propBlocks.length === 0}
    {#if readonly}
      <p class="empty-toggle-readonly">空折叠块</p>
    {:else}
      <button
        type="button"
        class="empty-toggle-btn"
        onclick={() => insert('markdown', 0)}
      >空折叠块 · 点击书写或输入 / 插入内容…</button>
    {/if}
  {/if}

  {#each propBlocks as block, index (block.id)}
    <section
      bind:this={blockEls[block.id]}
      class="block"
      class:markdown-block={block.type === 'markdown'}
      class:table-block={block.type === 'table'}
      class:media-section={block.type === 'media'}
      class:toggle-section={block.type === 'toggle'}
      class:toggle-collapsed={block.type === 'toggle' && block.collapsed}
      class:selected={selected.includes(block.id)}
      class:drop-before={dropTarget?.id === block.id && !dropTarget?.after}
      class:drop-after={dropTarget?.id === block.id && !!dropTarget?.after}
      class:dragging={dragIds?.includes(block.id)}
      aria-label="{isNested ? '折叠内容区块' : '内容区块'} {index + 1}"
      data-selected={selected.includes(block.id)}
      ondragover={event => dragOver(event, block)}
      ondrop={drop}
      onfocusin={event => {
        if (!(event.target as Element).closest('.block-handle')) clearSelection();
      }}
    >
      {#if !readonly && block.type !== 'markdown'}
        <div class="block-handle" class:nested-handle={isNested}>
          {#if !isNested}
            <button
              type="button"
              class="insert-handle"
              aria-label="在区块 {index + 1} 插入内容"
              title="插入内容"
              onclick={event => { event.stopPropagation(); openInsertion(event.currentTarget, index + 1); }}
            >＋</button>
          {/if}
          <button
            type="button"
            class="grip"
            draggable="true"
            aria-label="{isNested ? '折叠内' : ''}区块 {index + 1} 操作，拖动排序，Shift 点击多选"
            title="拖动排序 · Shift 点击多选 · 点击打开菜单"
            onclick={event => gripClick(event, block, index)}
            ondragstart={event => dragStart(event, block)}
            ondragend={dragEnd}
          >⠿</button>
        </div>
      {/if}

      {#if block.type === 'table'}
        <TableEditor
          bind:this={editors[block.id]}
          value={block}
          onChange={next => updateBlock(next)}
          onDraftChange={dirty => { drafts[block.id] = dirty; reportDrafts(); }}
          onHistoryTravel={rootCtx ? rootCtx.travel : null}
          onNavigateBoundary={direction => handleNavigateBoundary(block.id, direction)}
          historyCanUndo={hist.canUndo}
          historyCanRedo={hist.canRedo}
          {readonly}
        />
      {:else if block.type === 'media'}
        <MediaBlock
          bind:this={editors[block.id]}
          value={block}
          {readonly}
          onChange={next => updateBlock(next)}
          onDraftChange={dirty => { drafts[block.id] = dirty; reportDrafts(); }}
          onReplace={(initialTab = 'upload') => {
            if (rootCtx ? !rootCtx.flushAll() : !flush()) return;
            rootCtx?.openMediaDialog({
              mode: 'replace',
              kind: block.kind,
              tab: initialTab,
              replaceBlock: block,
              onCommitReplace: updated => updateBlock(updated, '编辑媒体'),
            });
          }}
          onRemove={() => removeSingleBlock(block.id)}
        />
      {:else if block.type === 'toggle'}
        <ToggleBlock
          bind:this={editors[block.id]}
          value={block}
          {depth}
          {readonly}
          onTitleChange={nextTitle => patchToggleField(block.id, { title: nextTitle }, '编辑折叠标题')}
          onCollapsedChange={nextCollapsed => patchToggleField(block.id, { collapsed: nextCollapsed }, nextCollapsed ? '收起折叠块' : '展开折叠块')}
          onFlushChildren={() => toggleBodies[block.id]?.flush?.() ?? true}
          onHasChildDraft={() => toggleBodies[block.id]?.hasDraft?.() ?? false}
          onFocusChildren={async (where) => { await tick(); await toggleBodies[block.id]?.focus?.(where); }}
          onEnterTitle={() => handleToggleEnterTitle(block.id)}
          onBackspaceEmptyTitle={() => handleToggleBackspaceEmptyTitle(block.id)}
          onNavigateBoundary={(direction, offset) => handleNavigateBoundary(block.id, direction, offset)}
          onHistoryTravel={rootCtx ? rootCtx.travel : null}
          onDraftChange={dirty => { drafts[block.id] = dirty; reportDrafts(); }}
        >
          {#snippet children()}
            <DocumentBlockList
              bind:this={toggleBodies[block.id]}
              scopeId={block.id}
              blocks={block.blocks}
              depth={depth + 1}
              {readonly}
              onCommitBlocks={(nextChildBlocks, label) => patchToggleField(block.id, { blocks: nextChildBlocks }, label)}
              onDraftChange={dirty => { bodyDrafts[block.id] = dirty; reportDrafts(); }}
              onExitBoundary={(direction, offset) => handleToggleBodyExit(block.id, direction, offset)}
            />
          {/snippet}
        </ToggleBlock>
      {:else if block.type === 'markdown'}
        <BlockEditor
          bind:this={editors[block.id]}
          value={block.text}
          leadingFlush={!isNested && index === 0}
          onChange={text => updateBlock({ ...block, text }, '编辑文字')}
          onDraftChange={dirty => { drafts[block.id] = dirty; reportDrafts(); }}
          {readonly}
          onHistoryTravel={rootCtx ? rootCtx.travel : null}
          onBackspaceAtStart={(liveBlocks, repeat) => handleMarkdownBackspaceAtStart(block.id, liveBlocks, repeat)}
          onRemoveSection={() => handleMarkdownRemoveSection(block.id)}
          onNavigateBoundary={(direction, offset) => handleNavigateBoundary(block.id, direction, offset)}
          onInsertTable={split => {
            if (split) {
              const table = createTable(3, 3);
              if (commitBlocks(spliceBlocks([table], index + 1, { blockId: block.id, ...split }), '插入表格')) {
                void focusBlock(table.id);
              }
            } else {
              insert('table', index + 1);
            }
          }}
          onInsertToggle={split => {
            if (atMaxToggleDepth) {
              rootCtx?.reportError(`折叠块最多支持嵌套 ${MAX_TOGGLE_DEPTH} 层。`);
              return;
            }
            if (split) {
              const toggle = createToggleBlock();
              if (commitBlocks(spliceBlocks([toggle], index + 1, { blockId: block.id, ...split }), '插入折叠块')) {
                void focusBlock(toggle.id, 'start');
              }
            } else {
              insert('toggle', index + 1);
            }
          }}
          toggleDisabled={atMaxToggleDepth}
          onInsertMedia={(kind, split) => {
            const insertIdx = index + 1;
            const splitInfo = split ? { blockId: block.id, ...split } : undefined;
            rootCtx?.openMediaDialog({
              mode: 'insert',
              kind,
              tab: 'upload',
              onCommitInsert: (created, label) => commitBlocks(spliceBlocks(created, insertIdx, splitInfo), label),
            });
          }}
          onPasteMedia={(files, split) => {
            const insertIdx = index + 1;
            const splitInfo = split ? { blockId: block.id, ...split } : undefined;
            void rootCtx?.insertMediaFiles(files, 'any', (created, label) =>
              commitBlocks(spliceBlocks(created, insertIdx, splitInfo), label)
            );
          }}
        />
      {:else}
        <p>暂不支持“{block.type}”区块，保存和导出会保留原始数据。</p>
      {/if}
    </section>
  {/each}

  {#if !readonly}
    {#if !isNested && !trailingEmpty}
      <div class="writing-tail">
        <button type="button" class="tail-insert" aria-label="插入内容" onclick={event => openInsertion(event.currentTarget, currentBlocks().length)}>＋</button>
        <button type="button" class="continue-writing" onclick={() => continueWriting()}>继续书写，或输入 / 插入内容…</button>
      </div>
    {:else if isNested && propBlocks.length > 0 && lastBlock?.type !== 'markdown' && !(lastBlock?.type === 'toggle' && !lastBlock.collapsed)}
      <div class="nested-tail">
        <button type="button" class="nested-tail-btn" onclick={() => continueWriting()}>＋ 在折叠块内继续添加…</button>
      </div>
    {/if}
  {/if}

  {#if menu}{#key menu.kind}<DocumentBlockMenu anchor={menu.anchor} title={menu.kind === 'insert' ? '插入内容' : '区块操作'} items={menuItems} onChoose={choose} onClose={closeMenu} />{/key}{/if}
</div>

<style>
  .block-list {
    position: relative;
    min-width: 0;
    max-width: 100%;
  }
  .block-list:focus { outline: none; }
  .block-list.file-dragging {
    outline: 1.5px dashed var(--renderer-accent, #2f6b4e);
    outline-offset: 6px;
    border-radius: var(--renderer-radius, 8px);
  }
  .file-drop-pill {
    position: sticky;
    top: 10px;
    z-index: 40;
    width: fit-content;
    margin: 0 auto 8px;
    padding: 5px 12px;
    border-radius: 999px;
    background: var(--renderer-accent, #2f6b4e);
    color: var(--renderer-surface, #fff);
    font-size: 12.5px;
    font-weight: 500;
    box-shadow: var(--renderer-shadow, 0 8px 24px rgba(0, 0, 0, 0.18));
    pointer-events: none;
  }

  .block {
    min-width: 0;
    margin-bottom: 12px;
    position: relative;
    border-radius: var(--renderer-radius, 8px);
  }
  .block.markdown-block { margin-bottom: 0; }
  .block.toggle-section { margin-bottom: 8px; }
  .block.toggle-section.toggle-collapsed { margin-bottom: 4px; }
  .block-list[data-render-density='compact'] > .block.toggle-section { margin-bottom: 5px; }
  .block-list[data-render-density='compact'] > .block.toggle-section.toggle-collapsed { margin-bottom: 2px; }
  .block-list[data-render-density='airy'] > .block.toggle-section { margin-bottom: 12px; }
  .block-list[data-render-density='airy'] > .block.toggle-section.toggle-collapsed { margin-bottom: 7px; }

  .block.selected {
    background: var(--renderer-selected, #e6f0e6);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 48%, transparent) inset;
  }
  .block.dragging { opacity: 0.45; }
  .block.drop-before::before,
  .block.drop-after::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    height: 3px;
    border-radius: 2px;
    background: var(--renderer-accent, #2f6b4e);
    z-index: 5;
  }
  .block.drop-before::before { top: -8px; }
  .block.drop-after::after { bottom: -8px; }
  .block.markdown-block.drop-before::before,
  .block.toggle-section.drop-before::before { top: -2px; }
  .block.markdown-block.drop-after::after,
  .block.toggle-section.drop-after::after { bottom: -2px; }

  .grip { cursor: grab; }
  .grip:active { cursor: grabbing; }

  .selection-bar {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 0 0 10px;
    min-height: 28px;
    font-size: 12.5px;
    color: var(--renderer-accent, #2f6b4e);
  }
  .block-list .selection-bar button {
    display: inline-flex;
    align-items: center;
    font-size: 12.5px;
    padding: 3px 9px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: calc(var(--renderer-radius, 8px) * 0.85);
    background: var(--renderer-surface-subtle, transparent);
    color: var(--renderer-text, inherit);
  }

  .table-block { margin: 22px 0 16px; }
  .block-list.nested .table-block { margin: 14px 0 12px; }
  .block-list[data-render-density='compact'] > .table-block { margin: 16px 0 12px; }
  .block-list[data-render-density='airy'] > .table-block { margin: 28px 0 22px; }
  .selection-bar + .table-block { margin-top: 30px; }

  .block-handle {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -38px;
    width: 38px;
    padding: 4px 4px 0 0;
    box-sizing: border-box;
    display: flex;
    align-items: flex-start;
    justify-content: flex-end;
    opacity: 0;
    transition: opacity 0.12s;
  }
  /* Root & non-toggle blocks reveal handle on hover/focus */
  .block:not(.toggle-section):hover > .block-handle,
  .block:not(.toggle-section):focus-within > .block-handle,
  .block-handle:focus-within { opacity: 1; }
  /* Scope toggle outer handle strictly to its own header/handle/selection, never deep child edits */
  .block.toggle-section.selected > .block-handle,
  .block.toggle-section > .block-handle:hover,
  .block.toggle-section:has(> :global(.toggle-block) > :global(.toggle-header):hover) > .block-handle,
  .block.toggle-section:has(> :global(.toggle-block) > :global(.toggle-header):focus-within) > .block-handle {
    opacity: 1;
  }

  /* Compact surface-backed nested handle pill so it never slices through the parent guide rail */
  .block-handle.nested-handle {
    top: 2px;
    bottom: auto;
    left: -20px;
    width: 18px;
    height: 24px;
    padding: 0;
    z-index: 6;
    border-radius: 5px;
    background: var(--renderer-surface, #fff);
  }
  .block.selected > .block-handle.nested-handle {
    background: var(--renderer-selected, #e6f0e6);
  }
  /* Inside nested toggle bodies, keep BlockEditor row handles compact so they fit cleanly in the indent */
  .block-list.nested :global(.block-editor .handle) {
    left: -22px;
    width: 20px;
    padding: 0;
    height: 24px;
    top: 2px;
    border-radius: 5px;
    background: var(--renderer-surface, #fff);
    z-index: 6;
  }
  .block-list.nested :global(.block-editor .handle button:first-child) {
    display: none;
  }

  .block-list button {
    font: inherit;
    border: 0;
    border-radius: 5px;
    padding: 3px 5px;
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
    cursor: pointer;
  }
  .block-list .block-handle button {
    font-size: 14px;
    width: 17px;
    height: 24px;
    line-height: 1;
    padding: 0;
    border-radius: 4px;
    color: var(--renderer-text-muted, #5f7063);
  }
  .block-list button:hover:not(:disabled) {
    background: var(--renderer-hover, #edf3eb);
    border-color: var(--renderer-border, transparent);
    color: var(--renderer-accent, #2f6b4e);
  }
  .block-list button:focus-visible {
    outline: 2px solid var(--renderer-accent, #2f6b4e);
    outline-offset: 2px;
  }

  .writing-tail {
    position: relative;
    display: flex;
    align-items: center;
    min-height: 36px;
    gap: 6px;
    margin: 6px 0 0;
  }
  .tail-insert {
    position: absolute;
    left: -28px;
    font-size: 16px;
    width: 22px;
    height: 24px;
    padding: 0;
  }
  .continue-writing {
    padding: 8px 0;
    text-align: left;
    color: var(--renderer-text-muted, #5f7063);
    font-size: 14px;
  }

  .empty-toggle-btn {
    display: block;
    width: 100%;
    padding: 4px 2px;
    text-align: left;
    font-size: 13.5px;
    color: var(--renderer-text-muted, #5f7063);
    opacity: 0.72;
  }
  .empty-toggle-btn:hover { opacity: 1; }
  .empty-toggle-readonly {
    margin: 2px 0;
    font-size: 13px;
    color: var(--renderer-text-muted, #5f7063);
    opacity: 0.65;
  }

  .nested-tail {
    margin: 2px 0 0;
    opacity: 0;
    transition: opacity 0.14s;
  }
  .block-list.nested:hover > .nested-tail,
  .block-list.nested:focus-within > .nested-tail,
  .nested-tail:focus-within {
    opacity: 1;
  }
  .nested-tail-btn {
    padding: 2px 6px;
    font-size: 12px;
    color: var(--renderer-text-muted, #5f7063);
  }

  @media (hover: none) {
    .block-list:not(.nested) .block-handle { opacity: 1; }
    .block-list.nested .block-handle.nested-handle { opacity: 0; pointer-events: none; }
    .block-list.nested .block:focus-within > .block-handle.nested-handle,
    .block-list.nested .block.selected > .block-handle.nested-handle { opacity: 1; pointer-events: auto; }
    .nested-tail { opacity: 0.65; }
  }
  @media (max-width: 760px) {
    .block-handle:not(.nested-handle) { left: -36px; width: 36px; padding-right: 2px; }
    .tail-insert { left: -26px; }
  }
  @media (max-width: 640px) {
    .block-handle.nested-handle { left: -17px; width: 16px; }
    .block-list.nested :global(.block-editor .handle) { left: -17px; width: 16px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .block-handle,
    .nested-tail { transition: none; }
  }
</style>
