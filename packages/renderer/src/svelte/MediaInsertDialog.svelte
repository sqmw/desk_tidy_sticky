<script lang="ts">
  import { tick } from 'svelte';
  import {
    MEDIA_ACCEPT_ATTRS,
    MEDIA_KIND_LABELS,
    MEDIA_LIMITS,
    formatMediaSize,
    normalizeMediaUrl,
  } from '../media/model.js';
  import type { MediaKind } from '../media/model.js';
  import { MEDIA_ICONS } from './media-icons.js';

  let {
    open = false,
    mode = 'insert',
    initialKind = 'any',
    initialTab = 'upload',
    initialUrl = '',
    initialName = '',
    ephemeral = false,
    busy = false,
    error = '',
    onClose,
    onSubmitFiles,
    onSubmitUrl,
  }: {
    open: boolean;
    mode?: 'insert' | 'replace';
    initialKind?: MediaKind | 'any';
    initialTab?: 'upload' | 'url';
    initialUrl?: string;
    initialName?: string;
    ephemeral?: boolean;
    busy?: boolean;
    error?: string;
    onClose: () => void;
    onSubmitFiles: (files: File[], kind: MediaKind | 'any') => Promise<boolean> | boolean;
    onSubmitUrl: (payload: { kind: MediaKind; url: string; name: string }) => Promise<boolean> | boolean;
  } = $props();

  const uid = $props.id();
  const titleId = `${uid}-media-dialog-title`;
  let dialogEl = $state<HTMLDialogElement>();
  let urlInputEl = $state<HTMLInputElement>();
  let fileInputEl = $state<HTMLInputElement>();
  let tab = $state<'upload' | 'url'>('upload');
  let selectedKind = $state<MediaKind | 'any'>('any');
  let urlDraft = $state('');
  let nameDraft = $state('');
  let localError = $state('');
  let dragging = $state(false);

  const effectiveKind: MediaKind = $derived(selectedKind === 'any' ? 'image' : selectedKind);
  const acceptAttr = $derived(selectedKind === 'any' ? '*/*' : MEDIA_ACCEPT_ATTRS[selectedKind]);
  const displayError = $derived(localError || error);

  const KIND_OPTIONS: Array<{ id: MediaKind | 'any'; label: string }> = [
    { id: 'any', label: '自动识别' },
    { id: 'image', label: '图片' },
    { id: 'video', label: '视频' },
    { id: 'audio', label: '音频' },
    { id: 'file', label: '附件' },
  ];

  $effect(() => {
    if (!dialogEl) return;
    if (open) {
      tab = initialTab;
      selectedKind = initialKind;
      urlDraft = initialUrl;
      nameDraft = initialName;
      localError = '';
      if (!dialogEl.open) dialogEl.showModal();
      void tick().then(() => {
        if (tab === 'url') urlInputEl?.focus();
      });
    } else if (dialogEl.open) {
      dialogEl.close();
    }
  });

  function formatHintText() {
    if (selectedKind === 'image') return `PNG / JPEG / WebP / GIF / AVIF / BMP · 单个不超过 ${formatMediaSize(MEDIA_LIMITS.image)}`;
    if (selectedKind === 'video') return `MP4 / WebM / OGG / MOV · 单个不超过 ${formatMediaSize(MEDIA_LIMITS.video)}`;
    if (selectedKind === 'audio') return `MP3 / M4A / WAV / OGG / FLAC · 单个不超过 ${formatMediaSize(MEDIA_LIMITS.audio)}`;
    if (selectedKind === 'file') return `任意附件文件 · 单个不超过 ${formatMediaSize(MEDIA_LIMITS.file)}`;
    return `图片 ${formatMediaSize(MEDIA_LIMITS.image)} · 音频 ${formatMediaSize(MEDIA_LIMITS.audio)} · 附件 ${formatMediaSize(MEDIA_LIMITS.file)} · 视频 ${formatMediaSize(MEDIA_LIMITS.video)}`;
  }

  async function handleFiles(fileList: FileList | File[] | null) {
    if (!fileList || busy) return;
    const files = Array.from(fileList);
    if (!files.length) return;
    localError = '';
    const ok = await onSubmitFiles(mode === 'replace' ? [files[0]] : files, selectedKind);
    if (ok) onClose();
  }

  async function submitUrlForm(event: Event) {
    event.preventDefault();
    if (busy) return;
    const normalized = normalizeMediaUrl(urlDraft);
    if (!normalized) {
      localError = '请输入以 https:// 开头的安全网络链接';
      urlInputEl?.focus();
      return;
    }
    localError = '';
    const ok = await onSubmitUrl({ kind: effectiveKind, url: normalized, name: nameDraft.trim() });
    if (ok) onClose();
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    if (event.dataTransfer?.files?.length) {
      void handleFiles(event.dataTransfer.files);
    }
  }

  function onBackdropClick(event: MouseEvent) {
    if (event.target === dialogEl && !busy) onClose();
  }
</script>

<dialog
  bind:this={dialogEl}
  class="media-dialog"
  aria-labelledby={titleId}
  oncancel={event => { event.preventDefault(); if (!busy) onClose(); }}
  onclick={onBackdropClick}
>
  <div class="dialog-panel">
    <header class="dialog-head">
      <h2 id={titleId}>
        {mode === 'replace' ? '替换' : '插入'}{selectedKind === 'any' ? '媒体或附件' : MEDIA_KIND_LABELS[selectedKind]}
      </h2>
      <button type="button" class="close-btn" aria-label="关闭" disabled={busy} onclick={onClose}>
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
          {#each MEDIA_ICONS.close as d}<path {d} />{/each}
        </svg>
      </button>
    </header>

    <div class="tabs" role="tablist" aria-label="媒体来源">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'upload'}
        class:active={tab === 'upload'}
        onclick={() => { tab = 'upload'; localError = ''; }}
      >本地文件</button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'url'}
        class:active={tab === 'url'}
        onclick={() => { tab = 'url'; localError = ''; void tick().then(() => urlInputEl?.focus()); }}
      >网络链接</button>
    </div>

    {#if mode === 'insert' && (initialKind === 'any' || tab === 'url')}
      <div class="kind-chips" role="group" aria-label="媒体类型">
        {#each KIND_OPTIONS.filter(item => tab === 'upload' || item.id !== 'any') as item (item.id)}
          <button
            type="button"
            class="kind-chip"
            class:active={selectedKind === item.id || (tab === 'url' && selectedKind === 'any' && item.id === 'image')}
            onclick={() => { selectedKind = item.id; localError = ''; }}
          >{item.label}</button>
        {/each}
      </div>
    {/if}

    {#if tab === 'upload'}
      <div
        class="dropzone"
        class:dragging
        role="region"
        aria-label="拖放上传区域"
        ondragover={event => { event.preventDefault(); dragging = true; }}
        ondragleave={() => { dragging = false; }}
        ondrop={onDrop}
      >
        <input
          bind:this={fileInputEl}
          class="sr-file"
          type="file"
          accept={acceptAttr}
          multiple={mode === 'insert'}
          aria-label="选择本地媒体文件"
          onchange={event => {
            const input = event.currentTarget as HTMLInputElement;
            void handleFiles(input.files);
            input.value = '';
          }}
        />
        <span class="drop-icon" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            {#each MEDIA_ICONS.upload as d}<path {d} />{/each}
          </svg>
        </span>
        <p class="drop-title">{busy ? '正在保存文件…' : '选择文件，或拖放到此处'}</p>
        <p class="drop-hint">{formatHintText()}</p>
        <button type="button" class="primary-btn" disabled={busy} onclick={() => fileInputEl?.click()}>
          {busy ? '处理中…' : '选择本地文件'}
        </button>
      </div>
      <p class="storage-hint">
        {#if ephemeral}
          当前浏览器限制了本地持久存储，本次添加的媒体仅在当前页面有效。
        {:else}
          本地文件保存在当前浏览器，刷新后仍保留；换设备或清空浏览器数据时需重新选择。
        {/if}
      </p>
    {:else}
      <form class="url-form" onsubmit={submitUrlForm}>
        <label>
          <span>HTTPS 链接</span>
          <input
            bind:this={urlInputEl}
            type="url"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
            placeholder="https://example.com/{effectiveKind === 'video' ? 'clip.mp4' : effectiveKind === 'audio' ? 'track.mp3' : effectiveKind === 'file' ? 'report.pdf' : 'photo.png'}"
            value={urlDraft}
            oninput={event => { urlDraft = (event.currentTarget as HTMLInputElement).value; if (localError) localError = ''; }}
          />
        </label>
        <label>
          <span>显示名称（可选）</span>
          <input
            type="text"
            placeholder="留空则从链接自动识别"
            value={nameDraft}
            oninput={event => { nameDraft = (event.currentTarget as HTMLInputElement).value; }}
          />
        </label>
        <div class="url-actions">
          <button type="button" class="ghost-btn" disabled={busy} onclick={onClose}>取消</button>
          <button type="submit" class="primary-btn" disabled={busy}>{mode === 'replace' ? '确认替换' : '插入'}</button>
        </div>
      </form>
    {/if}

    {#if displayError}
      <div class="dialog-error" role="alert">{displayError}</div>
    {/if}
  </div>
</dialog>

<style>
  .media-dialog {
    margin: auto;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--renderer-text, #2c3e35);
    width: min(440px, calc(100vw - 24px));
    max-width: 100%;
    overflow: visible;
    color-scheme: var(--renderer-color-scheme, light);
  }
  .media-dialog::backdrop {
    background: rgba(10, 14, 16, 0.52);
    backdrop-filter: blur(2px);
  }
  .dialog-panel {
    box-sizing: border-box;
    padding: 18px;
    border-radius: calc(var(--renderer-radius, 8px) + 4px);
    background: var(--renderer-surface-elevated, #ffffff);
    border: 1px solid var(--renderer-border, #dce4d8);
    box-shadow: var(--renderer-shadow, 0 18px 48px rgba(15, 25, 20, 0.24));
    font-family: var(--renderer-font-body, inherit);
  }
  .dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }
  .dialog-head h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--renderer-heading, inherit);
  }
  .dialog-panel button {
    appearance: none;
    -webkit-appearance: none;
    font: inherit;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s, color 0.12s;
  }
  .close-btn {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
  }
  .close-btn:hover:not(:disabled) {
    background: var(--renderer-hover, #edf3eb);
    color: var(--renderer-text, #2c3e35);
  }
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 3px;
    margin-bottom: 12px;
    border-radius: var(--renderer-radius, 8px);
    background: var(--renderer-surface-subtle, #f5f7f3);
    border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 70%, transparent);
  }
  .tabs button {
    padding: 6px 10px;
    border: 0;
    border-radius: max(4px, calc(var(--renderer-radius, 8px) - 2px));
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
    font-size: 13px;
    font-weight: 500;
  }
  .tabs button.active {
    background: var(--renderer-surface-elevated, #ffffff);
    color: var(--renderer-heading, inherit);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }
  .kind-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-bottom: 12px;
  }
  .kind-chip {
    padding: 4px 10px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: 999px;
    background: var(--renderer-surface-subtle, #f5f7f3);
    color: var(--renderer-text-muted, #5f7063);
    font-size: 12px;
  }
  .kind-chip.active {
    background: var(--renderer-selected, #e6f0e6);
    border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 48%, var(--renderer-border, #dce4d8));
    color: var(--renderer-accent, #2f6b4e);
    font-weight: 500;
  }
  .dropzone {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 24px 16px;
    border: 1.5px dashed var(--renderer-border, #dce4d8);
    border-radius: var(--renderer-radius, 8px);
    background: var(--renderer-surface-subtle, #f5f7f3);
    text-align: center;
    transition: border-color 0.12s, background 0.12s;
  }
  .dropzone.dragging {
    border-color: var(--renderer-accent, #2f6b4e);
    background: var(--renderer-selected, #e6f0e6);
  }
  .sr-file {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
  }
  .drop-icon {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 12%, var(--renderer-surface, #fff));
    color: var(--renderer-accent, #2f6b4e);
  }
  .drop-title {
    margin: 2px 0 0;
    font-size: 14px;
    font-weight: 500;
    color: var(--renderer-heading, inherit);
  }
  .drop-hint {
    margin: 0 0 6px;
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--renderer-text-muted, #5f7063);
  }
  .storage-hint {
    margin: 10px 0 0;
    font-size: 11.5px;
    line-height: 1.45;
    color: var(--renderer-text-muted, #5f7063);
  }
  .url-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .url-form label {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 12.5px;
    color: var(--renderer-text-muted, #5f7063);
  }
  .url-form input {
    box-sizing: border-box;
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: max(5px, calc(var(--renderer-radius, 8px) - 2px));
    background: var(--renderer-surface, #ffffff);
    color: var(--renderer-text, #2c3e35);
    font: inherit;
    font-size: 13.5px;
  }
  .url-form input:focus-visible {
    outline: 2px solid var(--renderer-accent, #2f6b4e);
    outline-offset: 1px;
  }
  .url-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }
  .primary-btn {
    padding: 7px 14px;
    border: 1px solid transparent;
    border-radius: max(5px, calc(var(--renderer-radius, 8px) - 2px));
    background: var(--renderer-accent, #2f6b4e);
    color: var(--renderer-surface, #ffffff);
    font-size: 13px;
    font-weight: 500;
  }
  .primary-btn:hover:not(:disabled) {
    filter: brightness(1.06);
  }
  .ghost-btn {
    padding: 7px 12px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: max(5px, calc(var(--renderer-radius, 8px) - 2px));
    background: var(--renderer-surface-subtle, #f5f7f3);
    color: var(--renderer-text, #2c3e35);
    font-size: 13px;
  }
  .dialog-panel button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .dialog-error {
    margin-top: 10px;
    padding: 8px 10px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--renderer-danger, #b3352b) 12%, var(--renderer-surface, #fff));
    color: var(--renderer-danger, #b3352b);
    font-size: 12.5px;
    line-height: 1.45;
  }
</style>
