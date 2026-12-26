<script lang="ts">
  import { getToolbarModifiers, INLINE_FORMAT_SPECS, TOOLBAR_ICONS } from './toolbar-symbols.js';

  let {
    canUndo, canRedo, rowCount, columnCount, row, column, headerRows, headerColumns,
    width, editing = false, pending = false, readonly = false, selectedCount = 1,
    canMerge = false, canSplit = false, onAction, onWidth, onFormat, onMenuOpenChange = () => {},
  }: {
    canUndo: boolean; canRedo: boolean; rowCount: number; columnCount: number;
    row: number; column: number; headerRows: number; headerColumns: number;
    width: number; editing?: boolean; pending?: boolean; readonly?: boolean;
    selectedCount?: number; canMerge?: boolean; canSplit?: boolean;
    onAction: (action: string) => void; onWidth: (width: number) => void;
    onFormat: (kind: string) => void; onMenuOpenChange?: (open: boolean) => void;
  } = $props();

  const mods = getToolbarModifiers();
  const blocked = $derived(readonly || pending);
  const noSelection = $derived(selectedCount < 1);
  // A focused merged cell is still one editable owner, even if it covers many positions.
  const formatDisabled = $derived(blocked || !editing);
  const positionLabel = $derived(
    `第 ${row + 1} 行，第 ${column + 1} 列，共 ${rowCount} 行 ${columnCount} 列，已选 ${selectedCount} 格`
  );
  let toolbar: HTMLDivElement;
  let menuUp = $state(false);

  function preserveSelection(event: Event) {
    event.preventDefault();
  }

  function reportMenuOpen() {
    onMenuOpenChange(!!toolbar?.querySelector('details[open]'));
  }

  function act(action: string, event: MouseEvent) {
    if (blocked) return;
    (event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
    reportMenuOpen();
    onAction(action);
  }

  function toggleMenu(event: MouseEvent) {
    if (blocked) {
      event.preventDefault();
      return;
    }
    const current = (event.currentTarget as HTMLElement).closest('details');
    if (toolbar) {
      const rect = toolbar.getBoundingClientRect();
      menuUp = rect.bottom + 250 > window.innerHeight && rect.top > 250;
    }
    toolbar.querySelectorAll('details[open]').forEach((menu) => {
      if (menu !== current) menu.removeAttribute('open');
    });
    const willOpen = !!current && !current.hasAttribute('open');
    onMenuOpenChange(willOpen);
  }

  function closeOutside(event: PointerEvent) {
    if (toolbar && !toolbar.contains(event.target as Node)) {
      toolbar.querySelectorAll('details[open]').forEach((menu) => menu.removeAttribute('open'));
      reportMenuOpen();
    }
  }

  function closeWithEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    toolbar?.querySelectorAll('details[open]').forEach((menu) => {
      if (menu.contains(document.activeElement)) menu.querySelector('summary')?.focus();
      menu.removeAttribute('open');
    });
    reportMenuOpen();
  }

  function setWidth(event: Event) {
    if (blocked) return;
    const input = event.currentTarget as HTMLInputElement;
    const value = input.valueAsNumber;
    if (!Number.isFinite(value)) {
      input.value = String(width);
      return;
    }
    const next = Math.min(1200, Math.max(64, Math.round(value)));
    input.value = String(next);
    onWidth(next);
  }
</script>

<svelte:window onpointerdown={closeOutside} onkeydown={closeWithEscape} />

<div bind:this={toolbar} class="toolbar" class:menu-up={menuUp} role="toolbar" aria-label="表格工具">
  <div class="primary">
    <div class="group history-group" role="group" aria-label="编辑历史">
      <button
        type="button"
        class="tool-btn icon-btn muted-btn"
        aria-label="撤销"
        title="撤销 ({mods.mod}Z)"
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={(event) => act('undo', event)}
        disabled={blocked || !canUndo}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          {#each TOOLBAR_ICONS.undo as d}<path {d} />{/each}
        </svg>
      </button>
      <button
        type="button"
        class="tool-btn icon-btn muted-btn"
        aria-label="重做"
        title="重做 ({mods.shiftMod}Z)"
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={(event) => act('redo', event)}
        disabled={blocked || !canRedo}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          {#each TOOLBAR_ICONS.redo as d}<path {d} />{/each}
        </svg>
      </button>
    </div>

    <span class="sep" aria-hidden="true"></span>

    <div class="group format" role="group" aria-label="文本格式">
      {#each INLINE_FORMAT_SPECS as spec (spec.kind)}
        <button
          type="button"
          class="tool-btn icon-btn {spec.className}"
          aria-label={spec.label}
          title="{spec.label} ({spec.shortcut(mods)})"
          onpointerdown={preserveSelection}
          onmousedown={preserveSelection}
          onclick={() => onFormat(spec.kind)}
          disabled={formatDisabled}
        >
          <span aria-hidden="true">{spec.glyph}</span>
        </button>
      {/each}
      <button
        type="button"
        class="tool-btn icon-btn link-btn"
        aria-label="链接"
        title="设置链接"
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={() => onFormat('link')}
        disabled={formatDisabled}
      >
        <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          {#each TOOLBAR_ICONS.link as d}<path {d} />{/each}
        </svg>
      </button>
    </div>

    <span class="sep" aria-hidden="true"></span>

    <div class="group merge-group" role="group" aria-label="合并与拆分">
      <button
        type="button"
        class="tool-btn action-btn"
        class:action-ready={canMerge && !blocked}
        aria-label="合并选区"
        title="合并选区（保留内容）"
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={(event) => act('merge', event)}
        disabled={blocked || !canMerge}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          {#each TOOLBAR_ICONS.merge as d}<path {d} />{/each}
        </svg>
        <span class="action-label" aria-hidden="true">合并</span>
      </button>
      <button
        type="button"
        class="tool-btn action-btn"
        class:action-ready={canSplit && !blocked}
        aria-label="拆分"
        title="拆分合并单元格"
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={(event) => act('split', event)}
        disabled={blocked || !canSplit}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          {#each TOOLBAR_ICONS.split as d}<path {d} />{/each}
        </svg>
        <span class="action-label" aria-hidden="true">拆分</span>
      </button>
    </div>
  </div>

  <span class="sep group-sep" aria-hidden="true"></span>

  <div class="secondary">
    <details>
      <summary
        aria-disabled={blocked}
        tabindex={blocked ? -1 : 0}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={toggleMenu}
      >单元格</summary>
      <div class="menu">
        <fieldset disabled={blocked || noSelection}>
          <legend>选区内容</legend>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('copy', event)}>复制</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('cut', event)}>剪切</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('paste', event)}>粘贴</button>
          <button type="button" class="danger" title="仅清空选中的单元格，可撤销"
            onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('clear', event)}>清空选区</button>
        </fieldset>
        <fieldset disabled={blocked || noSelection}>
          <legend>扩展选择</legend>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('select-row', event)}>选中整行</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('select-column', event)}>选中整列</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('select-all', event)}>选中全表</button>
        </fieldset>
      </div>
    </details>

    <details>
      <summary
        aria-disabled={blocked}
        tabindex={blocked ? -1 : 0}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={toggleMenu}
      >行与列</summary>
      <div class="menu">
        <fieldset disabled={blocked || noSelection}>
          <legend>当前行</legend>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('row-before', event)}>上方插入</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('row-after', event)}>下方插入</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('row-duplicate', event)}>复制行</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('row-up', event)} disabled={row <= 0}>上移</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('row-down', event)} disabled={row >= rowCount - 1}>下移</button>
          <button type="button" class="danger" onpointerdown={preserveSelection} onmousedown={preserveSelection}
            onclick={(event) => act('row-delete', event)} disabled={rowCount <= 1}>删除行</button>
        </fieldset>
        <fieldset disabled={blocked || noSelection}>
          <legend>当前列</legend>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('column-before', event)}>左侧插入</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('column-after', event)}>右侧插入</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('column-duplicate', event)}>复制列</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('column-left', event)} disabled={column <= 0}>左移</button>
          <button type="button" onpointerdown={preserveSelection} onmousedown={preserveSelection} onclick={(event) => act('column-right', event)} disabled={column >= columnCount - 1}>右移</button>
          <button type="button" class="danger" onpointerdown={preserveSelection} onmousedown={preserveSelection}
            onclick={(event) => act('column-delete', event)} disabled={columnCount <= 1}>删除列</button>
        </fieldset>
      </div>
    </details>

    <details>
      <summary
        aria-disabled={blocked}
        tabindex={blocked ? -1 : 0}
        onpointerdown={preserveSelection}
        onmousedown={preserveSelection}
        onclick={toggleMenu}
      >表格设置</summary>
      <div class="menu settings">
        <fieldset disabled={blocked}>
          <legend>表头</legend>
          <button type="button" aria-pressed={headerRows === 1} onpointerdown={preserveSelection} onmousedown={preserveSelection}
            onclick={(event) => act('header-row', event)}>首行表头</button>
          <button type="button" aria-pressed={headerColumns === 1} onpointerdown={preserveSelection} onmousedown={preserveSelection}
            onclick={(event) => act('header-column', event)}>首列表头</button>
        </fieldset>
        <fieldset disabled={blocked || noSelection}>
          <legend>列宽</legend>
          <label>当前列
            <input aria-label="当前列宽（像素）" type="number" min="64" max="1200" step="8"
              value={width} onchange={setWidth} />
            <span>px</span>
          </label>
          <button type="button" title="让表格宽度适应可用空间" onpointerdown={preserveSelection} onmousedown={preserveSelection}
            onclick={(event) => act('fit-width', event)}>适应宽度</button>
          <button type="button" title="将各列调整为相同宽度" onpointerdown={preserveSelection} onmousedown={preserveSelection}
            onclick={(event) => act('equal-width', event)}>各列等宽</button>
        </fieldset>
        <p class="shortcut-hint">拖动或 Shift + 点击选区 · Enter 下一行 · Shift + Enter 换行 · Tab 下一格</p>
      </div>
    </details>

    <span class="sep pos-sep" aria-hidden="true"></span>
    <span class="position" title={positionLabel}>
      <span class="sr-only">{positionLabel}</span>
      <span aria-hidden="true">{row + 1}:{column + 1} · {rowCount}×{columnCount}</span>{#if selectedCount > 1}<span class="selection-count" aria-hidden="true">已选 {selectedCount}</span>{/if}
    </span>
  </div>
</div>

<style>
  .toolbar {
    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding: 3px 4px;
    border: 1px solid var(--renderer-border, var(--table-border, #dce4d8));
    border-radius: calc(var(--renderer-radius, 8px) + 1px);
    background: var(--renderer-surface-elevated, var(--table-surface, #fff));
    color: var(--renderer-text, var(--table-text, #2c3e35));
    box-shadow: var(--renderer-shadow, 0 10px 28px rgba(24, 44, 32, 0.14));
    font-family: var(--renderer-font-body, inherit);
    font-synthesis: weight style;
    font-synthesis-style: auto;
    font-synthesis-weight: auto;
    font-size: 12.5px;
    line-height: 1.2;
    color-scheme: var(--renderer-color-scheme, light);
    user-select: none;
  }

  .primary,
  .secondary,
  .group,
  label {
    display: inline-flex;
    align-items: center;
    gap: 1px;
  }

  .primary,
  .secondary {
    flex-wrap: wrap;
    gap: 2px;
  }

  .sep {
    flex: none;
    width: 1px;
    height: 16px;
    margin: 0 2px;
    background: var(--renderer-border, var(--table-border, #dce4d8));
  }

  .toolbar button,
  .toolbar summary,
  .toolbar input {
    box-sizing: border-box;
    font: inherit;
    color: inherit;
  }

  .toolbar .tool-btn,
  .toolbar summary {
    appearance: none;
    -webkit-appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-height: 28px;
    padding: 0 6px;
    border: 1px solid transparent;
    border-radius: max(4px, calc(var(--renderer-radius, 8px) - 3px));
    background: transparent;
    color: var(--renderer-text, var(--table-text, #2c3e35));
    font-size: 12.5px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s, color 0.12s;
  }

  .toolbar .icon-btn {
    min-width: 26px;
    padding: 0 5px;
  }

  .toolbar .muted-btn {
    color: var(--renderer-text-muted, var(--table-muted, #5f7063));
  }

  .toolbar .action-btn {
    padding: 0 6px 0 5px;
    font-weight: 500;
  }

  .toolbar .tool-btn svg {
    display: block;
    flex: none;
  }

  .toolbar .mark-bold {
    font-weight: 700;
  }

  .toolbar .mark-italic {
    font-family: Georgia, 'Times New Roman', serif;
    font-style: italic;
    font-weight: 600;
    font-size: 13.5px;
  }

  .toolbar .mark-underline {
    font-weight: 500;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .toolbar .mark-strike {
    font-weight: 500;
    text-decoration: line-through;
  }

  .toolbar .mark-code {
    font-family: var(--renderer-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 11.5px;
    font-weight: 500;
    padding: 0 4px;
  }

  .toolbar .link-btn {
    padding: 0 5px;
  }

  .toolbar .tool-btn:hover:not(:disabled),
  .toolbar summary:hover:not([aria-disabled='true']) {
    background: var(--renderer-hover, var(--table-hover, #edf3eb));
    border-color: transparent;
    color: var(--renderer-text, var(--table-text, #2c3e35));
  }

  .toolbar .tool-btn:focus-visible,
  .toolbar summary:focus-visible,
  .toolbar input:focus-visible {
    outline: 2px solid var(--renderer-accent, var(--table-accent, #2f6b4e));
    outline-offset: 1px;
  }

  .toolbar button[aria-pressed='true'],
  .toolbar details[open] > summary,
  .toolbar .action-btn.action-ready {
    background: var(--renderer-selected, var(--table-selected, #e6f0e6));
    border-color: color-mix(
      in srgb,
      var(--renderer-accent, var(--table-accent, #2f6b4e)) 52%,
      var(--renderer-border, var(--table-border, #dce4d8))
    );
    color: var(--renderer-accent, var(--table-accent, #2f6b4e));
  }

  .toolbar .action-btn.action-ready:hover:not(:disabled) {
    background: color-mix(
      in srgb,
      var(--renderer-accent, var(--table-accent, #2f6b4e)) 18%,
      var(--renderer-selected, var(--table-selected, #e6f0e6))
    );
    border-color: var(--renderer-accent, var(--table-accent, #2f6b4e));
    color: var(--renderer-accent, var(--table-accent, #2f6b4e));
  }

  .toolbar button:disabled,
  .toolbar input:disabled,
  .toolbar summary[aria-disabled='true'] {
    opacity: 0.36;
    cursor: default;
  }

  summary {
    list-style: none;
    font-weight: 500;
    user-select: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary::after {
    content: '';
    width: 4px;
    height: 4px;
    margin-left: 1px;
    border-right: 1.4px solid currentColor;
    border-bottom: 1.4px solid currentColor;
    opacity: 0.72;
    transform: translateY(-1.5px) rotate(45deg);
    transition: transform 0.12s;
  }

  details[open] > summary::after {
    transform: translateY(1.5px) rotate(225deg);
  }

  .menu {
    position: absolute;
    left: 0;
    top: calc(100% + 6px);
    z-index: 35;
    box-sizing: border-box;
    width: min(100%, 500px);
    min-width: min(300px, 85vw);
    padding: 12px;
    border: 1px solid var(--renderer-border, var(--table-border, #dce4d8));
    border-radius: var(--renderer-radius, 8px);
    background: var(--renderer-surface-elevated, var(--table-surface, #fff));
    color: var(--renderer-text, var(--table-text, #2c3e35));
    box-shadow: var(--renderer-shadow, 0 8px 30px #22334a20);
  }

  .toolbar.menu-up .menu {
    top: auto;
    bottom: calc(100% + 6px);
  }

  .toolbar .menu button {
    appearance: none;
    -webkit-appearance: none;
    border: 1px solid var(--renderer-border, var(--table-border, #dce4d8));
    border-radius: max(4px, calc(var(--renderer-radius, 8px) - 3px));
    background: var(--renderer-surface-subtle, var(--table-toolbar, #f5f7f3));
    color: var(--renderer-text, var(--table-text, #2c3e35));
    padding: 5px 8px;
    min-height: 28px;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s;
  }

  .toolbar .menu button:hover:not(:disabled) {
    background: var(--renderer-hover, var(--table-hover, #edf3eb));
    border-color: var(--renderer-border, var(--table-border, #dce4d8));
    color: var(--renderer-text, var(--table-text, #2c3e35));
  }

  fieldset {
    border: 0;
    padding: 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
    min-width: 0;
  }

  fieldset + fieldset {
    padding-top: 10px;
    margin-top: 10px;
    border-top: 1px solid var(--renderer-border, var(--table-border, #dce4d8));
  }

  legend {
    padding: 0;
    font-weight: 600;
    margin-bottom: 6px;
    color: var(--renderer-heading, inherit);
  }

  label {
    color: var(--renderer-text-muted, var(--table-muted, #5f7063));
    flex-wrap: nowrap;
    gap: 4px;
  }

  .toolbar input {
    width: 72px;
    min-height: 28px;
    padding: 4px 6px;
    border: 1px solid var(--renderer-border, var(--table-border, #dce4d8));
    border-radius: 5px;
    background: var(--renderer-surface, var(--table-surface, #fff));
    color: var(--renderer-text, var(--table-text, #2c3e35));
  }

  .toolbar .danger {
    color: var(--renderer-danger, var(--table-danger, #b3352b));
  }

  .shortcut-hint {
    margin: 10px 0 0;
    padding-top: 8px;
    border-top: 1px solid var(--renderer-border, var(--table-border, #dce4d8));
    font-size: 11px;
    color: var(--renderer-text-muted, var(--table-muted, #5f7063));
  }

  .position {
    display: inline-flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 5px;
    padding: 0 4px 0 2px;
    white-space: nowrap;
    color: var(--renderer-text-muted, var(--table-muted, #5f7063));
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .selection-count {
    white-space: nowrap;
    color: var(--renderer-accent, var(--table-accent, #2f6b4e));
    font-weight: 500;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  @media (max-width: 680px) {
    .group-sep {
      display: none;
    }
  }

  @media (max-width: 540px) {
    .toolbar .action-label {
      display: none;
    }
    .toolbar .icon-btn,
    .toolbar .action-btn {
      min-width: 24px;
      padding: 0 4px;
    }
    .toolbar .mark-code {
      padding: 0 3px;
    }
    .toolbar summary {
      padding: 0 5px;
    }
    .sep {
      margin: 0 1px;
    }
    .pos-sep {
      display: none;
    }
  }
</style>
