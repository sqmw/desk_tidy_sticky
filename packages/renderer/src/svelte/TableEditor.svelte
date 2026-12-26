<script lang="ts">
  import { tick, untrack, onDestroy } from 'svelte';
  import { getCellAt, setColumnWidth, insertRow, copyTableSelection, pasteTableSelection, clearCells, TABLE_LIMITS } from '../table/index.js';
  import type { Table, Rect } from '../table/index.js';
  import { TableController, selectionStats } from './table-controller.js';
  import { tableAction, actionNotices } from './table-actions.js';
  import { getInternalTableClipboardData, tableClipboard, readTableClipboard, setCopyEvent, writeTableClipboard, readSystemTableClipboard } from './table-clipboard.js';
  import { createTableDragSelect } from './table-drag-select.js';
  import RichTableCell from './RichTableCell.svelte';
  import TableToolbar from './TableToolbar.svelte';
  import TableContextMenu from './TableContextMenu.svelte';
  import TableSelectionBar from './TableSelectionBar.svelte';
  import { resolveRendererTheme, themeToStyleString, themeToDataAttrs } from '../theme.js';
  import type { RendererTheme, RendererThemeInput } from '../theme.js';
  import { getRendererThemeContext } from './theme-context.js';

  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false, onHistoryTravel = null, onNavigateBoundary = null, historyCanUndo = null, historyCanRedo = null, theme = null, class: className = '', style: customStyle = '' }: {
    value: Table; onChange?: (next: Table) => void | boolean; onDraftChange?: (dirty: boolean) => void; readonly?: boolean;
    onHistoryTravel?: ((direction: 'undo' | 'redo') => boolean) | null;
    onNavigateBoundary?: ((direction: 'up' | 'down') => boolean) | null;
    historyCanUndo?: boolean | null; historyCanRedo?: boolean | null;
    theme?: string | RendererTheme | RendererThemeInput | null;
    class?: string;
    style?: string;
  } = $props();
  let chromeHeight = $state(36);
  const getInheritedTheme = getRendererThemeContext();
  const ownTheme = $derived(theme == null ? null : resolveRendererTheme(theme));
  const activeTheme = $derived(ownTheme ?? getInheritedTheme?.() ?? null);
  const themeStyle = $derived(ownTheme ? themeToStyleString(ownTheme) : undefined);
  const rootStyle = $derived([themeStyle, customStyle, `--renderer-table-chrome-h:${chromeHeight}px`].filter(Boolean).join(';'));
  const themeAttrs = $derived(activeTheme ? themeToDataAttrs(activeTheme) : {});
  // When a document host owns the unified history, table undo/redo delegate
  // to it instead of walking this table's local stack, so one Ctrl+Z moves
  // across text, table and structural edits in order.
  const controller = new TableController(untrack(() => value), (next: Table) => onChange(next));
  let view = $state(controller.getSnapshot());
  let root: HTMLDivElement;
  let chromeEl: HTMLDivElement;
  let stageEl = $state<HTMLDivElement | undefined>(undefined);
  let viewport = $state<HTMLDivElement | undefined>(undefined);
  let grid: HTMLTableElement;
  let chromeBelow = $state(false);
  let focused = $state(false);
  let hoveredCell = $state<{ row: number; col: number } | null>(null);
  let rowMetrics = $state<Array<{ top: number; height: number }>>([]);
  let colMetrics = $state<Array<{ left: number; width: number }>>([]);
  let gridSize = $state({ width: 0, height: 0 });
  let canScrollLeft = $state(false);
  let canScrollRight = $state(false);
  let noticeVisible = $state(false);
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  type CellHandle = { focus: (where?: 'start' | 'end') => void; format: (kind: 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'link' | 'textColor' | 'highlight', href?: string) => unknown; insertText: (text: string) => unknown; read: () => string; hasTextSelection: () => boolean; isAtBoundary: (direction: 'start' | 'end') => boolean };
  let cells = $state<Record<string, CellHandle | undefined>>(Object.create(null));
  let gridMode = $state(true);
  let isDraggingCells = $state(false);
  let toolbarDropdownOpen = $state(false);
  let axisAnchor = $state<{ axis: 'row' | 'col'; index: number } | null>(null);
  let rightClickPreserveUntil = 0;
  let menu = $state<{ x: number; y: number } | null>(null);
  let linkDialog: HTMLDialogElement;
  let linkHref = $state('');
  let linkError = $state('');
  let linkTarget: CellHandle | undefined;
  let resizing = $state<{ column: number; width: number } | null>(null);
  let stopResize = () => {};
  const dragSelect = createTableDragSelect({
    getGrid: () => grid,
    getViewport: () => viewport,
    getRowMetrics: () => rowMetrics,
    getColMetrics: () => colMetrics,
    isReadonly: () => readonly,
    onDragStateChange: (dragging) => { isDraggingCells = dragging; },
    onPromote: () => {
      if (!flush()) return false;
      gridMode = true;
      focused = true;
      menu = null;
      return true;
    },
    onSelectRange: (ar, ac, er, ec) => {
      if (controller.setSelectionRange(ar, ac, er, ec)) refresh();
    },
    onBareCellClick: (r, c) => {
      axisAnchor = null;
      focusCell(r, c, 'end');
    },
    onDragFinish: () => {
      focusGrid();
    },
  });
  onDestroy(() => { dragSelect.destroy(); stopResize(); if (noticeTimer) clearTimeout(noticeTimer); onDraftChange(false); });
  const active = $derived(getCellAt(view.table, view.anchor.row, view.anchor.column));
  const selStats = $derived(selectionStats(view.table, view.selection));
  const selectedCount = $derived(selStats.cellCount);
  const nonEmptyCount = $derived(selStats.nonEmptyCount);
  const tableWidth = $derived(view.table.columns.reduce((sum, column, index) => sum + (resizing?.column === index ? resizing.width : column.width), 0));
  const canMerge = $derived(selStats.canMerge);
  const canSplit = $derived(selStats.canSplit);
  const selectionBox = $derived.by(() => {
    if (readonly || !focused || !rowMetrics.length || !colMetrics.length) return null;
    const rTop = rowMetrics[view.selection.top];
    const rBot = rowMetrics[view.selection.bottom];
    const cLeft = colMetrics[view.selection.left];
    const cRight = colMetrics[view.selection.right];
    if (!rTop || !rBot || !cLeft || !cRight) return null;
    return {
      top: rTop.top,
      left: cLeft.left,
      width: Math.max(0, cRight.left + cRight.width - cLeft.left),
      height: Math.max(0, rBot.top + rBot.height - rTop.top),
    };
  });
  const showOverlay = $derived(!!selectionBox && (gridMode || canMerge));
  const showSelectionPill = $derived(!readonly && focused && gridMode && !isDraggingCells && !menu && !toolbarDropdownOpen && canMerge && !!selectionBox);
  const extendPos = $derived.by(() => {
    if (!selectionBox) return null;
    const maxW = Math.max(12, gridSize.width || tableWidth);
    const maxH = Math.max(12, gridSize.height || selectionBox.top + selectionBox.height);
    return {
      left: Math.max(6, Math.min(maxW - 5, selectionBox.left + selectionBox.width)),
      top: Math.max(6, Math.min(maxH - 5, selectionBox.top + selectionBox.height)),
    };
  });

  function syncChromeLayout() {
    if (!root) return;
    const h = chromeEl?.offsetHeight || 36;
    chromeHeight = h;
    const rect = root.getBoundingClientRect();
    chromeBelow = rect.top < h + 6 && window.innerHeight - rect.bottom >= h + 6;
  }
  function syncScrollCues() {
    if (!viewport) return;
    canScrollLeft = viewport.scrollLeft > 2;
    canScrollRight = viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 2;
  }
  function syncMetrics() {
    const body = grid?.tBodies?.[0];
    if (!body || !grid) return;
    const gridRect = grid.getBoundingClientRect();
    gridSize = { width: gridRect.width, height: gridRect.height };
    rowMetrics = Array.from(body.rows, (row) => {
      const r = row.getBoundingClientRect();
      return { top: r.top - gridRect.top, height: r.height };
    });
    const effWidths = view.table.columns.map((col, idx) => (resizing?.column === idx ? resizing.width : col.width));
    const sum = Math.max(1, effWidths.reduce((acc, w) => acc + w, 0));
    const scale = Math.max(1, gridRect.width / sum);
    const measured: Array<{ left: number; width: number } | null> = effWidths.map(() => null);
    for (const el of body.querySelectorAll<HTMLElement>('[data-cell-position]')) {
      const cellEl = el.parentElement as HTMLTableCellElement | null;
      if (!cellEl || cellEl.colSpan !== 1) continue;
      const colIdx = Number(el.dataset.cellPosition?.split(':')[1]);
      if (Number.isInteger(colIdx) && colIdx >= 0 && colIdx < measured.length && !measured[colIdx]) {
        const cr = cellEl.getBoundingClientRect();
        measured[colIdx] = { left: cr.left - gridRect.left, width: cr.width };
      }
    }
    let cursor = 0;
    colMetrics = effWidths.map((w, idx) => {
      const m = measured[idx];
      if (m) { cursor = m.left + m.width; return m; }
      const width = w * scale;
      const item = { left: cursor, width };
      cursor += width;
      return item;
    });
    syncScrollCues();
  }
  function showNoticeBriefly(message: string) {
    if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
    if (!message) { noticeVisible = false; return; }
    noticeVisible = true;
    noticeTimer = setTimeout(() => { noticeVisible = false; noticeTimer = null; }, 3500);
  }
  $effect(() => { showNoticeBriefly(view.notice); });
  $effect(() => {
    void view.table;
    void resizing;
    void tick().then(() => { syncMetrics(); syncChromeLayout(); });
  });
  $effect(() => {
    if (!grid || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => { syncMetrics(); syncChromeLayout(); });
    observer.observe(grid);
    if (viewport) observer.observe(viewport);
    if (chromeEl) observer.observe(chromeEl);
    return () => observer.disconnect();
  });
  $effect(() => {
    if (!focused) return;
    const update = () => syncChromeLayout();
    window.addEventListener('scroll', update, { passive: true, capture: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  });

  function refresh() { view = controller.getSnapshot(); }
  $effect(() => { const external = value; untrack(() => { controller.receive(external); refresh(); }); });
  $effect(() => { onDraftChange(view.composing || (!!view.draft && view.draft.content !== view.draft.original)); });
  export function hasDraft() { return controller.hasDraft(); }
  export function historyState() {
    return { canUndo: (historyCanUndo ?? view.canUndo) || hasDraft(), canRedo: (historyCanRedo ?? view.canRedo) && !hasDraft() };
  }
  export function undo() {
    if (readonly) return false;
    if (onHistoryTravel) return onHistoryTravel('undo');
    const ok = controller.travel('undo'); refresh(); return ok;
  }
  export function redo() {
    if (readonly) return false;
    if (onHistoryTravel) return onHistoryTravel('redo');
    const ok = controller.travel('redo'); refresh(); return ok;
  }
  export function flush() {
    if (readonly && controller.hasDraft()) return false;
    const result = controller.flush(); refresh(); return result;
  }
  export async function focus(where: 'start' | 'end' = 'start') {
    if (readonly) return;
    const targetRow = where === 'end' ? controller.current.rows.length - 1 : 0;
    const targetCol = where === 'end' ? controller.current.columns.length - 1 : 0;
    if (!begin(targetRow, targetCol)) return;
    await tick(); cells[getCellAt(controller.current, targetRow, targetCol).cell.id]?.focus(where);
  }
  function currentEditor() { return cells[active.cell.id]; }
  function focusCell(row: number, column: number, where?: 'start' | 'end') {
    void tick().then(() => { const owner = getCellAt(controller.current, row, column); cells[owner.cell.id]?.focus(where); });
  }
  function focusGrid() { gridMode = true; window.getSelection()?.removeAllRanges(); void tick().then(() => grid?.focus({ preventScroll: true })); }
  function begin(row: number, column: number) {
    if (readonly) return false;
    if (rightClickPreserveUntil && performance.now() < rightClickPreserveUntil && selected(row, column) && canMerge) {
      return false;
    }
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
    if (kind === 'select-row') { axisAnchor = { axis: 'row', index: row }; selectRect({ top: row, bottom: row, left: 0, right: view.table.columns.length - 1 }); }
    else if (kind === 'select-column') { axisAnchor = { axis: 'col', index: column }; selectRect({ top: 0, bottom: view.table.rows.length - 1, left: column, right: column }); }
    else { axisAnchor = null; selectRect({ top: 0, left: 0, bottom: view.table.rows.length - 1, right: view.table.columns.length - 1 }); }
  }
  function cellPointer(event: PointerEvent, row: number, column: number) {
    if (readonly) return;
    if (event.button === 2 && selected(row, column) && canMerge) {
      rightClickPreserveUntil = performance.now() + 300;
      return;
    }
    axisAnchor = null;
    if (event.shiftKey && event.button === 0) {
      event.preventDefault();
      if (controller.select(row, column, true)) { refresh(); focusGrid(); }
      return;
    }
    dragSelect.startCellDrag(event, row, column, event.currentTarget as HTMLTableCellElement);
  }
  function cellMouseDown(event: MouseEvent, row: number, column: number) {
    if (!readonly && event.button === 2 && selected(row, column) && canMerge) {
      rightClickPreserveUntil = performance.now() + 300;
      event.preventDefault();
    }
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
    const internal = getInternalTableClipboardData(event.clipboardData);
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
    if (name === 'undo' || name === 'redo') {
      if (onHistoryTravel) onHistoryTravel(name); else controller.travel(name);
      refresh(); return;
    }
    const { row, column } = active;
    const rectBefore = { ...view.selection };
    const ok = apply(table => tableAction(table, name, view.selection, viewport?.clientWidth || Math.max(0, (root?.clientWidth || tableWidth) - 2)), actionNotices[name as keyof typeof actionNotices]);
    if (ok) {
      const destination: Record<string, [number, number]> = { 'row-up': [row - 1, column], 'row-down': [row + 1, column], 'column-left': [row, column - 1], 'column-right': [row, column + 1], 'row-duplicate': [row + 1, column], 'column-duplicate': [row, column + 1] };
      if (name === 'merge' || name === 'split') {
        axisAnchor = null;
        controller.relocate(rectBefore.top, rectBefore.left);
        refresh();
      } else if (destination[name]) {
        controller.relocate(...destination[name]);
        refresh();
      }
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
    try { target.format(kind as 'bold' | 'italic' | 'underline' | 'strike' | 'code'); } catch (error) { controller.report(error); refresh(); }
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
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!editing && selectedCount >= 2) {
        axisAnchor = null;
        controller.relocate(view.anchor.row, view.anchor.column);
        refresh();
        return;
      }
      if (flush()) focusGrid();
      return;
    }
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
      let nextRow = origin.row;
      let nextCol = origin.column;
      if (delta[0] > 0) nextRow = owner.row + owner.cell.rowSpan;
      else if (delta[0] < 0) nextRow = owner.row - 1;
      if (delta[1] > 0) nextCol = owner.column + owner.cell.colSpan;
      else if (delta[1] < 0) nextCol = owner.column - 1;
      const rows = controller.current.rows.length;
      const cols = controller.current.columns.length;
      const hitOuterUp = !event.shiftKey && (nextRow < 0 || (delta[1] < 0 && nextCol < 0 && owner.row === 0));
      const hitOuterDown = !event.shiftKey && (nextRow >= rows || (delta[1] > 0 && nextCol >= cols && owner.row + owner.cell.rowSpan >= rows));
      if ((hitOuterUp || hitOuterDown) && onNavigateBoundary?.(hitOuterUp ? 'up' : 'down')) return;
      const r = Math.max(0, Math.min(rows - 1, nextRow));
      const c = Math.max(0, Math.min(cols - 1, nextCol));
      if (!event.shiftKey && getCellAt(controller.current, r, c).cell.id === owner.cell.id) return;
      if (event.shiftKey) { axisAnchor = null; controller.select(r, c, true); refresh(); }
      else if (editing) focusCell(r, c, delta[0] + delta[1] < 0 ? 'end' : 'start');
      else { axisAnchor = null; controller.select(r, c); refresh(); }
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
  function isRowSelected(r: number) { return focused && !readonly && view.selection.left === 0 && view.selection.right === view.table.columns.length - 1 && r >= view.selection.top && r <= view.selection.bottom; }
  function isColSelected(c: number) { return focused && !readonly && view.selection.top === 0 && view.selection.bottom === view.table.rows.length - 1 && c >= view.selection.left && c <= view.selection.right; }
  function rowMetric(r: number) { return rowMetrics[r] ?? { top: r * 41, height: 41 }; }
  function isBoundaryBridged(table: Table, row: number, col: number): boolean {
    if (col >= table.columns.length - 1) return false;
    if (table.rows[row].cells[col + 1] !== null) return false;
    const left = getCellAt(table, row, col);
    return left.column + left.cell.colSpan - 1 >= col + 1;
  }
  function colResizeSegments(index: number): Array<{ top: number; height: number; primary: boolean }> {
    const isLast = index === view.table.columns.length - 1;
    const totalH = gridSize.height || rowMetrics.reduce((sum, m) => Math.max(sum, m.top + m.height), 0);
    if (isLast || !rowMetrics.length) return [{ top: 0, height: totalH, primary: true }];
    const segments: Array<{ top: number; height: number; primary: boolean }> = [];
    let start: number | null = null;
    let end = 0;
    for (let r = 0; r < view.table.rows.length; r += 1) {
      const m = rowMetrics[r];
      if (!m) continue;
      if (!isBoundaryBridged(view.table, r, index)) {
        if (start === null) start = m.top;
        end = m.top + m.height;
      } else if (start !== null) {
        segments.push({ top: start, height: Math.max(0, end - start), primary: segments.length === 0 });
        start = null;
      }
    }
    if (start !== null) segments.push({ top: start, height: Math.max(0, end - start), primary: segments.length === 0 });
    return segments;
  }
  function colMetric(index: number) {
    if (colMetrics[index]) return colMetrics[index];
    let left = 0;
    for (let i = 0; i < index; i++) left += resizing?.column === i ? resizing.width : view.table.columns[i].width;
    return { left, width: resizing?.column === index ? resizing.width : view.table.columns[index].width };
  }
  function rowPillTop(r: number) {
    const m = rowMetric(r);
    const half = r === 0 ? 8 : 9;
    return r === 0 ? Math.max(15, m.top + m.height / 2 - half) : m.top + m.height / 2 - half;
  }
  function handleStageMove(event: PointerEvent) {
    if (readonly) return;
    const cellEl = (event.target as Element | null)?.closest<HTMLElement>('[data-cell-row]');
    if (cellEl?.dataset.cellRow !== undefined && cellEl.dataset.cellCol !== undefined) {
      const r = Number(cellEl.dataset.cellRow);
      const c = Number(cellEl.dataset.cellCol);
      if (Number.isInteger(r) && Number.isInteger(c) && (hoveredCell?.row !== r || hoveredCell?.col !== c)) {
        hoveredCell = { row: r, col: c };
      }
      return;
    }
    const el = (event.target as Element | null)?.closest<HTMLElement>('[data-cell-position]');
    if (!el?.dataset.cellPosition) return;
    const [r, c] = el.dataset.cellPosition.split(':').map(Number);
    if (Number.isInteger(r) && Number.isInteger(c) && (hoveredCell?.row !== r || hoveredCell?.col !== c)) {
      hoveredCell = { row: r, col: c };
    }
  }
  function startAxisHandleDrag(event: PointerEvent, axis: 'row' | 'col', index: number) {
    if (readonly || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    axisAnchor = { axis, index };
    dragSelect.startAxisDrag(event, axis, index, view.table.rows.length, view.table.columns.length);
  }
  function clickRowHandle(event: MouseEvent, r: number) {
    if (readonly || dragSelect.consumeAxisDragClick()) return;
    if (event.shiftKey && focused) {
      const origin = axisAnchor?.axis === 'row' ? axisAnchor.index : active.row;
      if (!axisAnchor || axisAnchor.axis !== 'row') axisAnchor = { axis: 'row', index: origin };
      selectRect({ top: Math.min(origin, r), bottom: Math.max(origin, r), left: 0, right: view.table.columns.length - 1 });
      return;
    }
    const alreadyExact = focused && view.selection.top === r && view.selection.bottom === r && view.selection.left === 0 && view.selection.right === view.table.columns.length - 1;
    if (alreadyExact) {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      gridMode = true; menu = { x: rect.right + 4, y: rect.top };
      return;
    }
    axisAnchor = { axis: 'row', index: r };
    selectRect({ top: r, bottom: r, left: 0, right: view.table.columns.length - 1 });
  }
  function clickColHandle(event: MouseEvent, c: number) {
    if (readonly || dragSelect.consumeAxisDragClick()) return;
    if (event.shiftKey && focused) {
      const origin = axisAnchor?.axis === 'col' ? axisAnchor.index : active.column;
      if (!axisAnchor || axisAnchor.axis !== 'col') axisAnchor = { axis: 'col', index: origin };
      selectRect({ top: 0, bottom: view.table.rows.length - 1, left: Math.min(origin, c), right: Math.max(origin, c) });
      return;
    }
    const alreadyExact = focused && view.selection.left === c && view.selection.right === c && view.selection.top === 0 && view.selection.bottom === view.table.rows.length - 1;
    if (alreadyExact) {
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      gridMode = true; menu = { x: rect.left, y: rect.bottom + 4 };
      return;
    }
    axisAnchor = { axis: 'col', index: c };
    selectRect({ top: 0, bottom: view.table.rows.length - 1, left: c, right: c });
  }
  function openAxisMenu(event: MouseEvent, rect: Rect, axis: 'row' | 'col', index: number) {
    if (readonly) return;
    event.preventDefault();
    axisAnchor = { axis, index };
    selectRect(rect);
    menu = { x: event.clientX, y: event.clientY };
  }
  $effect(() => {
    void activeTheme?.elements.table;
    void activeTheme?.elements.density;
    void tick().then(syncMetrics);
  });
</script>

<div class={['table-editor', className].filter(Boolean).join(' ')} class:readonly class:chrome-below={chromeBelow} {...themeAttrs} style={rootStyle} bind:this={root} data-table-id={view.table.id}
  onfocusin={() => { focused = true; syncChromeLayout(); }}
  onfocusout={(event) => { if (!root?.contains(event.relatedTarget as Node | null)) { focused = false; noticeVisible = false; } }}
  oncopy={(e) => copyEvent(e)} oncut={(e) => copyEvent(e, true)}>
  <div class="table-chrome" bind:this={chromeEl}><TableToolbar canUndo={(historyCanUndo ?? view.canUndo) || hasDraft()} canRedo={(historyCanRedo ?? view.canRedo) && !hasDraft()}
    rowCount={view.table.rows.length} columnCount={view.table.columns.length} row={active.row} column={active.column}
    headerRows={view.table.headerRows} headerColumns={view.table.headerColumns} width={view.table.columns[active.column].width}
    editing={!gridMode} pending={view.pending || view.composing} {readonly} {selectedCount} {canMerge} {canSplit}
    onAction={action} onWidth={(width) => apply(table => setColumnWidth(table, active.column, width), '列宽已更新。')} onFormat={format}
    onMenuOpenChange={(open) => { toolbarDropdownOpen = open; }} /></div>
  {#if view.error}<div class="error" role="alert">{view.error}</div>{/if}
  {#if view.pending}<div class="conflict"><p>外部更新没有覆盖你的草稿，请选择保留的版本。</p><button onclick={() => { controller.keepLocal(); refresh(); }} disabled={readonly}>保留当前版本</button><button onclick={() => { controller.acceptExternal(); refresh(); }}>采用外部版本（放弃草稿）</button></div>{/if}
  <div class="table-stage" bind:this={stageEl} role="group" aria-label="表格画布" class:scroll-left={canScrollLeft} class:scroll-right={canScrollRight} class:is-dragging-cells={isDraggingCells}
    onpointermove={handleStageMove} onpointerleave={() => { hoveredCell = null; }}>
    <button class="corner-btn" class:visible={!readonly && (focused || (hoveredCell?.row === 0 && hoveredCell?.col === 0))}
      title="选择整个表格" aria-label="选择整个表格" tabindex={readonly ? -1 : 0}
      onclick={() => choose('select-all')} disabled={readonly}></button>
    <div class="row-handles">
      {#each view.table.rows as row, r (row.id)}
        <button class="row-handle" class:first-row={r === 0}
          class:visible={!readonly && (hoveredCell?.row === r || (focused && active.row === r) || isRowSelected(r))}
          class:active-axis={isRowSelected(r)}
          style:top="{rowPillTop(r)}px"
          title="点击或拖动选择第 {r + 1} 行（再次点击或右键打开菜单）" aria-label="选择第 {r + 1} 行" tabindex={readonly ? -1 : 0}
          onpointerdown={(event) => startAxisHandleDrag(event, 'row', r)}
          onclick={(event) => clickRowHandle(event, r)}
          oncontextmenu={(event) => openAxisMenu(event, { top: r, bottom: r, left: 0, right: view.table.columns.length - 1 }, 'row', r)}
          disabled={readonly}></button>
      {/each}
    </div>
    <div class="viewport" bind:this={viewport} role="region" aria-label="可横向滚动的表格" onscroll={syncScrollCues} onpaste={paste}>
      <div class="table-canvas">
        <table bind:this={grid} role="grid" tabindex="0" aria-readonly={readonly} style:width="{tableWidth}px" aria-label={readonly ? '只读表格' : '可编辑表格'}
          onkeydown={(event) => { if (event.target === grid) navigation(event, active.row, active.column, false); }}>
          <colgroup>{#each view.table.columns as column, index (column.id)}<col style:width="{resizing?.column === index ? resizing.width : column.width}px" />{/each}</colgroup>
          <tbody>{#each view.table.rows as row, r (row.id)}<tr>
            {#each row.cells as cell, c (cell?.id ?? `covered-${c}`)}{#if cell}
              <svelte:element this={r < view.table.headerRows || c < view.table.headerColumns ? 'th' : 'td'}
                role={r < view.table.headerRows ? 'columnheader' : c < view.table.headerColumns ? 'rowheader' : 'gridcell'}
                rowspan={cell.rowSpan} colspan={cell.colSpan} scope={r < view.table.headerRows ? 'col' : c < view.table.headerColumns ? 'row' : undefined}
                data-cell-row={r} data-cell-col={c}
                class:grid-cell={!readonly && gridMode && !canMerge && selected(r, c)}
                class:range-selected={!readonly && canMerge && selected(r, c)}
                onpointerdown={(event: PointerEvent) => cellPointer(event, r, c)}
                onmousedown={(event: MouseEvent) => cellMouseDown(event, r, c)}
                oncontextmenu={(event: MouseEvent) => openMenu(event, r, c)}>
                <RichTableCell bind:this={cells[cell.id]} content={view.draft?.cellId === cell.id ? view.draft.content : cell.content} {readonly}
                  label="第 {r + 1} 行，第 {c + 1} 列" position="{r}:{c}" tabindex={active.cell.id === cell.id ? 0 : -1}
                  onFocus={() => begin(r, c)} onInput={(text) => inputCell(r, c, text, cell.id)} onKeydown={(event) => navigation(event, r, c, true)}
                  onCompositionChange={(composing) => { controller.setComposition(cell.id, composing); refresh(); }}
                  onHistory={action}
                  onPointerdown={() => {}} onContextmenu={() => {}} />
              </svelte:element>
            {/if}{/each}
          </tr>{/each}</tbody>
        </table>
        {#if showOverlay && selectionBox}
          <div class="selection-overlay" aria-hidden="true"
            style:top="{selectionBox.top}px" style:left="{selectionBox.left}px"
            style:width="{selectionBox.width}px" style:height="{selectionBox.height}px"></div>
        {/if}
        {#if showOverlay && extendPos && !menu}
          <button type="button" class="extend-handle" aria-label="拖动扩展选区" title="拖动扩展或收缩选区" tabindex="-1"
            style:left="{extendPos.left}px" style:top="{extendPos.top}px"
            onpointerdown={(event) => dragSelect.startExtendDrag(event, view.anchor.row, view.anchor.column)}></button>
        {/if}
        <div class="col-resize-layer">
          {#each view.table.columns as column, index (column.id)}
            {@const metric = colMetric(index)}
            {@const isLast = index === view.table.columns.length - 1}
            {#each colResizeSegments(index) as seg, si (`${column.id}-${si}`)}
              {#if seg.primary}
                <div class="resize-handle" class:last={isLast} class:dragging={resizing?.column === index}
                  style:left={isLast ? undefined : `${metric.left + metric.width - 3}px`}
                  style:top="{seg.top}px" style:height="{seg.height}px" style:bottom="auto"
                  role="slider" tabindex={readonly ? -1 : 0} aria-disabled={readonly} aria-label="拖动第 {index + 1} 列宽" aria-orientation="horizontal" aria-valuemin={TABLE_LIMITS.minColumnWidth} aria-valuemax={TABLE_LIMITS.maxColumnWidth} aria-valuenow={column.width} aria-valuetext="{column.width} 像素"
                  onpointerdown={(event) => resize(event, index)}
                  onkeydown={(event) => { if (readonly) return; const values: Record<string, number> = { ArrowLeft: column.width - 8, ArrowRight: column.width + 8, Home: TABLE_LIMITS.minColumnWidth, End: TABLE_LIMITS.maxColumnWidth }; if (values[event.key] !== undefined) { event.preventDefault(); apply(table => setColumnWidth(table, index, Math.max(TABLE_LIMITS.minColumnWidth, Math.min(TABLE_LIMITS.maxColumnWidth, values[event.key]))), '列宽已更新。'); } }}></div>
              {:else}
                <div class="resize-handle" class:last={isLast} class:dragging={resizing?.column === index}
                  aria-hidden="true"
                  style:left={isLast ? undefined : `${metric.left + metric.width - 3}px`}
                  style:top="{seg.top}px" style:height="{seg.height}px" style:bottom="auto"
                  onpointerdown={(event) => resize(event, index)}></div>
              {/if}
            {/each}
          {/each}
        </div>
        <div class="col-handles">
          {#each view.table.columns as column, index (column.id)}
            {@const metric = colMetric(index)}
            <button class="col-handle"
              class:visible={!readonly && (hoveredCell?.col === index || (focused && active.column === index) || isColSelected(index))}
              class:active-axis={isColSelected(index)}
              style:left="{metric.left + metric.width / 2}px"
              title="点击或拖动选择第 {index + 1} 列（再次点击或右键打开菜单）" aria-label="选择第 {index + 1} 列" tabindex={readonly ? -1 : 0}
              onpointerdown={(event) => startAxisHandleDrag(event, 'col', index)}
              onclick={(event) => clickColHandle(event, index)}
              oncontextmenu={(event) => openAxisMenu(event, { top: 0, bottom: view.table.rows.length - 1, left: index, right: index }, 'col', index)}
              disabled={readonly}></button>
          {/each}
        </div>
      </div>
    </div>
    {#if showSelectionPill && selectionBox}
      <TableSelectionBar {selectedCount} {nonEmptyCount} {stageEl} viewportEl={viewport} {selectionBox} {chromeBelow} {chromeHeight}
        onMerge={() => action('merge')} onCopy={() => { void copy(); }} onClear={() => action('clear')}
        onMore={(anchor) => { gridMode = true; menu = anchor; }} />
    {/if}
  </div>
  <div class="status-toast" class:visible={!readonly && noticeVisible && !!view.notice} role="status" aria-live="polite">{view.notice}</div>
  {#if menu}{#key `${menu.x}:${menu.y}`}<TableContextMenu x={menu.x} y={menu.y} row={active.row} column={active.column} {selectedCount} {canMerge} {canSplit} onAction={action} onClose={closeMenu} />{/key}{/if}
  <dialog class="link-dialog" bind:this={linkDialog}><form onsubmit={(event) => { event.preventDefault(); applyLink(); }}><h3>设置链接</h3><label>网址<input type="url" bind:value={linkHref} placeholder="https://" aria-label="链接网址" /></label>{#if linkError}<p role="alert">{linkError}</p>{/if}<div><button type="button" onclick={() => linkDialog.close()}>取消</button><button type="button" onclick={() => applyLink(true)}>移除链接</button><button type="submit">应用链接</button></div></form></dialog>
</div>

<style>
  .table-editor{position:relative;color:var(--table-text,var(--renderer-text,#2c3e35));font:inherit;font-size:14px;line-height:1.5;min-width:0;color-scheme:var(--renderer-color-scheme,light)}
  .table-editor:focus-within{z-index:20}
  .table-chrome{position:absolute;left:0;bottom:calc(100% + 2px);max-width:100%;z-index:25;transition:opacity .12s}
  .table-editor.chrome-below .table-chrome{bottom:auto;top:calc(100% + 4px)}
  .table-editor:not(:focus-within) .table-chrome,
  .table-editor.readonly .table-chrome{opacity:0;pointer-events:none}
  .status-toast{position:absolute;right:0;top:calc(100% + 2px);max-width:100%;z-index:15;padding:1px 7px;border:1px solid var(--table-border,var(--renderer-border,#dce4d8));border-radius:6px;background:color-mix(in srgb,var(--renderer-surface-elevated,var(--table-surface,#fff)) 96%,transparent);font-size:11px;line-height:1.35;color:var(--table-accent,var(--renderer-accent,#2f6b4e));box-shadow:var(--renderer-shadow,0 2px 10px #17283a10);opacity:0;pointer-events:none;transition:opacity .14s}
  .status-toast.visible{opacity:1}
  .table-editor.chrome-below .status-toast{top:calc(100% + var(--renderer-table-chrome-h,26px) + 6px)}
  .table-stage{position:relative;width:100%;min-width:0}
  .table-stage::before,.table-stage::after{content:'';position:absolute;top:1px;bottom:1px;width:14px;pointer-events:none;z-index:5;opacity:0;transition:opacity .15s}
  .table-stage::before{left:1px;border-radius:calc(var(--renderer-radius,8px) - 1px) 0 0 calc(var(--renderer-radius,8px) - 1px);background:linear-gradient(to right,var(--renderer-scroll-fade,rgba(35,52,40,.08)),transparent)}
  .table-stage::after{right:1px;border-radius:0 calc(var(--renderer-radius,8px) - 1px) calc(var(--renderer-radius,8px) - 1px) 0;background:linear-gradient(to left,var(--renderer-scroll-fade,rgba(35,52,40,.08)),transparent)}
  .table-stage.scroll-left::before,.table-stage.scroll-right::after{opacity:1}
  .viewport{width:100%;max-width:100%;box-sizing:border-box;overflow-x:auto;border:1px solid var(--table-border,var(--renderer-border,#dce4d8));border-radius:var(--renderer-radius,8px);background:var(--table-surface,var(--renderer-surface,#fff))}
  .table-canvas{position:relative;width:max-content;min-width:100%}
  table:focus-visible{outline:2px solid var(--table-accent,var(--renderer-accent,#2f6b4e));outline-offset:-2px}
  table{min-width:100%;border-collapse:collapse;border-style:hidden;table-layout:fixed}
  td,th{padding:0;border:1px solid var(--table-border,var(--renderer-border,#dce4d8));text-align:left;vertical-align:top;font-weight:400;overflow-wrap:anywhere}
  tbody th{background:var(--table-header,var(--renderer-table-header,#f2f6ef));color:var(--renderer-heading,var(--table-text,#1d3228));font-weight:600}
  .table-stage.is-dragging-cells{user-select:none;-webkit-user-select:none;cursor:cell}
  .table-stage.is-dragging-cells .col-resize-layer,
  .table-stage.is-dragging-cells .col-handles,
  .table-stage.is-dragging-cells .row-handles,
  .table-stage.is-dragging-cells .corner-btn,
  .table-stage.is-dragging-cells .extend-handle{pointer-events:none}
  .table-editor:focus-within .grid-cell{background:color-mix(in srgb,var(--table-accent,var(--renderer-accent,#2f6b4e)) 7%,transparent)}
  .table-editor:focus-within .range-selected{background:color-mix(in srgb,var(--table-accent,var(--renderer-accent,#2f6b4e)) 14%,transparent)}
  .table-editor[data-renderer-appearance='dark']:focus-within .range-selected{background:color-mix(in srgb,var(--table-accent,var(--renderer-accent,#2f6b4e)) 22%,transparent)}
  .selection-overlay{position:absolute;z-index:3;box-sizing:border-box;border:2px solid var(--table-accent,var(--renderer-accent,#2f6b4e));border-radius:2px;pointer-events:none}
  .table-editor .extend-handle{appearance:none;-webkit-appearance:none;position:absolute;z-index:5;box-sizing:border-box;width:9px;height:9px;padding:0;border:1.5px solid var(--table-surface,var(--renderer-surface,#fff));border-radius:50%;background:var(--table-accent,var(--renderer-accent,#2f6b4e));transform:translate(-50%,-50%);cursor:crosshair;touch-action:none;pointer-events:auto;box-shadow:0 1px 3px rgba(0,0,0,.2)}
  .table-editor .extend-handle:hover,.table-editor .extend-handle:focus-visible{background:var(--table-accent,var(--renderer-accent,#2f6b4e));border-color:var(--table-surface,var(--renderer-surface,#fff));transform:translate(-50%,-50%) scale(1.22);outline:none}
  .table-editor .extend-handle::before{content:'';position:absolute;inset:-6px}
  /* Table rendering style variants (wrapped in :where so focus/selection states always win) */
  :where(.table-editor[data-render-table='booktabs']) .viewport{border-inline:0;border-radius:0;border-top:2px solid color-mix(in srgb,var(--renderer-heading,#1d3228) 65%,var(--table-border,var(--renderer-border,#dce4d8)));border-bottom:2px solid color-mix(in srgb,var(--renderer-heading,#1d3228) 65%,var(--table-border,var(--renderer-border,#dce4d8)))}
  :where(.table-editor[data-render-table='booktabs']) td,
  :where(.table-editor[data-render-table='booktabs']) th{border-inline:0;border-top:0;border-bottom:1px solid color-mix(in srgb,var(--table-border,var(--renderer-border,#dce4d8)) 52%,transparent)}
  :where(.table-editor[data-render-table='booktabs']) tbody th{background:transparent;border-bottom:1.5px solid color-mix(in srgb,var(--renderer-heading,#1d3228) 42%,var(--table-border,var(--renderer-border,#dce4d8)))}
  :where(.table-editor[data-render-table='booktabs']) tbody tr:last-child td,
  :where(.table-editor[data-render-table='booktabs']) tbody tr:last-child th{border-bottom:0}
  :where(.table-editor[data-render-table='striped']) tbody th{border-bottom:1.5px solid color-mix(in srgb,var(--table-border,var(--renderer-border,#dce4d8)) 90%,var(--renderer-heading,#1d3228))}
  :where(.table-editor[data-render-table='striped']) tbody tr:nth-child(even){background:color-mix(in srgb,var(--renderer-surface-subtle,#f5f7f3) 68%,var(--table-surface,var(--renderer-surface,#fff)))}
  :where(.table-editor[data-render-table='minimal']) .viewport{border:0;border-radius:0;background:transparent}
  :where(.table-editor[data-render-table='minimal']) td,
  :where(.table-editor[data-render-table='minimal']) th{border-inline:0;border-top:0;border-bottom:1px solid color-mix(in srgb,var(--table-border,var(--renderer-border,#dce4d8)) 62%,transparent)}
  :where(.table-editor[data-render-table='minimal']) tbody th{background:transparent;border-bottom:1.5px solid color-mix(in srgb,var(--table-accent,var(--renderer-accent,#2f6b4e)) 45%,var(--table-border,var(--renderer-border,#dce4d8)))}
  .col-resize-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4}
  .resize-handle{position:absolute;top:0;bottom:0;width:6px;pointer-events:auto;border:0;padding:0;background:transparent;cursor:col-resize;touch-action:none}
  .resize-handle.last{right:0;left:auto}
  .resize-handle::after{content:'';position:absolute;top:0;bottom:0;left:2px;width:2px;background:var(--table-accent,var(--renderer-accent,#2f6b4e));opacity:0;transition:opacity .12s}
  .resize-handle.last::after{left:auto;right:0}
  .resize-handle:hover:not([aria-disabled='true'])::after,
  .resize-handle:focus-visible::after,
  .resize-handle.dragging::after{opacity:.75}
  .resize-handle[aria-disabled='true']{pointer-events:none;cursor:default}
  .resize-handle:focus-visible{outline:none}
  .col-handles{position:absolute;top:1px;left:0;right:0;height:9px;pointer-events:none;z-index:6}
  .row-handles{position:absolute;top:1px;left:1px;bottom:1px;width:9px;pointer-events:none;z-index:6}
  .table-editor .col-handle,.table-editor .row-handle,.table-editor .corner-btn{position:absolute;box-sizing:border-box;padding:0;border:1px solid var(--table-border,var(--renderer-border,#dce4d8));background:var(--table-toolbar,var(--renderer-surface-subtle,#f5f7f3));cursor:pointer;opacity:0;pointer-events:auto;transition:opacity .12s,background .12s,border-color .12s}
  .col-handle{top:0;width:24px;height:9px;transform:translateX(-50%);border-top:0;border-radius:0 0 5px 5px;touch-action:none}
  .col-handle::before,.row-handle::before{content:'';position:absolute;inset:-4px}
  .col-handle::after{content:'';position:absolute;left:50%;top:3px;width:10px;height:2px;transform:translateX(-50%);border-radius:1px;background:var(--table-muted,var(--renderer-text-muted,#5f7063))}
  .row-handle{left:0;width:9px;height:18px;border-left:0;border-radius:0 5px 5px 0;touch-action:none}
  .row-handle.first-row{height:16px}
  .row-handle::after{content:'';position:absolute;top:50%;left:3px;width:2px;height:8px;transform:translateY(-50%);border-radius:1px;background:var(--table-muted,var(--renderer-text-muted,#5f7063))}
  .corner-btn{top:1px;left:1px;width:12px;height:12px;z-index:7;border-top:0;border-left:0;border-radius:calc(var(--renderer-radius,8px) - 1px) 0 4px 0}
  .corner-btn::after{content:'';position:absolute;inset:3px;border-radius:1px;background:var(--table-muted,var(--renderer-text-muted,#5f7063));opacity:.65}
  .col-handle.visible,.row-handle.visible,.corner-btn.visible,
  .col-handle:hover,.row-handle:hover,.corner-btn:hover,
  .col-handle:focus-visible,.row-handle:focus-visible,.corner-btn:focus-visible{opacity:1}
  .table-editor .col-handle:hover:not(:disabled),.table-editor .row-handle:hover:not(:disabled),.table-editor .corner-btn:hover:not(:disabled),
  .table-editor .col-handle.active-axis,.table-editor .row-handle.active-axis{background:var(--table-selected,var(--renderer-selected,#e6f0e6));border-color:var(--table-accent,var(--renderer-accent,#2f6b4e))}
  .col-handle:hover::after,.row-handle:hover::after,.corner-btn:hover::after,
  .col-handle.active-axis::after,.row-handle.active-axis::after{background:var(--table-accent,var(--renderer-accent,#2f6b4e));opacity:1}
  .col-handle:focus-visible,.row-handle:focus-visible,.corner-btn:focus-visible{outline:2px solid var(--table-accent,var(--renderer-accent,#2f6b4e));outline-offset:1px}
  .table-editor.readonly .col-handle,.table-editor.readonly .row-handle,.table-editor.readonly .corner-btn{opacity:0;pointer-events:none}
  @media (pointer:coarse){
    .table-editor:focus-within:not(.readonly) .col-handle,
    .table-editor:focus-within:not(.readonly) .row-handle{opacity:.45}
  }
  .error,.conflict{margin-bottom:6px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--table-danger,var(--renderer-danger,#b3352b)) 32%,var(--table-border,var(--renderer-border,#dce4d8)));border-radius:var(--renderer-radius,8px);background:color-mix(in srgb,var(--table-danger,var(--renderer-danger,#b3352b)) 10%,var(--table-surface,var(--renderer-surface,#fff)));color:var(--table-danger,var(--renderer-danger,#b3352b));font-size:13px}
  .conflict p{margin:0 0 8px}.table-editor .conflict button{font:inherit;margin-right:8px;padding:5px 8px;border:1px solid var(--table-border,var(--renderer-border,#dce4d8));border-radius:5px;background:var(--renderer-surface-elevated,var(--table-surface,#fff));color:var(--table-text,var(--renderer-text,#2c3e35));cursor:pointer}
  .table-editor .conflict button:hover:not(:disabled){background:var(--table-hover,var(--renderer-hover,#edf3eb));border-color:var(--table-border,var(--renderer-border,#dce4d8))}
  .link-dialog{margin:auto;color:var(--renderer-text,var(--table-text,#2c3e35));background:var(--renderer-surface-elevated,var(--table-surface,#fff));border:1px solid var(--renderer-border,var(--table-border,#dce4d8));border-radius:calc(var(--renderer-radius,8px) + 2px);padding:22px;min-width:min(350px,90vw);box-shadow:var(--renderer-shadow,0 16px 50px #17283a33);color-scheme:var(--renderer-color-scheme,light)}
  .link-dialog::backdrop{background:var(--renderer-backdrop,rgba(21,38,55,.34))}.link-dialog h3{margin:0 0 16px;font-size:17px;color:var(--renderer-heading,inherit)}.link-dialog label{display:grid;gap:6px;font-size:12px;color:var(--table-muted,var(--renderer-text-muted,#5f7063))}.link-dialog input{font:inherit;border:1px solid var(--table-border,var(--renderer-border,#dce4d8));background:var(--table-surface,var(--renderer-surface,#fff));color:var(--table-text,var(--renderer-text,#2c3e35));padding:8px;border-radius:5px}.link-dialog form>div{display:flex;justify-content:flex-end;gap:7px;margin-top:18px}.table-editor .link-dialog button{font:inherit;padding:6px 10px;border:1px solid var(--table-border,var(--renderer-border,#dce4d8));background:transparent;color:var(--table-text,var(--renderer-text,#2c3e35));border-radius:5px;cursor:pointer}.table-editor .link-dialog button:hover:not(:disabled){background:var(--table-hover,var(--renderer-hover,#edf3eb));border-color:var(--table-border,var(--renderer-border,#dce4d8))}.link-dialog p{color:var(--table-danger,var(--renderer-danger,#b3352b));font-size:12px}
</style>
