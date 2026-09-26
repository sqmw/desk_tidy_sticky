<script lang="ts">
  import { tick, untrack, onDestroy } from 'svelte';
  import { getCellAt, setColumnWidth, insertRow, copyTableSelection, pasteTableSelection, clearCells, TABLE_LIMITS } from '../table/index.js';
  import type { Table, Rect } from '../table/index.js';
  import { TableController } from './table-controller.js';
  import { tableAction, actionNotices } from './table-actions.js';
  import { TABLE_CLIPBOARD_MIME, tableClipboard, readTableClipboard, setCopyEvent, writeTableClipboard, readSystemTableClipboard } from './table-clipboard.js';
  import RichTableCell from './RichTableCell.svelte';
  import TableToolbar from './TableToolbar.svelte';
  import TableContextMenu from './TableContextMenu.svelte';

  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false }: { value: Table; onChange?: (next: Table) => void | boolean; onDraftChange?: (dirty: boolean) => void; readonly?: boolean } = $props();
  const controller = new TableController(untrack(() => value), (next: Table) => onChange(next));
  let view = $state(controller.getSnapshot());
  let root: HTMLDivElement;
  let viewport: HTMLDivElement;
  let grid: HTMLTableElement;
  type CellHandle = { focus: (where?: 'start' | 'end') => void; format: (kind: 'bold' | 'italic' | 'code' | 'link', href?: string) => unknown; insertText: (text: string) => unknown; read: () => string; hasTextSelection: () => boolean; isAtBoundary: (direction: 'start' | 'end') => boolean };
  let cells = $state<Record<string, CellHandle | undefined>>(Object.create(null));
  let gridMode = $state(true);
  let menu = $state<{ x: number; y: number } | null>(null);
  let linkDialog: HTMLDialogElement;
  let linkHref = $state('');
  let linkError = $state('');
  let linkTarget: CellHandle | undefined;
  let resizing = $state<{ column: number; width: number } | null>(null);
  let stopResize = () => {};
  onDestroy(() => { stopResize(); onDraftChange(false); });
  const active = $derived(getCellAt(view.table, view.anchor.row, view.anchor.column));
  const selectedCount = $derived((view.selection.bottom - view.selection.top + 1) * (view.selection.right - view.selection.left + 1));
  const tableWidth = $derived(32 + view.table.columns.reduce((sum, column, index) => sum + (resizing?.column === index ? resizing.width : column.width), 0));
  const canSplit = $derived(active.cell.rowSpan > 1 || active.cell.colSpan > 1);
  const canMerge = $derived(selectedCount > active.cell.rowSpan * active.cell.colSpan);

  function refresh() { view = controller.getSnapshot(); }
  $effect(() => { const external = value; untrack(() => { controller.receive(external); refresh(); }); });
  $effect(() => { onDraftChange(view.composing || (!!view.draft && view.draft.content !== view.draft.original)); });
  export function hasDraft() { return controller.hasDraft(); }
  export function flush() {
    if (readonly && controller.hasDraft()) return false;
    const result = controller.flush(); refresh(); return result;
  }
  export async function focus() {
    if (readonly || !begin(0, 0)) return;
    await tick(); cells[getCellAt(controller.current, 0, 0).cell.id]?.focus('start');
  }
  function currentEditor() { return cells[active.cell.id]; }
  function focusCell(row: number, column: number, where?: 'start' | 'end') {
    void tick().then(() => { const owner = getCellAt(controller.current, row, column); cells[owner.cell.id]?.focus(where); });
  }
  function focusGrid() { gridMode = true; window.getSelection()?.removeAllRanges(); void tick().then(() => grid?.focus({ preventScroll: true })); }
  function begin(row: number, column: number) {
    if (readonly) return false;
    const ok = controller.edit(row, column); gridMode = false; refresh();
    if (!ok) void tick().then(() => currentEditor()?.focus());
    return ok;
  }
  function inputCell(row: number, column: number, markdown: string, cellId: string) {
    if (readonly) return false;
    try {
      if (getCellAt(controller.current, row, column).cell.id !== cellId) throw new Error('输入目标已变化，原草稿保持不变。');
      if (controller.draft?.cellId !== cellId && !controller.edit(row, column)) { refresh(); return false; }
      controller.updateDraft(markdown); refresh(); return true;
    } catch (error) { controller.report(error); refresh(); return false; }
  }
  function selectRect(rect: Rect) {
    if (!flush()) return;
    controller.select(rect.top, rect.left); controller.select(rect.bottom, rect.right, true);
    refresh(); focusGrid();
  }
  function choose(kind: string) {
    const { row, column } = active;
    if (kind === 'select-row') selectRect({ top: row, bottom: row, left: 0, right: view.table.columns.length - 1 });
    else if (kind === 'select-column') selectRect({ top: 0, bottom: view.table.rows.length - 1, left: column, right: column });
    else selectRect({ top: 0, left: 0, bottom: view.table.rows.length - 1, right: view.table.columns.length - 1 });
  }
  function cellPointer(event: PointerEvent, row: number, column: number) {
    if (!readonly && event.shiftKey && event.button === 0) { event.preventDefault(); if (controller.select(row, column, true)) { refresh(); focusGrid(); } }
  }
  function openMenu(event: MouseEvent, row: number, column: number) {
    if (readonly) return;
    event.preventDefault();
    const rect = view.selection;
    if (row < rect.top || row > rect.bottom || column < rect.left || column > rect.right) {
      if (!controller.select(row, column)) { refresh(); return; }
    } else if (!flush()) return;
    refresh(); gridMode = true; menu = { x: event.clientX, y: event.clientY };
  }
  function closeMenu() { menu = null; focusGrid(); }
  function apply(operation: (table: Table) => Table, message = '') {
    if (readonly) return false;
    const ok = controller.apply(operation, message); refresh(); return ok;
  }
  async function copy(cut = false, event?: ClipboardEvent) {
    if (cut && readonly) return;
    try {
      const source = controller.withDraft(controller.history.current);
      const rect = { ...view.selection };
      const data = tableClipboard(copyTableSelection(source, rect));
      const fingerprint = JSON.stringify(source);
      let rich = true;
      if (event) setCopyEvent(event, data); else rich = await writeTableClipboard(data);
      if (cut) {
        if (!rich) throw new Error('仅复制了纯文本，未剪切。请使用 Ctrl/⌘ + X 保留格式。');
        if (fingerprint !== JSON.stringify(controller.withDraft(controller.history.current)) || JSON.stringify(rect) !== JSON.stringify(controller.getSnapshot().selection)) throw new Error('已复制，但内容或选区在等待期间变化，因此没有剪切。');
        apply(table => clearCells(table, rect), '已剪切选区，可撤销恢复。');
      } else { controller.announce(rich ? '已复制选区，包含内容、格式与合并结构。' : '已复制纯文本；当前浏览器不支持格式化剪贴板。'); refresh(); }
    } catch (error) { controller.report(error); refresh(); }
  }
  function copyEvent(event: ClipboardEvent, cut = false) {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.anchorNode && root.contains(selection.anchorNode)) return;
    if ((event.target as HTMLElement)?.closest('input')) return;
    void copy(cut, event);
  }
  function pasteSource(source: Table | null, rect = { ...view.selection }) {
    if (!source) { controller.report('剪贴板中没有可粘贴的文字或表格。'); refresh(); return; }
    if (apply(table => pasteTableSelection(table, rect.top, rect.left, source), '已粘贴选区，完整保留表格结构；可一次撤销。')) {
      controller.select(rect.top, rect.left);
      controller.select(rect.top + source.rows.length - 1, rect.left + source.columns.length - 1, true);
      refresh(); focusGrid();
    }
  }
  async function pasteButton() {
    const id = view.table.id, rect = { ...view.selection };
    const fingerprint = JSON.stringify(controller.withDraft(controller.history.current));
    try {
      const source = await readSystemTableClipboard();
      if (id !== controller.current.id) throw new Error('目标文档已变化，请重新选择粘贴位置。');
      if (fingerprint !== JSON.stringify(controller.withDraft(controller.history.current)) || JSON.stringify(rect) !== JSON.stringify(controller.getSnapshot().selection)) {
        throw new Error('等待剪贴板期间内容或选区已变化，本次没有粘贴，请重新选择后重试。');
      }
      pasteSource(source, rect);
    } catch (error) { controller.report(error instanceof Error ? error.message : '无法读取剪贴板，请使用 Ctrl/⌘ + V。'); refresh(); }
  }
  function paste(event: ClipboardEvent) {
    if (readonly || event.defaultPrevented || !event.clipboardData) return;
    const internal = event.clipboardData.getData(TABLE_CLIPBOARD_MIME);
    const html = event.clipboardData.getData('text/html');
    const text = event.clipboardData.getData('text/plain');
    if (!internal && !/<table[\s>]/i.test(html) && !text.includes('\t') && !gridMode) return;
    event.preventDefault();
    try { pasteSource(readTableClipboard({ internal, html, text })); }
    catch (error) { controller.report(error); refresh(); }
  }
  function action(name: string) {
    menu = null;
    if (name === 'copy') { void copy(); return; }
    if (readonly) return;
    if (name === 'cut') { void copy(true); return; }
    if (name === 'paste') { void pasteButton(); return; }
    if (name.startsWith('select-')) { choose(name); return; }
    if (name === 'undo' || name === 'redo') { controller.travel(name); refresh(); return; }
    const { row, column } = active;
    const ok = apply(table => tableAction(table, name, view.selection, viewport?.clientWidth || tableWidth), actionNotices[name as keyof typeof actionNotices]);
    if (ok) {
      const destination: Record<string, [number, number]> = { 'row-up': [row - 1, column], 'row-down': [row + 1, column], 'column-left': [row, column - 1], 'column-right': [row, column + 1], 'row-duplicate': [row + 1, column], 'column-duplicate': [row, column + 1] };
      if (destination[name]) { controller.relocate(...destination[name]); refresh(); }
      focusGrid();
    }
  }
  function format(kind: string) {
    const target = currentEditor(); if (!target || readonly || view.pending) return;
    if (kind === 'link') {
      linkTarget = target; linkError = '';
      const node = window.getSelection()?.anchorNode;
      const element = node?.nodeType === 1 ? node as Element : node?.parentElement;
      linkHref = element?.closest('a')?.getAttribute('href') || '';
      linkDialog.showModal(); return;
    }
    try { target.format(kind as 'bold' | 'italic' | 'code'); } catch (error) { controller.report(error); refresh(); }
  }
  function applyLink(remove = false) {
    try {
      if (!remove && !/^https?:\/\/[^\s]+$/i.test(linkHref.trim())) throw new Error('请输入以 https:// 或 http:// 开头的网址。');
      linkTarget?.format('link', remove ? '' : linkHref.trim());
      linkDialog.close();
    } catch (error) { linkError = error instanceof Error ? error.message : '链接无效。'; }
  }
  function navigation(event: KeyboardEvent, row: number, column: number, editing: boolean) {
    if (event.defaultPrevented || readonly || event.isComposing || event.keyCode === 229) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); action(event.shiftKey ? 'redo' : 'undo'); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); action('redo'); return; }
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault(); const bounds = root.querySelector(`[data-cell-position="${row}:${column}"]`)?.getBoundingClientRect();
      if (bounds) { gridMode = true; menu = { x: bounds.left + 8, y: bounds.bottom }; } return;
    }
    if (event.key === 'Escape') { event.preventDefault(); if (flush()) focusGrid(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); if (flush()) focusGrid(); return; }
    if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!flush()) { event.preventDefault(); return; }
      const anchors = controller.current.rows.flatMap((r, ri) => r.cells.flatMap((cell, ci) => cell ? [{ row: ri, column: ci, id: cell.id }] : []));
      const id = getCellAt(controller.current, row, column).cell.id;
      const next = anchors[anchors.findIndex(cell => cell.id === id) + (event.shiftKey ? -1 : 1)];
      // At the outer boundary, keep native backward focus navigation (and allow
      // forward navigation if the configured row limit has already been reached).
      if (!next && (event.shiftKey || controller.current.rows.length >= TABLE_LIMITS.maxRows)) return;
      event.preventDefault();
      if (next) focusCell(next.row, next.column, 'start');
      else if (!event.shiftKey && apply(table => insertRow(table, table.rows.length), '已添加一行。')) focusCell(controller.current.rows.length - 1, 0, 'start');
      else focusGrid();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!editing) { focusCell(row, column, 'end'); return; }
      if (!flush()) return;
      const nextRow = row + getCellAt(controller.current, row, column).cell.rowSpan;
      if (nextRow < controller.current.rows.length) focusCell(nextRow, column, 'end');
      else if (apply(table => insertRow(table, table.rows.length), '已添加一行。')) focusCell(nextRow, column, 'end');
      return;
    }
    if (!editing && (event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); action('clear'); return; }
    if (!editing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); choose('select-all'); return; }
    const offsets: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const delta = offsets[event.key];
    if (delta && (!editing || (!event.shiftKey && currentEditor()?.isAtBoundary(delta[0] + delta[1] < 0 ? 'start' : 'end')))) {
      event.preventDefault(); if (!flush()) return;
      const origin = event.shiftKey ? view.end : { row, column };
      const owner = getCellAt(controller.current, origin.row, origin.column);
      const r = Math.max(0, Math.min(controller.current.rows.length - 1, origin.row + (delta[0] > 0 && !event.shiftKey ? owner.cell.rowSpan : delta[0])));
      const c = Math.max(0, Math.min(controller.current.columns.length - 1, origin.column + (delta[1] > 0 && !event.shiftKey ? owner.cell.colSpan : delta[1])));
      if (!event.shiftKey && getCellAt(controller.current, r, c).cell.id === owner.cell.id) return;
      if (event.shiftKey) { controller.select(r, c, true); refresh(); }
      else if (editing) focusCell(r, c, delta[0] + delta[1] < 0 ? 'end' : 'start');
      else { controller.select(r, c); refresh(); }
    }
  }
  function resize(event: PointerEvent, column: number) {
    if (readonly || event.button !== 0 || !flush()) return;
    event.preventDefault(); stopResize();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX, width = controller.current.columns[column].width;
    const fingerprint = JSON.stringify(controller.current);
    resizing = { column, width };
    const move = (e: PointerEvent) => { resizing = { column, width: Math.round(Math.max(TABLE_LIMITS.minColumnWidth, Math.min(TABLE_LIMITS.maxColumnWidth, width + e.clientX - startX))) }; };
    const finish = () => { const next = resizing; stopResize(); if (!next) return; if (fingerprint !== JSON.stringify(controller.current)) { controller.report('拖动期间表格已变化，未覆盖新的列宽，请重新拖动。'); refresh(); return; } apply(table => setColumnWidth(table, column, next.width), '列宽已更新，可撤销。'); };
    const cancel = () => stopResize();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    stopResize = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key); window.removeEventListener('blur', cancel); if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId); resizing = null; stopResize = () => {}; };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', finish); window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', key); window.addEventListener('blur', cancel);
  }
  function selected(row: number, column: number) { return row >= view.selection.top && row <= view.selection.bottom && column >= view.selection.left && column <= view.selection.right; }
  function letters(index: number) { let label = ''; do { label = String.fromCharCode(65 + index % 26) + label; index = Math.floor(index / 26) - 1; } while (index >= 0); return label; }
</script>

<div class="table-editor" bind:this={root} data-table-id={view.table.id} oncopy={(e) => copyEvent(e)} oncut={(e) => copyEvent(e, true)}>
  <TableToolbar canUndo={view.canUndo || hasDraft()} canRedo={view.canRedo && !hasDraft()}
    rowCount={view.table.rows.length} columnCount={view.table.columns.length} row={active.row} column={active.column}
    headerRows={view.table.headerRows} headerColumns={view.table.headerColumns} width={view.table.columns[active.column].width}
    editing={!gridMode} pending={view.pending || view.composing} {readonly} {selectedCount} {canMerge} {canSplit}
    onAction={action} onWidth={(width) => apply(table => setColumnWidth(table, active.column, width), '列宽已更新。')} onFormat={format} />
  {#if view.error}<div class="error" role="alert">{view.error}</div>{/if}
  {#if view.pending}<div class="conflict"><p>外部更新没有覆盖你的草稿，请选择保留的版本。</p><button onclick={() => { controller.keepLocal(); refresh(); }} disabled={readonly}>保留当前版本</button><button onclick={() => { controller.acceptExternal(); refresh(); }}>采用外部版本（放弃草稿）</button></div>{/if}
  <div class="viewport" bind:this={viewport} role="region" aria-label="可横向滚动的表格" onpaste={paste}>
    <table bind:this={grid} role="grid" tabindex="0" aria-readonly={readonly} style:width="{tableWidth}px" aria-label={readonly ? '只读表格' : '可编辑表格'}
      onkeydown={(event) => { if (event.target === grid) navigation(event, active.row, active.column, false); }}>
      <colgroup><col style:width="32px" />{#each view.table.columns as column, index (column.id)}<col style:width="{resizing?.column === index ? resizing.width : column.width}px" />{/each}</colgroup>
      <thead><tr class="axis-row"><th class="corner"><button title="选择整个表格" aria-label="选择整个表格" onclick={() => choose('select-all')} disabled={readonly}>▦</button></th>
        {#each view.table.columns as column, index (column.id)}<th class="column-axis"><button aria-label="选择第 {index + 1} 列" onclick={() => selectRect({ top: 0, bottom: view.table.rows.length - 1, left: index, right: index })} disabled={readonly}>{letters(index)}</button>
          <div class="resize-handle" role="slider" tabindex={readonly ? -1 : 0} aria-disabled={readonly} aria-label="拖动第 {index + 1} 列宽" aria-orientation="horizontal" aria-valuemin={TABLE_LIMITS.minColumnWidth} aria-valuemax={TABLE_LIMITS.maxColumnWidth} aria-valuenow={column.width} aria-valuetext="{column.width} 像素"
            onpointerdown={(event) => resize(event, index)} onkeydown={(event) => { if (readonly) return; const values: Record<string, number> = { ArrowLeft: column.width - 8, ArrowRight: column.width + 8, Home: TABLE_LIMITS.minColumnWidth, End: TABLE_LIMITS.maxColumnWidth }; if (values[event.key] !== undefined) { event.preventDefault(); apply(table => setColumnWidth(table, index, Math.max(TABLE_LIMITS.minColumnWidth, Math.min(TABLE_LIMITS.maxColumnWidth, values[event.key]))), '列宽已更新。'); } }}></div>
        </th>{/each}
      </tr></thead>
      <tbody>{#each view.table.rows as row, r (row.id)}<tr>
        <th class="row-axis" scope="row"><button aria-label="选择第 {r + 1} 行" onclick={() => selectRect({ top: r, bottom: r, left: 0, right: view.table.columns.length - 1 })} disabled={readonly}>{r + 1}</button></th>
        {#each row.cells as cell, c (cell?.id ?? `covered-${c}`)}{#if cell}
          <svelte:element this={r < view.table.headerRows || c < view.table.headerColumns ? 'th' : 'td'}
            rowspan={cell.rowSpan} colspan={cell.colSpan} scope={r < view.table.headerRows ? 'col' : c < view.table.headerColumns ? 'row' : undefined}
            class:selected={!readonly && selected(r, c)} class:editing={!gridMode && view.draft?.cellId === cell.id}>
            <RichTableCell bind:this={cells[cell.id]} content={view.draft?.cellId === cell.id ? view.draft.content : cell.content} {readonly}
              label="第 {r + 1} 行，第 {c + 1} 列" position="{r}:{c}" tabindex={active.cell.id === cell.id ? 0 : -1}
              onFocus={() => begin(r, c)} onInput={(text) => inputCell(r, c, text, cell.id)} onKeydown={(event) => navigation(event, r, c, true)}
              onCompositionChange={(composing) => { controller.setComposition(cell.id, composing); refresh(); }}
              onHistory={action}
              onPointerdown={(event) => cellPointer(event, r, c)} onContextmenu={(event) => openMenu(event, r, c)} />
          </svelte:element>
        {/if}{/each}
      </tr>{/each}</tbody>
    </table>
  </div>
  <div class="footer"><span>{view.table.rows.length} 行 × {view.table.columns.length} 列 · 已选择 {selectedCount} 格</span><span>Shift + 点击选区 · Enter 下一行 · Shift + Enter 换行 · Tab 下一格</span></div>
  <div class="status" role="status" aria-live="polite">{readonly ? '只读' : view.notice}</div>
  {#if menu}{#key `${menu.x}:${menu.y}`}<TableContextMenu x={menu.x} y={menu.y} row={active.row} column={active.column} {selectedCount} {canMerge} {canSplit} onAction={action} onClose={closeMenu} />{/key}{/if}
  <dialog class="link-dialog" bind:this={linkDialog}><form onsubmit={(event) => { event.preventDefault(); applyLink(); }}><h3>设置链接</h3><label>网址<input type="url" bind:value={linkHref} placeholder="https://" aria-label="链接网址" /></label>{#if linkError}<p role="alert">{linkError}</p>{/if}<div><button type="button" onclick={() => linkDialog.close()}>取消</button><button type="button" onclick={() => applyLink(true)}>移除链接</button><button type="submit">应用链接</button></div></form></dialog>
</div>

<style>
  .table-editor{color:var(--table-text,#263449);font:inherit;font-size:14px;line-height:1.5;min-width:0}
  .viewport{overflow:auto;border:1px solid var(--table-border,#dce3eb);border-radius:0 0 9px 9px;background:var(--table-surface,#fff)}
  table:focus-visible{outline:2px solid var(--table-accent,#2563eb);outline-offset:-2px}
  table{border-collapse:collapse;table-layout:fixed}
  td,th{padding:0;border:1px solid var(--table-border,#dce3eb);text-align:left;vertical-align:top;font-weight:400;overflow-wrap:anywhere}
  tbody th:not(.row-axis){background:var(--table-header,#f1f5f9);font-weight:600}
  .selected{background:var(--table-selected,#e8f0ff)}
  .editing{box-shadow:inset 0 0 0 1px var(--table-accent,#2563eb)}
  .axis-row th{height:26px;position:relative;border-top:0;background:var(--table-toolbar,#f8fafc);font-weight:400}
  .axis-row th:first-child,.row-axis{border-left:0}
  .row-axis{background:var(--table-toolbar,#f8fafc);vertical-align:middle;text-align:center;width:32px}
  .column-axis>button:first-child,.corner button,.row-axis button{font:inherit;font-size:10px;color:var(--table-muted,#66758b);background:transparent;display:block;padding:4px 0;border:0;width:100%;border-radius:0;cursor:pointer}
  .row-axis button{height:100%;min-height:24px}
  .column-axis>button:first-child:hover:not(:disabled),.row-axis button:hover:not(:disabled){background:var(--table-selected,#e8f0ff)}
  .axis-row button:focus-visible,.row-axis button:focus-visible{outline:2px solid var(--table-accent,#2563eb);outline-offset:-2px}
  .resize-handle{position:absolute;z-index:2;right:-4px;top:0;bottom:0;width:8px;border:0;padding:0;border-radius:0;background:transparent;cursor:col-resize;touch-action:none}
  .resize-handle:hover:not(:disabled){background:var(--table-accent,#2563eb);opacity:.35}
  .resize-handle[aria-disabled='true']{pointer-events:none;cursor:default}.resize-handle:focus-visible{outline:2px solid var(--table-accent,#2563eb);outline-offset:-2px}
  .footer{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:space-between;font-size:11px;color:var(--table-muted,#566579);padding:10px 2px 0}
  .status{min-height:22px;margin:4px 2px 0;font-size:12px;color:var(--table-accent,#2563eb)}
  .error,.conflict{padding:10px 12px;border:1px solid #ecc5c9;background:#fff4f4;color:#8c2730;font-size:13px}
  .conflict p{margin:0 0 8px}.conflict button{font:inherit;margin-right:8px;padding:5px 8px;cursor:pointer}
  .link-dialog{color:var(--table-text,#263449);background:var(--table-surface,#fff);border:1px solid var(--table-border,#dce3eb);border-radius:10px;padding:22px;min-width:min(350px,90vw);box-shadow:0 16px 50px #17283a33}
  .link-dialog::backdrop{background:#15263755}.link-dialog h3{margin:0 0 16px;font-size:17px}.link-dialog label{display:grid;gap:6px;font-size:12px}.link-dialog input{font:inherit;border:1px solid var(--table-border,#dce3eb);padding:8px;border-radius:5px}.link-dialog form>div{display:flex;justify-content:flex-end;gap:7px;margin-top:18px}.link-dialog button{font:inherit;padding:6px 10px;border:1px solid var(--table-border,#dce3eb);background:transparent;color:inherit;border-radius:5px;cursor:pointer}.link-dialog p{color:#a63137;font-size:12px}
</style>
