import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, createTable } from '../src/index.js';
import { insertWritingBlock } from '../src/svelte/document-insertion.js';

test('slash insertion reuses empty text identity and preserves metadata without mutating the source', () => {
  const doc = createDocument(); doc.blocks[0].extension = { keep: ['future'] };
  const id = doc.blocks[0].id;
  assert.equal(insertWritingBlock(doc, 'markdown', 0, id).document, doc);
  const result = insertWritingBlock(doc, 'table', 0, id);
  assert.equal(result.document.blocks.length, 1); assert.equal(result.focusId, id);
  assert.equal(result.document.blocks[0].type, 'table'); assert.deepEqual(result.document.blocks[0].extension, { keep: ['future'] });
  result.document.blocks[0].extension.keep.push('detached'); assert.deepEqual(doc.blocks[0].extension.keep, ['future']);
  assert.equal(doc.blocks[0].type, 'markdown');
});

test('positional insertion preserves both neighbors and never replaces nonempty content', () => {
  const doc = createDocument('left'); doc.blocks.push(createTable(1, 1));
  const result = insertWritingBlock(doc, 'markdown', 1, doc.blocks[0].id);
  assert.equal(result.document.blocks[0].text, 'left'); assert.equal(result.document.blocks[1].id, result.focusId);
  assert.deepEqual(result.document.blocks[2], doc.blocks[1]); assert.equal(doc.blocks.length, 2);
  assert.throws(() => insertWritingBlock(doc, 'table', 99), /位置/);
});
