<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { renderTableInline as renderInline, escapeTableLiteral } from '../table-inline.js';
  import {
    getCellAt, setColumnWidth, setTableHeaders, insertRow, deleteRow, moveRow,
    insertColumn, deleteColumn, moveColumn, mergeCells, splitCell, pasteCells, parseTsv,
  } from '../table/index.js';
  import type { Table } from '../table/index.js';
  import { TableController } from './table-controller.js';
  import { parseHtmlTable } from './html-table-paste.js';
  import TableToolbar from './TableToolbar.svelte';

  let { value, onChange = () => {}, readonly = false }: {
    value: Table; onChange?: (next: Table) => void | boolean; readonly?: boolean;
  } = $props();

  const controller = new TableController(untrack(() => value), (next: Table) => onChange(next));
  let viewState = $state(controller.getSnapshot());
  let root: HTMLDivElement;
  let editor: HTMLTextAreaElement | undefined = $state();
  const active = $derived(getCellAt(viewState.table, viewState.anchor.row, viewState.anchor.column));
  const selectedCount = $derived((viewState.selection.bottom - viewState.selection.top + 1) * (viewState.selection.right - viewState.selection.left + 1));
  const tableWidth = $derived(viewState.table.columns.reduce((sum, column) => sum + column.width, 0));

  function refresh() { viewState = controller.getSnapshot(); }
  $effect(() => {
    const external = value;
    untrack(() => { controller.receive(external); refresh(); });
  });

  /** Commit the active cell draft; false means it remains intact for recovery. */
  export function flush() {
    if (readonly && controller.hasDraft()) return false;
    const accepted = controller.flush();
    refresh();
    return accepted;
  }
  export function hasDraft() { return controller.hasDraft(); }

  async function focusCell(row: number, column: number, editing = false) {
    await tick();
    if (editing && editor) { editor.focus(); return; }
    const owner = getCellAt(viewState.table, row, column);
    root?.querySelector<HTMLButtonElement>(`[data-cell-position="${owner.row}:${owner.column}"]`)?.focus();
  }

  async function activate(row: number, column: number, extend = false, edit = true) {
    if (readonly) return;
    const accepted = extend ? controller.select(row, column, true)
      : edit ? controller.edit(row, column) : controller.select(row, column);
    refresh();
    if (accepted) await focusCell(row, column, edit && !extend);
  }

  function apply(operation: (table: Table) => Table, notice: string) {
    if (readonly) return false;
    const accepted = controller.apply(operation, notice);
    refresh();
    return accepted;
  }

  function action(name: string) {
    if (readonly) return;
    const row = active.row;
    const column = active.column;
    const operations: Record<string, [(table: Table) => Table, string]> = {
      'row-before': [(table) => insertRow(table, row), '已在上方插入一行。'],
      'row-after': [(table) => insertRow(table, row + active.cell.rowSpan), '已在下方插入一行。'],
      'row-delete': [(table) => deleteRow(table, row), '已删除当前行，可撤销恢复。'],
      'row-up': [(table) => moveRow(table, row, row - 1), '当前行已上移。'],
      'row-down': [(table) => moveRow(table, row, row + 1), '当前行已下移。'],
      'column-before': [(table) => insertColumn(table, column), '已在左侧插入一列。'],
      'column-after': [(table) => insertColumn(table, column + active.cell.colSpan), '已在右侧插入一列。'],
      'column-delete': [(table) => deleteColumn(table, column), '已删除当前列，可撤销恢复。'],
      'column-left': [(table) => moveColumn(table, column, column - 1), '当前列已左移。'],
      'column-right': [(table) => moveColumn(table, column, column + 1), '当前列已右移。'],
      merge: [(table) => mergeCells(table, viewState.selection), '已合并选区；内容按行保留，撤销可恢复原分布。'],
      split: [(table) => splitCell(table, row, column), '已拆分；内容留在左上格，撤销可恢复合并。'],
      'header-row': [(table) => setTableHeaders(table, { headerRows: table.headerRows ? 0 : 1, headerColumns: table.headerColumns }), '首行表头设置已更新。'],
      'header-column': [(table) => setTableHeaders(table, { headerRows: table.headerRows, headerColumns: table.headerColumns ? 0 : 1 }), '首列表头设置已更新。'],
      clear: [(table) => ({ ...table, rows: table.rows.map((entry) => ({ ...entry, cells: entry.cells.map((cell) => cell ? { ...cell, content: '' } : null) })) }), '已清空表格内容，结构仍保留，可撤销恢复。'],
    };
    if (name === 'undo' || name === 'redo') { controller.travel(name); refresh(); }
    else if (name === 'flush') { flush(); void focusCell(row, column); }
    else if (operations[name] && apply(...operations[name])) {
      const destinations: Record<string, [number, number]> = {
        'row-up': [row - 1, column], 'row-down': [row + 1, column],
        'column-left': [row, column - 1], 'column-right': [row, column + 1],
      };
      if (destinations[name]) { controller.relocate(...destinations[name]); refresh(); }
    }
  }

  async function format(kind: string) {
    if (readonly || !viewState.draft || viewState.pending) return;
    const source = viewState.draft.content;
    const start = editor?.selectionStart ?? source.length;
    const end = editor?.selectionEnd ?? start;
    const selected = source.slice(start, end);
    const marker = kind === 'bold' ? '**' : kind === 'italic' ? '*' : '`';
    const text = selected || (kind === 'link' ? '链接文字' : '文字');
    const insertion = kind === 'link' ? `[${text}](https://example.com)` : `${marker}${text}${marker}`;
    controller.updateDraft(source.slice(0, start) + insertion + source.slice(end));
    refresh();
    await tick();
    editor?.focus();
    const contentStart = start + (kind === 'link' ? 1 : marker.length);
    editor?.setSelectionRange(contentStart, contentStart + text.length);
  }

  function isSelected(row: number, column: number) {
    const rect = viewState.selection;
    return row >= rect.top && row <= rect.bottom && column >= rect.left && column <= rect.right;
  }

  function gridKey(event: KeyboardEvent, row: number, column: number) {
    if (readonly || event.isComposing) return;
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault(); void activate(row, column); return;
    }
    const offsets: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const delta = offsets[event.key];
    if (delta) {
      event.preventDefault();
      const origin = event.shiftKey ? viewState.end : { row, column };
      const owner = getCellAt(viewState.table, origin.row, origin.column);
      const nextRow = Math.max(0, Math.min(viewState.table.rows.length - 1, origin.row + (delta[0] > 0 && !event.shiftKey ? owner.cell.rowSpan : delta[0])));
      const nextColumn = Math.max(0, Math.min(viewState.table.columns.length - 1, origin.column + (delta[1] > 0 && !event.shiftKey ? owner.cell.colSpan : delta[1])));
      void activate(nextRow, nextColumn, event.shiftKey, false);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); action(event.shiftKey ? 'redo' : 'undo');
    }
  }

  function editKey(event: KeyboardEvent) {
    if (event.isComposing || readonly || !viewState.draft) return;
    if (event.key === 'Escape') {
      const { row, column } = viewState.draft;
      controller.cancelDraft(); refresh(); event.preventDefault(); void focusCell(row, column);
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault(); action('flush');
    } else if (event.key === 'Tab') {
      const cells = viewState.table.rows.flatMap((entry, row) => entry.cells.flatMap((cell, column) => cell ? [{ row, column, id: cell.id }] : []));
      const index = cells.findIndex((cell) => cell.id === viewState.draft?.cellId);
      const next = cells[index + (event.shiftKey ? -1 : 1)];
      if (next) { event.preventDefault(); void activate(next.row, next.column); }
      else if (!flush()) event.preventDefault();
    }
  }

  function paste(event: ClipboardEvent) {
    if (readonly || !event.clipboardData) return;
    const html = event.clipboardData.getData('text/html');
    const text = event.clipboardData.getData('text/plain');
    try {
      const htmlMatrix = parseHtmlTable(html);
      // A plain multiline paste in a text editor remains text. Tabs explicitly mean a matrix.
      if (!htmlMatrix && (!text || (viewState.draft && !text.includes('\t')))) return;
      const matrix = htmlMatrix ?? parseTsv(text).map(row => row.map(escapeTableLiteral));
      event.preventDefault();
      const notice = htmlMatrix
        ? '已粘贴 HTML 表格，可撤销；保留文字和基础格式，图片仅保留说明，其他样式不保留。'
        : '已粘贴单元格，超出边界的部分已扩容；可一次撤销。';
      apply((table) => pasteCells(table, viewState.selection.top, viewState.selection.left, matrix), notice);
    } catch (error) {
      event.preventDefault(); controller.report(error); refresh();
    }
  }
</script>

<div class="table-editor" bind:this={root} data-table-id={viewState.table.id}>
  {#if !readonly}
    <TableToolbar canUndo={viewState.canUndo || hasDraft()} canRedo={viewState.canRedo && !hasDraft()}
      rowCount={viewState.table.rows.length} columnCount={viewState.table.columns.length}
      row={active.row} column={active.column} headerRows={viewState.table.headerRows} headerColumns={viewState.table.headerColumns}
      width={viewState.table.columns[active.column].width} editing={!!viewState.draft} pending={viewState.pending}
      onAction={action} onWidth={(width) => apply((table) => setColumnWidth(table, active.column, width), '列宽已更新。')}
      onFormat={format} />
  {/if}
  {#if viewState.error}
    <div class="error" role="alert">{viewState.error}</div>
  {/if}
  {#if viewState.pending}
    <div class="conflict">
      <p>外部版本与当前草稿没有自动合并。请明确选择，避免覆盖内容。</p>
      <button type="button" onclick={() => { controller.keepLocal(); refresh(); }} disabled={readonly}>保留当前版本</button>
      <button type="button" onclick={() => { controller.acceptExternal(); refresh(); }}>采用外部版本（放弃草稿）</button>
    </div>
  {/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (the scrollable read-only region must be reachable with a keyboard) -->
  <div class="viewport" class:readonly onpaste={paste} role="region" aria-label="可横向滚动的表格" tabindex={readonly ? 0 : -1}>
    <table style:width="{tableWidth}px" aria-label={readonly ? '只读表格' : '可编辑表格'}>
      <colgroup>{#each viewState.table.columns as column (column.id)}<col style:width="{column.width}px" />{/each}</colgroup>
      <tbody>
        {#each viewState.table.rows as row, rowIndex (row.id)}
          <tr>
            {#each row.cells as cell, columnIndex}
              {#if cell}
                <svelte:element this={(rowIndex < viewState.table.headerRows || columnIndex < viewState.table.headerColumns) ? 'th' : 'td'}
                  rowspan={cell.rowSpan} colspan={cell.colSpan}
                  scope={rowIndex < viewState.table.headerRows ? 'col' : columnIndex < viewState.table.headerColumns ? 'row' : undefined}
                  class:selected={!readonly && isSelected(rowIndex, columnIndex)} class:editing={viewState.draft?.cellId === cell.id}>
                  {#if viewState.draft?.cellId === cell.id}
                    <textarea bind:this={editor} value={viewState.draft.content} {readonly}
                      aria-label="第 {rowIndex + 1} 行，第 {columnIndex + 1} 列，Markdown 源码"
                      oninput={(event) => { controller.updateDraft(event.currentTarget.value); refresh(); }}
                      onkeydown={editKey} spellcheck="false"></textarea>
                  {:else if readonly}
                    <div class="rendered">{@html renderInline(cell.content) || '<span class="empty">空</span>'}</div>
                  {:else}
                    <button type="button" class="cell" data-cell-position="{rowIndex}:{columnIndex}"
                      tabindex={active.cell.id === cell.id ? 0 : -1}
                      aria-label="第 {rowIndex + 1} 行，第 {columnIndex + 1} 列，{cell.content || '空单元格'}，点击编辑，按住 Shift 扩展选区"
                      onclick={(event) => activate(rowIndex, columnIndex, event.shiftKey)}
                      onkeydown={(event) => gridKey(event, rowIndex, columnIndex)}>
                      <span class="rendered" inert>{@html renderInline(cell.content) || '<span class="empty">点击编辑</span>'}</span>
                    </button>
                  {/if}
                </svelte:element>
              {/if}
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <div class="footer">
    <span>{viewState.table.rows.length} 行 × {viewState.table.columns.length} 列{#if !readonly} · 已选择 {selectedCount} 格{/if}</span>
    {#if readonly}<span>只读</span>{:else}<span>Shift + 点击扩选 · Tab 换格 · Ctrl/⌘ + Enter 完成</span>{/if}
  </div>
  {#if !readonly}<p class="hint">单元格使用 Markdown 源码编辑，完成后显示排版。支持 TSV 与未合并的 HTML 表格粘贴。</p>{/if}
  {#if !readonly}<div class="status" role="status" aria-live="polite">{viewState.notice}</div>{/if}
</div>

<style>
  .table-editor { color: var(--table-text, #263449); font-family: inherit; font-size: 14px; line-height: 1.5; min-width: 0; }
  .viewport { overflow-x: auto; border: 1px solid var(--table-border, #dce3eb); border-radius: 0 0 10px 10px; background: var(--table-surface, #fff); }
  .viewport.readonly { border-radius: 10px; }
  table { border-collapse: collapse; table-layout: fixed; min-width: 100%; }
  td, th { border: 1px solid var(--table-border, #dce3eb); padding: 0; text-align: left; vertical-align: top; font-weight: 400; overflow-wrap: anywhere; }
  th { background: var(--table-header, #f1f5f9); font-weight: 600; }
  tr:first-child :is(td, th) { border-top: 0; }
  tr:last-child :is(td, th) { border-bottom: 0; }
  td:first-child, th:first-child { border-left: 0; }
  td:last-child, th:last-child { border-right: 0; }
  .selected { background: var(--table-selected, #e8f0ff); }
  .editing { box-shadow: inset 0 0 0 2px var(--table-accent, #2563eb); }
  .cell { font: inherit; color: inherit; background: none; border: 0; border-radius: 0; text-align: inherit; width: 100%; min-height: 48px; padding: 12px; cursor: text; display: block; }
  .cell:hover { background: var(--table-hover, #edf3f9); }
  .cell:focus-visible { outline: 2px solid var(--table-accent, #2563eb); outline-offset: -2px; }
  textarea { display: block; box-sizing: border-box; width: 100%; min-height: 104px; padding: 12px; border: 0; background: transparent; color: inherit; font: inherit; line-height: 1.5; resize: vertical; outline: none; }
  .rendered { display: block; white-space: pre-wrap; overflow-wrap: anywhere; min-height: 24px; }
  .readonly .rendered { padding: 12px; }
  .rendered :global(.empty) { color: var(--table-muted, #66758b); font-weight: 400; font-size: 12px; }
  .rendered :global(a) { color: var(--table-accent, #2563eb); text-underline-offset: 3px; }
  .cell :global(a) { pointer-events: none; }
  .rendered :global(code) { background: #2634490d; padding: 1px 4px; border-radius: 4px; font-size: .93em; }
  .rendered :global(img) { max-width: 100%; height: auto; }
  .error, .conflict { padding: 10px 12px; border: 1px solid #ecc5c9; background: #fff4f4; color: #8c2730; font-size: 13px; }
  .conflict p { margin: 0 0 8px; }
  .conflict button { padding: 6px 10px; margin: 0 8px 4px 0; border: 1px solid #d6a5aa; border-radius: 6px; background: #fff; color: inherit; cursor: pointer; }
  .conflict button:focus-visible { outline: 2px solid var(--table-accent, #2563eb); outline-offset: 2px; }
  .footer { display: flex; flex-wrap: wrap; gap: 6px 16px; justify-content: space-between; font-size: 12px; color: var(--table-muted, #566579); padding: 9px 2px 0; }
  .hint { font-size: 12px; color: var(--table-muted, #566579); margin: 5px 2px 0; }
  .status { min-height: 20px; margin: 4px 2px 0; font-size: 12px; color: var(--table-accent, #2563eb); }
</style>
