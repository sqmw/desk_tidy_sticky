<script lang="ts">
  let {
    canUndo, canRedo, rowCount, columnCount, row, column, headerRows, headerColumns,
    width, editing = false, pending = false, readonly = false, selectedCount = 1,
    canMerge = false, canSplit = false, onAction, onWidth, onFormat,
  }: {
    canUndo: boolean; canRedo: boolean; rowCount: number; columnCount: number;
    row: number; column: number; headerRows: number; headerColumns: number;
    width: number; editing?: boolean; pending?: boolean; readonly?: boolean;
    selectedCount?: number; canMerge?: boolean; canSplit?: boolean;
    onAction: (action: string) => void; onWidth: (width: number) => void;
    onFormat: (kind: string) => void;
  } = $props();

  const blocked = $derived(readonly || pending);
  const noSelection = $derived(selectedCount < 1);
  // A focused merged cell is still one editable owner, even if it covers many positions.
  const formatDisabled = $derived(blocked || !editing);
  let toolbar: HTMLDivElement;
  let menuUp = $state(false);

  function preserveSelection(event: PointerEvent) {
    event.preventDefault();
  }

  function act(action: string, event: MouseEvent) {
    if (blocked) return;
    (event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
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
  }

  function closeOutside(event: PointerEvent) {
    if (toolbar && !toolbar.contains(event.target as Node)) {
      toolbar.querySelectorAll('details[open]').forEach((menu) => menu.removeAttribute('open'));
    }
  }

  function closeWithEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    toolbar?.querySelectorAll('details[open]').forEach((menu) => {
      if (menu.contains(document.activeElement)) menu.querySelector('summary')?.focus();
      menu.removeAttribute('open');
    });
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

<div bind:this={toolbar} class="toolbar" class:menu-up={menuUp} role="group" aria-label="表格工具">
  <div class="primary">
    <div class="group" role="group" aria-label="编辑历史">
      <button type="button" title="撤销上一步" onpointerdown={preserveSelection}
        onclick={(event) => act('undo', event)} disabled={blocked || !canUndo}>撤销</button>
      <button type="button" title="重做上一步" onpointerdown={preserveSelection}
        onclick={(event) => act('redo', event)} disabled={blocked || !canRedo}>重做</button>
    </div>
    <div class="group format" role="group" aria-label="文本格式">
      <button type="button" title="为当前单元格的文字设置粗体" onpointerdown={preserveSelection}
        onclick={() => onFormat('bold')} disabled={formatDisabled}><strong>粗体</strong></button>
      <button type="button" title="为当前单元格的文字设置斜体" onpointerdown={preserveSelection}
        onclick={() => onFormat('italic')} disabled={formatDisabled}><em>斜体</em></button>
      <button type="button" title="为当前单元格的文字设置下划线" onpointerdown={preserveSelection}
        onclick={() => onFormat('underline')} disabled={formatDisabled}><u>下划线</u></button>
      <button type="button" title="为当前单元格的文字设置删除线" onpointerdown={preserveSelection}
        onclick={() => onFormat('strike')} disabled={formatDisabled}><del>删除线</del></button>
      <button type="button" title="为当前单元格的文字设置行内代码" onpointerdown={preserveSelection}
        onclick={() => onFormat('code')} disabled={formatDisabled}>代码</button>
      <button type="button" title="为当前单元格的文字设置链接" onpointerdown={preserveSelection}
        onclick={() => onFormat('link')} disabled={formatDisabled}>链接</button>
    </div>
    <div class="group" role="group" aria-label="合并与拆分">
      <button type="button" title="合并选中的矩形区域，保留内容" onpointerdown={preserveSelection}
        onclick={(event) => act('merge', event)} disabled={blocked || !canMerge}>合并选区</button>
      <button type="button" title="拆分选中的合并单元格" onpointerdown={preserveSelection}
        onclick={(event) => act('split', event)} disabled={blocked || !canSplit}>拆分</button>
    </div>
  </div>

  <div class="secondary">
    <details>
      <summary aria-disabled={blocked} tabindex={blocked ? -1 : 0}
        onpointerdown={preserveSelection} onclick={toggleMenu}>单元格</summary>
      <div class="menu">
        <fieldset disabled={blocked || noSelection}>
          <legend>选区内容</legend>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('copy', event)}>复制</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('cut', event)}>剪切</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('paste', event)}>粘贴</button>
          <button type="button" class="danger" title="仅清空选中的单元格，可撤销"
            onpointerdown={preserveSelection} onclick={(event) => act('clear', event)}>清空选区</button>
        </fieldset>
        <fieldset disabled={blocked || noSelection}>
          <legend>扩展选择</legend>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('select-row', event)}>选中整行</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('select-column', event)}>选中整列</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('select-all', event)}>选中全表</button>
        </fieldset>
      </div>
    </details>

    <details>
      <summary aria-disabled={blocked} tabindex={blocked ? -1 : 0}
        onpointerdown={preserveSelection} onclick={toggleMenu}>行与列</summary>
      <div class="menu">
        <fieldset disabled={blocked || noSelection}>
          <legend>当前行</legend>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('row-before', event)}>上方插入</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('row-after', event)}>下方插入</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('row-duplicate', event)}>复制行</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('row-up', event)} disabled={row <= 0}>上移</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('row-down', event)} disabled={row >= rowCount - 1}>下移</button>
          <button type="button" class="danger" onpointerdown={preserveSelection}
            onclick={(event) => act('row-delete', event)} disabled={rowCount <= 1}>删除行</button>
        </fieldset>
        <fieldset disabled={blocked || noSelection}>
          <legend>当前列</legend>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('column-before', event)}>左侧插入</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('column-after', event)}>右侧插入</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('column-duplicate', event)}>复制列</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('column-left', event)} disabled={column <= 0}>左移</button>
          <button type="button" onpointerdown={preserveSelection} onclick={(event) => act('column-right', event)} disabled={column >= columnCount - 1}>右移</button>
          <button type="button" class="danger" onpointerdown={preserveSelection}
            onclick={(event) => act('column-delete', event)} disabled={columnCount <= 1}>删除列</button>
        </fieldset>
      </div>
    </details>

    <details>
      <summary aria-disabled={blocked} tabindex={blocked ? -1 : 0}
        onpointerdown={preserveSelection} onclick={toggleMenu}>表格设置</summary>
      <div class="menu settings">
        <fieldset disabled={blocked}>
          <legend>表头</legend>
          <button type="button" aria-pressed={headerRows === 1} onpointerdown={preserveSelection}
            onclick={(event) => act('header-row', event)}>首行表头</button>
          <button type="button" aria-pressed={headerColumns === 1} onpointerdown={preserveSelection}
            onclick={(event) => act('header-column', event)}>首列表头</button>
        </fieldset>
        <fieldset disabled={blocked || noSelection}>
          <legend>列宽</legend>
          <label>当前列
            <input aria-label="当前列宽（像素）" type="number" min="64" max="1200" step="8"
              value={width} onchange={setWidth} />
            <span>px</span>
          </label>
          <button type="button" title="让表格宽度适应可用空间" onpointerdown={preserveSelection}
            onclick={(event) => act('fit-width', event)}>适应宽度</button>
          <button type="button" title="将各列调整为相同宽度" onpointerdown={preserveSelection}
            onclick={(event) => act('equal-width', event)}>各列等宽</button>
        </fieldset>
        <p class="shortcut-hint">Shift + 点击选区 · Enter 下一行 · Shift + Enter 换行 · Tab 下一格</p>
      </div>
    </details>
    <span class="position" aria-label="第 {row + 1} 行，第 {column + 1} 列，共 {rowCount} 行 {columnCount} 列，已选 {selectedCount} 格">{row + 1}:{column + 1} · {rowCount}×{columnCount}{#if selectedCount > 1}<span class="selection-count">已选 {selectedCount}</span>{/if}</span>
  </div>
</div>

<style>
  .toolbar { position: relative; box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 5px; border: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); border-radius: var(--renderer-radius, 8px); background: var(--renderer-surface-elevated, var(--table-surface, #fff)); color: var(--table-text, var(--renderer-text, #2c3e35)); box-shadow: var(--renderer-shadow, 0 5px 18px rgba(23,40,58,.12)); padding: 2px 5px; font-size: 12px; line-height: 1.25; font-synthesis: weight style; font-synthesis-style: auto; font-synthesis-weight: auto; }
  .primary, .secondary, .group, label { display: flex; align-items: center; gap: 2px; }
  .primary, .secondary { flex-wrap: wrap; }
  .primary { gap: 3px 6px; }
  .secondary { gap: 3px 5px; padding-left: 6px; border-left: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); }
  .group { flex-wrap: wrap; }
  .format { padding-inline: 6px; border-inline: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); }
  .toolbar button, .toolbar summary, .toolbar input { box-sizing: border-box; font: inherit; color: inherit; }
  .toolbar button, .toolbar summary { border: 1px solid transparent; border-radius: 5px; background: transparent; padding: 1px 6px; min-height: 20px; line-height: 16px; white-space: nowrap; cursor: pointer; }
  .toolbar button:hover:not(:disabled), .toolbar summary:hover:not([aria-disabled='true']) { background: var(--table-hover, var(--renderer-hover, #edf3eb)); border-color: var(--table-border, var(--renderer-border, #dce4d8)); color: inherit; }
  .toolbar button:focus-visible, .toolbar summary:focus-visible, .toolbar input:focus-visible { outline: 2px solid var(--table-accent, var(--renderer-accent, #2f6b4e)); outline-offset: 2px; }
  .toolbar button[aria-pressed='true'] { background: var(--table-selected, var(--renderer-selected, #e6f0e6)); border-color: var(--table-accent, var(--renderer-accent, #2f6b4e)); color: var(--table-accent, var(--renderer-accent, #2f6b4e)); }
  .toolbar button:disabled, .toolbar input:disabled, .toolbar summary[aria-disabled='true'] { opacity: .4; cursor: not-allowed; }
  summary { list-style: none; display: flex; align-items: center; gap: 4px; user-select: none; }
  summary::-webkit-details-marker { display: none; }
  summary::after { content: ''; width: 4px; height: 4px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: translateY(-2px) rotate(45deg); }
  details[open] summary { background: var(--table-selected, var(--renderer-selected, #e6f0e6)); border-color: var(--table-border, var(--renderer-border, #dce4d8)); }
  details[open] summary::after { transform: translateY(1px) rotate(225deg); }
  .menu { position: absolute; left: 0; top: calc(100% + 6px); z-index: 35; box-sizing: border-box; width: min(100%, 500px); min-width: min(300px, 85vw); padding: 12px; border: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); border-radius: var(--renderer-radius, 8px); background: var(--renderer-surface-elevated, var(--table-surface, #fff)); color: var(--table-text, var(--renderer-text, #2c3e35)); box-shadow: var(--renderer-shadow, 0 8px 30px #22334a20); }
  .toolbar.menu-up .menu { top: auto; bottom: calc(100% + 6px); }
  .toolbar .menu button { border-color: var(--table-border, var(--renderer-border, #dce4d8)); background: var(--table-toolbar, var(--renderer-surface-subtle, #f5f7f3)); color: inherit; padding: 5px 8px; min-height: 28px; }
  .toolbar .menu button:hover:not(:disabled) { background: var(--table-hover, var(--renderer-hover, #edf3eb)); border-color: var(--table-border, var(--renderer-border, #dce4d8)); }
  fieldset { border: 0; padding: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0; min-width: 0; }
  fieldset + fieldset { padding-top: 10px; margin-top: 10px; border-top: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); }
  legend { padding: 0; font-weight: 600; margin-bottom: 6px; color: var(--renderer-heading, inherit); }
  label { color: var(--table-muted, var(--renderer-text-muted, #5f7063)); flex-wrap: nowrap; }
  .toolbar input { width: 72px; min-height: 28px; padding: 4px 6px; border: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); border-radius: 5px; background: var(--table-surface, var(--renderer-surface, #fff)); color: var(--table-text, var(--renderer-text, #2c3e35)); }
  .toolbar .danger { color: var(--table-danger, var(--renderer-danger, #b3352b)); }
  .shortcut-hint { margin: 10px 0 0; padding-top: 8px; border-top: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); font-size: 11px; color: var(--table-muted, var(--renderer-text-muted, #5f7063)); }
  .position { display: inline-flex; flex-wrap: nowrap; gap: 5px; white-space: nowrap; color: var(--table-muted, var(--renderer-text-muted, #5f7063)); font-size: 11px; margin-left: 2px; padding-left: 6px; border-left: 1px solid var(--table-border, var(--renderer-border, #dce4d8)); font-variant-numeric: tabular-nums; }
  .selection-count { white-space: nowrap; color: var(--table-accent, var(--renderer-accent, #2f6b4e)); font-weight: 500; }
  @media (max-width: 640px) { .toolbar { padding: 4px; } .secondary { padding-left: 0; border-left: 0; } .format { padding-inline: 0; border: 0; } .position { border-left: 0; padding-left: 0; margin-left: 0; } }
</style>
