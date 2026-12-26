<script lang="ts">
  import type { RendererDocument } from '../document.js';
  import { untrack, onDestroy } from 'svelte';
  import DocumentBlockList from './DocumentBlockList.svelte';
  import MediaInsertDialog from './MediaInsertDialog.svelte';
  import { serializeDocument, parseDocument, createBlockId } from '../document.js';
  import { insertDocumentBlock } from '../document-operations.js';
  import { createDocumentHistory } from '../document-history.js';
  import { createMemoryMediaStore, createMediaUrlCache } from '../media/store.js';
  import type { MediaStore } from '../media/store.js';
  import { validateMediaUpload } from '../media/validation.js';
  import { createAssetMediaBlock, createUrlMediaBlock, MEDIA_KIND_LABELS } from '../media/model.js';
  import type { MediaBlock as MediaBlockData, MediaKind } from '../media/model.js';
  import { setMediaContext } from './media-context.js';
  import { setDocumentRootContext } from './document-context.js';
  import type { MediaDialogRequest } from './document-context.js';
  import { normalizePastedFile } from './media-icons.js';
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
  let destroyed = false;
  onDestroy(() => {
    destroyed = true;
    urlCache.dispose();
    if (!mediaStore) fallbackMediaStore.close?.();
  });

  let current = $state(untrack(() => value));
  // Single root transaction history for the entire document tree (root + all nested toggles).
  const history = createDocumentHistory(untrack(() => value));
  let hist = $state({ canUndo: false, canRedo: false, undoLabel: '', redoLabel: '' });
  let appliedFingerprint = untrack(() => serializeDocument(value));
  let resetEpoch = $state(0);
  let removed = $state<{ block: any; index: number } | null>(null);
  let error = $state('');
  let mediaNotice = $state('');
  let mediaBusy = $state(false);
  let rootEl = $state<HTMLDivElement>();
  let rootList = $state<{
    flush: () => boolean;
    hasDraft: () => boolean;
    focus: (where?: 'start' | 'end') => Promise<void>;
    continueWriting: (index?: number) => void;
    insertToggleBlock: (index?: number) => boolean;
  }>();

  // Single-active UI coordination across all nesting depths.
  let activeSelectionScope = $state<string | null>(null);
  let activeMenuScope = $state<string | null>(null);
  let activeDragScope = $state<string | null>(null);
  let activeFileDropScope = $state<string | null>(null);

  type MediaDialogState = MediaDialogRequest & { error: string };
  let mediaDialog = $state<MediaDialogState | null>(null);

  function syncHist() {
    hist = { canUndo: history.canUndo, canRedo: history.canRedo, undoLabel: history.undoLabel, redoLabel: history.redoLabel };
  }
  $effect(() => {
    const next = value;
    untrack(() => {
      let fingerprint;
      try { fingerprint = serializeDocument(next); } catch { current = next; return; }
      if (fingerprint === appliedFingerprint) { current = next; return; }
      appliedFingerprint = fingerprint;
      current = next;
      history.reset(next);
      removed = null;
      mediaDialog = null;
      activeSelectionScope = null;
      activeMenuScope = null;
      activeDragScope = null;
      activeFileDropScope = null;
      resetEpoch += 1;
      syncHist();
    });
  });

  export function hasDraft() { return rootList?.hasDraft?.() ?? false; }
  export function flush() {
    if (rootList?.flush?.() === false) {
      if (!error) error = '有一处输入尚未完成或存在冲突，请处理后再继续。';
      return false;
    }
    error = '';
    return true;
  }
  export async function focus() {
    if (readonly) return;
    await rootList?.focus?.('start');
  }
  export function continueWriting(index?: number) {
    rootList?.continueWriting?.(index);
  }
  export function insertToggle(index?: number) {
    return rootList?.insertToggleBlock?.(index) ?? false;
  }
  export function historyState() { return { ...hist }; }
  export function undo() { return travel('undo'); }
  export function redo() { return travel('redo'); }

  function apply(next: RendererDocument, label = '编辑'): boolean {
    if (readonly || destroyed || (rootEl && !rootEl.isConnected)) return false;
    try {
      const copy = parseDocument(serializeDocument(next));
      const previous = appliedFingerprint;
      appliedFingerprint = serializeDocument(copy);
      try {
        if (onChange(copy) === false) throw new Error('宿主未接受修改，当前内容和草稿仍保留。');
      } catch (reason) { appliedFingerprint = previous; throw reason; }
      history.commit(copy, label);
      current = copy; error = ''; syncHist(); return true;
    } catch (reason) {
      error = reason instanceof Error ? reason.message : '修改未应用。';
      return false;
    }
  }

  function travel(direction: 'undo' | 'redo'): boolean {
    if (readonly || destroyed || (rootEl && !rootEl.isConnected) || !flush()) return false;
    const target = direction === 'undo' ? history.undoTarget : history.redoTarget;
    if (!target) return false;
    try {
      const previous = appliedFingerprint;
      appliedFingerprint = serializeDocument(target);
      try {
        if (onChange(target) === false) throw new Error('宿主未接受撤销，当前内容仍保留。');
      } catch (reason) { appliedFingerprint = previous; throw reason; }
      history[direction]();
      current = target; removed = null; error = ''; syncHist();
      return true;
    } catch (reason) {
      error = reason instanceof Error ? reason.message : '撤销未应用。';
      return false;
    }
  }

  function spliceRoot(baseDoc: RendererDocument, inserted: Array<any>, index: number, split?: { blockId: string; beforeText: string; afterText: string }): RendererDocument {
    const blocksCopy = [...baseDoc.blocks];
    if (split) {
      const pos = blocksCopy.findIndex(b => b.id === split.blockId);
      if (pos >= 0) {
        const replacement: Array<any> = [];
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

  async function runMediaFileUpload(
    files: File[] | FileList,
    preferredKind: MediaKind | 'any',
    onCommit: (created: MediaBlockData[], label: string) => boolean,
  ): Promise<boolean> {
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
      if (!onCommit(created, label)) return false;
      if (errors.length) mediaNotice = `已插入 ${created.length} 个文件，${errors.length} 个未通过校验`;
      return true;
    } finally {
      mediaBusy = false;
    }
  }

  export function openMediaPicker(kind: MediaKind | 'any' = 'any', index = current.blocks.length) {
    if (readonly || !flush()) return;
    mediaDialog = {
      mode: 'insert',
      kind,
      tab: 'upload',
      onCommitInsert: (created, label) => apply(spliceRoot(current, created, index), label),
      error: '',
    };
  }
  export async function insertMediaFiles(
    files: File[] | FileList,
    index = current.blocks.length,
    split?: { blockId: string; beforeText: string; afterText: string },
    preferredKind: MediaKind | 'any' = 'any',
  ) {
    return runMediaFileUpload(files, preferredKind, (created, label) =>
      apply(spliceRoot(current, created, index, split), label)
    );
  }
  export function insertMediaUrl(
    payload: { kind: MediaKind; url: string; name?: string },
    index = current.blocks.length,
    split?: { blockId: string; beforeText: string; afterText: string },
  ) {
    if (readonly || !flush()) return false;
    try {
      const created = createUrlMediaBlock({
        id: createBlockId(),
        kind: payload.kind,
        url: payload.url,
        name: payload.name || '',
      });
      return apply(spliceRoot(current, [created], index, split), `插入${MEDIA_KIND_LABELS[created.kind]}`);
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
    if (dlg.mode === 'replace' && dlg.replaceBlock && dlg.onCommitReplace) {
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
        return dlg.onCommitReplace(updated);
      } finally {
        mediaBusy = false;
      }
    }
    if (!dlg.onCommitInsert) return false;
    return runMediaFileUpload(files, kind, dlg.onCommitInsert);
  }
  function handleDialogUrl(payload: { kind: MediaKind; url: string; name: string }) {
    const dlg = mediaDialog;
    if (!dlg) return false;
    if (dlg.mode === 'replace' && dlg.replaceBlock && dlg.onCommitReplace) {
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
        return dlg.onCommitReplace(created);
      } catch (reason) {
        mediaDialog = { ...dlg, error: reason instanceof Error ? reason.message : '网络链接无效。' };
        return false;
      }
    }
    if (!dlg.onCommitInsert) return false;
    try {
      const created = createUrlMediaBlock({
        id: createBlockId(),
        kind: payload.kind,
        url: payload.url,
        name: payload.name || '',
      });
      return dlg.onCommitInsert([created], `插入${MEDIA_KIND_LABELS[created.kind]}`);
    } catch (reason) {
      mediaDialog = { ...dlg, error: reason instanceof Error ? reason.message : '网络链接无效。' };
      return false;
    }
  }

  function restoreRemoved() {
    if (readonly || !flush() || !removed) return;
    const snap = removed;
    if (apply(insertDocumentBlock(current, snap.block, Math.min(snap.index, current.blocks.length)), '恢复区块')) {
      removed = null;
    }
  }

  // Single root window listener for Cmd/Ctrl+Z and Cmd/Ctrl+Y across all nesting depths.
  function historyKeydown(event: KeyboardEvent) {
    if (readonly || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    const direction = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' && !event.shiftKey ? 'redo' : null;
    if (!direction) return;
    if (!(event.target instanceof Element) || !rootEl?.contains(event.target)) return;
    if (event.target.closest('textarea, input, select, [contenteditable="true"]')) return;
    event.preventDefault();
    travel(direction);
  }

  setDocumentRootContext({
    travel,
    getHistoryState: () => hist,
    openMediaDialog: (request) => {
      if (readonly || !flush()) return;
      mediaDialog = { ...request, error: '' };
    },
    insertMediaFiles: runMediaFileUpload,
    getActiveSelectionScope: () => activeSelectionScope,
    claimSelection: (id) => { activeSelectionScope = id; },
    releaseSelection: (id) => { if (activeSelectionScope === id) activeSelectionScope = null; },
    getActiveMenuScope: () => activeMenuScope,
    claimMenu: (id) => { activeMenuScope = id; },
    getActiveDragScope: () => activeDragScope,
    setActiveDragScope: (id) => { activeDragScope = id; },
    getActiveFileDropScope: () => activeFileDropScope,
    setActiveFileDropScope: (id) => { activeFileDropScope = id; },
    flushAll: flush,
    reportError: (msg) => { error = msg; },
    getResetEpoch: () => resetEpoch,
  });
</script>

<svelte:window onkeydown={historyKeydown} />
<div class="document-editor" tabindex="-1" bind:this={rootEl} {...themeAttrs} style={themeStyle}>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if mediaNotice}<p class="media-notice" role="status">{mediaNotice}</p>{/if}
  <DocumentBlockList
    bind:this={rootList}
    scopeId="root"
    blocks={current.blocks}
    depth={0}
    {readonly}
    onCommitBlocks={(nextBlocks, label) => {
      removed = null;
      return apply({ ...current, blocks: nextBlocks }, label);
    }}
    {onDraftChange}
    onRootRemoveRecord={(block, index) => { removed = { block, index }; }}
  />
  {#if !readonly && removed}
    <div class="undo-removal" role="status">已移除区块 <button type="button" onclick={restoreRemoved}>撤销移除</button></div>
  {/if}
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
  .document-editor {
    position: relative;
    min-width: 0;
    padding-left: var(--editor-gutter, 40px);
    color: var(--renderer-text, inherit);
    font-family: var(--renderer-font-body, inherit);
    color-scheme: var(--renderer-color-scheme, light);
  }
  .document-editor:focus { outline: none; }
  .document-editor[data-renderer-theme] { background: var(--renderer-surface, transparent); }
  .media-notice { margin: 4px 0 8px; font-size: 12.5px; color: var(--renderer-text-muted, #5f7063); }
  .undo-removal { margin-top: 15px; font-size: 12px; color: var(--renderer-text-muted, #5f7063); }
  .document-editor .undo-removal button {
    font: inherit;
    border: 0;
    border-radius: 5px;
    padding: 3px 5px;
    background: transparent;
    color: var(--renderer-accent, #2f6b4e);
    text-decoration: underline;
    cursor: pointer;
  }
  p[role='alert'] { color: var(--renderer-danger, #b3352b); }
</style>
