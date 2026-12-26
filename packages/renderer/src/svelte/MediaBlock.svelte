<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import {
    MEDIA_KIND_LABELS,
    MEDIA_MIN_WIDTH_PCT,
    MEDIA_MAX_WIDTH_PCT,
    formatMediaSize,
    isSafeMediaUrl,
    sanitizeMediaName,
  } from '../media/model.js';
  import type { MediaAlign, MediaBlock } from '../media/model.js';
  import { createMediaUrlCache } from '../media/store.js';
  import type { MediaStore } from '../media/store.js';
  import { resolveRendererTheme, themeToStyleString, themeToDataAttrs } from '../theme.js';
  import type { RendererTheme, RendererThemeInput } from '../theme.js';
  import { getRendererThemeContext } from './theme-context.js';
  import { getMediaContext } from './media-context.js';
  import { MEDIA_ICONS, classifyFileBadge } from './media-icons.js';
  import MediaAudioPlayer from './MediaAudioPlayer.svelte';

  let {
    value,
    readonly = false,
    theme = null,
    mediaStore = null,
    resolveUrl = null,
    class: className = '',
    style: customStyle = '',
    onChange = () => true,
    onDraftChange = () => {},
    onMetadataLoad = () => {},
    onReplace = () => {},
    onRemove = () => {},
  }: {
    value: MediaBlock;
    readonly?: boolean;
    theme?: string | RendererTheme | RendererThemeInput | null;
    mediaStore?: MediaStore | null;
    resolveUrl?: ((block: MediaBlock) => string | null | undefined) | null;
    class?: string;
    style?: string;
    onChange?: (next: MediaBlock) => boolean | void;
    onDraftChange?: (dirty: boolean) => void;
    onMetadataLoad?: (meta: { width?: number; height?: number; duration?: number }) => void;
    onReplace?: (initialTab?: 'upload' | 'url') => void;
    onRemove?: () => void;
  } = $props();

  const getInheritedTheme = getRendererThemeContext();
  const ownTheme = $derived(theme == null ? null : resolveRendererTheme(theme));
  const activeTheme = $derived(ownTheme ?? getInheritedTheme?.() ?? null);
  const themeStyle = $derived(ownTheme ? themeToStyleString(ownTheme) : undefined);
  const rootStyle = $derived([themeStyle, customStyle].filter(Boolean).join(';') || undefined);
  const themeAttrs = $derived(activeTheme ? themeToDataAttrs(activeTheme) : {});

  const mediaCtx = getMediaContext();
  let localCache = $state<ReturnType<typeof createMediaUrlCache> | null>(
    untrack(() => (mediaStore ? createMediaUrlCache(mediaStore) : null))
  );
  let localCacheStore: MediaStore | null = untrack(() => mediaStore);
  $effect(() => {
    if (mediaStore !== localCacheStore) {
      localCache?.dispose();
      localCacheStore = mediaStore;
      localCache = mediaStore ? createMediaUrlCache(mediaStore) : null;
    }
  });
  let figureEl = $state<HTMLElement>();
  let stageEl = $state<HTMLDivElement>();
  let lightboxEl = $state<HTMLDialogElement>();
  let resolvedUrl = $state<string | null>(
    untrack(() => (value.source === 'url' && isSafeMediaUrl(value.url || '') ? (value.url || null) : null))
  );
  let loadState = $state<'loading' | 'ready' | 'missing' | 'error'>(
    untrack(() => {
      if (value.source === 'url') return isSafeMediaUrl(value.url || '') ? 'ready' : 'error';
      if (resolveUrl) {
        const direct = resolveUrl(value);
        return direct ? 'ready' : 'missing';
      }
      return 'loading';
    })
  );
  let intrinsicWidth = $state(0);
  let intrinsicHeight = $state(0);
  let captionDraft = $state('');
  let captionEditing = $state(false);
  let dragWidthPct = $state<number | null>(null);
  let activeDragClean: (() => void) | null = null;
  let trackedAssetId = '';
  let trackedCache: ReturnType<typeof createMediaUrlCache> | null = null;
  let loadVersion = 0;

  const displayWidthPct = $derived(dragWidthPct ?? value.widthPct ?? 100);
  const align = $derived<MediaAlign>(value.align ?? 'center');
  const sizeText = $derived(formatMediaSize(value.size));
  const badge = $derived(classifyFileBadge(value.name, value.mimeType));
  const sourceLabel = $derived(value.source === 'asset' ? '本地' : '链接');
  const hostName = $derived.by(() => {
    if (value.source !== 'url' || !value.url) return '';
    try { return new URL(value.url).hostname; } catch { return ''; }
  });
  const audioMeta = $derived(
    [badge.label, sizeText, sourceLabel].filter(Boolean).join(' · ')
  );
  const fileMeta = $derived(
    [badge.desc, sizeText, value.source === 'url' ? hostName : '本地保存'].filter(Boolean).join(' · ')
  );
  const altText = $derived(value.alt || value.caption || value.name);
  const aspectRatioStyle = $derived(
    (value.width || intrinsicWidth) && (value.height || intrinsicHeight)
      ? `${value.width || intrinsicWidth} / ${value.height || intrinsicHeight}`
      : undefined
  );

  $effect(() => {
    const incomingCaption = value.caption ?? '';
    if (!captionEditing && incomingCaption !== captionDraft) {
      captionDraft = incomingCaption;
    }
  });
  $effect(() => {
    onDraftChange(captionEditing && captionDraft !== (value.caption ?? ''));
  });

  // Subscribe strictly to source/assetId/url so caption edits or block reorders never flicker objectURLs.
  $effect(() => {
    const source = value.source;
    const assetId = value.assetId || '';
    const url = value.url || '';
    const cache = localCache ?? mediaCtx?.getUrlCache() ?? null;
    const myVersion = ++loadVersion;

    if (trackedAssetId && (source !== 'asset' || assetId !== trackedAssetId || cache !== trackedCache)) {
      trackedCache?.release(trackedAssetId);
      trackedAssetId = '';
      trackedCache = null;
    }

    if (source === 'url') {
      if (isSafeMediaUrl(url)) {
        resolvedUrl = url;
        loadState = 'ready';
      } else {
        resolvedUrl = null;
        loadState = 'error';
      }
      return;
    }

    if (resolveUrl) {
      const direct = resolveUrl(value);
      if (direct) {
        resolvedUrl = direct;
        loadState = 'ready';
      } else {
        resolvedUrl = null;
        loadState = 'missing';
      }
      return;
    }

    if (!assetId || !cache) {
      resolvedUrl = null;
      loadState = 'missing';
      return;
    }

    if (assetId === trackedAssetId && cache === trackedCache && resolvedUrl && loadState === 'ready') return;
    trackedAssetId = assetId;
    trackedCache = cache;
    loadState = 'loading';
    void cache.acquire(assetId).then(nextUrl => {
      if (myVersion !== loadVersion) return;
      if (!nextUrl) {
        resolvedUrl = null;
        loadState = 'missing';
        return;
      }
      resolvedUrl = nextUrl;
      loadState = 'ready';
    });
  });

  onDestroy(() => {
    activeDragClean?.();
    if (trackedAssetId) {
      trackedCache?.release(trackedAssetId);
      trackedAssetId = '';
      trackedCache = null;
    }
    localCache?.dispose();
    onDraftChange(false);
  });

  export function flush() {
    if (!captionEditing) return true;
    const trimmed = captionDraft;
    captionEditing = false;
    if (trimmed === (value.caption ?? '')) return true;
    return onChange({ ...value, caption: trimmed }) !== false;
  }

  export function hasDraft() {
    return captionEditing && captionDraft !== (value.caption ?? '');
  }

  export function focus() {
    figureEl?.focus({ preventScroll: true });
  }

  function updateField(patch: Partial<MediaBlock>) {
    if (readonly) return;
    onChange({ ...value, ...patch });
  }

  function onCaptionBlur() {
    flush();
  }

  function onCaptionKeydown(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      (event.currentTarget as HTMLInputElement).blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      captionDraft = value.caption ?? '';
      captionEditing = false;
      (event.currentTarget as HTMLInputElement).blur();
    }
  }

  function retryExternal() {
    if (value.source !== 'url' || !value.url) return;
    loadState = 'loading';
    resolvedUrl = null;
    queueMicrotask(() => {
      if (isSafeMediaUrl(value.url || '')) {
        resolvedUrl = value.url || null;
        loadState = 'ready';
      } else {
        loadState = 'error';
      }
    });
  }

  // Passive media load never calls `onChange` so opening a document never dirties state or pollutes undo history.
  function onImageLoad(event: Event) {
    const img = event.currentTarget as HTMLImageElement;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      intrinsicWidth = Math.min(16384, img.naturalWidth);
      intrinsicHeight = Math.min(16384, img.naturalHeight);
      if (!value.width || !value.height) {
        onMetadataLoad({ width: intrinsicWidth, height: intrinsicHeight });
      }
    }
  }

  function onVideoMeta(event: Event) {
    const vid = event.currentTarget as HTMLVideoElement;
    const patch: { width?: number; height?: number; duration?: number } = {};
    if (vid.videoWidth > 0 && vid.videoHeight > 0) {
      intrinsicWidth = Math.min(16384, vid.videoWidth);
      intrinsicHeight = Math.min(16384, vid.videoHeight);
      if (!value.width) {
        patch.width = intrinsicWidth;
        patch.height = intrinsicHeight;
      }
    }
    if (Number.isFinite(vid.duration) && vid.duration > 0 && !value.duration) {
      patch.duration = Math.round(vid.duration * 100) / 100;
    }
    if (Object.keys(patch).length) onMetadataLoad(patch);
  }

  // Safe download: local files always wrap bytes in application/octet-stream so active formats
  // (e.g., SVG/HTML attachments) can never execute inside the app origin.
  async function downloadMedia() {
    const safeName = sanitizeMediaName(value.name, 'download');
    if (value.source === 'url') {
      if (!value.url || !isSafeMediaUrl(value.url)) return;
      const a = document.createElement('a');
      a.href = value.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = safeName;
      a.click();
      return;
    }
    const store = mediaStore ?? mediaCtx?.getStore() ?? null;
    if (!value.assetId || !store) return;
    const record = await store.get(value.assetId);
    if (!record) {
      loadState = 'missing';
      return;
    }
    const safeBlob = value.kind === 'file'
      ? new Blob([record.blob], { type: 'application/octet-stream' })
      : record.blob;
    const tempUrl = URL.createObjectURL(safeBlob);
    const a = document.createElement('a');
    a.href = tempUrl;
    a.download = safeName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(tempUrl), 1500);
  }

  const SNAP_POINTS = [25, 33, 50, 66, 75, 100];
  function stepWidth(direction: -1 | 1) {
    if (readonly) return;
    const current = Math.round(value.widthPct ?? 100);
    if (direction < 0) {
      const lower = [...SNAP_POINTS].reverse().find(p => p < current);
      const next = lower ?? MEDIA_MIN_WIDTH_PCT;
      if (next !== current) updateField({ widthPct: next });
    } else {
      const higher = SNAP_POINTS.find(p => p > current);
      const next = higher ?? MEDIA_MAX_WIDTH_PCT;
      if (next !== current) updateField({ widthPct: next });
    }
  }
  function startResize(event: PointerEvent, side: 'left' | 'right') {
    if (readonly || !figureEl || !stageEl) return;
    event.preventDefault();
    event.stopPropagation();
    const containerWidth = Math.max(120, figureEl.getBoundingClientRect().width);
    const startX = event.clientX;
    const startPx = stageEl.getBoundingClientRect().width;
    const factor = align === 'center' ? 2 : 1;
    const dir = side === 'right' ? 1 : -1;

    const move = (e: PointerEvent) => {
      const deltaPx = (e.clientX - startX) * dir * factor;
      let pct = ((startPx + deltaPx) / containerWidth) * 100;
      pct = Math.max(MEDIA_MIN_WIDTH_PCT, Math.min(MEDIA_MAX_WIDTH_PCT, pct));
      for (const snap of SNAP_POINTS) {
        if (Math.abs(pct - snap) <= 2) { pct = snap; break; }
      }
      dragWidthPct = Math.round(pct);
    };

    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      activeDragClean = null;
      const committed = dragWidthPct;
      dragWidthPct = null;
      if (committed !== null && committed !== (value.widthPct ?? 100)) {
        updateField({ widthPct: committed });
      }
    };

    activeDragClean = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  function openLightbox() {
    if (value.kind !== 'image' || loadState !== 'ready' || !resolvedUrl) return;
    lightboxEl?.showModal();
  }
</script>

<figure
  bind:this={figureEl}
  class={['media-block', `align-${align}`, `kind-${value.kind}`, className].filter(Boolean).join(' ')}
  class:readonly
  data-media-kind={value.kind}
  data-media-state={loadState}
  data-media-source={value.source}
  {...themeAttrs}
  style={rootStyle}
  tabindex="-1"
>
  {#if loadState === 'missing'}
    <div class="state-card missing-card">
      <span class="state-icon" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          {#each MEDIA_ICONS[value.kind] as d}<path {d} />{/each}
        </svg>
      </span>
      <div class="state-body">
        <strong>本地{MEDIA_KIND_LABELS[value.kind]}未在当前浏览器中找到</strong>
        <p class="state-meta">{value.name}{sizeText ? ` · ${sizeText}` : ''}</p>
        <p class="state-hint">该文件保存在原设备的浏览器中，未随文档文件迁移。</p>
        {#if !readonly}
          <div class="state-actions">
            <button type="button" class="state-primary" onclick={() => onReplace('upload')}>重新选择文件</button>
            <button type="button" onclick={() => onReplace('url')}>改为网络链接</button>
            <button type="button" class="danger-btn" onclick={onRemove}>移除区块</button>
          </div>
        {/if}
      </div>
    </div>
  {:else if loadState === 'error'}
    <div class="state-card error-card">
      <span class="state-icon" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          {#each MEDIA_ICONS.alert as d}<path {d} />{/each}
        </svg>
      </span>
      <div class="state-body">
        <strong>{value.source === 'url' ? '无法加载网络' : '浏览器暂无法播放此'}{MEDIA_KIND_LABELS[value.kind]}</strong>
        <p class="state-meta">{value.name}{hostName ? ` · ${hostName}` : sizeText ? ` · ${sizeText}` : ''}</p>
        <div class="state-actions">
          {#if value.source === 'url'}
            <button type="button" class="state-primary" onclick={retryExternal}>重试加载</button>
          {/if}
          {#if resolvedUrl}
            <button type="button" class={value.source === 'url' ? '' : 'state-primary'} onclick={() => void downloadMedia()}>下载原文件</button>
          {/if}
          {#if !readonly}
            <button type="button" onclick={() => onReplace(value.source === 'url' ? 'url' : 'upload')}>替换</button>
            <button type="button" class="danger-btn" onclick={onRemove}>移除</button>
          {/if}
        </div>
      </div>
    </div>
  {:else if value.kind === 'image'}
    <div
      bind:this={stageEl}
      class="figure-stage image-stage"
      class:resizing={dragWidthPct !== null}
      class:ready={loadState === 'ready'}
      style:width="{displayWidthPct}%"
      style:aspect-ratio={loadState === 'loading' ? aspectRatioStyle : undefined}
    >
      {#if loadState === 'loading'}
        <div class="skeleton" aria-label="正在加载图片"></div>
      {:else if resolvedUrl}
        <img
          src={resolvedUrl}
          alt={altText}
          referrerpolicy="no-referrer"
          draggable="false"
          onload={onImageLoad}
          ondblclick={openLightbox}
          onerror={() => { loadState = 'error'; }}
        />
      {/if}

      <div class="media-pill" class:always-touch={readonly}>
        {#if !readonly}
          <div class="pill-group" role="group" aria-label="对齐方式">
            {#each [['left', '左对齐', MEDIA_ICONS.alignLeft], ['center', '居中', MEDIA_ICONS.alignCenter], ['right', '右对齐', MEDIA_ICONS.alignRight]] as const as [id, label, paths] (id)}
              <button
                type="button"
                class:active={align === id}
                aria-label={label}
                aria-pressed={align === id}
                title={label}
                onclick={() => updateField({ align: id })}
              >
                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
                  {#each paths as d}<path {d} />{/each}
                </svg>
              </button>
            {/each}
          </div>
          <span class="pill-sep" aria-hidden="true"></span>
          <div class="pill-group size-stepper" role="group" aria-label="调整显示宽度">
            <button type="button" class="step-btn" aria-label="缩小宽度" title="缩小" disabled={displayWidthPct <= MEDIA_MIN_WIDTH_PCT} onclick={() => stepWidth(-1)}>−</button>
            <button type="button" class="pct-btn" aria-label="重置宽度为 100%" title="点击重置为 100%" disabled={displayWidthPct === MEDIA_MAX_WIDTH_PCT} onclick={() => updateField({ widthPct: MEDIA_MAX_WIDTH_PCT })}>{displayWidthPct}%</button>
            <button type="button" class="step-btn" aria-label="放大宽度" title="放大" disabled={displayWidthPct >= MEDIA_MAX_WIDTH_PCT} onclick={() => stepWidth(1)}>+</button>
          </div>
          <span class="pill-sep" aria-hidden="true"></span>
        {/if}
        <button type="button" aria-label="查看大图" title="查看大图" onclick={openLightbox}>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            {#each MEDIA_ICONS.expand as d}<path {d} />{/each}
          </svg>
        </button>
        <button type="button" aria-label="下载图片" title="下载" onclick={() => void downloadMedia()}>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            {#each MEDIA_ICONS.download as d}<path {d} />{/each}
          </svg>
        </button>
        {#if !readonly}
          <button type="button" aria-label="替换图片" title="替换" onclick={() => onReplace('upload')}>
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              {#each MEDIA_ICONS.replace as d}<path {d} />{/each}
            </svg>
          </button>
          <button type="button" class="danger-icon" aria-label="删除图片" title="删除" onclick={onRemove}>
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              {#each MEDIA_ICONS.trash as d}<path {d} />{/each}
            </svg>
          </button>
        {/if}
      </div>

      {#if !readonly}
        <button
          type="button"
          class="resize-grip left"
          aria-label="拖动调整图片宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'left')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
        <button
          type="button"
          class="resize-grip right"
          aria-label="拖动调整图片宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'right')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
      {/if}

      {#if dragWidthPct !== null}
        <span class="width-badge" aria-hidden="true">{dragWidthPct}%</span>
      {/if}
    </div>
  {:else if value.kind === 'video'}
    <div bind:this={stageEl} class="figure-stage video-stage" class:resizing={dragWidthPct !== null} style:width="{displayWidthPct}%">
      <div class="video-frame" style:aspect-ratio={aspectRatioStyle || '16 / 9'}>
        {#if loadState === 'loading'}
          <div class="skeleton dark" aria-label="正在加载视频"></div>
        {:else if resolvedUrl}
          <!-- svelte-ignore a11y_media_has_caption -->
          <video
            controls
            preload="metadata"
            playsinline
            src={resolvedUrl}
            aria-label={altText}
            onloadedmetadata={onVideoMeta}
            onerror={() => { loadState = 'error'; }}
          ></video>
        {/if}
      </div>
      <div class="media-footer">
        <span class="footer-meta" title={value.name}>
          <strong>{value.name}</strong>
          <span>{[sizeText, sourceLabel].filter(Boolean).join(' · ')}</span>
        </span>
        <div class="footer-actions">
          {#if !readonly}
            <div class="inline-size-stepper" role="group" aria-label="调整视频宽度">
              <button type="button" class="step-mini" aria-label="缩小视频宽度" title="缩小" disabled={displayWidthPct <= MEDIA_MIN_WIDTH_PCT} onclick={() => stepWidth(-1)}>−</button>
              <button type="button" class="pct-mini" aria-label="重置视频宽度为 100%" title="点击重置为 100%" disabled={displayWidthPct === MEDIA_MAX_WIDTH_PCT} onclick={() => updateField({ widthPct: MEDIA_MAX_WIDTH_PCT })}>{displayWidthPct}%</button>
              <button type="button" class="step-mini" aria-label="放大视频宽度" title="放大" disabled={displayWidthPct >= MEDIA_MAX_WIDTH_PCT} onclick={() => stepWidth(1)}>+</button>
            </div>
          {/if}
          <button type="button" onclick={() => void downloadMedia()}>下载</button>
          {#if !readonly}
            <button type="button" onclick={() => onReplace('upload')}>替换</button>
            <button type="button" class="danger-btn" onclick={onRemove}>删除</button>
          {/if}
        </div>
      </div>
      {#if !readonly}
        <button
          type="button"
          class="resize-grip left"
          aria-label="拖动调整视频宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'left')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
        <button
          type="button"
          class="resize-grip right"
          aria-label="拖动调整视频宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'right')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
      {/if}
      {#if dragWidthPct !== null}
        <span class="width-badge" aria-hidden="true">{dragWidthPct}%</span>
      {/if}
    </div>
  {:else if value.kind === 'audio'}
    <div bind:this={stageEl} class="figure-stage card-shell audio-card" class:resizing={dragWidthPct !== null} style:width="{displayWidthPct}%">
      {#if loadState === 'loading'}
        <div class="skeleton audio-skeleton" aria-label="正在加载音频"></div>
      {:else if resolvedUrl}
        <MediaAudioPlayer
          src={resolvedUrl}
          title={value.name}
          meta={audioMeta}
          initialDuration={value.duration ?? 0}
          onDuration={sec => { if (!value.duration && sec > 0) onMetadataLoad({ duration: Math.round(sec * 100) / 100 }); }}
          onError={() => { loadState = 'error'; }}
        />
      {/if}
      <div class="card-actions audio-actions">
        {#if !readonly}
          <div class="inline-size-stepper" role="group" aria-label="调整音频宽度">
            <button type="button" class="step-mini" aria-label="缩小音频宽度" title="缩小" disabled={displayWidthPct <= MEDIA_MIN_WIDTH_PCT} onclick={() => stepWidth(-1)}>−</button>
            <button type="button" class="pct-mini" aria-label="重置音频宽度为 100%" title="点击重置为 100%" disabled={displayWidthPct === MEDIA_MAX_WIDTH_PCT} onclick={() => updateField({ widthPct: MEDIA_MAX_WIDTH_PCT })}>{displayWidthPct}%</button>
            <button type="button" class="step-mini" aria-label="放大音频宽度" title="放大" disabled={displayWidthPct >= MEDIA_MAX_WIDTH_PCT} onclick={() => stepWidth(1)}>+</button>
          </div>
        {/if}
        <button type="button" aria-label="下载音频" title="下载" onclick={() => void downloadMedia()}>下载</button>
        {#if !readonly}
          <button type="button" aria-label="替换音频" title="替换" onclick={() => onReplace('upload')}>替换</button>
          <button type="button" class="danger-btn" aria-label="删除音频" title="删除" onclick={onRemove}>删除</button>
        {/if}
      </div>
      {#if !readonly}
        <button
          type="button"
          class="resize-grip compact left"
          aria-label="拖动调整音频宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'left')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
        <button
          type="button"
          class="resize-grip compact right"
          aria-label="拖动调整音频宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'right')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
      {/if}
      {#if dragWidthPct !== null}
        <span class="width-badge" aria-hidden="true">{dragWidthPct}%</span>
      {/if}
    </div>
  {:else}
    <div bind:this={stageEl} class="figure-stage card-shell file-card" class:resizing={dragWidthPct !== null} style:width="{displayWidthPct}%">
      <span class="file-badge cat-{badge.category}" aria-hidden="true">{badge.label}</span>
      <div class="file-info">
        <div class="file-name" title={value.name}>{value.name}</div>
        <div class="file-meta">{fileMeta}</div>
      </div>
      <div class="card-actions">
        {#if !readonly}
          <div class="inline-size-stepper" role="group" aria-label="调整附件宽度">
            <button type="button" class="step-mini" aria-label="缩小附件宽度" title="缩小" disabled={displayWidthPct <= MEDIA_MIN_WIDTH_PCT} onclick={() => stepWidth(-1)}>−</button>
            <button type="button" class="pct-mini" aria-label="重置附件宽度为 100%" title="点击重置为 100%" disabled={displayWidthPct === MEDIA_MAX_WIDTH_PCT} onclick={() => updateField({ widthPct: MEDIA_MAX_WIDTH_PCT })}>{displayWidthPct}%</button>
            <button type="button" class="step-mini" aria-label="放大附件宽度" title="放大" disabled={displayWidthPct >= MEDIA_MAX_WIDTH_PCT} onclick={() => stepWidth(1)}>+</button>
          </div>
        {/if}
        <button type="button" class="download-pill" onclick={() => void downloadMedia()}>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            {#each value.source === 'url' ? MEDIA_ICONS.external : MEDIA_ICONS.download as d}<path {d} />{/each}
          </svg>
          <span>{value.source === 'url' ? '打开' : '下载'}</span>
        </button>
        {#if !readonly}
          <button type="button" class="icon-mini" aria-label="替换附件" title="替换" onclick={() => onReplace('upload')}>
            <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              {#each MEDIA_ICONS.replace as d}<path {d} />{/each}
            </svg>
          </button>
          <button type="button" class="icon-mini danger-icon" aria-label="删除附件" title="删除" onclick={onRemove}>
            <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              {#each MEDIA_ICONS.trash as d}<path {d} />{/each}
            </svg>
          </button>
        {/if}
      </div>
      {#if !readonly}
        <button
          type="button"
          class="resize-grip compact left"
          aria-label="拖动调整附件宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'left')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
        <button
          type="button"
          class="resize-grip compact right"
          aria-label="拖动调整附件宽度"
          title="拖动调整宽度 · 双击还原 100%"
          onpointerdown={event => startResize(event, 'right')}
          ondblclick={() => updateField({ widthPct: 100 })}
        ></button>
      {/if}
      {#if dragWidthPct !== null}
        <span class="width-badge" aria-hidden="true">{dragWidthPct}%</span>
      {/if}
    </div>
  {/if}

  {#if readonly}
    {#if value.caption}
      <figcaption class="caption readonly-caption">{value.caption}</figcaption>
    {/if}
  {:else}
    <figcaption class="caption" class:has-text={Boolean(captionDraft || value.caption)}>
      <input
        type="text"
        class="caption-input"
        aria-label="媒体说明"
        placeholder="添加说明…"
        value={captionDraft}
        onfocus={() => { captionEditing = true; }}
        oninput={event => { captionDraft = (event.currentTarget as HTMLInputElement).value; }}
        onblur={onCaptionBlur}
        onkeydown={onCaptionKeydown}
      />
    </figcaption>
  {/if}
</figure>

{#if value.kind === 'image' && resolvedUrl}
  <dialog
    bind:this={lightboxEl}
    class="lightbox"
    aria-label="图片预览"
    onclick={event => { if (event.target === lightboxEl) lightboxEl?.close(); }}
  >
    <div class="lightbox-body">
      <img src={resolvedUrl} alt={altText} referrerpolicy="no-referrer" />
      <div class="lightbox-bar">
        <span>{value.caption || value.name}{value.width && value.height ? ` · ${value.width}×${value.height}` : ''}</span>
        <div class="lightbox-actions">
          <button type="button" onclick={() => void downloadMedia()}>下载</button>
          <button type="button" onclick={() => lightboxEl?.close()}>关闭</button>
        </div>
      </div>
    </div>
  </dialog>
{/if}

<style>
  .media-block {
    margin: 18px 0 14px;
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-width: 100%;
    outline: none;
  }
  .media-block.align-left { align-items: flex-start; }
  .media-block.align-center { align-items: center; }
  .media-block.align-right { align-items: flex-end; }

  .media-block[data-render-density='compact'] { margin: 12px 0 10px; }
  .media-block[data-render-density='airy'] { margin: 24px 0 18px; }

  .figure-stage {
    position: relative;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    border-radius: var(--renderer-radius, 8px);
  }
  .image-stage {
    overflow: hidden;
    background: var(--renderer-surface-subtle, #f5f7f3);
    border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 78%, transparent);
  }
  .image-stage.ready {
    background: transparent;
  }
  .image-stage img {
    display: block;
    width: 100%;
    height: auto;
    max-height: 80vh;
    object-fit: contain;
    cursor: zoom-in;
    user-select: none;
  }
  .figure-stage.resizing {
    outline: 2px solid var(--renderer-accent, #2f6b4e);
  }

  .media-block[data-render-style='editorial'] .figure-stage,
  .media-block[data-render-style='editorial'] .card-shell {
    border-radius: 4px;
  }
  .media-block[data-render-style='magazine'] .image-stage,
  .media-block[data-render-style='magazine'] .video-stage,
  .media-block[data-render-style='magazine'] .card-shell {
    border-radius: 10px;
    box-shadow: 0 4px 18px color-mix(in srgb, var(--renderer-text, #2c3e35) 8%, transparent);
  }
  .media-block[data-render-style='docs'] .figure-stage,
  .media-block[data-render-style='docs'] .card-shell {
    border-radius: 6px;
  }

  /* Floating pill bar on images */
  .media-pill {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 4;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    max-width: calc(100% - 16px);
    gap: 2px;
    padding: 3px;
    border-radius: max(6px, var(--renderer-radius, 8px));
    background: var(--renderer-floating-bg, rgba(24, 31, 28, 0.88));
    color: var(--renderer-floating-text, #f3f7f4);
    border: 1px solid var(--renderer-floating-border, rgba(255, 255, 255, 0.14));
    box-shadow: var(--renderer-shadow, 0 6px 20px rgba(0, 0, 0, 0.28));
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.14s;
  }
  .image-stage:hover .media-pill,
  .media-block:focus-within .media-pill {
    opacity: 1;
    pointer-events: auto;
  }
  .pill-group {
    display: inline-flex;
    align-items: center;
    gap: 1px;
  }
  .pill-sep {
    width: 1px;
    height: 14px;
    margin: 0 2px;
    background: color-mix(in srgb, currentColor 24%, transparent);
  }
  .media-pill button {
    appearance: none;
    -webkit-appearance: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  .media-pill .size-stepper .step-btn {
    width: 22px;
    font-size: 14px;
    font-weight: 600;
  }
  .media-pill .size-stepper .pct-btn {
    width: auto;
    min-width: 34px;
    padding: 0 4px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .media-pill button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .media-pill button:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.16);
  }
  .media-pill button.active {
    background: var(--renderer-accent, #4fa87e);
    color: #fff;
  }
  .media-pill button.danger-icon:hover {
    background: rgba(220, 76, 65, 0.28);
    color: #ffb3ad;
  }

  /* Resize grips (shared across image, video, audio, file) */
  .media-block .resize-grip {
    appearance: none;
    -webkit-appearance: none;
    position: absolute;
    top: 50%;
    z-index: 5;
    transform: translateY(-50%);
    width: 7px;
    height: 48px;
    padding: 0;
    border: 1.5px solid rgba(255, 255, 255, 0.85);
    border-radius: 999px;
    background: var(--renderer-accent, #2f6b4e);
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.28);
    cursor: ew-resize;
    touch-action: none;
    opacity: 0;
    transition: opacity 0.12s, transform 0.12s;
  }
  .media-block .resize-grip::before {
    content: '';
    position: absolute;
    inset: -8px -10px;
  }
  .media-block .resize-grip.compact {
    height: 28px;
  }
  .media-block .resize-grip.left { left: 6px; }
  .media-block .resize-grip.right { right: 6px; }
  .media-block .resize-grip.compact.left { left: -4px; }
  .media-block .resize-grip.compact.right { right: -4px; }
  .figure-stage:hover .resize-grip,
  .figure-stage.resizing .resize-grip,
  .media-block:focus-within .resize-grip {
    opacity: 0.92;
  }
  .media-block .resize-grip:hover {
    opacity: 1;
    background: var(--renderer-accent, #2f6b4e);
    transform: translateY(-50%) scaleX(1.18);
  }
  .width-badge {
    position: absolute;
    bottom: 8px;
    left: 50%;
    z-index: 6;
    transform: translateX(-50%);
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(15, 20, 18, 0.86);
    color: #fff;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  /* Inline size stepper on video / audio / file cards */
  .inline-size-stepper {
    display: inline-flex;
    align-items: center;
    margin-right: 4px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: max(5px, calc(var(--renderer-radius, 8px) - 2px));
    background: var(--renderer-surface, #fff);
    overflow: hidden;
  }
  .media-block .inline-size-stepper button {
    padding: 3px 6px;
    border: 0;
    border-radius: 0;
    background: transparent;
    font-size: 11.5px;
    line-height: 1.2;
  }
  .media-block .inline-size-stepper .step-mini {
    min-width: 22px;
    justify-content: center;
    font-weight: 600;
  }
  .media-block .inline-size-stepper .pct-mini {
    min-width: 34px;
    justify-content: center;
    padding: 3px 4px;
    font-variant-numeric: tabular-nums;
    color: var(--renderer-text-muted, #5f7063);
    border-inline: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 70%, transparent);
  }
  .media-block .inline-size-stepper button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  /* Video */
  .video-stage {
    overflow: hidden;
    border: 1px solid var(--renderer-border, #dce4d8);
    background: var(--renderer-surface-subtle, #f5f7f3);
  }
  .video-frame {
    position: relative;
    width: 100%;
    max-height: 70vh;
    background: #0d1014;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .video-frame video {
    display: block;
    width: 100%;
    height: 100%;
    max-height: 70vh;
    object-fit: contain;
  }
  .media-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-top: 1px solid var(--renderer-border, #dce4d8);
    font-size: 12px;
  }
  .footer-meta {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }
  .footer-meta strong {
    font-weight: 500;
    color: var(--renderer-heading, inherit);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .footer-meta span {
    flex: none;
    font-size: 11.5px;
    color: var(--renderer-text-muted, #5f7063);
  }
  .footer-actions {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  /* Audio & File cards */
  .card-shell {
    width: 100%;
    min-width: min(260px, 100%);
    box-sizing: border-box;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: var(--renderer-radius, 8px);
    background: var(--renderer-surface-subtle, #f5f7f3);
    color: var(--renderer-text, #2c3e35);
    transition: border-color 0.12s;
  }
  .audio-card {
    padding: 12px 14px;
  }
  .media-block .card-actions.audio-actions {
    display: flex;
    justify-content: flex-end;
    width: 100%;
    gap: 5px;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 65%, transparent);
  }
  .file-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 11px 14px;
  }
  .file-card:hover {
    border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 42%, var(--renderer-border, #dce4d8));
  }
  .file-badge {
    flex: none;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: max(6px, calc(var(--renderer-radius, 8px) - 1px));
    font-family: var(--renderer-font-mono, ui-monospace, monospace);
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.02em;
    background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 14%, var(--renderer-surface, #fff));
    color: var(--renderer-accent, #2f6b4e);
  }
  .file-badge.cat-pdf { background: color-mix(in srgb, #b83b32 14%, var(--renderer-surface, #fff)); color: #b83b32; }
  .file-badge.cat-sheet { background: color-mix(in srgb, #217346 14%, var(--renderer-surface, #fff)); color: #217346; }
  .file-badge.cat-doc { background: color-mix(in srgb, #2857b0 14%, var(--renderer-surface, #fff)); color: #2857b0; }
  .file-badge.cat-slide { background: color-mix(in srgb, #b45309 14%, var(--renderer-surface, #fff)); color: #b45309; }
  .media-block[data-renderer-appearance='dark'] .file-badge.cat-pdf { color: #f28b82; }
  .media-block[data-renderer-appearance='dark'] .file-badge.cat-sheet { color: #72cf9e; }
  .media-block[data-renderer-appearance='dark'] .file-badge.cat-doc { color: #8ab4f8; }
  .media-block[data-renderer-appearance='dark'] .file-badge.cat-slide { color: #f0b35a; }

  .file-info {
    flex: 1;
    min-width: 0;
  }
  .file-name {
    font-size: 13.5px;
    font-weight: 550;
    color: var(--renderer-heading, inherit);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .file-meta {
    margin-top: 2px;
    font-size: 11.5px;
    color: var(--renderer-text-muted, #5f7063);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .card-actions {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .media-block .footer-actions button,
  .media-block .card-actions button,
  .media-block .state-actions button {
    appearance: none;
    -webkit-appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font: inherit;
    font-size: 12px;
    padding: 4px 8px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: max(5px, calc(var(--renderer-radius, 8px) - 2px));
    background: var(--renderer-surface, #fff);
    color: var(--renderer-text, #2c3e35);
    white-space: nowrap;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s, color 0.12s;
  }
  .media-block .footer-actions button:hover,
  .media-block .card-actions button:hover,
  .media-block .state-actions button:hover {
    background: var(--renderer-hover, #edf3eb);
    border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 40%, var(--renderer-border, #dce4d8));
  }
  .media-block .card-actions .icon-mini {
    width: 28px;
    height: 28px;
    padding: 0;
    justify-content: center;
    border-color: transparent;
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
  }
  .media-block .card-actions .icon-mini:hover {
    background: var(--renderer-hover, #edf3eb);
    color: var(--renderer-text, #2c3e35);
  }
  .media-block .danger-btn,
  .media-block .danger-icon:hover {
    color: var(--renderer-danger, #b3352b);
  }
  .media-block .state-actions .state-primary {
    background: var(--renderer-accent, #2f6b4e);
    border-color: transparent;
    color: var(--renderer-surface, #fff);
  }

  /* Missing & Error recovery cards */
  .state-card {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    width: 100%;
    box-sizing: border-box;
    padding: 14px 16px;
    border: 1.5px dashed var(--renderer-border, #dce4d8);
    border-radius: var(--renderer-radius, 8px);
    background: var(--renderer-surface-subtle, #f5f7f3);
  }
  .state-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--renderer-text-muted, #5f7063) 12%, var(--renderer-surface, #fff));
    color: var(--renderer-text-muted, #5f7063);
  }
  .error-card .state-icon {
    color: var(--renderer-danger, #b3352b);
    background: color-mix(in srgb, var(--renderer-danger, #b3352b) 12%, var(--renderer-surface, #fff));
  }
  .state-body {
    flex: 1;
    min-width: 0;
  }
  .state-body strong {
    display: block;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--renderer-heading, inherit);
  }
  .state-meta {
    margin: 3px 0 0;
    font-size: 12px;
    color: var(--renderer-text, #2c3e35);
    overflow-wrap: anywhere;
  }
  .state-hint {
    margin: 3px 0 0;
    font-size: 12px;
    color: var(--renderer-text-muted, #5f7063);
  }
  .state-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }

  /* Skeleton shimmer */
  .skeleton {
    width: 100%;
    min-height: 120px;
    background: linear-gradient(90deg, var(--renderer-surface-subtle, #f5f7f3) 25%, var(--renderer-hover, #edf3eb) 50%, var(--renderer-surface-subtle, #f5f7f3) 75%);
    background-size: 200% 100%;
    animation: media-shimmer 1.4s ease infinite;
  }
  .skeleton.dark { background: #181c22; }
  .skeleton.audio-skeleton { min-height: 76px; border-radius: 6px; }
  @keyframes media-shimmer {
    from { background-position: 200% 0; }
    to { background-position: -200% 0; }
  }

  /* Caption */
  .caption {
    width: 100%;
    max-width: 100%;
    margin-top: 4px;
    text-align: center;
    opacity: 0;
    transition: opacity 0.14s;
  }
  .media-block.align-left .caption { text-align: left; }
  .media-block.align-right .caption { text-align: right; }
  .caption.has-text,
  .caption.readonly-caption,
  .media-block:hover .caption,
  .media-block:focus-within .caption {
    opacity: 1;
  }
  .readonly-caption {
    font-size: 12.5px;
    color: var(--renderer-text-muted, #5f7063);
  }
  .caption-input {
    box-sizing: border-box;
    width: 100%;
    padding: 3px 4px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
    font: inherit;
    font-size: 12.5px;
    text-align: inherit;
    outline: none;
  }
  .caption-input::placeholder {
    color: var(--renderer-text-muted, #5f7063);
    opacity: 0.65;
  }
  .caption-input:focus-visible {
    background: var(--renderer-surface-subtle, #f5f7f3);
    color: var(--renderer-text, #2c3e35);
  }
  .media-block[data-render-style='editorial'] .caption-input,
  .media-block[data-render-style='editorial'] .readonly-caption {
    font-family: var(--renderer-font-heading, Georgia, serif);
  }

  /* Lightbox */
  .lightbox {
    margin: auto;
    padding: 0;
    border: 0;
    background: transparent;
    max-width: 96vw;
    max-height: 94vh;
    overflow: visible;
  }
  .lightbox::backdrop {
    background: rgba(8, 10, 14, 0.88);
    backdrop-filter: blur(3px);
  }
  .lightbox-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .lightbox-body img {
    display: block;
    max-width: 92vw;
    max-height: 82vh;
    border-radius: 6px;
    object-fit: contain;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }
  .lightbox-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
    max-width: 92vw;
    color: #eef2f5;
    font-size: 13px;
  }
  .lightbox-actions {
    display: inline-flex;
    gap: 8px;
  }
  .lightbox-actions button {
    appearance: none;
    padding: 6px 12px;
    border: 1px solid rgba(255, 255, 255, 0.25);
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
    font: inherit;
    font-size: 12.5px;
    cursor: pointer;
  }
  .lightbox-actions button:hover {
    background: rgba(255, 255, 255, 0.22);
  }

  @media (hover: none), (max-width: 760px) {
    .image-stage,
    .video-stage { min-width: min(200px, 100%); }
    .media-pill { opacity: 0.94; pointer-events: auto; }
    .media-pill button { width: 28px; height: 28px; }
    .caption { opacity: 1; }
    .file-card { flex-wrap: wrap; gap: 8px; padding: 10px 10px; }
    .file-badge { width: 34px; height: 34px; }
    .media-block .card-actions { flex-wrap: wrap; }
    .media-block .card-actions .icon-mini { width: 24px; height: 26px; }
    .media-block .card-actions .download-pill { padding: 4px 7px; }
    .media-footer { flex-wrap: wrap; }
  }
  @media (prefers-reduced-motion: reduce) {
    .skeleton { animation: none; }
    .media-pill, .resize-grip, .caption { transition: none; }
  }
</style>
