import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TABLE_LIMITS, createTable, validateTable, pasteCells, mergeCells, createHistory, toTsv,
  clearCells, duplicateRow, duplicateColumn, copyTableSelection, pasteTableSelection,
} from '../src/table/index.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const rect = (top, left, bottom = top, right = left) => ({ top, left, bottom, right });
const filled = (matrix) => pasteCells(createTable(matrix.length, matrix[0].length), 0, 0, matrix);
const contents = (table) => table.rows.map((row) => row.cells.map((cell) => cell?.content ?? null));
function ids(table) {
  return [table.id, ...table.columns.map((column) => column.id), ...table.rows.flatMap((row) => [row.id, ...row.cells.filter(Boolean).map((cell) => cell.id)])];
}
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function rejectsUnchanged(table, run, pattern = Error) {
  const before = clone(table);
  assert.throws(() => run(table), pattern);
  assert.deepEqual(table, before);
}
function withExtensions(table) {
  table.future = { object: { items: [null, false, 'table'] } };
  for (const [index, column] of table.columns.entries()) column.future = { index, labels: ['column'] };
  for (const [index, row] of table.rows.entries()) {
    row.future = { index, labels: ['row'] };
    for (const cell of row.cells) if (cell) cell.future = { labels: ['cell'], opaqueId: cell.id };
  }
  return table;
}

test('clear only removes selected contents, retaining merges, IDs and JSON extensions', () => {
  const source = freeze(withExtensions(mergeCells(filled([[' a ', 'b', 'untouched'], ['c', 'd', 'other']]), rect(0, 0, 1, 1))));
  const before = clone(source);
  const next = clearCells(source, rect(0, 0, 1, 1));
  const expected = clone(source);
  expected.rows[0].cells[0].content = '';
  assert.deepEqual(next, expected);
  assert.deepEqual(source, before);
  assert.notEqual(next.future, source.future);
  assert.notEqual(next.rows[0].cells[0].future, source.rows[0].cells[0].future);
  validateTable(next);
});

test('selection actions reject partial merged coverage at anchors and covered positions', () => {
  const source = freeze(mergeCells(filled([['a', 'b', 'c'], ['d', 'e', 'f']]), rect(0, 0, 1, 1)));
  for (const selection of [rect(0, 0), rect(1, 1), rect(0, 0, 0, 2), rect(0, 1, 1, 2)]) {
    for (const operation of [clearCells, copyTableSelection]) {
      rejectsUnchanged(source, (table) => operation(table, selection), /一部分/);
    }
  }
});

test('selection boundaries must be finite ordered integer rectangles inside the table', () => {
  const source = freeze(createTable(2, 2));
  for (const selection of [null, {}, rect(-1, 0), rect(0, 0, 2, 1), rect(1, 0, 0, 1), rect(0, 1, 1, 0), rect(0, 0, 0.5, 1)]) {
    for (const operation of [clearCells, copyTableSelection]) rejectsUnchanged(source, (table) => operation(table, selection));
  }
});

test('duplicate row preserves horizontal spans and remaps all newly inserted identities', () => {
  const source = freeze(withExtensions(mergeCells(filled([['a', 'b', 'c'], ['d', 'e', 'f']]), rect(0, 0, 0, 1))));
  const next = duplicateRow(source, 0);
  assert.deepEqual(contents(next), [['a\nb', null, 'c'], ['a\nb', null, 'c'], ['d', 'e', 'f']]);
  assert.deepEqual(next.rows[0], source.rows[0]);
  assert.deepEqual(next.rows[2], source.rows[1]);
  assert.deepEqual(next.rows[1].future, source.rows[0].future);
  assert.notEqual(next.rows[1].future, source.rows[0].future);
  assert.deepEqual(next.rows[1].cells[0].future, source.rows[0].cells[0].future);
  assert.equal(next.rows[1].cells[0].colSpan, 2);
  const originalIds = new Set(ids(source));
  assert.ok(!originalIds.has(next.rows[1].id));
  for (const cell of next.rows[1].cells) if (cell) assert.ok(!originalIds.has(cell.id));
  assert.equal(new Set(ids(next)).size, ids(next).length);
  validateTable(next);
});

test('duplicate column preserves vertical spans, width and opaque extensions', () => {
  const source = withExtensions(mergeCells(filled([['a', 'b'], ['c', 'd'], ['e', 'f']]), rect(0, 1, 1, 1)));
  source.columns[1].width = 319;
  freeze(source);
  const next = duplicateColumn(source, 1);
  assert.deepEqual(contents(next), [['a', 'b\nd', 'b\nd'], ['c', null, null], ['e', 'f', 'f']]);
  assert.deepEqual(next.columns[1], source.columns[1]);
  assert.deepEqual(next.columns[2].future, source.columns[1].future);
  assert.equal(next.columns[2].width, 319);
  assert.equal(next.rows[0].cells[2].rowSpan, 2);
  assert.deepEqual(next.rows[0].cells[2].future, source.rows[0].cells[1].future);
  const originalIds = new Set(ids(source));
  assert.ok(!originalIds.has(next.columns[2].id));
  for (const row of next.rows) if (row.cells[2]) assert.ok(!originalIds.has(row.cells[2].id));
  assert.equal(new Set(ids(next)).size, ids(next).length);
  validateTable(next);
});

test('duplicating an axis that intersects a cross-axis merge refuses both its anchor and continuation', () => {
  const vertical = freeze(mergeCells(createTable(3, 3), rect(0, 0, 1, 0)));
  const horizontal = freeze(mergeCells(createTable(3, 3), rect(0, 0, 0, 1)));
  for (const index of [0, 1]) {
    rejectsUnchanged(vertical, (table) => duplicateRow(table, index), /跨行合并/);
    rejectsUnchanged(horizontal, (table) => duplicateColumn(table, index), /跨列合并/);
  }
  validateTable(duplicateRow(vertical, 2));
  validateTable(duplicateColumn(horizontal, 2));
});

test('unrelated merges safely shift when an earlier row or column is duplicated', () => {
  const vertical = mergeCells(createTable(3, 3), rect(1, 0, 2, 0));
  const rowDuplicated = duplicateRow(vertical, 0);
  assert.deepEqual(rowDuplicated.rows[2].cells[0], vertical.rows[1].cells[0]);
  assert.equal(rowDuplicated.rows[3].cells[0], null);
  const horizontal = mergeCells(createTable(3, 3), rect(0, 1, 0, 2));
  const columnDuplicated = duplicateColumn(horizontal, 0);
  assert.deepEqual(columnDuplicated.rows[0].cells[2], horizontal.rows[0].cells[1]);
  assert.equal(columnDuplicated.rows[0].cells[3], null);
});

test('copy produces a detached standard Table with complete spans, source extensions and relevant headers', () => {
  const source = withExtensions(mergeCells(filled([['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']]), rect(1, 1, 2, 2)));
  source.headerRows = 1;
  source.headerColumns = 1;
  freeze(source);
  const copy = copyTableSelection(source, rect(1, 1, 2, 2));
  assert.deepEqual(contents(copy), [['e\nf\nh\ni', null], [null, null]]);
  assert.deepEqual(copy.future, source.future);
  assert.deepEqual(copy.rows[0].future, source.rows[1].future);
  assert.deepEqual(copy.columns[0].future, source.columns[1].future);
  assert.deepEqual(copy.rows[0].cells[0], source.rows[1].cells[1]);
  assert.notEqual(copy.rows[0].cells[0], source.rows[1].cells[1]);
  assert.ok(!ids(source).includes(copy.id));
  assert.equal(copy.headerRows, 0);
  assert.equal(copy.headerColumns, 0);
  assert.equal(copyTableSelection(source, rect(0, 0, 2, 2)).headerRows, 1);
  assert.equal(copyTableSelection(source, rect(0, 0, 2, 2)).headerColumns, 1);
  assert.equal(toTsv(copy), '"e\nf\nh\ni"\t\n\t');
  validateTable(copy);
});

test('internal paste expands both axes and preserves source spans and new-axis metadata', () => {
  const source = withExtensions(mergeCells(filled([['a', 'b'], ['c', 'd']]), rect(0, 0, 0, 1)));
  source.columns[1].width = 270;
  const target = withExtensions(filled([['keep', 'top'], ['left', 'replace']]));
  const targetBefore = clone(target);
  const sourceBefore = clone(source);
  freeze(source);
  freeze(target);
  const next = pasteTableSelection(target, 1, 1, source);
  assert.deepEqual(contents(next), [['keep', 'top', ''], ['left', 'a\nb', null], ['', 'c', 'd']]);
  assert.equal(next.rows[1].cells[1].colSpan, 2);
  assert.deepEqual(next.rows[1].cells[1].future, source.rows[0].cells[0].future);
  assert.notEqual(next.rows[1].cells[1].future, source.rows[0].cells[0].future);
  assert.deepEqual(next.future, target.future);
  assert.deepEqual(next.rows[1].future, target.rows[1].future);
  assert.deepEqual(next.rows[2].future, source.rows[1].future);
  assert.deepEqual(next.columns[1], target.columns[1]);
  assert.deepEqual(next.columns[2].future, source.columns[1].future);
  assert.equal(next.columns[2].width, 270);
  assert.deepEqual(target, targetBefore);
  assert.deepEqual(source, sourceBefore);
  const existingIds = new Set([...ids(target), ...ids(source)]);
  for (const position of [[1, 1], [2, 1], [2, 2]]) assert.ok(!existingIds.has(next.rows[position[0]].cells[position[1]].id));
  assert.ok(!existingIds.has(next.rows[2].id));
  assert.ok(!existingIds.has(next.columns[2].id));
  assert.equal(new Set(ids(next)).size, ids(next).length);
  validateTable(next);
});

test('pasting a copied selection into the same table remaps IDs without changing other cells', () => {
  const source = freeze(withExtensions(filled([['a', 'b'], ['c', 'd']])));
  const payload = freeze(copyTableSelection(source, rect(0, 0)));
  const next = pasteTableSelection(source, 1, 1, payload);
  assert.deepEqual(contents(next), [['a', 'b'], ['c', 'a']]);
  assert.deepEqual(next.rows[0], source.rows[0]);
  assert.notEqual(next.rows[1].cells[1].id, source.rows[0].cells[0].id);
  assert.deepEqual(next.rows[1].cells[1].future, source.rows[0].cells[0].future);
  validateTable(next);
});

test('complete target merge coverage may be replaced by plain or differently merged source cells', () => {
  const target = freeze(mergeCells(filled([['a', 'b', 'untouched'], ['c', 'd', 'keep']]), rect(0, 0, 1, 1)));
  const plain = filled([['1', '2'], ['3', '4']]);
  const merged = mergeCells(plain, rect(0, 0, 0, 1));
  assert.deepEqual(contents(pasteTableSelection(target, 0, 0, plain)), [['1', '2', 'untouched'], ['3', '4', 'keep']]);
  assert.deepEqual(contents(pasteTableSelection(target, 0, 0, merged)), [['1\n2', null, 'untouched'], ['3', '4', 'keep']]);
});

test('paste rejects partial target merges before any expansion or replacement is visible', () => {
  const target = freeze(mergeCells(createTable(2, 2), rect(0, 0, 1, 1)));
  const payload = freeze(filled([['a', 'b'], ['c', 'd']]));
  for (const position of [[0, 1], [1, 0], [1, 1]]) {
    rejectsUnchanged(target, (table) => pasteTableSelection(table, ...position, payload), /一部分/);
  }
  rejectsUnchanged(target, (table) => pasteTableSelection(table, 0, 0, filled([['x']])), /一部分/);
});

test('dimension limits reject duplicate and paste atomically at row, column and total-position bounds', () => {
  const tall = freeze(createTable(TABLE_LIMITS.maxRows, 1));
  const wide = freeze(createTable(1, TABLE_LIMITS.maxColumns));
  rejectsUnchanged(tall, (table) => duplicateRow(table, 0));
  rejectsUnchanged(wide, (table) => duplicateColumn(table, 0));
  rejectsUnchanged(tall, (table) => pasteTableSelection(table, TABLE_LIMITS.maxRows - 1, 0, createTable(2, 1)));
  rejectsUnchanged(wide, (table) => pasteTableSelection(table, 0, TABLE_LIMITS.maxColumns - 1, createTable(1, 2)));
  const full = freeze(createTable(TABLE_LIMITS.maxCells / TABLE_LIMITS.maxColumns, TABLE_LIMITS.maxColumns));
  rejectsUnchanged(full, (table) => duplicateRow(table, 0));
  rejectsUnchanged(full, (table) => pasteTableSelection(table, table.rows.length - 1, 0, createTable(2, 1)));
});

test('content limits include duplicated contents and the entire resulting paste transaction', () => {
  const chunk = 'x'.repeat(TABLE_LIMITS.maxCellCharacters);
  const full = freeze(filled([Array.from({ length: TABLE_LIMITS.maxTotalCharacters / chunk.length }, () => chunk)]));
  rejectsUnchanged(full, (table) => duplicateRow(table, 0), /总内容/);
  rejectsUnchanged(full, (table) => duplicateColumn(table, 0), /总内容/);
  rejectsUnchanged(full, (table) => pasteTableSelection(table, 0, table.columns.length - 1, filled([[chunk, 'overflow']])), /总内容/);
  const malformed = createTable(1, 1);
  malformed.rows[0].cells[0].content = chunk + 'x';
  rejectsUnchanged(createTable(), (table) => pasteTableSelection(table, 0, 0, malformed), /单元格内容/);
  // Replacing existing text at the total limit must not count removed contents twice.
  const replaced = pasteTableSelection(full, 0, 0, filled([[chunk]]));
  assert.deepEqual(contents(replaced), contents(full));
});

test('all mutations are single undo/redo transactions and rejected actions keep history intact', () => {
  const original = freeze(withExtensions(filled([['a', 'b'], ['c', 'd']])));
  const operations = [
    (table) => clearCells(table, rect(0, 0, 1, 1)),
    (table) => duplicateRow(table, 0),
    (table) => duplicateColumn(table, 1),
    (table) => pasteTableSelection(table, 1, 1, copyTableSelection(table, rect(0, 0, 1, 1))),
  ];
  for (const operation of operations) {
    const history = createHistory(original);
    const changed = operation(history.current);
    history.commit(changed);
    assert.deepEqual(history.undo(), original);
    assert.equal(history.canUndo, false);
    assert.deepEqual(history.redo(), changed);
  }
  const history = createHistory(original);
  const merged = mergeCells(history.current, rect(0, 0, 1, 1));
  history.commit(merged);
  assert.throws(() => history.commit(clearCells(history.current, rect(0, 0))), /一部分/);
  assert.deepEqual(history.current, merged);
  assert.deepEqual(history.undo(), original);
});

test('unsupported JSON extensions and invalid duplicate/paste coordinates are rejected without mutation', () => {
  const valid = freeze(withExtensions(createTable(2, 2)));
  for (const index of [-1, 2, NaN, 0.5]) {
    rejectsUnchanged(valid, (table) => duplicateRow(table, index));
    rejectsUnchanged(valid, (table) => duplicateColumn(table, index));
  }
  for (const position of [[-1, 0], [0, 2], [0.5, 0]]) {
    rejectsUnchanged(valid, (table) => pasteTableSelection(table, ...position, createTable(1, 1)));
  }
  const invalid = createTable(1, 1);
  invalid.future = { nonJson: undefined };
  rejectsUnchanged(valid, (table) => pasteTableSelection(table, 0, 0, invalid), /JSON/);
});
