import test from 'node:test';
import assert from 'node:assert/strict';
import { createTable, setCellContent, mergeCells } from '../src/table/index.js';
import {
  TableController,
  selectionRect,
  selectionStats,
  countSelectedCells,
} from '../src/svelte/table-controller.js';
import {
  resolveAxisFromCoord,
  computeAutoScrollStep,
} from '../src/svelte/table-drag-select.js';

function makeTable(rows = 4, cols = 4) {
  let table = createTable(rows, cols);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      table = setCellContent(table, r, c, `R${r}C${c}`);
    }
  }
  return table;
}

test('selectionRect expands across merged cells in all 4 drag directions', () => {
  let table = makeTable(4, 4);
  table = mergeCells(table, { top: 1, left: 1, bottom: 2, right: 2 });

  const forward = selectionRect(table, { row: 0, column: 0 }, { row: 1, column: 1 });
  const reverse = selectionRect(table, { row: 3, column: 3 }, { row: 2, column: 2 });
  const topRightToBottomLeft = selectionRect(table, { row: 0, column: 3 }, { row: 2, column: 1 });
  const bottomLeftToTopRight = selectionRect(table, { row: 3, column: 0 }, { row: 1, column: 2 });

  assert.deepEqual(forward, { top: 0, left: 0, bottom: 2, right: 2 });
  assert.deepEqual(reverse, { top: 1, left: 1, bottom: 3, right: 3 });
  assert.deepEqual(topRightToBottomLeft, { top: 0, left: 1, bottom: 2, right: 3 });
  assert.deepEqual(bottomLeftToTopRight, { top: 1, left: 0, bottom: 3, right: 2 });
});

test('selectionStats and countSelectedCells keep canMerge and canSplit mutually exclusive and accurate', () => {
  let table = makeTable(3, 3);
  table = mergeCells(table, { top: 0, left: 0, bottom: 1, right: 1 });

  // Single 2x2 merged cell must report 1 distinct cell (not 4 slots).
  const singleMergedRect = selectionRect(table, { row: 0, column: 0 }, { row: 0, column: 0 });
  const mergedStats = selectionStats(table, singleMergedRect);
  assert.equal(countSelectedCells(table, singleMergedRect), 1);
  assert.deepEqual(mergedStats, { cellCount: 1, nonEmptyCount: 1, canMerge: false, canSplit: true });

  // Single unmerged cell cannot merge or split.
  const singlePlainRect = selectionRect(table, { row: 2, column: 2 }, { row: 2, column: 2 });
  assert.deepEqual(selectionStats(table, singlePlainRect), { cellCount: 1, nonEmptyCount: 1, canMerge: false, canSplit: false });

  // Reverse selection from unmerged (2,0) to merged (0,0) must allow merge and disallow split.
  const reverseRect = selectionRect(table, { row: 2, column: 0 }, { row: 0, column: 0 });
  const reverseStats = selectionStats(table, reverseRect);
  assert.equal(reverseStats.cellCount, 3); // (0,0) 2x2 + (2,0) + (2,1)
  assert.equal(reverseStats.nonEmptyCount, 3);
  assert.equal(reverseStats.canMerge, true);
  assert.equal(reverseStats.canSplit, false);

  // Selection containing empty cells reports accurate nonEmptyCount.
  let sparse = createTable(2, 2);
  sparse = setCellContent(sparse, 0, 0, 'only one');
  sparse = setCellContent(sparse, 0, 1, '   ');
  assert.deepEqual(selectionStats(sparse, { top: 0, left: 0, bottom: 1, right: 1 }), {
    cellCount: 4,
    nonEmptyCount: 1,
    canMerge: true,
    canSplit: false,
  });
});

test('flush fast no-op preserves existing notice and skips unnecessary notify calls', () => {
  let notifications = 0;
  const controller = new TableController(makeTable(2, 2), () => { notifications += 1; });
  controller.announce('已合并选区并保留全部内容。');
  assert.equal(controller.flush(), true);
  assert.equal(controller.notice, '已合并选区并保留全部内容。');
  assert.equal(notifications, 0);

  // Opening a cell without editing leaves draft clean; flush still skips notify and keeps notice.
  assert.equal(controller.edit(0, 0), true);
  assert.equal(controller.flush(), true);
  assert.equal(controller.draft, null);
  assert.equal(controller.notice, '已合并选区并保留全部内容。');
  assert.equal(notifications, 0);

  // Dirty draft still commits and triggers notify.
  assert.equal(controller.edit(0, 0), true);
  controller.updateDraft('updated');
  assert.equal(controller.flush(), true);
  assert.equal(notifications, 1);
  assert.equal(controller.notice, '单元格修改已提交。');
});

test('setSelectionRange clamps bounds, resolves anchor owner, preserves notice, and deduplicates moves', () => {
  const controller = new TableController(makeTable(3, 3), () => {});
  controller.announce('保留提示');
  assert.equal(controller.setSelectionRange(0, 0, 2, 1), true);
  assert.equal(controller.notice, '保留提示');
  assert.deepEqual(controller.getSnapshot().selection, { top: 0, left: 0, bottom: 2, right: 1 });
  // Repeating the same range returns false (no redundant UI refresh).
  assert.equal(controller.setSelectionRange(0, 0, 2, 1), false);
  // Out-of-bounds coordinates clamp cleanly.
  assert.equal(controller.setSelectionRange(-2, -1, 99, 99), true);
  assert.deepEqual(controller.getSnapshot().selection, { top: 0, left: 0, bottom: 2, right: 2 });
});

test('resolveAxisFromCoord clamps negative, gap, and overflow positions accurately', () => {
  const bands = [
    { start: 0, size: 40 },
    { start: 44, size: 40 },
    { start: 88, size: 60 },
  ];
  assert.equal(resolveAxisFromCoord([], 20), 0);
  assert.equal(resolveAxisFromCoord(bands, -15), 0);
  assert.equal(resolveAxisFromCoord(bands, 0), 0);
  assert.equal(resolveAxisFromCoord(bands, 39), 0);
  assert.equal(resolveAxisFromCoord(bands, 41), 0); // gap closer to band 0
  assert.equal(resolveAxisFromCoord(bands, 43), 1); // gap closer to band 1
  assert.equal(resolveAxisFromCoord(bands, 65), 1);
  assert.equal(resolveAxisFromCoord(bands, 148), 2);
  assert.equal(resolveAxisFromCoord(bands, 999), 2);
});

test('computeAutoScrollStep only fires inside viewport edge bands', () => {
  assert.equal(computeAutoScrollStep(100, 50, 350, 28, 14), 0);
  assert.equal(computeAutoScrollStep(55, 50, 350, 28, 14) < 0, true);
  assert.equal(computeAutoScrollStep(345, 50, 350, 28, 14) > 0, true);
  assert.equal(computeAutoScrollStep(10, 50, 350, 28, 14), -14);
  assert.equal(computeAutoScrollStep(400, 50, 350, 28, 14), 14);
});
