import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, createTable, insertDocumentBlock, replaceDocumentBlock, moveDocumentBlock, removeDocumentBlock } from '../src/index.js';

test('structural commands preserve extensions and never alias caller-owned table data', () => {
  const original = createDocument('intro'); original.extension = { nested: ['preserve'] };
  const table = createTable(2, 2); table.extension = { nested: ['table'] };
  const appended = insertDocumentBlock(original, table);
  const moved = moveDocumentBlock(appended, table.id, -1);
  assert.equal(moved.blocks[0].id, table.id); assert.deepEqual(moved.extension, original.extension);
  moved.blocks[0].extension.nested[0] = 'detached'; assert.equal(appended.blocks[1].extension.nested[0], 'table');
  assert.equal(original.blocks.length, 1); assert.equal(table.extension.nested[0], 'table');
  const removed = removeDocumentBlock(appended, table.id); assert.deepEqual(removed, original);
});

test('invalid structural edits fail atomically and unknown blocks round-trip untouched', () => {
  const original = createDocument(); const future = { id: 'future-block', type: 'future', data: { kept: true } };
  const document = insertDocumentBlock(original, future);
  assert.throws(() => insertDocumentBlock(document, future), /重复/);
  assert.throws(() => moveDocumentBlock(document, 'missing', 1), /不存在/);
  assert.throws(() => moveDocumentBlock(document, future.id, 1), /位置/);
  assert.throws(() => replaceDocumentBlock(document, { ...future, id: 'missing' }), /不存在/);
  const updated = replaceDocumentBlock(document, { ...original.blocks[0], text: 'changed' });
  assert.deepEqual(updated.blocks[1], future); assert.equal(document.blocks[0].text, '');
});
