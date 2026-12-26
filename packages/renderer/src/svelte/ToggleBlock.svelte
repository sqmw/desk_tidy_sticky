<script lang="ts">
  import { tick, onDestroy } from 'svelte';
  import type { Snippet } from 'svelte';
  import type { ToggleBlock } from '../document.js';
  import { MAX_TOGGLE_TITLE_LENGTH, sanitizeToggleTitle } from '../document.js';
  import { autosizeTextarea } from './autosize-textarea.js';
  import { resolveRendererTheme, themeToStyleString, themeToDataAttrs } from '../theme.js';
  import type { RendererTheme, RendererThemeInput } from '../theme.js';
  import { getRendererThemeContext } from './theme-context.js';

  let {
    value,
    depth = 0,
    readonly = false,
    theme = null,
    class: className = '',
    style: customStyle = '',
    onChange = null,
    onTitleChange = null,
    onCollapsedChange = null,
    onFlushChildren = () => true,
    onHasChildDraft = () => false,
    onFocusChildren = async () => {},
    onEnterTitle = async () => {},
    onBackspaceEmptyTitle = () => false,
    onNavigateBoundary = () => false,
    onHistoryTravel = null,
    onDraftChange = () => {},
    children,
  }: {
    value: ToggleBlock;
    depth?: number;
    readonly?: boolean;
    theme?: string | RendererTheme | RendererThemeInput | null;
    class?: string;
    style?: string;
    onChange?: ((next: ToggleBlock) => boolean | void) | null;
    onTitleChange?: ((nextTitle: string) => boolean | void) | null;
    onCollapsedChange?: ((nextCollapsed: boolean) => boolean | void) | null;
    onFlushChildren?: () => boolean;
    onHasChildDraft?: () => boolean;
    onFocusChildren?: (where: 'start' | 'end') => Promise<void> | void;
    onEnterTitle?: () => Promise<void> | void;
    onBackspaceEmptyTitle?: () => boolean;
    onNavigateBoundary?: (direction: 'up' | 'down', offset?: 'start' | 'end' | number) => boolean;
    onHistoryTravel?: ((direction: 'undo' | 'redo') => boolean) | null;
    onDraftChange?: (dirty: boolean) => void;
    children?: Snippet;
  } = $props();

  const getInheritedTheme = getRendererThemeContext();
  const ownTheme = $derived(theme == null ? null : resolveRendererTheme(theme));
  const activeTheme = $derived(ownTheme ?? getInheritedTheme?.() ?? null);
  const themeStyle = $derived(ownTheme ? themeToStyleString(ownTheme) : undefined);
  const rootStyle = $derived([themeStyle, customStyle].filter(Boolean).join(';') || undefined);
  const themeAttrs = $derived(activeTheme ? themeToDataAttrs(activeTheme) : {});

  let titleEl = $state<HTMLTextAreaElement | undefined>(undefined);
  let headerEl = $state<HTMLElement | undefined>(undefined);
  let titleDraft = $state('');
  let titleEditing = $state(false);
  let titleComposing = $state(false);
  let localCollapsed = $state<boolean | null>(null);
  let lastPropCollapsed = $state<boolean | null>(null);
  let destroyed = false;
  let commitTimer: ReturnType<typeof setTimeout> | undefined;

  const effectiveCollapsed = $derived(
    readonly && localCollapsed !== null ? localCollapsed : value.collapsed
  );
  const clampedDepth = $derived(Math.min(5, Math.max(0, depth)));
  const hasContent = $derived(
    value.blocks.some(b =>
      b.type !== 'markdown' || (typeof b.text === 'string' && b.text.trim().length > 0)
    )
  );

  $effect(() => {
    const incoming = value.title ?? '';
    if (!titleEditing && incoming !== titleDraft) {
      titleDraft = incoming;
    }
  });

  $effect(() => {
    const propCol = value.collapsed;
    if (!readonly || (lastPropCollapsed !== null && lastPropCollapsed !== propCol)) {
      localCollapsed = null;
    }
    lastPropCollapsed = propCol;
  });

  $effect(() => {
    onDraftChange(titleComposing || (titleEditing && sanitizeToggleTitle(titleDraft) !== (value.title ?? '')));
  });

  onDestroy(() => {
    destroyed = true;
    clearTimeout(commitTimer);
  });

  function commitTitle(): boolean {
    clearTimeout(commitTimer);
    if (destroyed || (headerEl && !headerEl.isConnected)) return false;
    if (titleComposing) return false;
    const clean = sanitizeToggleTitle(titleDraft);
    titleDraft = clean;
    if (clean === (value.title ?? '')) return true;
    if (onTitleChange) return onTitleChange(clean) !== false;
    if (onChange) return onChange({ ...value, title: clean }) !== false;
    return true;
  }

  function scheduleTitleCommit() {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(() => {
      void commitTitle();
    }, 550);
  }

  export function flush(): boolean {
    if (titleComposing) return false;
    if (!commitTitle()) return false;
    if (!effectiveCollapsed && !onFlushChildren()) return false;
    return true;
  }

  export function hasDraft(): boolean {
    const titleDirty = titleComposing || (titleEditing && sanitizeToggleTitle(titleDraft) !== (value.title ?? ''));
    return titleDirty || (!effectiveCollapsed && onHasChildDraft());
  }

  export async function focus(where: 'start' | 'end' = 'start') {
    await tick();
    if (where === 'end' && !effectiveCollapsed && value.blocks.length > 0) {
      await onFocusChildren('end');
      return;
    }
    if (readonly) {
      headerEl?.focus({ preventScroll: true });
      return;
    }
    if (!titleEl) return;
    titleEl.focus({ preventScroll: true });
    const pos = where === 'end' ? titleEl.value.length : 0;
    titleEl.setSelectionRange(pos, pos);
  }

  export async function focusTitle(where: 'start' | 'end' = 'end') {
    await tick();
    if (readonly) {
      headerEl?.focus({ preventScroll: true });
      return;
    }
    if (!titleEl) return;
    titleEl.focus({ preventScroll: true });
    const pos = where === 'end' ? titleEl.value.length : 0;
    titleEl.setSelectionRange(pos, pos);
  }

  function toggleCollapsed() {
    if (readonly) {
      localCollapsed = !effectiveCollapsed;
      return;
    }
    const nextCollapsed = !value.collapsed;
    if (nextCollapsed && !flush()) return;
    if (!nextCollapsed && !commitTitle()) return;
    if (onCollapsedChange) onCollapsedChange(nextCollapsed);
    else onChange?.({ ...value, collapsed: nextCollapsed });
  }

  function onTitleInput(event: Event) {
    if (titleComposing) return;
    const ta = event.currentTarget as HTMLTextAreaElement;
    const raw = ta.value;
    const clean = sanitizeToggleTitle(raw);
    if (clean !== raw) {
      const pos = ta.selectionStart;
      ta.value = clean;
      ta.setSelectionRange(Math.min(pos, clean.length), Math.min(pos, clean.length));
    }
    titleDraft = clean;
    scheduleTitleCommit();
  }

  function onTitleBlur(event: FocusEvent) {
    if (destroyed || !headerEl?.isConnected) {
      titleEditing = false;
      return;
    }
    const finish = () => {
      if (destroyed || !headerEl?.isConnected) {
        titleEditing = false;
        return;
      }
      void commitTitle();
      titleEditing = false;
    };
    if (event.relatedTarget === null) {
      queueMicrotask(finish);
      return;
    }
    finish();
  }

  function onTitleKeydown(event: KeyboardEvent) {
    if (readonly || event.isComposing || titleComposing || event.keyCode === 229) return;
    const ta = event.currentTarget as HTMLTextAreaElement;
    const mod = event.metaKey || event.ctrlKey;
    const lower = event.key.toLowerCase();

    if (mod && !event.altKey && (lower === 'z' || lower === 'y') && onHistoryTravel) {
      event.preventDefault();
      if (!commitTitle()) return;
      onHistoryTravel(lower === 'y' || event.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      void commitTitle();
      ta.blur();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!commitTitle()) return;
      void onEnterTitle();
      return;
    }
    if (event.key === 'Backspace' && !event.shiftKey && !event.altKey && !mod && ta.selectionStart === 0 && ta.selectionEnd === 0) {
      if (sanitizeToggleTitle(titleDraft) === '') {
        event.preventDefault();
        if (event.repeat) return;
        if (!commitTitle()) return;
        onBackspaceEmptyTitle();
      }
      return;
    }
    if (event.shiftKey || event.altKey || mod || ta.selectionStart !== ta.selectionEnd) return;
    const pos = ta.selectionStart;
    const len = ta.value.length;
    if (event.key === 'ArrowUp' || (event.key === 'ArrowLeft' && pos === 0)) {
      if (!commitTitle()) return;
      if (onNavigateBoundary('up', 'end')) event.preventDefault();
      return;
    }
    if (event.key === 'ArrowDown' || (event.key === 'ArrowRight' && pos === len)) {
      if (!commitTitle()) return;
      if (!effectiveCollapsed) {
        event.preventDefault();
        void onFocusChildren('start');
      } else if (onNavigateBoundary('down', 'start')) {
        event.preventDefault();
      }
    }
  }
</script>

<div
  class={['toggle-block', className].filter(Boolean).join(' ')}
  class:collapsed={effectiveCollapsed}
  class:readonly
  data-depth={clampedDepth}
  data-collapsed={effectiveCollapsed}
  {...themeAttrs}
  style={rootStyle}
>
  {#if readonly}
    <button
      type="button"
      bind:this={headerEl}
      class="toggle-header readonly-header"
      aria-expanded={!effectiveCollapsed}
      onclick={toggleCollapsed}
    >
      <span
        class="toggle-chevron"
        class:expanded={!effectiveCollapsed}
        class:has-content={hasContent}
        aria-hidden="true"
      >
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M5.5 3.6L11.2 8L5.5 12.4Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
        </svg>
      </span>
      <span class="toggle-title-text" class:untitled={!value.title}>
        {value.title || '无标题折叠'}
      </span>
    </button>
  {:else}
    <div bind:this={headerEl} class="toggle-header">
      <button
        type="button"
        class="toggle-chevron"
        class:expanded={!effectiveCollapsed}
        class:has-content={hasContent}
        aria-expanded={!effectiveCollapsed}
        aria-label={effectiveCollapsed ? '展开折叠块' : '收起折叠块'}
        title={effectiveCollapsed ? '展开' : '收起'}
        onclick={event => { event.stopPropagation(); toggleCollapsed(); }}
      >
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M5.5 3.6L11.2 8L5.5 12.4Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
        </svg>
      </button>
      <textarea
        bind:this={titleEl}
        class="toggle-title"
        rows="1"
        maxlength={MAX_TOGGLE_TITLE_LENGTH}
        aria-label="折叠块标题"
        placeholder="折叠标题"
        spellcheck="false"
        use:autosizeTextarea={titleDraft}
        value={titleDraft}
        onfocus={() => { titleEditing = true; }}
        oninput={onTitleInput}
        onblur={onTitleBlur}
        onkeydown={onTitleKeydown}
        oncompositionstart={() => { titleComposing = true; }}
        oncompositionend={event => { titleComposing = false; onTitleInput(event); }}
      ></textarea>
    </div>
  {/if}

  {#if !effectiveCollapsed}
    <div class="toggle-body" data-depth={clampedDepth}>
      <button
        type="button"
        class="toggle-rail"
        tabindex="-1"
        aria-hidden="true"
        title="点击收起"
        onclick={toggleCollapsed}
      ></button>
      <div class="toggle-children">
        {@render children?.()}
      </div>
    </div>
  {/if}
</div>

<style>
  .toggle-block {
    --renderer-toggle-indent: 26px;
    --renderer-toggle-rail-x: 9.5px;
    position: relative;
    min-width: 0;
    max-width: 100%;
    overflow: visible;
  }
  .toggle-block[data-depth='2'],
  .toggle-block[data-depth='3'] {
    --renderer-toggle-indent: 20px;
  }
  .toggle-block[data-depth='4'],
  .toggle-block[data-depth='5'] {
    --renderer-toggle-indent: 16px;
  }

  .toggle-header {
    display: flex;
    align-items: flex-start;
    gap: 4px;
    min-width: 0;
    padding: 2px 0;
    border-radius: calc(var(--renderer-radius, 8px) * 0.75);
  }
  .toggle-header.readonly-header {
    appearance: none;
    -webkit-appearance: none;
    width: 100%;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background 0.12s;
  }
  .toggle-header.readonly-header:hover {
    background: var(--renderer-hover, #edf3eb);
  }
  .toggle-header.readonly-header:focus-visible {
    outline: 2px solid var(--renderer-accent, #2f6b4e);
    outline-offset: 1px;
  }

  .toggle-block .toggle-chevron {
    appearance: none;
    -webkit-appearance: none;
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    margin-left: -2px;
    margin-top: calc((1em * var(--renderer-line-height, 1.65) - 24px) / 2);
    padding: 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
    opacity: 0.46;
    cursor: pointer;
    transition: background 0.12s, color 0.12s, opacity 0.12s;
  }
  .toggle-block .toggle-chevron.has-content {
    opacity: 0.92;
  }
  .toggle-block .toggle-chevron:hover {
    background: var(--renderer-hover, #edf3eb);
    color: var(--renderer-accent, #2f6b4e);
    opacity: 1;
  }
  .toggle-block .toggle-chevron:active {
    background: var(--renderer-selected, #e6f0e6);
  }
  .toggle-block .toggle-chevron:focus-visible {
    outline: 2px solid var(--renderer-accent, #2f6b4e);
    outline-offset: 1px;
    opacity: 1;
  }
  .toggle-chevron svg {
    display: block;
    transform: rotate(0deg);
    transition: transform 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .toggle-chevron.expanded svg {
    transform: rotate(90deg);
  }

  .toggle-title,
  .toggle-title-text {
    flex: 1;
    min-width: 0;
    width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--renderer-heading, var(--renderer-text, inherit));
    font-family: var(--renderer-font-body, inherit);
    font-size: 1em;
    font-weight: 580;
    line-height: var(--renderer-line-height, 1.65);
    overflow-wrap: anywhere;
  }
  .toggle-block[data-depth='2'] > .toggle-header > .toggle-title,
  .toggle-block[data-depth='3'] > .toggle-header > .toggle-title,
  .toggle-block[data-depth='4'] > .toggle-header > .toggle-title,
  .toggle-block[data-depth='5'] > .toggle-header > .toggle-title,
  .toggle-block[data-depth='2'] > .toggle-header > .toggle-title-text,
  .toggle-block[data-depth='3'] > .toggle-header > .toggle-title-text,
  .toggle-block[data-depth='4'] > .toggle-header > .toggle-title-text,
  .toggle-block[data-depth='5'] > .toggle-header > .toggle-title-text {
    font-weight: 520;
  }
  .toggle-title {
    display: block;
    resize: none;
    overflow: hidden;
    outline: none;
    caret-color: var(--renderer-accent, currentColor);
  }
  .toggle-title::placeholder {
    color: var(--renderer-text-muted, #5f7063);
    opacity: 0.62;
    font-weight: 450;
  }
  .toggle-title-text.untitled {
    color: var(--renderer-text-muted, #5f7063);
    opacity: 0.65;
    font-weight: 450;
  }

  .toggle-body {
    --renderer-editor-gutter: 0px;
    --editor-gutter: 0px;
    position: relative;
    min-width: 0;
    max-width: 100%;
    padding: 2px 0 2px var(--renderer-toggle-indent);
    overflow: visible;
  }
  .toggle-children {
    min-width: 0;
    max-width: 100%;
  }

  .toggle-block .toggle-rail {
    appearance: none;
    -webkit-appearance: none;
    position: absolute;
    left: calc(var(--renderer-toggle-rail-x) - 5px);
    top: 2px;
    bottom: 4px;
    width: 12px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    z-index: 1;
  }
  .toggle-block .toggle-rail::after {
    content: '';
    position: absolute;
    left: 5px;
    top: 0;
    bottom: 0;
    width: 1.5px;
    border-radius: 99px;
    background: color-mix(in srgb, var(--renderer-border, #dce4d8) 88%, transparent);
    transition: background 0.14s, width 0.14s;
  }
  .toggle-block .toggle-rail:hover::after {
    background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 56%, var(--renderer-border, #dce4d8));
    width: 2px;
  }

  /* Render style alignment across clean / editorial / magazine / docs (self-scoped, zero ancestor bleed) */
  .toggle-block[data-render-style='editorial'] > .toggle-header > .toggle-title,
  .toggle-block[data-render-style='editorial'] > .toggle-header > .toggle-title-text {
    font-family: var(--renderer-font-heading, Georgia, serif);
    letter-spacing: 0.015em;
  }
  .toggle-block[data-render-style='editorial'] > .toggle-body > .toggle-rail::after {
    width: 1px;
    border-radius: 0;
  }
  .toggle-block[data-render-style='magazine'] > .toggle-header > .toggle-chevron.expanded {
    color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 76%, var(--renderer-text-muted, #5f7063));
  }
  .toggle-block[data-render-style='magazine'] > .toggle-body > .toggle-rail::after {
    width: 2px;
  }
  .toggle-block[data-render-style='docs'] > .toggle-header > .toggle-title,
  .toggle-block[data-render-style='docs'] > .toggle-header > .toggle-title-text {
    font-weight: 600;
  }

  @media (pointer: coarse) {
    .toggle-block .toggle-chevron::before {
      content: '';
      position: absolute;
      inset: -6px;
    }
  }
  @media (hover: none) {
    .toggle-block .toggle-rail {
      pointer-events: none;
    }
  }
  @media (max-width: 640px) {
    .toggle-block {
      --renderer-toggle-indent: 18px;
      --renderer-toggle-rail-x: 7.5px;
    }
    .toggle-block[data-depth='1'] { --renderer-toggle-indent: 16px; }
    .toggle-block[data-depth='2'] { --renderer-toggle-indent: 14px; }
    .toggle-block[data-depth='3'] { --renderer-toggle-indent: 12px; }
    .toggle-block[data-depth='4'],
    .toggle-block[data-depth='5'] { --renderer-toggle-indent: 10px; }
    .toggle-header { gap: 2px; }
    .toggle-block .toggle-chevron { margin-left: -4px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .toggle-chevron svg,
    .toggle-block .toggle-chevron,
    .toggle-block .toggle-rail::after {
      transition: none;
    }
  }
</style>
