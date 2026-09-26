import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TABLE_LIMITS,
  createTable,
  validateTable,
  getCellAt,
  setCellContent,
  setColumnWidth,
  setTableHeaders,
  insertRow,
  deleteRow,
  moveRow,
  insertColumn,
  deleteColumn,
  moveColumn,
  mergeCells,
  splitCell,
  pasteCells,
  parseTsv,
  toTsv,
  createHistory,
} from '../src/table/index.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const contents = (table) => table.rows.map((row) => row.cells.map((cell) => cell?.content ?? null));

function freeze(value) {
  Object.freeze(value);
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object' && !Object.isFrozen(child)) freeze(child);
  }
  return value;
}

function filled(matrix) {
  return pasteCells(createTable(matrix.length, matrix[0].length), 0, 0, matrix);
}

function assertRejectedWithoutMutation(table, operation) {
  const before = clone(table);
  assert.throws(() => operation(table), Error);
  assert.deepEqual(table, before, 'a rejected operation must leave its input unchanged');
}

test('new tables have a valid rectangle with unique nonempty IDs', () => {
  const table = createTable(2, 3);
  assert.equal(validateTable(table), table);
  assert.equal(table.type, 'table');
  assert.equal(table.version, 1);
  assert.equal(table.rows.length, 2);
  assert.equal(table.columns.length, 3);
  const ids = [table.id, ...table.columns.map((column) => column.id), ...table.rows.map((row) => row.id)];
  for (const row of table.rows) {
    assert.equal(row.cells.length, 3);
    for (const cell of row.cells) {
      ids.push(cell.id);
      assert.equal(cell.content, '');
      assert.equal(cell.rowSpan, 1);
      assert.equal(cell.colSpan, 1);
    }
  }
  assert.ok(ids.every((id) => typeof id === 'string' && id.length > 0));
  assert.equal(new Set(ids).size, ids.length);
});

test('validation rejects nonrectangular rows, duplicate or invalid IDs, and malformed fields', () => {
  const corruptions = [
    (table) => { table.rows[1].cells.pop(); },
    (table) => { table.rows[1].cells[1].id = table.rows[0].cells[0].id; },
    (table) => { table.rows[1].id = table.rows[0].id; },
    (table) => { table.columns[1].id = table.columns[0].id; },
    (table) => { table.id = ''; },
    (table) => { table.rows[0].cells[0].id = 123; },
    (table) => { table.rows[0].cells[0].content = null; },
    (table) => { table.rows[0].cells[0].rowSpan = 0; },
    (table) => { table.rows[0].cells[0].colSpan = 1.5; },
    (table) => { table.columns[0].width = NaN; },
    (table) => { table.headerRows = 2; },
    (table) => { table.headerColumns = -1; },
    (table) => { table.version = 999; },
  ];
  for (const corrupt of corruptions) {
    const table = createTable(2, 2);
    corrupt(table);
    assert.throws(() => validateTable(table), Error);
  }
});

test('validation rejects orphan covered cells, overlapping spans, and spans beyond the table', () => {
  const orphan = createTable(2, 2);
  orphan.rows[1].cells[1] = null;
  assert.throws(() => validateTable(orphan), Error);

  const overlapping = createTable(2, 2);
  overlapping.rows[0].cells[0].colSpan = 2;
  assert.throws(() => validateTable(overlapping), Error, 'an anchor cannot cover another anchor');

  const crossed = createTable(2, 2);
  crossed.rows[0].cells[1].rowSpan = 2;
  crossed.rows[1].cells[0].colSpan = 2;
  crossed.rows[1].cells[1] = null;
  assert.throws(() => validateTable(crossed), Error, 'a null position cannot belong to two anchors');

  const outside = createTable(2, 2);
  outside.rows[1].cells[1].rowSpan = 2;
  assert.throws(() => validateTable(outside), Error);
});

test('shape and content limits reject input before changing the original table', () => {
  assert.throws(() => createTable(TABLE_LIMITS.maxRows + 1, 1), Error);
  assert.throws(() => createTable(1, TABLE_LIMITS.maxColumns + 1), Error);
  assert.throws(() => createTable(-1, 2), Error);
  assert.throws(() => createTable(1.5, 2), Error);
  if (TABLE_LIMITS.maxRows * TABLE_LIMITS.maxColumns > TABLE_LIMITS.maxCells) {
    assert.throws(() => createTable(TABLE_LIMITS.maxRows, TABLE_LIMITS.maxColumns), Error);
  }
  const table = createTable(2, 2);
  assertRejectedWithoutMutation(table, (value) => setCellContent(value, 0, 0, 'x'.repeat(TABLE_LIMITS.maxCellCharacters + 1)));
  assertRejectedWithoutMutation(table, (value) => setColumnWidth(value, 0, TABLE_LIMITS.minColumnWidth - 1));
  assertRejectedWithoutMutation(table, (value) => setColumnWidth(value, 0, TABLE_LIMITS.maxColumnWidth + 1));
  assertRejectedWithoutMutation(table, (value) => pasteCells(value, TABLE_LIMITS.maxRows, 0, [['overflow']]));
  assertRejectedWithoutMutation(table, (value) => pasteCells(value, 0, TABLE_LIMITS.maxColumns, [['overflow']]));
});

test('all editing operations preserve their input, including a deeply frozen table', () => {
  const original = freeze(filled([['a', 'b'], ['c', 'd']]));
  const before = clone(original);
  const operations = [
    (table) => setCellContent(table, 0, 0, 'changed'),
    (table) => setColumnWidth(table, 0, TABLE_LIMITS.minColumnWidth),
    (table) => setTableHeaders(table, { headerRows: 1, headerColumns: 1 }),
    (table) => insertRow(table, 1),
    (table) => deleteRow(table, 1),
    (table) => moveRow(table, 0, 1),
    (table) => insertColumn(table, 1),
    (table) => deleteColumn(table, 1),
    (table) => moveColumn(table, 0, 1),
    (table) => mergeCells(table, { top: 0, left: 0, bottom: 1, right: 1 }),
    (table) => pasteCells(table, 1, 1, [['new', 'column'], ['new', 'row']]),
  ];
  for (const operation of operations) {
    const next = operation(original);
    assert.notEqual(next, original);
    validateTable(next);
    assert.deepEqual(original, before);
  }
  const merged = freeze(mergeCells(original, { top: 0, left: 0, bottom: 1, right: 1 }));
  const mergedBefore = clone(merged);
  validateTable(splitCell(merged, 0, 0));
  assert.deepEqual(merged, mergedBefore);
});

test('aggregate content limits and merge amplification reject atomically', () => {
  const chunk = 'x'.repeat(TABLE_LIMITS.maxCellCharacters);
  const cellsNeeded = Math.floor(TABLE_LIMITS.maxTotalCharacters / chunk.length) + 1;
  const columnCount = Math.min(cellsNeeded, TABLE_LIMITS.maxColumns);
  const rowCount = Math.ceil(cellsNeeded / columnCount);
  const matrix = Array.from({ length: rowCount }, (_, row) =>
    Array.from({ length: columnCount }, (_, column) => row * columnCount + column < cellsNeeded ? chunk : ''));
  const table = createTable(rowCount, columnCount);
  assertRejectedWithoutMutation(table, (value) => pasteCells(value, 0, 0, matrix));

  const tooMuchContent = clone(table);
  for (let row = 0; row < rowCount; row += 1) {
    for (let column = 0; column < columnCount; column += 1) {
      tooMuchContent.rows[row].cells[column].content = matrix[row][column];
    }
  }
  assert.throws(() => validateTable(tooMuchContent), Error);

  const mergeSource = filled([[chunk, 'y']]);
  assertRejectedWithoutMutation(mergeSource, (value) => mergeCells(value, { top: 0, left: 0, bottom: 0, right: 1 }));
});

test('editing an anchor or covered coordinate keeps table, row, column, and anchor identities', () => {
  const original = createTable(2, 2);
  const changed = setCellContent(original, 1, 1, 'text');
  assert.deepEqual(changed, {
    ...clone(original),
    rows: original.rows.map((row, index) => index !== 1 ? clone(row) : {
      ...clone(row),
      cells: row.cells.map((cell, column) => column !== 1 ? clone(cell) : { ...clone(cell), content: 'text' }),
    }),
  });
  const merged = mergeCells(changed, { top: 0, left: 0, bottom: 1, right: 1 });
  const lookup = getCellAt(merged, 1, 1);
  assert.equal(lookup.row, 0);
  assert.equal(lookup.column, 0);
  assert.equal(lookup.cell.id, original.rows[0].cells[0].id);
  const edited = setCellContent(merged, 1, 1, 'anchor');
  assert.equal(edited.rows[0].cells[0].content, 'anchor');
  assert.equal(edited.rows[1].cells[1], null);
  assert.equal(edited.rows[0].cells[0].id, lookup.cell.id);
});

test('row and column moves preserve content and IDs in the new order', () => {
  const table = filled([['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']]);
  const rowsMoved = moveRow(table, 0, 2);
  assert.deepEqual(rowsMoved.rows.map((row) => row.id), [table.rows[1].id, table.rows[2].id, table.rows[0].id]);
  assert.deepEqual(contents(rowsMoved), [['d', 'e', 'f'], ['g', 'h', 'i'], ['a', 'b', 'c']]);
  const columnsMoved = moveColumn(table, 2, 0);
  assert.deepEqual(columnsMoved.columns.map((column) => column.id), [table.columns[2].id, table.columns[0].id, table.columns[1].id]);
  assert.deepEqual(contents(columnsMoved), [['c', 'a', 'b'], ['f', 'd', 'e'], ['i', 'g', 'h']]);
  assert.equal(columnsMoved.rows[0].cells[0].id, table.rows[0].cells[2].id);
});

test('inserting and deleting the inserted axes returns the exact original table', () => {
  const original = filled([['a', 'b'], ['c', 'd']]);
  const rowInserted = insertRow(original, 1);
  assert.deepEqual(contents(rowInserted), [['a', 'b'], ['', ''], ['c', 'd']]);
  assert.equal(rowInserted.rows[2].id, original.rows[1].id);
  const columnInserted = insertColumn(rowInserted, 1);
  assert.deepEqual(contents(columnInserted), [['a', '', 'b'], ['', '', ''], ['c', '', 'd']]);
  assert.equal(columnInserted.columns[2].id, original.columns[1].id);
  assert.equal(columnInserted.rows[2].cells[2].id, original.rows[1].cells[1].id);
  const restored = deleteRow(deleteColumn(columnInserted, 1), 1);
  assert.deepEqual(restored, original);
});

test('merge retains every nonempty content in row order without trimming', () => {
  const table = filled([[' first ', '', ' '], ['x\ny', '**last**', '']]);
  const before = clone(table);
  const merged = mergeCells(table, { top: 0, left: 0, bottom: 1, right: 2 });
  assert.equal(merged.rows[0].cells[0].content, ' first \n \nx\ny\n**last**');
  assert.equal(merged.rows[0].cells[0].rowSpan, 2);
  assert.equal(merged.rows[0].cells[0].colSpan, 3);
  assert.equal(merged.rows[0].cells[0].id, table.rows[0].cells[0].id);
  assert.deepEqual(contents(merged), [[' first \n \nx\ny\n**last**', null, null], [null, null, null]]);
  validateTable(merged);
  assert.deepEqual(table, before);
});

test('splitting retains the merged anchor content and restores empty cells, while undo restores distribution', () => {
  const original = filled([['a', 'b'], ['c', 'd']]);
  const history = createHistory(original);
  const merged = mergeCells(original, { top: 0, left: 0, bottom: 1, right: 1 });
  history.commit(merged);
  const split = splitCell(merged, 1, 1);
  assert.deepEqual(contents(split), [['a\nb\nc\nd', ''], ['', '']]);
  assert.equal(split.rows[0].cells[0].id, original.rows[0].cells[0].id);
  for (const row of split.rows) {
    for (const cell of row.cells) {
      assert.equal(cell.rowSpan, 1);
      assert.equal(cell.colSpan, 1);
    }
  }
  validateTable(split);
  history.commit(split);
  assert.deepEqual(history.undo(), merged);
  assert.deepEqual(history.undo(), original);
});

test('partially selecting a merged region is rejected without damaging its content', () => {
  const merged = mergeCells(filled([['a', 'b', 'c'], ['d', 'e', 'f']]), { top: 0, left: 0, bottom: 1, right: 1 });
  assertRejectedWithoutMutation(merged, (table) => mergeCells(table, { top: 0, left: 1, bottom: 1, right: 2 }));
  assertRejectedWithoutMutation(merged, (table) => mergeCells(table, { top: -1, left: 0, bottom: 1, right: 1 }));
});

test('axis edits outside merged regions preserve them, while crossing their interior rejects atomically', () => {
  const original = filled([['a', 'b', 'c'], ['d', 'e', 'f'], ['g', 'h', 'i']]);
  const merged = mergeCells(original, { top: 0, left: 0, bottom: 1, right: 1 });
  for (const operation of [
    (table) => insertRow(table, 1),
    (table) => insertColumn(table, 1),
    (table) => deleteRow(table, 0),
    (table) => deleteColumn(table, 1),
  ]) assertRejectedWithoutMutation(merged, operation);

  const shifted = insertColumn(insertRow(merged, 0), 0);
  const anchor = getCellAt(shifted, 2, 2);
  assert.equal(anchor.row, 1);
  assert.equal(anchor.column, 1);
  assert.equal(anchor.cell.id, merged.rows[0].cells[0].id);
  assert.equal(anchor.cell.content, 'a\nb\nd\ne');
  assert.deepEqual(deleteColumn(deleteRow(shifted, 0), 0), merged);
});

test('paste grows both axes and preserves original content, IDs, and blank matrix entries', () => {
  const table = filled([['keep', 'replace'], ['keep too', 'replace too']]);
  const before = clone(table);
  const matrix = [['  leading ', '', 'trailing  '], ['', '', ''], ['\t', 'x', ' ']];
  const pasted = pasteCells(table, 1, 1, matrix);
  assert.equal(pasted.rows.length, 4);
  assert.equal(pasted.columns.length, 4);
  assert.deepEqual(contents(pasted), [
    ['keep', 'replace', '', ''],
    ['keep too', '  leading ', '', 'trailing  '],
    ['', '', '', ''],
    ['', '\t', 'x', ' '],
  ]);
  assert.equal(pasted.id, table.id);
  assert.equal(pasted.rows[1].id, table.rows[1].id);
  assert.equal(pasted.columns[1].id, table.columns[1].id);
  assert.equal(pasted.rows[1].cells[1].id, table.rows[1].cells[1].id);
  validateTable(pasted);
  assert.deepEqual(table, before);
});

test('paste collision is atomic even when an earlier cell would be writable or growth would be needed', () => {
  const original = filled([['safe', 'a', 'b'], ['safe2', 'c', 'd']]);
  const merged = mergeCells(original, { top: 0, left: 1, bottom: 1, right: 2 });
  assertRejectedWithoutMutation(merged, (table) => pasteCells(table, 0, 0, [['would change', 'collision', '', 'would grow']]));
  assertRejectedWithoutMutation(merged, (table) => pasteCells(table, 1, 2, [['covered']]));
  assertRejectedWithoutMutation(merged, (table) => pasteCells(table, 0, 1, [['anchor collision']]));
});

test('malformed paste and invalid coordinates fail atomically', () => {
  const table = createTable(2, 2);
  for (const matrix of [[['a'], ['b', 'c']], [[42]], [[null]], 'text']) {
    assertRejectedWithoutMutation(table, (value) => pasteCells(value, 0, 0, matrix));
  }
  for (const operation of [
    (value) => setCellContent(value, -1, 0, 'bad'),
    (value) => setCellContent(value, 0, 2, 'bad'),
    (value) => insertRow(value, 99),
    (value) => deleteRow(value, -1),
    (value) => moveRow(value, 0, 2),
    (value) => insertColumn(value, 99),
    (value) => deleteColumn(value, -1),
    (value) => moveColumn(value, 0, 2),
    (value) => pasteCells(value, 0.5, 0, [['bad']]),
  ]) assertRejectedWithoutMutation(table, operation);
});

test('TSV parsing preserves empty rows, trailing fields, and leading/trailing text whitespace', () => {
  assert.deepEqual(parseTsv(' a \t\tb \r\n\r\n  \t'), [
    [' a ', '', 'b '],
    ['', '', ''],
    ['  ', '', ''],
  ]);
  assert.deepEqual(parseTsv('a\t\n'), [['a', ''], ['', '']]);
  assert.deepEqual(parseTsv(''), [['']]);
});

test('quoted TSV fields preserve tabs, multiline content, and escaped quotes through export/import', () => {
  const matrix = [['one\ttwo', 'a"b'], ['line1\nline2', '']];
  assert.deepEqual(parseTsv('"one\ttwo"\t"a""b"\n"line1\nline2"\t'), matrix);
  assert.deepEqual(parseTsv(toTsv(filled(matrix))), matrix);
});

test('ambiguous quoted TSV rejects without treating malformed input as accepted content', () => {
  for (const text of ['"unclosed', '"closed"suffix', '"closed" "extra"']) {
    assert.throws(() => parseTsv(text), Error);
  }
  assert.deepEqual(parseTsv('a"b\t""\t""""'), [['a"b', '', '"']]);
  const matrix = [['\r\n', '"starts with quote', 'ends with quote"']];
  assert.deepEqual(parseTsv(toTsv(filled(matrix))), matrix);
});

test('TSV export emits covered positions as empty fields without dropping empty rows', () => {
  const merged = mergeCells(filled([['a', 'b', 'c'], ['d', 'e', 'f'], ['', '', '']]), { top: 0, left: 0, bottom: 1, right: 1 });
  assert.deepEqual(parseTsv(toTsv(merged)), [['a\nb\nd\ne', '', 'c'], ['', '', 'f'], ['', '', '']]);
});

test('history detaches initial input, committed input, getter snapshots, and returned snapshots', () => {
  const initial = filled([['initial']]);
  const history = createHistory(initial);
  initial.rows[0].cells[0].content = 'external mutation';
  assert.equal(history.current.rows[0].cells[0].content, 'initial');

  const read = history.current;
  read.rows[0].cells[0].content = 'read mutation';
  assert.equal(history.current.rows[0].cells[0].content, 'initial');

  const next = setCellContent(history.current, 0, 0, 'committed');
  const committed = history.commit(next);
  next.rows[0].cells[0].content = 'input mutation';
  committed.rows[0].cells[0].content = 'return mutation';
  assert.equal(history.current.rows[0].cells[0].content, 'committed');

  const undone = history.undo();
  undone.rows[0].cells[0].content = 'undo mutation';
  assert.equal(history.current.rows[0].cells[0].content, 'initial');
  const redone = history.redo();
  redone.rows[0].cells[0].content = 'redo mutation';
  assert.equal(history.current.rows[0].cells[0].content, 'committed');

  const replacement = filled([['reset']]);
  const reset = history.reset(replacement);
  replacement.rows[0].cells[0].content = 'reset input mutation';
  reset.rows[0].cells[0].content = 'reset result mutation';
  assert.equal(history.current.rows[0].cells[0].content, 'reset');
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
});

test('history limit counts undo operations and retains the current snapshot', () => {
  const history = createHistory(filled([['0']]), { limit: 2 });
  for (const text of ['1', '2', '3']) history.commit(setCellContent(history.current, 0, 0, text));
  assert.equal(history.undo().rows[0].cells[0].content, '2');
  assert.equal(history.canUndo, true);
  assert.equal(history.undo().rows[0].cells[0].content, '1');
  assert.equal(history.canUndo, false);
  assert.equal(history.undo().rows[0].cells[0].content, '1');
  assert.equal(history.redo().rows[0].cells[0].content, '2');
  assert.equal(history.redo().rows[0].cells[0].content, '3');
  assert.equal(history.canRedo, false);
});

test('history byte budget drops undo snapshots but never drops the current table', () => {
  const table = filled([['initial']]);
  const history = createHistory(table, { limit: 100, maxBytes: 1 });
  const next = setCellContent(table, 0, 0, 'a current snapshot larger than the budget');
  assert.deepEqual(history.commit(next), next);
  assert.deepEqual(history.current, next);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
});

test('history byte budget trims the oldest snapshot while retaining the newest undo transaction', () => {
  const table = filled([['0']]);
  const twoSnapshots = JSON.stringify(table).length * 2 * 2;
  const history = createHistory(table, { limit: 100, maxBytes: twoSnapshots });
  history.commit(setCellContent(table, 0, 0, '1'));
  history.commit(setCellContent(table, 0, 0, '2'));
  assert.equal(history.undo().rows[0].cells[0].content, '1');
  assert.equal(history.canUndo, false);
  assert.equal(history.redo().rows[0].cells[0].content, '2');
});

test('history branching clears redo and rejected commits preserve the existing branch', () => {
  const original = filled([['0']]);
  const history = createHistory(original);
  const first = setCellContent(original, 0, 0, '1');
  history.commit(first);
  history.commit(setCellContent(first, 0, 0, '2'));
  history.undo();
  const invalid = clone(first);
  invalid.rows[0].cells[0] = null;
  assert.throws(() => history.commit(invalid), Error);
  assert.deepEqual(history.current, first);
  assert.equal(history.canRedo, true);
  const branch = setCellContent(first, 0, 0, 'branch');
  assert.deepEqual(history.commit(branch), branch);
  assert.equal(history.canRedo, false);
  assert.deepEqual(history.undo(), first);
});

test('an invalid history reset preserves both current state and redo', () => {
  const original = filled([['0']]);
  const history = createHistory(original);
  const next = setCellContent(original, 0, 0, '1');
  history.commit(next);
  history.undo();
  const invalid = clone(original);
  invalid.rows[0].cells = [];
  assert.throws(() => history.reset(invalid), Error);
  assert.deepEqual(history.current, original);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  assert.deepEqual(history.redo(), next);
});

test('serialized tables retain all stable IDs, spans, formatting, headers, and widths', () => {
  let table = filled([['**strong**', 'spaced  '], ['line1\nline2', '中文 🧪']]);
  table = setColumnWidth(table, 0, TABLE_LIMITS.minColumnWidth);
  table = setTableHeaders(table, { headerRows: 1, headerColumns: 1 });
  table = mergeCells(table, { top: 0, left: 0, bottom: 1, right: 0 });
  const restored = JSON.parse(JSON.stringify(table));
  assert.deepEqual(restored, table);
  validateTable(restored);
  assert.equal(getCellAt(restored, 1, 0).cell.id, table.rows[0].cells[0].id);
  const edited = setCellContent(restored, 0, 1, 'after reopening');
  assert.equal(edited.id, table.id);
  assert.equal(edited.rows[0].cells[1].id, table.rows[0].cells[1].id);
  assert.equal(edited.columns[0].id, table.columns[0].id);
  assert.equal(edited.rows[1].id, table.rows[1].id);
});
