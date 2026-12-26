<script lang="ts">
  import type { InlineSelectionState } from './inline-dom.js';
  import { INLINE_TEXT_COLORS, INLINE_HIGHLIGHT_COLORS, DEFAULT_QUICK_HIGHLIGHT_ID } from '../inline-palette.js';

  export type BlockTurnKey =
    | 'paragraph'
    | 'heading-1'
    | 'heading-2'
    | 'heading-3'
    | 'bullet'
    | 'numbered'
    | 'todo'
    | 'quote'
    | 'callout';

  const TURN_ITEMS: Array<{ key: BlockTurnKey; icon: string; label: string; short: string }> = [
    { key: 'paragraph', icon: 'T', label: '正文', short: '正文' },
    { key: 'heading-1', icon: 'H1', label: '一级标题', short: 'H1' },
    { key: 'heading-2', icon: 'H2', label: '二级标题', short: 'H2' },
    { key: 'heading-3', icon: 'H3', label: '三级标题', short: 'H3' },
    { key: 'bullet', icon: '•', label: '无序列表', short: '列表' },
    { key: 'numbered', icon: '1.', label: '有序列表', short: '编号' },
    { key: 'todo', icon: '☑', label: '待办', short: '待办' },
    { key: 'quote', icon: '❝', label: '引用', short: '引用' },
    { key: 'callout', icon: '✦', label: '提示框', short: '提示' },
  ];

  let {
    top,
    left,
    placement = 'above',
    mode = 'format',
    appearance = 'light',
    activeBlockKey = 'paragraph',
    marks,
    lastHighlightId = DEFAULT_QUICK_HIGHLIGHT_ID,
    linkDraft = '',
    linkError = '',
    barEl = $bindable<HTMLDivElement | undefined>(undefined),
    linkInputEl = $bindable<HTMLInputElement | undefined>(undefined),
    onFormat,
    onTextColor,
    onHighlight,
    onQuickHighlight,
    onClearFormat,
    onToggleTurnMenu,
    onToggleColorMenu,
    onTurnInto,
    onOpenLink,
    onLinkDraft,
    onLinkSubmit,
    onLinkRemove,
    onLinkCancel,
    onFocusOut,
  }: {
    top: number;
    left: number;
    placement?: 'above' | 'below';
    mode?: 'format' | 'turn' | 'color' | 'link';
    appearance?: 'light' | 'dark';
    activeBlockKey?: BlockTurnKey;
    marks: InlineSelectionState;
    lastHighlightId?: string;
    linkDraft?: string;
    linkError?: string;
    barEl?: HTMLDivElement | undefined;
    linkInputEl?: HTMLInputElement | undefined;
    onFormat: (kind: 'bold' | 'italic' | 'underline' | 'strike' | 'code') => void;
    onTextColor: (id: string) => void;
    onHighlight: (id: string) => void;
    onQuickHighlight: () => void;
    onClearFormat: () => void;
    onToggleTurnMenu: () => void;
    onToggleColorMenu: () => void;
    onTurnInto: (key: BlockTurnKey) => void;
    onOpenLink: () => void;
    onLinkDraft: (value: string) => void;
    onLinkSubmit: () => void;
    onLinkRemove: () => void;
    onLinkCancel: () => void;
    onFocusOut?: (event: FocusEvent) => void;
  } = $props();

  const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  const mod = isMac ? '⌘' : 'Ctrl+';
  const shiftMod = isMac ? '⌘⇧' : 'Ctrl+Shift+';

  const currentTurnLabel = $derived(
    TURN_ITEMS.find(item => item.key === activeBlockKey)?.short ?? '正文'
  );
  const activeTextSwatch = $derived(INLINE_TEXT_COLORS.find(c => c.id === marks.textColor));
  const activeHighlightSwatch = $derived(INLINE_HIGHLIGHT_COLORS.find(c => c.id === marks.highlight));
  const quickHighlightSwatch = $derived(
    INLINE_HIGHLIGHT_COLORS.find(c => c.id === (marks.highlight || lastHighlightId)) ?? INLINE_HIGHLIGHT_COLORS[0]
  );

  let turnMenuUp = $state(false);
  let colorMenuUp = $state(false);

  $effect(() => {
    if (mode === 'turn' && barEl) {
      const rect = barEl.getBoundingClientRect();
      turnMenuUp = rect.bottom + 276 > window.innerHeight - 10 && rect.top > 276;
    } else {
      turnMenuUp = false;
    }
    if (mode === 'color' && barEl) {
      const rect = barEl.getBoundingClientRect();
      // Prefer opening upward away from selected text when bar is above selection and room permits
      const preferUp = placement === 'above' && rect.top > 180;
      const forceUp = rect.bottom + 175 > window.innerHeight - 10 && rect.top > 175;
      colorMenuUp = preferUp || forceUp;
    } else {
      colorMenuUp = false;
    }
  });

  function preserveSelection(event: Event) {
    event.preventDefault();
  }

  function handleLinkKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onLinkCancel();
    }
  }

  function swatchColor(item: { light: string; dark: string }) {
    return appearance === 'dark' ? item.dark : item.light;
  }
</script>

<div
  bind:this={barEl}
  class="format-bar"
  class:link-mode={mode === 'link'}
  class:menu-up={turnMenuUp}
  class:color-up={colorMenuUp}
  data-placement={placement}
  data-mode={mode}
  style:top="{top}px"
  style:left="{left}px"
  role="toolbar"
  aria-label="文本格式"
  onfocusout={onFocusOut}
>
  {#if mode === 'link'}
    <form
      class="link-form"
      novalidate
      onsubmit={event => { event.preventDefault(); onLinkSubmit(); }}
    >
      <div class="link-row">
        <span class="link-glyph" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6.7 9.3a3.2 3.2 0 0 0 4.5 0l1.6-1.6a3.2 3.2 0 0 0-4.5-4.5L7.4 4.1" />
            <path d="M9.3 6.7a3.2 3.2 0 0 0-4.5 0L3.2 8.3a3.2 3.2 0 1 0 4.5 4.5l.9-.9" />
          </svg>
        </span>
        <input
          bind:this={linkInputEl}
          class="link-input"
          type="text"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          placeholder="输入或粘贴链接（https://…）"
          aria-label="链接地址"
          value={linkDraft}
          oninput={event => onLinkDraft((event.currentTarget as HTMLInputElement).value)}
          onkeydown={handleLinkKeydown}
        />
        <button type="submit" class="link-apply">应用</button>
        {#if marks.hasLink}
          <button
            type="button"
            class="link-remove"
            title="移除链接"
            aria-label="移除链接"
            onpointerdown={preserveSelection}
            onmousedown={preserveSelection}
            onclick={onLinkRemove}
          >移除</button>
        {/if}
        <button
          type="button"
          class="link-cancel"
          title="取消 (Esc)"
          aria-label="取消链接编辑"
          onpointerdown={preserveSelection}
          onmousedown={preserveSelection}
          onclick={onLinkCancel}
        >×</button>
      </div>
      {#if linkError}
        <div class="link-error" role="alert">{linkError}</div>
      {/if}
    </form>
  {:else}
    <div class="group turn-group">
      <button
        type="button"
        class="tool-btn turn-trigger"
        title="切换区块类型"
        aria-label="切换区块类型"
        aria-haspopup="menu"
        aria-expanded={mode === 'turn'}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={onToggleTurnMenu}
      >
        <span>{currentTurnLabel}</span>
        <span class="caret" aria-hidden="true">▾</span>
      </button>

      {#if mode === 'turn'}
        <div class="turn-menu" role="menu" aria-label="切换区块类型">
          {#each TURN_ITEMS as item (item.key)}
            <button
              type="button"
              class="turn-item"
              class:active={item.key === activeBlockKey}
              role="menuitemradio"
              aria-checked={item.key === activeBlockKey}
              onpointerdown={preserveSelection}
              onmousedown={preserveSelection}
              onclick={() => onTurnInto(item.key)}
            >
              <span class="turn-icon" aria-hidden="true">{item.icon}</span>
              <span class="turn-label">{item.label}</span>
              {#if item.key === activeBlockKey}
                <span class="turn-check" aria-hidden="true">✓</span>
              {/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <span class="sep" aria-hidden="true"></span>

    <div class="group" role="group" aria-label="字形样式">
      <button
        type="button"
        class="tool-btn mark-bold"
        title="粗体 ({mod}B)"
        aria-label="粗体"
        aria-pressed={marks.bold}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={() => onFormat('bold')}
      >B</button>
      <button
        type="button"
        class="tool-btn mark-italic"
        title="斜体 ({mod}I)"
        aria-label="斜体"
        aria-pressed={marks.italic}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={() => onFormat('italic')}
      >I</button>
      <button
        type="button"
        class="tool-btn mark-underline"
        title="下划线 ({mod}U)"
        aria-label="下划线"
        aria-pressed={marks.underline}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={() => onFormat('underline')}
      >U</button>
      <button
        type="button"
        class="tool-btn mark-strike"
        title="删除线 ({shiftMod}X)"
        aria-label="删除线"
        aria-pressed={marks.strike}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={() => onFormat('strike')}
      >S</button>
      <button
        type="button"
        class="tool-btn mark-code"
        title="行内代码 ({mod}E)"
        aria-label="行内代码"
        aria-pressed={marks.code}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={() => onFormat('code')}
      >&lt;/&gt;</button>
    </div>

    <span class="sep" aria-hidden="true"></span>

    <div class="group color-group" role="group" aria-label="色彩与链接">
      <button
        type="button"
        class="tool-btn quick-hl-btn"
        title="高亮 ({shiftMod}H)"
        aria-label="高亮"
        aria-pressed={Boolean(marks.highlight)}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={onQuickHighlight}
      >
        <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9.8 2.6l3.6 3.6-5.6 5.6-3.8.5.5-3.8 5.3-5.9z" />
          <path d="M3 13.8h10" stroke={swatchColor(quickHighlightSwatch)} stroke-width="2.2" />
        </svg>
      </button>

      <div class="color-trigger-wrap">
        <button
          type="button"
          class="tool-btn color-trigger"
          title="文字颜色与高亮"
          aria-label="文字颜色与高亮"
          aria-haspopup="dialog"
          aria-expanded={mode === 'color'}
          aria-pressed={Boolean(marks.textColor || marks.highlight)}
          onpointerdown={preserveSelection}
          onmousedown={preserveSelection}
          onclick={onToggleColorMenu}
        >
          <span
            class="color-glyph"
            style:color={activeTextSwatch ? swatchColor(activeTextSwatch) : undefined}
            style:background={activeHighlightSwatch ? swatchColor(activeHighlightSwatch) : undefined}
          >A</span>
          <span class="caret" aria-hidden="true">▾</span>
        </button>

        {#if mode === 'color'}
          <div class="color-popover" role="dialog" aria-label="文字颜色与高亮">
            <div class="swatch-section">
              <span class="swatch-title">文字颜色</span>
              <div class="swatch-row">
                <button
                  type="button"
                  class="color-swatch swatch-default"
                  class:active={!marks.textColor}
                  aria-label="默认文字颜色"
                  aria-pressed={!marks.textColor}
                  title="默认文字颜色"
                  onpointerdown={preserveSelection}
                  onmousedown={preserveSelection}
                  onclick={() => onTextColor('')}
                >A</button>
                {#each INLINE_TEXT_COLORS as item (item.id)}
                  <button
                    type="button"
                    class="color-swatch"
                    class:active={marks.textColor === item.id}
                    aria-label="文字{item.label}"
                    aria-pressed={marks.textColor === item.id}
                    title={item.label}
                    style:color={swatchColor(item)}
                    onpointerdown={preserveSelection}
                    onmousedown={preserveSelection}
                    onclick={() => onTextColor(item.id)}
                  >A</button>
                {/each}
              </div>
            </div>
            <div class="swatch-divider"></div>
            <div class="swatch-section">
              <span class="swatch-title">背景高亮</span>
              <div class="swatch-row">
                <button
                  type="button"
                  class="color-swatch swatch-none"
                  class:active={!marks.highlight}
                  aria-label="无背景高亮"
                  aria-pressed={!marks.highlight}
                  title="无高亮"
                  onpointerdown={preserveSelection}
                  onmousedown={preserveSelection}
                  onclick={() => onHighlight('')}
                >∅</button>
                {#each INLINE_HIGHLIGHT_COLORS as item (item.id)}
                  <button
                    type="button"
                    class="color-swatch swatch-bg"
                    class:active={marks.highlight === item.id}
                    aria-label={item.label}
                    aria-pressed={marks.highlight === item.id}
                    title={item.label}
                    style:background={swatchColor(item)}
                    onpointerdown={preserveSelection}
                    onmousedown={preserveSelection}
                    onclick={() => onHighlight(item.id)}
                  >A</button>
                {/each}
              </div>
            </div>
          </div>
        {/if}
      </div>

      <button
        type="button"
        class="tool-btn link-btn"
        title="{marks.hasLink ? '编辑链接' : '插入链接'} ({mod}K)"
        aria-label={marks.hasLink ? '编辑链接' : '链接'}
        aria-pressed={marks.hasLink}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={onOpenLink}
      >
        <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6.7 9.3a3.2 3.2 0 0 0 4.5 0l1.6-1.6a3.2 3.2 0 0 0-4.5-4.5L7.4 4.1" />
          <path d="M9.3 6.7a3.2 3.2 0 0 0-4.5 0L3.2 8.3a3.2 3.2 0 1 0 4.5 4.5l.9-.9" />
        </svg>
        <span class="link-btn-label">链接</span>
      </button>
    </div>

    <span class="sep" aria-hidden="true"></span>

    <div class="group" role="group" aria-label="清除">
      <button
        type="button"
        class="tool-btn clear-btn"
        title="清除格式 ({mod}\)"
        aria-label="清除格式"
        disabled={!marks.hasAnyFormat}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={onClearFormat}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3.5 3.5h9" />
          <path d="M8 3.5l-1.6 9" />
          <path d="M2.5 13.5l11-11" />
        </svg>
      </button>
    </div>
  {/if}
</div>

<style>
  .format-bar {
    position: fixed;
    z-index: 45;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px 4px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: calc(var(--renderer-radius, 8px) + 1px);
    background: var(--renderer-surface-elevated, #fff);
    color: var(--renderer-text, #2c3e35);
    box-shadow: var(--renderer-shadow, 0 10px 28px rgba(24, 44, 32, 0.14));
    font-family: var(--renderer-font-body, inherit);
    font-synthesis: weight style;
    font-synthesis-style: auto;
    font-synthesis-weight: auto;
    font-size: 12.5px;
    line-height: 1.2;
    color-scheme: var(--renderer-color-scheme, light);
    user-select: none;
    animation: format-bar-in 110ms ease-out;
  }

  @keyframes format-bar-in {
    from {
      opacity: 0;
      transform: translateY(3px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .format-bar {
      animation: none;
    }
  }

  .group {
    display: inline-flex;
    align-items: center;
    gap: 1px;
  }

  .turn-group,
  .color-trigger-wrap {
    position: relative;
  }

  .sep {
    flex: none;
    width: 1px;
    height: 16px;
    margin: 0 3px;
    background: var(--renderer-border, #dce4d8);
  }

  .format-bar .tool-btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 27px;
    min-height: 28px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: max(4px, calc(var(--renderer-radius, 8px) - 3px));
    background: transparent;
    color: var(--renderer-text, #2c3e35);
    font: inherit;
    font-size: 12.5px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s, color 0.12s;
  }

  .format-bar .tool-btn:hover:not(:disabled) {
    background: var(--renderer-hover, #edf3eb);
    border-color: transparent;
    color: var(--renderer-text, #2c3e35);
  }

  .format-bar .tool-btn:focus-visible {
    outline: 2px solid var(--renderer-accent, #2f6b4e);
    outline-offset: 1px;
  }

  .format-bar .tool-btn[aria-pressed='true'],
  .format-bar .tool-btn[aria-expanded='true'] {
    background: var(--renderer-selected, #e6f0e6);
    border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 42%, var(--renderer-border, #dce4d8));
    color: var(--renderer-accent, #2f6b4e);
  }

  .format-bar .tool-btn[aria-pressed='true']:hover:not(:disabled),
  .format-bar .tool-btn[aria-expanded='true']:hover:not(:disabled) {
    background: color-mix(in srgb, var(--renderer-selected, #e6f0e6) 86%, var(--renderer-accent, #2f6b4e));
    border-color: var(--renderer-accent, #2f6b4e);
    color: var(--renderer-accent, #2f6b4e);
  }

  .format-bar .tool-btn:disabled {
    opacity: 0.36;
    cursor: default;
  }

  .format-bar .turn-trigger {
    padding: 0 6px 0 8px;
    font-weight: 500;
  }

  .caret {
    font-size: 10px;
    color: var(--renderer-text-muted, #5f7063);
  }

  .format-bar .mark-bold {
    font-weight: 700;
  }

  .format-bar .mark-italic {
    font-family: Georgia, 'Times New Roman', serif;
    font-style: italic;
    font-weight: 600;
    font-size: 13.5px;
  }

  .format-bar .mark-underline {
    font-weight: 500;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .format-bar .mark-strike {
    font-weight: 500;
    text-decoration: line-through;
  }

  .format-bar .mark-code {
    font-family: var(--renderer-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 11.5px;
    font-weight: 500;
    padding: 0 5px;
  }

  .format-bar .color-trigger {
    gap: 2px;
    padding: 0 5px 0 6px;
  }

  .color-glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 17px;
    height: 17px;
    padding: 0 2px;
    border-radius: 3px;
    font-weight: 700;
    font-size: 12px;
    line-height: 1;
  }

  .format-bar .link-btn {
    padding: 0 7px;
  }

  .format-bar .clear-btn {
    color: var(--renderer-text-muted, #5f7063);
    padding: 0 6px;
  }

  .format-bar .clear-btn:hover:not(:disabled) {
    color: var(--renderer-text, #2c3e35);
  }

  .turn-menu {
    position: absolute;
    left: -4px;
    top: calc(100% + 6px);
    z-index: 46;
    width: 172px;
    max-height: 280px;
    overflow-y: auto;
    padding: 4px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: calc(var(--renderer-radius, 8px) + 1px);
    background: var(--renderer-surface-elevated, #fff);
    color: var(--renderer-text, #2c3e35);
    box-shadow: var(--renderer-shadow, 0 12px 32px rgba(24, 44, 32, 0.16));
  }

  .format-bar.menu-up .turn-menu {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .format-bar .turn-menu .turn-item {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 8px;
    border: 0;
    border-radius: max(4px, calc(var(--renderer-radius, 8px) - 2px));
    background: transparent;
    color: var(--renderer-text, #2c3e35);
    font: inherit;
    font-size: 12.5px;
    text-align: left;
    cursor: pointer;
  }

  .format-bar .turn-menu .turn-item:hover:not(:disabled) {
    background: var(--renderer-hover, #edf3eb);
    border-color: transparent;
    color: var(--renderer-text, #2c3e35);
  }

  .format-bar .turn-menu .turn-item.active {
    background: var(--renderer-selected, #e6f0e6);
    color: var(--renderer-accent, #2f6b4e);
    font-weight: 500;
  }

  .turn-icon {
    width: 20px;
    text-align: center;
    font-size: 11.5px;
    color: var(--renderer-text-muted, #5f7063);
    flex: none;
  }

  .turn-item.active .turn-icon {
    color: var(--renderer-accent, #2f6b4e);
  }

  .turn-label {
    flex: 1;
    min-width: 0;
  }

  .turn-check {
    font-size: 11px;
    color: var(--renderer-accent, #2f6b4e);
  }

  /* Theme-aware Color & Highlight Popover */
  .color-popover {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    top: calc(100% + 7px);
    z-index: 46;
    width: 232px;
    padding: 10px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: calc(var(--renderer-radius, 8px) + 2px);
    background: var(--renderer-surface-elevated, #fff);
    color: var(--renderer-text, #2c3e35);
    box-shadow: var(--renderer-shadow, 0 12px 32px rgba(24, 44, 32, 0.18));
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .format-bar.color-up .color-popover {
    top: auto;
    bottom: calc(100% + 7px);
  }

  .swatch-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .swatch-title {
    font-size: 11px;
    font-weight: 600;
    color: var(--renderer-text-muted, #5f7063);
  }

  .swatch-row {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 5px;
  }

  .swatch-divider {
    height: 1px;
    background: var(--renderer-border, #dce4d8);
  }

  .format-bar .color-popover .color-swatch {
    box-sizing: border-box;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: 6px;
    background: var(--renderer-surface, #fff);
    color: var(--renderer-text, #2c3e35);
    font: inherit;
    font-size: 12px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: transform 0.1s, border-color 0.12s;
  }

  .format-bar .color-popover .color-swatch:hover:not(:disabled) {
    transform: translateY(-1px);
    border-color: var(--renderer-accent, #2f6b4e);
  }

  .format-bar .color-popover .color-swatch.active {
    border-color: var(--renderer-accent, #2f6b4e);
    box-shadow: 0 0 0 1.5px var(--renderer-accent, #2f6b4e);
  }

  .format-bar .color-popover .swatch-none {
    font-weight: 500;
    color: var(--renderer-text-muted, #5f7063);
  }

  .link-form {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 1px 2px;
    max-width: calc(100vw - 24px);
  }

  .link-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .link-glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    color: var(--renderer-text-muted, #5f7063);
    flex: none;
  }

  .format-bar .link-input {
    box-sizing: border-box;
    width: min(210px, calc(100vw - 156px));
    min-width: 110px;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: max(4px, calc(var(--renderer-radius, 8px) - 3px));
    background: var(--renderer-surface, #fff);
    color: var(--renderer-text, #2c3e35);
    font: inherit;
    font-size: 12.5px;
    outline: none;
    user-select: text;
  }

  .format-bar .link-input:focus {
    border-color: var(--renderer-accent, #2f6b4e);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 22%, transparent);
  }

  .format-bar .link-apply,
  .format-bar .link-remove,
  .format-bar .link-cancel {
    box-sizing: border-box;
    height: 28px;
    padding: 0 9px;
    border-radius: max(4px, calc(var(--renderer-radius, 8px) - 3px));
    font: inherit;
    font-size: 12px;
    white-space: nowrap;
    cursor: pointer;
    flex: none;
  }

  .format-bar .link-apply {
    border: 1px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 46%, var(--renderer-border, #dce4d8));
    background: var(--renderer-selected, #e6f0e6);
    color: var(--renderer-accent, #2f6b4e);
    font-weight: 500;
  }

  .format-bar .link-apply:hover:not(:disabled) {
    background: color-mix(in srgb, var(--renderer-selected, #e6f0e6) 80%, var(--renderer-accent, #2f6b4e));
    border-color: var(--renderer-accent, #2f6b4e);
    color: var(--renderer-accent, #2f6b4e);
  }

  .format-bar .link-remove {
    border: 1px solid transparent;
    background: transparent;
    color: var(--renderer-danger, #b3352b);
    padding: 0 7px;
  }

  .format-bar .link-remove:hover:not(:disabled) {
    background: color-mix(in srgb, var(--renderer-danger, #b3352b) 12%, var(--renderer-surface-elevated, #fff));
    border-color: color-mix(in srgb, var(--renderer-danger, #b3352b) 35%, transparent);
    color: var(--renderer-danger, #b3352b);
  }

  .format-bar .link-cancel {
    border: 1px solid transparent;
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
    padding: 0 6px;
    font-size: 15px;
    line-height: 1;
  }

  .format-bar .link-cancel:hover:not(:disabled) {
    background: var(--renderer-hover, #edf3eb);
    border-color: transparent;
    color: var(--renderer-text, #2c3e35);
  }

  .link-error {
    padding: 2px 6px 2px 26px;
    font-size: 11.5px;
    color: var(--renderer-danger, #b3352b);
  }

  @media (max-width: 440px) {
    .link-btn-label {
      display: none;
    }
    .format-bar .tool-btn {
      min-width: 25px;
      padding: 0 5px;
    }
    .sep {
      margin: 0 2px;
    }
  }
</style>
