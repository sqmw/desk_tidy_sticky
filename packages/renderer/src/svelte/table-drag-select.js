/**
 * Pointer-driven rectangular cell drag-selection, row/column axis drag,
 * and bottom-right extend-handle drag for TableEditor.
 * Pure coordinate math is exported separately for unit testing.
 */

/** @typedef {{ start: number, size: number }} AxisMetric */
/** @typedef {{ top: number, height: number }} RowMetric */
/** @typedef {{ left: number, width: number }} ColMetric */

/** Map a local coordinate along rows or columns to a clamped 0-based index.
 * Coordinates before 0 clamp to 0; coordinates past total extent clamp to last;
 * coordinates inside gaps snap to the nearest preceding or following band.
 * @param {readonly { start: number, size: number }[]} metrics
 * @param {number} localPos
 * @returns {number}
 */
export function resolveAxisFromCoord(metrics, localPos) {
  if (!metrics.length) return 0;
  if (localPos <= metrics[0].start) return 0;
  for (let i = 0; i < metrics.length; i += 1) {
    const band = metrics[i];
    if (localPos <= band.start + band.size) return i;
    const next = metrics[i + 1];
    if (next && localPos < next.start) {
      return localPos - (band.start + band.size) <= next.start - localPos ? i : i + 1;
    }
  }
  return metrics.length - 1;
}

/** Convert row metrics ({ top, height }) into generic axis bands.
 * @param {readonly RowMetric[]} rows @returns {AxisMetric[]}
 */
export function rowMetricsToAxis(rows) {
  return rows.map((row) => ({ start: row.top, size: row.height }));
}

/** Convert column metrics ({ left, width }) into generic axis bands.
 * @param {readonly ColMetric[]} cols @returns {AxisMetric[]}
 */
export function colMetricsToAxis(cols) {
  return cols.map((col) => ({ start: col.left, size: col.width }));
}

/** Compute horizontal auto-scroll delta when pointer enters the viewport edge band.
 * @param {number} clientX
 * @param {number} vpLeft
 * @param {number} vpRight
 * @param {number} [zone]
 * @param {number} [maxSpeed]
 * @returns {number}
 */
export function computeAutoScrollStep(clientX, vpLeft, vpRight, zone = 28, maxSpeed = 14) {
  if (clientX < vpLeft + zone) {
    const ratio = Math.min(1, Math.max(0, (vpLeft + zone - clientX) / zone));
    return -Math.round(4 + ratio * (maxSpeed - 4));
  }
  if (clientX > vpRight - zone) {
    const ratio = Math.min(1, Math.max(0, (clientX - (vpRight - zone)) / zone));
    return Math.round(4 + ratio * (maxSpeed - 4));
  }
  return 0;
}

/** Suppress a single trailing click event after a promoted drag finishes so
 * releasing back on the start cell cannot re-focus a caret or open a link.
 */
function suppressNextClick() {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  const swallow = (/** @type {MouseEvent} */ event) => {
    event.preventDefault();
    event.stopPropagation();
    if (timer) { clearTimeout(timer); timer = null; }
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  timer = setTimeout(() => {
    window.removeEventListener('click', swallow, { capture: true });
    timer = null;
  }, 0);
}

/** Create a disposable drag controller for one TableEditor instance.
 * @param {{
 *   getGrid: () => HTMLTableElement | undefined,
 *   getViewport: () => HTMLDivElement | undefined,
 *   getRowMetrics: () => RowMetric[],
 *   getColMetrics: () => ColMetric[],
 *   isReadonly: () => boolean,
 *   onDragStateChange: (active: boolean) => void,
 *   onPromote: () => boolean,
 *   onSelectRange: (anchorRow: number, anchorCol: number, endRow: number, endCol: number) => void,
 *   onBareCellClick: (row: number, col: number) => void,
 *   onDragFinish?: () => void,
 * }} deps
 */
export function createTableDragSelect(deps) {
  /** @type {() => void} */
  let cleanupActive = () => {};
  let active = false;
  let lastAxisDragEndedAt = 0;

  /** @param {boolean} next */
  function setActive(next) {
    if (active === next) return;
    active = next;
    deps.onDragStateChange(next);
  }

  /** Clear native DOM selection without throwing in detached frames. */
  function clearNativeSelection() {
    window.getSelection()?.removeAllRanges();
  }

  /** Resolve cell coordinates from a pointer position inside the same grid table.
   * @param {number} clientX @param {number} clientY @param {HTMLTableElement} grid @param {boolean} allowFallback
   * @returns {{ row: number, col: number } | null}
   */
  function hitTestCell(clientX, clientY, grid, allowFallback) {
    const vp = deps.getViewport();
    const vpRect = vp?.getBoundingClientRect();
    const probeX = vpRect
      ? Math.max(vpRect.left + 2, Math.min(vpRect.right - 2, clientX))
      : clientX;
    const el = document.elementFromPoint(probeX, clientY);
    const cellEl = /** @type {HTMLTableCellElement | null} */ (el?.closest?.('td, th') ?? null);
    if (cellEl && cellEl.closest('table') === grid && grid.contains(cellEl)) {
      const row = Number(cellEl.dataset.cellRow);
      const col = Number(cellEl.dataset.cellCol);
      if (Number.isInteger(row) && Number.isInteger(col)) return { row, col };
    }
    if (!allowFallback) return null;
    const gridRect = grid.getBoundingClientRect();
    const rowMetrics = deps.getRowMetrics();
    const colMetrics = deps.getColMetrics();
    if (!rowMetrics.length || !colMetrics.length) return null;
    return {
      row: resolveAxisFromCoord(rowMetricsToAxis(rowMetrics), clientY - gridRect.top),
      col: resolveAxisFromCoord(colMetricsToAxis(colMetrics), clientX - gridRect.left),
    };
  }

  /** Run a horizontal auto-scroll loop while pointer hovers near viewport edges.
   * @param {() => number} getClientX
   * @param {() => void} onTick
   */
  function startAutoScroll(getClientX, onTick) {
    /** @type {number | null} */
    let rafId = null;
    const step = () => {
      rafId = null;
      const vp = deps.getViewport();
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const delta = computeAutoScrollStep(getClientX(), rect.left, rect.right);
      if (delta !== 0) {
        const before = vp.scrollLeft;
        vp.scrollLeft += delta;
        if (vp.scrollLeft !== before) onTick();
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    };
  }

  function cancel() {
    cleanupActive();
    setActive(false);
  }

  /** Begin tracking a potential rectangular drag-select from a cell pointerdown.
   * Does NOT call preventDefault() until the pointer crosses both cell gates.
   * @param {PointerEvent} event
   * @param {number} startRow
   * @param {number} startCol
   * @param {HTMLTableCellElement} startCellEl
   */
  function startCellDrag(event, startRow, startCol, startCellEl) {
    if (deps.isReadonly()) return;
    if (event.button !== 0 || event.pointerType === 'touch') return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.detail > 1) return;
    const target = /** @type {Element | null} */ (event.target);
    if (target?.closest('button, input, summary, select, textarea')) return;
    const grid = deps.getGrid();
    if (!grid) return;

    cancel();
    const pointerId = event.pointerId;
    const startedBare = !target?.closest('[data-cell-position]');
    const startRect = startCellEl.getBoundingClientRect();
    /** @type {'tracking' | 'range'} */
    let mode = 'tracking';
    let lastX = event.clientX;
    let lastY = event.clientY;
    /** @type {() => void} */
    let stopScroll = () => {};

    const updateRange = (/** @type {number} */ cx, /** @type {number} */ cy) => {
      const hit = hitTestCell(cx, cy, grid, true);
      if (hit) deps.onSelectRange(startRow, startCol, hit.row, hit.col);
    };

    const move = (/** @type {PointerEvent} */ e) => {
      if (e.pointerId !== pointerId) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (mode === 'tracking') {
        // Dual crossing gate: pointer must both leave startCellEl's box AND enter a different cell in the same grid.
        const outsideStart =
          e.clientX < startRect.left || e.clientX > startRect.right ||
          e.clientY < startRect.top || e.clientY > startRect.bottom;
        if (!outsideStart) return;
        const hit = hitTestCell(e.clientX, e.clientY, grid, false);
        if (!hit || (hit.row === startRow && hit.col === startCol)) return;
        if (!deps.onPromote()) {
          cleanupActive();
          return;
        }
        mode = 'range';
        e.preventDefault();
        clearNativeSelection();
        setActive(true);
        deps.onSelectRange(startRow, startCol, hit.row, hit.col);
        stopScroll = startAutoScroll(() => lastX, () => updateRange(lastX, lastY));
        return;
      }
      e.preventDefault();
      updateRange(e.clientX, e.clientY);
    };

    const finish = (/** @type {PointerEvent} */ e) => {
      if (e.pointerId !== pointerId) return;
      const wasRange = mode === 'range';
      cleanupActive();
      setActive(false);
      if (wasRange) {
        suppressNextClick();
        deps.onDragFinish?.();
      } else if (startedBare) {
        deps.onBareCellClick(startRow, startCol);
      }
    };

    const abort = (/** @type {Event} */ e) => {
      if (e instanceof PointerEvent && e.pointerId !== pointerId) return;
      if (mode === 'range') {
        deps.onSelectRange(startRow, startCol, startRow, startCol);
        suppressNextClick();
      }
      cleanupActive();
      setActive(false);
    };

    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Escape' && mode === 'range') {
        e.preventDefault();
        e.stopPropagation();
        deps.onSelectRange(startRow, startCol, startRow, startCol);
        suppressNextClick();
        cleanupActive();
        setActive(false);
        deps.onDragFinish?.();
      }
    };

    cleanupActive = () => {
      stopScroll();
      stopScroll = () => {};
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', abort);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', abort);
      cleanupActive = () => {};
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', abort);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', abort);
  }

  /** Begin tracking a row or column capsule-handle drag.
   * Ignores perpendicular drift so dragging slightly off the handle stays locked.
   * @param {PointerEvent} event
   * @param {'row' | 'col'} axis
   * @param {number} startIndex
   * @param {number} rowCount
   * @param {number} colCount
   */
  function startAxisDrag(event, axis, startIndex, rowCount, colCount) {
    if (deps.isReadonly()) return;
    if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const grid = deps.getGrid();
    if (!grid) return;

    lastAxisDragEndedAt = 0;
    cancel();
    const pointerId = event.pointerId;
    const startClient = axis === 'row' ? event.clientY : event.clientX;
    let moved = false;
    let lastX = event.clientX;
    let lastY = event.clientY;
    /** @type {() => void} */
    let stopScroll = () => {};

    const applyAxis = (/** @type {number} */ cx, /** @type {number} */ cy) => {
      const gridRect = grid.getBoundingClientRect();
      if (axis === 'row') {
        const idx = resolveAxisFromCoord(rowMetricsToAxis(deps.getRowMetrics()), cy - gridRect.top);
        const top = Math.min(startIndex, idx);
        const bottom = Math.max(startIndex, idx);
        deps.onSelectRange(top, 0, bottom, colCount - 1);
      } else {
        const idx = resolveAxisFromCoord(colMetricsToAxis(deps.getColMetrics()), cx - gridRect.left);
        const left = Math.min(startIndex, idx);
        const right = Math.max(startIndex, idx);
        deps.onSelectRange(0, left, rowCount - 1, right);
      }
    };

    const move = (/** @type {PointerEvent} */ e) => {
      if (e.pointerId !== pointerId) return;
      lastX = e.clientX;
      lastY = e.clientY;
      const curClient = axis === 'row' ? e.clientY : e.clientX;
      if (!moved) {
        const gridRect = grid.getBoundingClientRect();
        const probe = axis === 'row'
          ? resolveAxisFromCoord(rowMetricsToAxis(deps.getRowMetrics()), e.clientY - gridRect.top)
          : resolveAxisFromCoord(colMetricsToAxis(deps.getColMetrics()), e.clientX - gridRect.left);
        if (Math.abs(curClient - startClient) < 4 && probe === startIndex) return;
        if (!deps.onPromote()) {
          cleanupActive();
          return;
        }
        moved = true;
        clearNativeSelection();
        setActive(true);
        if (axis === 'col') {
          stopScroll = startAutoScroll(() => lastX, () => applyAxis(lastX, lastY));
        }
      }
      e.preventDefault();
      applyAxis(e.clientX, e.clientY);
    };

    const finish = (/** @type {PointerEvent} */ e) => {
      if (e.pointerId !== pointerId) return;
      cleanupActive();
      setActive(false);
      if (moved) {
        lastAxisDragEndedAt = performance.now();
        deps.onDragFinish?.();
      }
    };

    const abort = (/** @type {Event} */ e) => {
      if (e instanceof PointerEvent && e.pointerId !== pointerId) return;
      cleanupActive();
      setActive(false);
      if (moved) {
        lastAxisDragEndedAt = performance.now();
        deps.onDragFinish?.();
      }
    };

    cleanupActive = () => {
      stopScroll();
      stopScroll = () => {};
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', abort);
      window.removeEventListener('blur', abort);
      cleanupActive = () => {};
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', abort);
    window.addEventListener('blur', abort);
  }

  /** Begin extending the current selection from its anchor using the corner handle.
   * Supports touch (the handle itself sets touch-action: none).
   * @param {PointerEvent} event
   * @param {number} anchorRow
   * @param {number} anchorCol
   */
  function startExtendDrag(event, anchorRow, anchorCol) {
    if (deps.isReadonly() || event.button !== 0) return;
    const grid = deps.getGrid();
    if (!grid) return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
    if (!deps.onPromote()) return;

    const pointerId = event.pointerId;
    let lastX = event.clientX;
    let lastY = event.clientY;
    clearNativeSelection();
    setActive(true);

    const update = (/** @type {number} */ cx, /** @type {number} */ cy) => {
      const hit = hitTestCell(cx, cy, grid, true);
      if (hit) deps.onSelectRange(anchorRow, anchorCol, hit.row, hit.col);
    };

    const stopScroll = startAutoScroll(() => lastX, () => update(lastX, lastY));

    const move = (/** @type {PointerEvent} */ e) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      lastX = e.clientX;
      lastY = e.clientY;
      update(e.clientX, e.clientY);
    };

    const finish = (/** @type {Event} */ e) => {
      if (e instanceof PointerEvent && e.pointerId !== pointerId) return;
      cleanupActive();
      setActive(false);
      deps.onDragFinish?.();
    };

    cleanupActive = () => {
      stopScroll();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
      cleanupActive = () => {};
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
  }

  /** Return true once immediately after an axis drag so trailing click handlers stay quiet. */
  function consumeAxisDragClick() {
    if (lastAxisDragEndedAt && performance.now() - lastAxisDragEndedAt < 320) {
      lastAxisDragEndedAt = 0;
      return true;
    }
    return false;
  }

  return {
    startCellDrag,
    startAxisDrag,
    startExtendDrag,
    consumeAxisDragClick,
    cancel,
    destroy: cancel,
  };
}
