import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocument } from '../src/document.js';
import { insertDocumentBlock, replaceDocumentBlock, removeDocumentBlock } from '../src/document-operations.js';
import { createDocumentHistory } from '../src/document-history.js';
import { createTable, setCellContent } from '../src/table/index.js';

test('one undo stack walks across markdown, table and structural edits in order', () => {
  const doc = createDocument('intro');
  const history = createDocumentHistory(doc);
  const text = replaceDocumentBlock(doc, { ...doc.blocks[0], text: 'edited' });
  history.commit(text, '编辑文字');
  const table = createTable(2, 2);
  const withTable = insertDocumentBlock(text, table);
  history.commit(withTable, '插入表格');
  const filled = replaceDocumentBlock(withTable, setCellContent(table, 0, 0, '**计划**'));
  history.commit(filled, '编辑表格');
  const removed = removeDocumentBlock(filled, doc.blocks[0].id);
  history.commit(removed, '移除区块');

  assert.equal(history.undoLabel, '移除区块');
  assert.deepEqual(history.undo(), filled);
  assert.equal(history.undoLabel, '编辑表格');
  assert.deepEqual(history.undo(), withTable);
  assert.deepEqual(history.undo(), text);
  assert.deepEqual(history.undo(), doc);
  assert.equal(history.canUndo, false);
  assert.equal(history.undoTarget, null);
  assert.equal(history.redoLabel, '编辑文字');
  assert.deepEqual(history.redo(), text);
  assert.deepEqual(history.redo(), withTable);
});

test('identical commits are no-ops and a new commit truncates redo', () => {
  const doc = createDocument('a');
  const history = createDocumentHistory(doc);
  history.commit(replaceDocumentBlock(doc, { ...doc.blocks[0], text: 'b' }), '编辑文字');
  history.commit(history.current, '重复保存');
  assert.equal(history.undoLabel, '编辑文字');
  history.undo();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
  history.commit(replaceDocumentBlock(doc, { ...doc.blocks[0], text: 'c' }), '改走另一条路');
  assert.equal(history.canRedo, false);
  assert.equal(history.current.blocks[0].text, 'c');
});

test('invalid commits fail atomically, keeping undo and redo intact', () => {
  const doc = createDocument('a');
  const history = createDocumentHistory(doc);
  history.commit(replaceDocumentBlock(doc, { ...doc.blocks[0], text: 'b' }), '编辑文字');
  history.undo();
  assert.throws(() => history.commit({ ...doc, version: 99 }), /版本/);
  assert.equal(history.current.blocks[0].text, 'a');
  assert.equal(history.canRedo, true);
  assert.equal(history.redo().blocks[0].text, 'b');
});

test('snapshots are detached and unknown blocks/extensions survive travel', () => {
  const doc = createDocument('a');
  doc.extension = { nested: ['keep'] };
  const future = { id: 'future-block', type: 'future', data: { kept: true } };
  const history = createDocumentHistory(doc);
  const next = insertDocumentBlock(doc, future);
  history.commit(next, '插入未知区块');
  const leaked = history.current;
  leaked.extension.nested[0] = 'mutated';
  leaked.blocks[1].data.kept = false;
  assert.equal(history.current.extension.nested[0], 'keep');
  assert.equal(history.current.blocks[1].data.kept, true);
  assert.deepEqual(history.undo().extension, { nested: ['keep'] });
  assert.deepEqual(history.redo().blocks[1], future);
});

test('limit and byte budget trim oldest transactions but never the current state', () => {
  const doc = createDocument('0');
  const limited = createDocumentHistory(doc, { limit: 2 });
  for (const text of ['1', '2', '3']) {
    limited.commit(replaceDocumentBlock(limited.current, { ...limited.current.blocks[0], text }), `改成${text}`);
  }
  assert.equal(limited.undo().blocks[0].text, '2');
  assert.equal(limited.undo().blocks[0].text, '1');
  assert.equal(limited.canUndo, false);

  const tiny = createDocumentHistory(doc, { maxBytes: 1 });
  tiny.commit(replaceDocumentBlock(doc, { ...doc.blocks[0], text: 'still here' }), '编辑文字');
  assert.equal(tiny.current.blocks[0].text, 'still here');
  assert.equal(tiny.canUndo, false);
  assert.throws(() => createDocumentHistory(doc, { limit: -1 }), /数量/);
  assert.throws(() => createDocumentHistory(doc, { maxBytes: 0 }), /预算/);
});

test('reset starts a fresh stack for an externally loaded document', () => {
  const doc = createDocument('a');
  const history = createDocumentHistory(doc);
  history.commit(replaceDocumentBlock(doc, { ...doc.blocks[0], text: 'b' }), '编辑文字');
  const other = createDocument('other document');
  history.reset(other);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.deepEqual(history.current, other);
});
