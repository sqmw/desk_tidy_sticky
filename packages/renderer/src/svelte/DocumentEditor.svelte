<script lang="ts">
  import type { RendererDocument } from '../document.js';
  import { tick, untrack, onDestroy } from 'svelte';
  import TableEditor from './TableEditor.svelte';
  import BlockEditor from './BlockEditor.svelte';
  import MediaBlock from './MediaBlock.svelte';
  import MediaInsertDialog from './MediaInsertDialog.svelte';
  import DocumentBlockMenu from './DocumentBlockMenu.svelte';
  import { serializeDocument, parseDocument, createBlockId } from '../document.js';
  import { createTable } from '../table/index.js';
  import { insertDocumentBlock, replaceDocumentBlock, moveDocumentBlock, removeDocumentBlock, blockSelectionRange, moveDocumentBlocks, removeDocumentBlocks, duplicateDocumentBlocks } from '../document-operations.js';
  import { insertWritingBlock } from './document-insertion.js';
  import { createDocumentHistory } from '../document-history.js';
  import { createMemoryMediaStore, createMediaUrlCache } from '../media/store.js';
  import type { MediaStore } from '../media/store.js';
  import { validateMediaUpload } from '../media/validation.js';
  import { createAssetMediaBlock, createUrlMediaBlock, MEDIA_KIND_LABELS } from '../media/model.js';
  import type { MediaBlock as MediaBlockData, MediaKind } from '../media/model.js';
  import { setMediaContext } from './media-context.js';
  import { MEDIA_ICONS, isClipboardMediaOnlyPaste, normalizePastedFile } from './media-icons.js';
  import { resolveRendererTheme, themeToStyleString, themeToDataAttrs } from '../theme.js';
  import type { RendererTheme, RendererThemeInput } from '../theme.js';
  import { setRendererThemeContext } from './theme-context.js';
  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false, theme = null, mediaStore = null }: {
    value: RendererDocument;
    onChange?: (next: RendererDocument) => void | boolean;
    onDraftChange?: (dirty: boolean) => void;
    readonly?: boolean;
    theme?: string | RendererTheme | RendererThemeInput | null;
    mediaStore?: MediaStore | null;
  } = $props();
  const resolvedTheme = $derived(theme == null ? null : resolveRendererTheme(theme));
  const themeStyle = $derived(resolvedTheme ? themeToStyleString(resolvedTheme) : undefined);
  const themeAttrs = $derived(resolvedTheme ? themeToDataAttrs(resolvedTheme) : {});
  setRendererThemeContext(() => resolvedTheme);

  const fallbackMediaStore = createMemoryMediaStore({ ephemeral: true });
  let activeStore = $derived(mediaStore ?? fallbackMediaStore);
  let urlCache = $state(untrack(() => createMediaUrlCache(mediaStore ?? fallbackMediaStore)));
  let cacheOwner: MediaStore = untrack(() => mediaStore ?? fallbackMediaStore);
  $effect(() => {
    const nextStore = mediaStore ?? fallbackMediaStore;
    if (nextStore !== cacheOwner) {
      urlCache.dispose();
      cacheOwner = nextStore;
      urlCache = createMediaUrlCache(nextStore);
    }
  });
  setMediaContext({
    getStore: () => activeStore,
    getUrlCache: () => urlCache,
  });
  onDestroy(() => {
    urlCache.dispose();
    if (!mediaStore) fallbackMediaStore.close?.();
  });
  let current = $state(untrack(() => value));
  // One transaction history for the whole document: text, table and
  // structural edits commit here in the order they were accepted.
  const history = createDocumentHistory(untrack(() => value));
  let hist = $state({ canUndo: false, canRedo: false, undoLabel: '', redoLabel: '' });
  let appliedFingerprint = untrack(() => serializeDocument(value));
  function syncHist() {
    hist = { canUndo: history.canUndo, canRedo: history.canRedo, undoLabel: history.undoLabel, redoLabel: history.redoLabel };
    pruneSelection();
  }
  $effect(() => {
    const next = value;
    untrack(() => {
      let fingerprint;
      try { fingerprint = serializeDocument(next); } catch { current = next; return; }
      if (fingerprint === appliedFingerprint) { current = next; return; }
      // A real external load/update starts a fresh stack: undo must never
      // walk back across another writer's version.
      appliedFingerprint = fingerprint;
      current = next;
      history.reset(next);
      removed = null;
      selected = []; selectionAnchor = null;
      syncHist();
    });
  });
  type Handle = { flush?: () => boolean; hasDraft?: () => boolean; focus?: () => Promise<void> | void };
  let editors = $state<Record<string, Handle | undefined>>(Object.create(null));
  let blocks = $state<Record<string, HTMLElement>>(Object.create(null));
  let drafts = $state(Object.create(null));
  let removed = $state<{ block: any; index: number } | null>(null);
  let error = $state('');
  let mediaNotice = $state('');
  let mediaBusy = $state(false);
  let fileDragCount = $state(0);
  let fileDropLabel = $state('');
  type MarkdownSplit = { beforeText: string; afterText: string };
  type MediaDialogState = {
    mode: 'insert' | 'replace';
    kind: MediaKind | 'any';
    tab: 'upload' | 'url';
    index: number;
    split?: { blockId: string; beforeText: string; afterText: string };
    replaceBlock?: MediaBlockData;
    error: string;
  };
  let mediaDialog = $state<MediaDialogState | null>(null);
  type Menu = { kind: 'insert' | 'actions'; anchor: HTMLElement; index: number; blockId?: string; reuseId?: string; returnId?: string };
  let menu = $state<Menu | null>(null);
  let rootEl = $state<HTMLDivElement>();
  // Cross-block selection: an ordered id list plus the shift-click anchor.
  // Semantics (range/move/remove/duplicate) live in document-operations;
  // this layer only translates gestures into those commands.
  let selected = $state<string[]>([]);
  let selectionAnchor = $state<string | null>(null);
  let dragIds = $state<string[] | null>(null);
  let dropTarget = $state<{ id: string; after: boolean } | null>(null);
  $effect(() => { if (readonly) { menu = null; selected = []; selectionAnchor = null; } });
  function clearSelection() { selected = []; selectionAnchor = null; }
  function selectOnly(id: string) { selected = [id]; selectionAnchor = id; }
  function pruneSelection() {
    const alive = new Set(current.blocks.map(block => block.id));
    selected = selected.filter(id => alive.has(id));
    if (selectionAnchor && !alive.has(selectionAnchor)) selectionAnchor = selected[0] ?? null;
  }
  const lastBlock = $derived(value.blocks.at(-1));
  const trailingEmpty = $derived(lastBlock?.type === 'markdown' && lastBlock.text === '');
  const menuItems = $derived(menu?.kind === 'insert' ? [
    { id: 'markdown', icon: 'T', label: '文字', hint: '直接书写，支持 Markdown' },
    { id: 'table', icon: '▦', label: '表格', hint: '3 × 3，之后可增删行列' },
    { id: 'image', iconPaths: MEDIA_ICONS.image, groupBefore: '媒体与附件', label: '图片', hint: '上传本地或 https:// 图片' },
    { id: 'video', iconPaths: MEDIA_ICONS.video, label: '视频', hint: 'MP4 / WebM / MOV 等' },
    { id: 'audio', iconPaths: MEDIA_ICONS.audio, label: '音频', hint: 'MP3 / M4A / WAV 等' },
    { id: 'file', iconPaths: MEDIA_ICONS.file, label: '附件', hint: 'PDF / ZIP / 文档等' },
  ] : [
    { id: 'before', icon: '＋', label: '在上方插入' },
    { id: 'after', icon: '＋', label: '在下方插入' },
    { id: 'up', icon: '↑', label: '上移区块', disabled: menu?.index === 0 },
    { id: 'down', icon: '↓', label: '下移区块', disabled: menu?.index === current.blocks.length - 1 },
    { id: 'duplicate', icon: '⧉', label: '复制区块', hint: 'Ctrl/⌘ + D' },
    { id: 'remove', icon: '−', label: '移除区块', hint: '移除后可以撤销', danger: true },
  ]);

  export function hasDraft() { return Object.values(editors).some(editor => editor?.hasDraft?.()); }
  export function flush() {
    for (const editor of Object.values(editors)) if (editor?.flush?.() === false) { error = '有一处输入尚未完成或存在冲突，请处理后再继续。'; return false; }
    error = ''; return true;
  }
  function apply(next: RendererDocument, label = '编辑') {
    if (readonly) return false;
    try {
      const copy = parseDocument(serializeDocument(next));
      const previous = appliedFingerprint;
      appliedFingerprint = serializeDocument(copy);
      try {
        if (onChange(copy) === false) throw new Error('宿主未接受修改，当前内容和草稿仍保留。');
      } catch (reason) { appliedFingerprint = previous; throw reason; }
      history.commit(copy, label);
      current = copy; error = ''; syncHist(); return true;
    } catch (reason) { error = reason instanceof Error ? reason.message : '修改未应用。'; return false; }
  }
  function updateBlock(block: any) {
    const label = block.type === 'table' ? '编辑表格' : block.type === 'media' ? '编辑媒体' : '编辑文字';
    return apply(replaceDocumentBlock(current, block), label);
  }
  function isMediaKind(id: string): id is MediaKind {
    return id === 'image' || id === 'video' || id === 'audio' || id === 'file';
  }
  function spliceWithBlocks(baseDoc: RendererDocument, inserted: any[], index: number, split?: { blockId: string; beforeText: string; afterText: string }): RendererDocument {
    const blocksCopy = [...baseDoc.blocks];
    if (split) {
      const pos = blocksCopy.findIndex(b => b.id === split.blockId);
      if (pos >= 0) {
        const replacement: any[] = [];
        if (split.beforeText) replacement.push({ ...blocksCopy[pos], text: split.beforeText });
        replacement.push(...inserted);
        if (split.afterText) replacement.push({ id: createBlockId(), type: 'markdown', text: split.afterText });
        blocksCopy.splice(pos, 1, ...replacement);
        return { ...baseDoc, blocks: blocksCopy };
      }
    }
    const clamped = Math.max(0, Math.min(blocksCopy.length, index));
    blocksCopy.splice(clamped, 0, ...inserted);
    return { ...baseDoc, blocks: blocksCopy };
  }
  async function storeFilesAsMediaBlocks(files: File[], preferredKind: MediaKind | 'any' = 'any') {
    const created: MediaBlockData[] = [];
    const errors: string[] = [];
    for (const rawFile of files) {
      const file = normalizePastedFile(rawFile);
      const verdict = await validateMediaUpload(file, preferredKind);
      if (verdict.ok === false) {
        errors.push(verdict.message);
        continue;
      }
      try {
        const saved = await activeStore.put({ blob: file, name: verdict.name, mimeType: verdict.mimeType });
        created.push(createAssetMediaBlock({
          id: createBlockId(),
          kind: verdict.kind,
          assetId: saved.assetId,
          name: saved.name,
          mimeType: saved.mimeType,
          size: saved.size,
        }));
      } catch (reason) {
        errors.push(reason instanceof Error ? reason.message : `保存「${verdict.name}」失败，请重试。`);
      }
    }
    return { created, errors };
  }
  export function openMediaPicker(kind: MediaKind | 'any' = 'any', index = current.blocks.length) {
    if (readonly || !flush()) return;
    mediaDialog = { mode: 'insert', kind, tab: 'upload', index, error: '' };
  }
  export async function insertMediaFiles(files: File[] | FileList, index = current.blocks.length, split?: { blockId: string; beforeText: string; afterText: string }, preferredKind: MediaKind | 'any' = 'any') {
    if (readonly || !flush()) return false;
    const list = Array.from(files);
    if (!list.length) return false;
    mediaBusy = true;
    mediaNotice = '';
    try {
      const { created, errors } = await storeFilesAsMediaBlocks(list, preferredKind);
      if (errors.length) {
        const msg = errors.join('；');
        if (mediaDialog) mediaDialog = { ...mediaDialog, error: msg };
        else error = msg;
      }
      if (!created.length) return false;
      const label = created.length === 1 ? `插入${MEDIA_KIND_LABELS[created[0].kind]}` : `插入 ${created.length} 个媒体`;
      const next = spliceWithBlocks(current, created, index, split);
      if (!apply(next, label)) return false;
      if (errors.length) mediaNotice = `已插入 ${created.length} 个文件，${errors.length} 个未通过校验`;
      return true;
    } finally {
      mediaBusy = false;
    }
  }
  export function insertMediaUrl(payload: { kind: MediaKind; url: string; name?: string }, index = current.blocks.length, split?: { blockId: string; beforeText: string; afterText: string }) {
    if (readonly || !flush()) return false;
    try {
      const created = createUrlMediaBlock({
        id: createBlockId(),
        kind: payload.kind,
        url: payload.url,
        name: payload.name || '',
      });
      const next = spliceWithBlocks(current, [created], index, split);
      return apply(next, `插入${MEDIA_KIND_LABELS[created.kind]}`);
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : '网络链接无效。';
      if (mediaDialog) mediaDialog = { ...mediaDialog, error: msg };
      else error = msg;
      return false;
    }
  }
  async function handleDialogFiles(files: File[], kind: MediaKind | 'any') {
    const dlg = mediaDialog;
    if (!dlg) return false;
    if (dlg.mode === 'replace' && dlg.replaceBlock) {
      mediaBusy = true;
      try {
        const { created, errors } = await storeFilesAsMediaBlocks(files.slice(0, 1), kind);
        if (!created.length) {
          mediaDialog = { ...dlg, error: errors[0] || '替换失败。' };
          return false;
        }
        const replacement = created[0];
        const prev = dlg.replaceBlock;
        const updated: MediaBlockData = {
          ...replacement,
          id: prev.id,
          caption: prev.caption ?? '',
          alt: prev.alt ?? '',
          widthPct: prev.widthPct ?? 100,
          align: prev.align ?? 'center',
        };
        return updateBlock(updated);
      } finally {
        mediaBusy = false;
      }
    }
    return await insertMediaFiles(files, dlg.index, dlg.split, kind);
  }
  function handleDialogUrl(payload: { kind: MediaKind; url: string; name: string }) {
    const dlg = mediaDialog;
    if (!dlg) return false;
    if (dlg.mode === 'replace' && dlg.replaceBlock) {
      try {
        const prev = dlg.replaceBlock;
        const created = createUrlMediaBlock({
          id: prev.id,
          kind: payload.kind,
          url: payload.url,
          name: payload.name,
          caption: prev.caption ?? '',
          alt: prev.alt ?? '',
          widthPct: prev.widthPct ?? 100,
          align: prev.align ?? 'center',
        });
        return updateBlock(created);
      } catch (reason) {
        mediaDialog = { ...dlg, error: reason instanceof Error ? reason.message : '网络链接无效。' };
        return false;
      }
    }
    return insertMediaUrl(payload, dlg.index, dlg.split);
  }
  function removeSingleBlock(blockId: string) {
    structural(() => {
      const index = current.blocks.findIndex(block => block.id === blockId);
      if (index < 0) return;
      const block = current.blocks[index];
      if (apply(removeDocumentBlock(current, block.id), '移除区块')) {
        removed = { block, index }; menu = null; delete editors[block.id]; delete drafts[block.id]; report();
        const next = current.blocks[Math.min(index, current.blocks.length - 1)];
        if (next) void focusBlock(next.id);
      }
    });
  }
  function isExternalFileDrag(event: DragEvent) {
    return !dragIds && !readonly && Boolean(event.dataTransfer?.types?.includes('Files'));
  }
  function onEditorFileDragEnter(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    fileDragCount += 1;
    const count = event.dataTransfer?.items?.length || 0;
    fileDropLabel = count > 1 ? `松开以插入 ${count} 个文件` : '松开以插入媒体或附件';
  }
  function onEditorFileDragLeave(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    fileDragCount = Math.max(0, fileDragCount - 1);
  }
  function onEditorFileDragOver(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }
  async function onEditorFileDrop(event: DragEvent) {
    if (!isExternalFileDrag(event)) return;
    event.preventDefault();
    fileDragCount = 0;
    const files = Array.from(event.dataTransfer?.files || []);
    const target = dropTarget;
    dropTarget = null;
    if (!files.length) return;
    let index = current.blocks.length;
    if (target) {
      const pos = current.blocks.findIndex(b => b.id === target.id);
      if (pos >= 0) index = target.after ? pos + 1 : pos;
    }
    await insertMediaFiles(files, index);
  }
  function onRootPaste(event: ClipboardEvent) {
    if (readonly || event.defaultPrevented) return;
    if ((event.target as Element)?.closest?.('textarea, input, select, [contenteditable="true"]')) return;
    if (!isClipboardMediaOnlyPaste(event.clipboardData)) return;
    event.preventDefault();
    const files = Array.from(event.clipboardData?.files || []);
    if (files.length) void insertMediaFiles(files, current.blocks.length);
  }
  export function historyState() { return { ...hist }; }
  export function undo() { return travel('undo'); }
  export function redo() { return travel('redo'); }
  function travel(direction: 'undo' | 'redo') {
    if (readonly || !flush()) return false;
    const target = direction === 'undo' ? history.undoTarget : history.redoTarget;
    if (!target) return false;
    try {
      const previous = appliedFingerprint;
      appliedFingerprint = serializeDocument(target);
      try {
        if (onChange(target) === false) throw new Error('宿主未接受撤销，当前内容仍保留。');
      } catch (reason) { appliedFingerprint = previous; throw reason; }
      history[direction]();
      current = target; removed = null; menu = null; error = ''; syncHist();
      return true;
    } catch (reason) { error = reason instanceof Error ? reason.message : '撤销未应用。'; return false; }
  }
  function historyKeydown(event: KeyboardEvent) {
    if (readonly || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    const direction = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' && !event.shiftKey ? 'redo' : null;
    if (!direction) return;
    // Editable surfaces own their native draft undo; rich table cells
    // delegate through onHistoryTravel instead of bubbling here.
    if (!(event.target instanceof Element) || !rootEl?.contains(event.target)) return;
    if (event.target.closest('textarea, input, select, [contenteditable="true"]')) return;
    event.preventDefault();
    travel(direction);
  }
  function structural(change: () => unknown) {
    if (readonly || !flush()) return;
    try { change(); } catch (reason) { error = reason instanceof Error ? reason.message : '操作未应用。'; }
  }
  async function focusBlock(id: string) {
    await tick();
    await editors[id]?.focus?.();
    blocks[id]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  export async function focus() {
    if (readonly) return;
    if (current.blocks.length) await focusBlock(current.blocks[0].id);
    else insert('markdown', 0);
  }
  function insertAccepted(type: 'table' | 'markdown', index: number, reuseId?: string) {
    const result = insertWritingBlock(current, type, index, reuseId);
    if (result.document === current || apply(result.document, type === 'table' ? '插入表格' : '插入文字')) { menu = null; void focusBlock(result.focusId); }
  }
  function insert(type: 'table' | 'markdown', index: number, reuseId?: string) {
    structural(() => insertAccepted(type, index, reuseId));
  }
  function continueWriting(index = current.blocks.length) {
    structural(() => {
      const candidate = current.blocks[index];
      if (candidate?.type === 'markdown' && candidate.text === '') { void focusBlock(candidate.id); return; }
      const last = current.blocks.at(-1);
      insertAccepted('markdown', index, index === current.blocks.length && last?.type === 'markdown' && last.text === '' ? last.id : undefined);
    });
  }
  function openInsertion(anchor: HTMLElement, index: number, reuseId?: string, returnId?: string) {
    if (!flush()) return;
    menu = { kind: 'insert', anchor, index, reuseId, returnId };
  }
  function closeMenu(restore: boolean) {
    const previous = menu; menu = null;
    if (restore && previous) { if (previous.returnId) void focusBlock(previous.returnId); else previous.anchor.focus(); }
  }
  function choose(id: string) {
    const target = menu; if (!target) return;
    if (target.kind === 'insert') {
      if (isMediaKind(id)) {
        menu = null;
        mediaDialog = { mode: 'insert', kind: id, tab: 'upload', index: target.index, error: '' };
        return;
      }
      insert(id as 'table' | 'markdown', target.index, target.reuseId);
      return;
    }
    if (id === 'before' || id === 'after') { openInsertion(target.anchor, target.index + (id === 'after' ? 1 : 0)); return; }
    structural(() => {
      const index = current.blocks.findIndex(block => block.id === target.blockId);
      if (index < 0) throw new Error('区块位置已变化，请重新选择。');
      if (id === 'duplicate') {
        selectOnly(target.blockId!); menu = null; duplicateSelected();
      } else if (id === 'remove') {
        removeSingleBlock(target.blockId!);
      } else if (apply(moveDocumentBlock(current, target.blockId!, id === 'up' ? -1 : 1), '移动区块')) { menu = null; void focusBlock(target.blockId!); }
    });
  }
  function restoreRemoved() {
    structural(() => { if (!removed) return; const id = removed.block.id; if (apply(insertDocumentBlock(current, removed.block, Math.min(removed.index, current.blocks.length)), '恢复区块')) { removed = null; void focusBlock(id); } });
  }
  function removeSelected() {
    if (!selected.length) return;
    structural(() => {
      const firstIndex = Math.min(...selected.map(id => current.blocks.findIndex(block => block.id === id)));
      if (apply(removeDocumentBlocks(current, selected), selected.length > 1 ? `移除 ${selected.length} 个区块` : '移除区块')) {
        for (const id of selected) { delete editors[id]; delete drafts[id]; }
        removed = null; clearSelection(); report();
        const next = current.blocks[Math.min(firstIndex, current.blocks.length - 1)];
        if (next) void focusBlock(next.id);
      }
    });
  }
  function duplicateSelected() {
    if (!selected.length) return;
    structural(() => {
      const before = new Set(current.blocks.map(block => block.id));
      if (apply(duplicateDocumentBlocks(current, selected), selected.length > 1 ? `复制 ${selected.length} 个区块` : '复制区块')) {
        selected = current.blocks.filter(block => !before.has(block.id)).map(block => block.id);
        selectionAnchor = selected[0] ?? null;
      }
    });
  }
  function moveSelectedBy(offset: number) {
    if (!selected.length) return;
    structural(() => {
      const positions = selected.map(id => current.blocks.findIndex(block => block.id === id)).sort((a, b) => a - b);
      const remaining = current.blocks.length - positions.length;
      // Target index counts the document without the moved blocks.
      const clamped = offset < 0 ? Math.max(0, positions[0] - 1) : Math.min(remaining, positions[0] + 1);
      if (apply(moveDocumentBlocks(current, selected, clamped), selected.length > 1 ? `移动 ${selected.length} 个区块` : '移动区块')) {
        void focusBlock(selected[0]);
      }
    });
  }
  function gripClick(event: MouseEvent, block: any, index: number) {
    if (event.shiftKey && selectionAnchor) {
      if (!flush()) return;
      try { selected = blockSelectionRange(current, selectionAnchor, block.id); } catch { selectOnly(block.id); }
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      if (!flush()) return;
      selected = selected.includes(block.id) ? selected.filter(id => id !== block.id) : [...selected, block.id];
      selectionAnchor = block.id;
      return;
    }
    selectOnly(block.id);
    if (flush()) menu = { kind: 'actions', anchor: event.currentTarget as HTMLElement, index, blockId: block.id };
  }
  function dragStart(event: DragEvent, block: any) {
    if (readonly || !flush()) { event.preventDefault(); return; }
    if (!selected.includes(block.id)) selectOnly(block.id);
    dragIds = [...selected];
    event.dataTransfer?.setData('text/plain', dragIds.join('\n'));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }
  function dragOver(event: DragEvent, block: any) {
    if (isExternalFileDrag(event)) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      dropTarget = { id: block.id, after: event.clientY > rect.top + rect.height / 2 };
      return;
    }
    if (!dragIds) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    dropTarget = { id: block.id, after: event.clientY > rect.top + rect.height / 2 };
  }
  function drop(event: DragEvent) {
    if (isExternalFileDrag(event)) return;
    event.preventDefault();
    const ids = dragIds, target = dropTarget;
    dragIds = null; dropTarget = null;
    if (!ids?.length || !target) return;
    structural(() => {
      const without = current.blocks.filter(block => !ids.includes(block.id));
      let targetIndex = without.findIndex(block => block.id === target.id);
      if (targetIndex < 0) targetIndex = without.length;
      else if (target.after) targetIndex += 1;
      if (apply(moveDocumentBlocks(current, ids, targetIndex), ids.length > 1 ? `移动 ${ids.length} 个区块` : '移动区块')) {
        selected = ids; selectionAnchor = ids[0];
      }
    });
  }
  function selectionKeydown(event: KeyboardEvent) {
    if (readonly || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (!(event.target instanceof Element) || !rootEl?.contains(event.target)) return;
    if (event.target.closest('textarea, input, select, [contenteditable="true"]')) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      if (flush()) { selected = current.blocks.map(block => block.id); selectionAnchor = selected[0] ?? null; }
      return;
    }
    if (!selected.length) return;
    if (event.key === 'Escape') { event.preventDefault(); clearSelection(); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeSelected(); return; }
    if (mod && event.key.toLowerCase() === 'd') { event.preventDefault(); duplicateSelected(); return; }
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      moveSelectedBy(event.key === 'ArrowUp' ? -1 : 1);
    }
  }
  function report() { onDraftChange(Object.values(drafts).some(Boolean)); }
</script>

<svelte:window onkeydown={event => { historyKeydown(event); selectionKeydown(event); }} />
<div class="document-editor" class:file-dragging={fileDragCount > 0} bind:this={rootEl} {...themeAttrs} style={themeStyle}
  ondragenter={onEditorFileDragEnter}
  ondragleave={onEditorFileDragLeave}
  ondragover={onEditorFileDragOver}
  ondrop={onEditorFileDrop}
  onpaste={onRootPaste}>
  {#if fileDragCount > 0 && !readonly}<div class="file-drop-pill" role="status">{fileDropLabel}</div>{/if}
  {#if !readonly && selected.length}<div class="selection-bar" role="status">已选 {selected.length} 个区块
    <button onclick={duplicateSelected}>复制</button>
    <button onclick={removeSelected}>删除</button>
    <button onclick={clearSelection}>取消选择</button>
  </div>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if mediaNotice}<p class="media-notice" role="status">{mediaNotice}</p>{/if}
  {#each value.blocks as block, index (block.id)}
    <section bind:this={blocks[block.id]} class="block" class:markdown-block={block.type === 'markdown'} class:table-block={block.type === 'table'} class:media-section={block.type === 'media'} class:selected={selected.includes(block.id)}
      class:drop-before={dropTarget?.id === block.id && !dropTarget?.after} class:drop-after={dropTarget?.id === block.id && !!dropTarget?.after}
      class:dragging={dragIds?.includes(block.id)} aria-label="内容区块 {index + 1}" data-selected={selected.includes(block.id)}
      ondragover={event => dragOver(event, block)} ondrop={drop}
      onfocusin={event => { if (!(event.target as Element).closest('.block-handle')) clearSelection(); }}>
      {#if !readonly && block.type !== 'markdown'}<div class="block-handle">
        <button class="insert-handle" aria-label="在区块 {index + 1} 插入内容" title="插入内容" onclick={event => openInsertion(event.currentTarget, index + 1, block.type === 'markdown' && block.text === '' ? block.id : undefined)}>＋</button>
        <button class="grip" draggable="true" aria-label="区块 {index + 1} 操作，拖动排序，Shift 点击多选" title="拖动排序 · Shift 点击多选 · 点击打开菜单"
          onclick={event => gripClick(event, block, index)}
          ondragstart={event => dragStart(event, block)}
          ondragend={() => { dragIds = null; dropTarget = null; }}>⠿</button>
      </div>{/if}
      {#if block.type === 'table'}
        <TableEditor bind:this={editors[block.id]} value={block} onChange={updateBlock} onDraftChange={dirty => { drafts[block.id] = dirty; report(); }} onHistoryTravel={travel} historyCanUndo={hist.canUndo} historyCanRedo={hist.canRedo} {readonly} />
      {:else if block.type === 'media'}
        <MediaBlock bind:this={editors[block.id]} value={block} {readonly}
          onChange={updateBlock}
          onReplace={(initialTab = 'upload') => {
            if (!flush()) return;
            mediaDialog = {
              mode: 'replace',
              kind: block.kind,
              tab: initialTab,
              index,
              replaceBlock: block,
              error: '',
            };
          }}
          onRemove={() => removeSingleBlock(block.id)} />
      {:else if block.type === 'markdown'}
        <BlockEditor bind:this={editors[block.id]} value={block.text} leadingFlush={index === 0}
          onChange={text => updateBlock({ ...block, text })}
          onDraftChange={dirty => { drafts[block.id] = dirty; report(); }} {readonly}
          onHistoryTravel={travel}
          onInsertTable={(split) => {
            if (split) {
              const table = createTable(3, 3);
              const next = spliceWithBlocks(current, [table], index + 1, { blockId: block.id, ...split });
              if (apply(next, '插入表格')) void focusBlock(table.id);
            } else {
              insert('table', index + 1);
            }
          }}
          onInsertMedia={(kind, split) => {
            mediaDialog = {
              mode: 'insert',
              kind,
              tab: 'upload',
              index: index + 1,
              split: split ? { blockId: block.id, ...split } : undefined,
              error: '',
            };
          }}
          onPasteMedia={(files, split) => {
            void insertMediaFiles(files, index + 1, split ? { blockId: block.id, ...split } : undefined);
          }} />
      {:else}<p>暂不支持“{block.type}”区块，保存和导出会保留原始数据。</p>{/if}
    </section>
  {/each}
  {#if !readonly}
    {#if !trailingEmpty}<div class="writing-tail"><button class="tail-insert" aria-label="插入内容" onclick={event => openInsertion(event.currentTarget, current.blocks.length)}>＋</button><button class="continue-writing" onclick={() => continueWriting()}>继续书写，或输入 / 插入内容…</button></div>{/if}
    {#if removed}<div class="undo-removal" role="status">已移除区块 <button onclick={restoreRemoved}>撤销移除</button></div>{/if}
  {/if}
  {#if menu}{#key menu.kind}<DocumentBlockMenu anchor={menu.anchor} title={menu.kind === 'insert' ? '插入内容' : '区块操作'} items={menuItems} onChoose={choose} onClose={closeMenu}/>{/key}{/if}
  <MediaInsertDialog
    open={Boolean(mediaDialog)}
    mode={mediaDialog?.mode ?? 'insert'}
    initialKind={mediaDialog?.kind ?? 'any'}
    initialTab={mediaDialog?.tab ?? 'upload'}
    initialUrl={mediaDialog?.replaceBlock?.source === 'url' ? (mediaDialog.replaceBlock.url ?? '') : ''}
    initialName={mediaDialog?.replaceBlock?.name ?? ''}
    ephemeral={Boolean(activeStore.ephemeral)}
    busy={mediaBusy}
    error={mediaDialog?.error ?? ''}
    onClose={() => { mediaDialog = null; }}
    onSubmitFiles={handleDialogFiles}
    onSubmitUrl={handleDialogUrl}
  />
</div>

<style>
  .document-editor { position: relative; min-width: 0; padding-left: var(--editor-gutter, 40px); color: var(--renderer-text, inherit); font-family: var(--renderer-font-body, inherit); color-scheme: var(--renderer-color-scheme, light); }
  .document-editor.file-dragging { outline: 1.5px dashed var(--renderer-accent, #2f6b4e); outline-offset: 8px; border-radius: var(--renderer-radius, 8px); }
  .file-drop-pill { position: sticky; top: 10px; z-index: 40; width: fit-content; margin: 0 auto 8px; padding: 5px 12px; border-radius: 999px; background: var(--renderer-accent, #2f6b4e); color: var(--renderer-surface, #fff); font-size: 12.5px; font-weight: 500; box-shadow: var(--renderer-shadow, 0 8px 24px rgba(0,0,0,.18)); pointer-events: none; }
  .media-notice { margin: 4px 0 8px; font-size: 12.5px; color: var(--renderer-text-muted, #5f7063); }
  .document-editor[data-renderer-theme] { background: var(--renderer-surface, transparent); }
  .block { min-width: 0; margin-bottom: 12px; position: relative; border-radius: var(--renderer-radius, 8px); }
  .block.markdown-block { margin-bottom: 0; }
  .block.selected { background: var(--renderer-selected, #e6f0e6); box-shadow: 0 0 0 2px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 48%, transparent) inset; }
  .block.dragging { opacity: .45; }
  .block.drop-before::before, .block.drop-after::after { content: ''; position: absolute; left: 0; right: 0; height: 3px; border-radius: 2px; background: var(--renderer-accent, #2f6b4e); z-index: 5; }
  .block.drop-before::before { top: -8px; }
  .block.drop-after::after { bottom: -8px; }
  .block.markdown-block.drop-before::before { top: -2px; }
  .block.markdown-block.drop-after::after { bottom: -2px; }
  .grip { cursor: grab; }
  .grip:active { cursor: grabbing; }
  .selection-bar { display: flex; gap: 6px; align-items: center; margin: 0 0 10px; min-height: 28px; font-size: 12.5px; color: var(--renderer-accent, #2f6b4e); }
  .document-editor .selection-bar button { display: inline-flex; align-items: center; font-size: 12.5px; padding: 3px 9px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: calc(var(--renderer-radius, 8px) * 0.85); background: var(--renderer-surface-subtle, transparent); color: var(--renderer-text, inherit); }
  .table-block { margin: 22px 0 16px; }
  :where(.document-editor[data-render-density='compact']) .table-block { margin: 16px 0 12px; }
  :where(.document-editor[data-render-density='airy']) .table-block { margin: 28px 0 22px; }
  .selection-bar + .table-block { margin-top: 30px; }
  .block-handle { position: absolute; top: 0; bottom: 0; left: -38px; width: 38px; padding: 4px 4px 0 0; box-sizing: border-box; display: flex; align-items: flex-start; justify-content: flex-end; opacity: 0; transition: opacity .12s; }
  .block:hover > .block-handle, .block:focus-within > .block-handle, .block-handle:focus-within { opacity: 1; }
  .document-editor button { font: inherit; border: 0; border-radius: 5px; padding: 3px 5px; background: transparent; color: var(--renderer-text-muted, #5f7063); cursor: pointer; }
  .document-editor .block-handle button { font-size: 14px; width: 17px; height: 24px; line-height: 1; padding: 0; border-radius: 4px; color: var(--renderer-text-muted, #5f7063); }
  .document-editor button:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: var(--renderer-border, transparent); color: var(--renderer-accent, #2f6b4e); }
  .document-editor button:focus-visible { outline: 2px solid var(--renderer-accent, #2f6b4e); outline-offset: 2px; }
  .writing-tail { position: relative; display: flex; align-items: center; min-height: 36px; gap: 6px; margin: 6px 0 0; }
  .tail-insert { position: absolute; left: -28px; font-size: 16px; width: 22px; height: 24px; padding: 0; }
  .continue-writing { padding: 8px 0; text-align: left; color: var(--renderer-text-muted, #5f7063); font-size: 14px; }
  .undo-removal { margin-top: 15px; font-size: 12px; color: var(--renderer-text-muted, #5f7063); }
  .document-editor .undo-removal button { color: var(--renderer-accent, #2f6b4e); text-decoration: underline; }
  p[role='alert'] { color: var(--renderer-danger, #b3352b); }
  @media (hover: none) { .block-handle { opacity: 1; } }
  @media (max-width: 760px) { .block-handle { left: -36px; width: 36px; padding-right: 2px; } .tail-insert { left: -26px; } }
  @media (prefers-reduced-motion: reduce) { .block-handle { transition: none; } }
</style>
