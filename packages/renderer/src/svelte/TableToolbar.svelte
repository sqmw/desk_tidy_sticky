<script lang="ts">
  let {
    canUndo, canRedo, rowCount, columnCount, row, column, headerRows, headerColumns,
    width, editing = false, pending = false, onAction, onWidth, onFormat,
  }: {
    canUndo: boolean; canRedo: boolean; rowCount: number; columnCount: number;
    row: number; column: number; headerRows: number; headerColumns: number;
    width: number; editing?: boolean; pending?: boolean;
    onAction: (action: string) => void; onWidth: (width: number) => void;
    onFormat: (kind: string) => void;
  } = $props();
</script>

<div class="toolbar" aria-label="表格工具">
  <div class="primary">
    <div class="group" role="group" aria-label="编辑历史">
      <button type="button" onclick={() => onAction('undo')} disabled={!canUndo || pending}>撤销</button>
      <button type="button" onclick={() => onAction('redo')} disabled={!canRedo || pending}>重做</button>
    </div>
    <div class="group" role="group" aria-label="合并与拆分">
      <button type="button" onclick={() => onAction('merge')} disabled={pending}>合并选区</button>
      <button type="button" onclick={() => onAction('split')} disabled={pending}>拆分单元格</button>
    </div>
    <span class="position">第 {row + 1} 行 · 第 {column + 1} 列</span>
    <details>
      <summary>行与列</summary>
      <div class="structure">
        <fieldset disabled={pending}>
          <legend>当前行</legend>
          <button type="button" onclick={() => onAction('row-before')}>上方插入</button>
          <button type="button" onclick={() => onAction('row-after')}>下方插入</button>
          <button type="button" onclick={() => onAction('row-up')} disabled={row === 0}>上移</button>
          <button type="button" onclick={() => onAction('row-down')} disabled={row === rowCount - 1}>下移</button>
          <button type="button" class="danger" onclick={() => onAction('row-delete')} disabled={rowCount === 1}>删除当前行</button>
        </fieldset>
        <fieldset disabled={pending}>
          <legend>当前列</legend>
          <button type="button" onclick={() => onAction('column-before')}>左侧插入</button>
          <button type="button" onclick={() => onAction('column-after')}>右侧插入</button>
          <button type="button" onclick={() => onAction('column-left')} disabled={column === 0}>左移</button>
          <button type="button" onclick={() => onAction('column-right')} disabled={column === columnCount - 1}>右移</button>
          <button type="button" class="danger" onclick={() => onAction('column-delete')} disabled={columnCount === 1}>删除当前列</button>
        </fieldset>
      </div>
    </details>
  </div>
  <div class="secondary">
    <div class="group" role="group" aria-label="表头设置">
      <button type="button" aria-pressed={headerRows === 1} onclick={() => onAction('header-row')} disabled={pending}>首行表头</button>
      <button type="button" aria-pressed={headerColumns === 1} onclick={() => onAction('header-column')} disabled={pending}>首列表头</button>
    </div>
    <label>列宽
      <input aria-label="当前列宽（像素）" type="number" min="64" max="1200" step="8" value={width}
        disabled={pending} onchange={(event) => onWidth(Number(event.currentTarget.value))} />
      <span>px</span>
    </label>
    <button type="button" class="danger clear" onclick={() => onAction('clear')} disabled={pending}>清空表格内容</button>
  </div>
  {#if editing}
    <div class="format" role="group" aria-label="插入 Markdown 格式">
      <span>插入格式</span>
      <button type="button" title="插入 Markdown 粗体" onpointerdown={(event) => event.preventDefault()} onclick={() => onFormat('bold')} disabled={pending}><strong>粗体</strong></button>
      <button type="button" title="插入 Markdown 斜体" onpointerdown={(event) => event.preventDefault()} onclick={() => onFormat('italic')} disabled={pending}><em>斜体</em></button>
      <button type="button" title="插入 Markdown 行内代码" onpointerdown={(event) => event.preventDefault()} onclick={() => onFormat('code')} disabled={pending}>代码</button>
      <button type="button" title="插入 Markdown 链接，替换示例网址后使用" onpointerdown={(event) => event.preventDefault()} onclick={() => onFormat('link')} disabled={pending}>链接</button>
      <button type="button" class="done" onclick={() => onAction('flush')} disabled={pending}>完成编辑</button>
    </div>
  {/if}
</div>

<style>
  .toolbar { border: 1px solid var(--table-border, #dce3eb); border-bottom: 0; border-radius: 12px 12px 0 0; background: var(--table-toolbar, #f8fafc); padding: 10px 12px; font-size: 13px; }
  .primary, .secondary, .format, .group, label { display: flex; align-items: center; gap: 6px; }
  .primary, .secondary, .format { flex-wrap: wrap; }
  .secondary, .format { margin-top: 9px; }
  .group + .group { padding-left: 8px; border-left: 1px solid var(--table-border, #dce3eb); }
  button, summary, input { font: inherit; color: inherit; }
  button, summary { border: 1px solid var(--table-border, #dce3eb); border-radius: 6px; background: var(--table-surface, #fff); padding: 6px 10px; min-height: 32px; cursor: pointer; }
  button:hover:not(:disabled), summary:hover { background: var(--table-hover, #edf3f9); }
  button:focus-visible, summary:focus-visible, input:focus-visible { outline: 2px solid var(--table-accent, #2563eb); outline-offset: 2px; }
  button[aria-pressed='true'] { background: var(--table-selected, #e8f0ff); border-color: var(--table-accent, #2563eb); color: var(--table-accent, #2563eb); }
  button:disabled { opacity: .45; cursor: not-allowed; }
  .position { color: var(--table-muted, #566579); margin-left: auto; }
  details { position: relative; }
  .structure { position: absolute; right: 0; z-index: 3; width: min(420px, calc(100vw - 56px)); padding: 12px; border: 1px solid var(--table-border, #dce3eb); border-radius: 8px; background: var(--table-surface, #fff); box-shadow: 0 8px 30px #22334a20; }
  fieldset { border: 0; padding: 4px 0 10px; display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
  legend { font-weight: 600; margin-bottom: 5px; }
  label { color: var(--table-muted, #566579); margin-left: 5px; }
  input { width: 66px; padding: 6px; border: 1px solid var(--table-border, #dce3eb); border-radius: 5px; background: var(--table-surface, #fff); }
  .danger { color: var(--table-danger, #a63137); }
  .clear { margin-left: auto; }
  .format { padding-top: 9px; border-top: 1px solid var(--table-border, #dce3eb); color: var(--table-muted, #566579); }
  .done { margin-left: auto; color: var(--table-accent, #2563eb); }
  @media (max-width: 520px) { .position { margin-left: 0; } .clear { margin-left: 0; } }
</style>
