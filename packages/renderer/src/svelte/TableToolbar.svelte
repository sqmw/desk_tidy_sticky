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

<div bind:this={toolbar} class="toolbar" role="group" aria-label="表格工具">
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
      </div>
    </details>
    <span class="position">第 {row + 1} 行 · 第 {column + 1} 列<span class="selection-count">已选 {selectedCount} 格</span></span>
  </div>
</div>

<style>
  .toolbar { box-sizing: border-box; border: 1px solid var(--table-border, #dce3eb); border-bottom: 0; border-radius: 12px 12px 0 0; background: var(--table-toolbar, #f8fafc); padding: 10px 12px; font-size: 13px; line-height: 1.35; }
  .primary, .secondary, .group, label { display: flex; align-items: center; gap: 6px; }
  .primary, .secondary { flex-wrap: wrap; }
  .primary { gap: 8px 12px; }
  .secondary { position: relative; margin-top: 9px; padding-top: 9px; border-top: 1px solid var(--table-border, #dce3eb); }
  .group { flex-wrap: wrap; }
  .format { padding-inline: 10px; border-inline: 1px solid var(--table-border, #dce3eb); }
  button, summary, input { box-sizing: border-box; font: inherit; color: inherit; }
  button, summary { border: 1px solid var(--table-border, #dce3eb); border-radius: 6px; background: var(--table-surface, #fff); padding: 6px 9px; min-height: 32px; line-height: 18px; white-space: nowrap; cursor: pointer; }
  button:hover:not(:disabled), summary:hover:not([aria-disabled='true']) { background: var(--table-hover, #edf3f9); }
  button:focus-visible, summary:focus-visible, input:focus-visible { outline: 2px solid var(--table-accent, #2563eb); outline-offset: 2px; }
  button[aria-pressed='true'] { background: var(--table-selected, #e8f0ff); border-color: var(--table-accent, #2563eb); color: var(--table-accent, #2563eb); }
  button:disabled, input:disabled, summary[aria-disabled='true'] { opacity: .45; cursor: not-allowed; }
  summary { list-style: none; display: flex; align-items: center; gap: 6px; user-select: none; }
  summary::-webkit-details-marker { display: none; }
  summary::after { content: ''; width: 5px; height: 5px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: translateY(-2px) rotate(45deg); }
  details[open] summary { background: var(--table-selected, #e8f0ff); }
  details[open] summary::after { transform: translateY(1px) rotate(225deg); }
  .menu { position: absolute; left: 0; top: calc(100% + 6px); z-index: 4; box-sizing: border-box; width: min(100%, 520px); padding: 12px; border: 1px solid var(--table-border, #dce3eb); border-radius: 8px; background: var(--table-surface, #fff); box-shadow: 0 8px 30px #22334a20; }
  fieldset { border: 0; padding: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0; min-width: 0; }
  fieldset + fieldset { padding-top: 12px; margin-top: 12px; border-top: 1px solid var(--table-border, #dce3eb); }
  legend { padding: 0; font-weight: 600; margin-bottom: 7px; }
  label { color: var(--table-muted, #566579); flex-wrap: nowrap; }
  input { width: 76px; min-height: 32px; padding: 5px 6px; border: 1px solid var(--table-border, #dce3eb); border-radius: 5px; background: var(--table-surface, #fff); }
  .danger { color: var(--table-danger, #a63137); }
  .position { display: flex; flex-wrap: nowrap; justify-content: space-between; flex: 0 0 210px; gap: 4px 10px; white-space: nowrap; color: var(--table-muted, #566579); margin-left: auto; font-variant-numeric: tabular-nums; }
  .selection-count { white-space: nowrap; }
  @media (max-width: 520px) { .toolbar { padding: 9px; } .primary { gap: 8px; } .format { padding-inline: 0; border: 0; } .position { flex-basis: 100%; width: 100%; margin-left: 0; } }
</style>
