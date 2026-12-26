import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../src/document.js';
import {
  blockSelectionRange, moveDocumentBlocks, removeDocumentBlocks, duplicateDocumentBlocks,
  insertDocumentBlock,
} from '../src/document-operations.js';
import { createTable, setCellContent } from '../src/table/index.js';

function fixture() {
  let doc = createDocument('a');
  for (const text of ['b', 'c', 'd', 'e']) {
    doc = insertDocumentBlock(doc, { id: `block-${text}`, type: 'markdown', text });
  }
  return doc;
}
const texts = doc => doc.blocks.map(block => block.text ?? block.type);
const ids = doc => doc.blocks.map(block => block.id);

test('selection range is inclusive and direction independent', () => {
  const doc = fixture();
  assert.deepEqual(blockSelectionRange(doc, 'block-b', 'block-d'), ['block-b', 'block-c', 'block-d']);
  assert.deepEqual(blockSelectionRange(doc, 'block-d', 'block-b'), ['block-b', 'block-c', 'block-d']);
  assert.deepEqual(blockSelectionRange(doc, 'block-c', 'block-c'), ['block-c']);
  assert.throws(() => blockSelectionRange(doc, 'block-b', 'missing'), /不存在/);
});

test('moving a selection preserves relative order and lands at the drop index', () => {
  const doc = fixture();
  // Drag b+c to after e: target index counts the document without b,c.
  assert.deepEqual(texts(moveDocumentBlocks(doc, ['block-b', 'block-c'], 3)), ['a', 'd', 'e', 'b', 'c']);
  // Drag d+e to the very top.
  assert.deepEqual(texts(moveDocumentBlocks(doc, ['block-d', 'block-e'], 0)), ['d', 'e', 'a', 'b', 'c']);
  // Non-contiguous selection keeps document order, not click order.
  assert.deepEqual(texts(moveDocumentBlocks(doc, ['block-e', 'block-b'], 0)), ['b', 'e', 'a', 'c', 'd']);
  // Dropping back onto itself is a content no-op (history dedupes it).
  assert.deepEqual(moveDocumentBlocks(doc, ['block-b', 'block-c'], 1), doc);
  assert.equal(texts(doc).join(''), 'abcde');
});

test('multi-block move/remove reject invalid selections atomically', () => {
  const doc = fixture();
  assert.throws(() => moveDocumentBlocks(doc, [], 0), /没有选中/);
  assert.throws(() => moveDocumentBlocks(doc, ['block-b', 'block-b'], 0), /重复/);
  assert.throws(() => moveDocumentBlocks(doc, ['missing'], 0), /不存在/);
  assert.throws(() => moveDocumentBlocks(doc, ['block-b'], 5), /位置/);
  assert.throws(() => moveDocumentBlocks(doc, ['block-b'], -1), /位置/);
  assert.throws(() => removeDocumentBlocks(doc, []), /没有选中/);
  assert.deepEqual(texts(doc), ['a', 'b', 'c', 'd', 'e']);
});

test('removing a selection is one document change', () => {
  const doc = fixture();
  assert.deepEqual(texts(removeDocumentBlocks(doc, ['block-b', 'block-d'])), ['a', 'c', 'e']);
  assert.deepEqual(removeDocumentBlocks(doc, ids(doc)).blocks, []);
});

test('duplicating inserts copies after the last selected block with fresh identities', () => {
  let n = 0;
  const doc = fixture();
  const next = duplicateDocumentBlocks(doc, ['block-b', 'block-c'], () => `copy-${++n}`);
  assert.deepEqual(texts(next), ['a', 'b', 'c', 'b', 'c', 'd', 'e']);
  assert.deepEqual(ids(next).slice(3, 5), ['copy-1', 'copy-2']);
  assert.equal(new Set(ids(next)).size, next.blocks.length);
});

test('duplicated tables share no row, column or cell identity with the original', () => {
  const table = setCellContent(createTable(2, 2), 0, 0, '**计划**');
  const doc = insertDocumentBlock(createDocument('intro'), table);
  const next = duplicateDocumentBlocks(doc, [table.id]);
  const [original, copy] = [next.blocks[1], next.blocks[2]];
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.rows[0].cells[0].content, '**计划**');
  const originalIds = new Set([
    ...original.columns.map(c => c.id),
    ...original.rows.flatMap(r => [r.id, ...r.cells.filter(Boolean).map(c => c.id)]),
  ]);
  for (const column of copy.columns) assert.ok(!originalIds.has(column.id));
  for (const row of copy.rows) {
    assert.ok(!originalIds.has(row.id));
    for (const cell of row.cells) if (cell) assert.ok(!originalIds.has(cell.id));
  }
});
