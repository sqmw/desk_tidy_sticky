import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCUMENT_FORMAT, createDocument, createTable, getCellAt, setCellContent, mergeCells, parseDocument, serializeDocument, renderDocument, createDocumentSession, renderTableInline, escapeTableLiteral } from '../src/index.js';
import { TableController } from '../src/svelte/table-controller.js';

test('versioned documents preserve Markdown and unknown block/extension data exactly', () => {
  const doc = createDocument('  before\n\n**bold**\n');
  doc.blocks.push({ id: 'future', type: 'future-block', payload: { nested: ['keep', 3] } });
  doc.future = { preserved: true };
  let table = createTable(2, 2);
  table.extension = { nested: [1, 2] };
  table.rows[0].extension = { nested: ['row'] };
  table = setCellContent(table, 0, 0, '<script>alert(1)</script>');
  doc.blocks.push(table);
  assert.equal(doc.format, DOCUMENT_FORMAT);
  assert.equal(DOCUMENT_FORMAT, 'folio-document');
  assert.deepEqual(parseDocument(serializeDocument(doc)), doc);
  // Read-only backward compatibility for historical documents persisted before the Folio rename
  const legacyDoc = { ...doc, format: 'desk-tidy-renderer' };
  assert.deepEqual(parseDocument(JSON.stringify(legacyDoc)), legacyDoc);
  assert.deepEqual(table.extension, { nested: [1, 2] });
  assert.deepEqual(table.rows[0].extension, { nested: ['row'] });
  assert.ok(renderDocument(doc).includes('&lt;script&gt;'));
  assert.ok(!renderDocument(doc).includes('<script>'));
  assert.ok(renderDocument(doc).includes('future-block'));
});

test('invalid versions, duplicate blocks and non-JSON extension values are rejected', () => {
  const doc = createDocument();
  assert.throws(() => serializeDocument({ ...doc, version: 2 }), /版本/);
  assert.throws(() => serializeDocument({ ...doc, blocks: [doc.blocks[0], doc.blocks[0]] }), /重复/);
  assert.throws(() => serializeDocument({ ...doc, blocks: [{ id: '__proto__', type: 'markdown', text: 'bad id' }] }), /身份/);
  for (const extra of [undefined, NaN, new Date(), () => {}, Array(1)]) assert.throws(() => serializeDocument({ ...doc, extra }), /JSON/);
  assert.throws(() => parseDocument('not json'), /JSON/);
});

test('reactive proxies and unknown nested cell fields are detached without loss', () => {
  const original = createTable(1, 1);
  original.rows[0].cells[0].extension = { nested: { value: 'before' } };
  const proxy = new Proxy(original, {});
  const next = setCellContent(proxy, 0, 0, 'changed');
  next.rows[0].cells[0].extension.nested.value = 'next';
  const cell = getCellAt(proxy, 0, 0).cell;
  cell.extension.nested.value = 'detached';
  assert.equal(original.rows[0].cells[0].extension.nested.value, 'before');
  assert.equal(original.rows[0].cells[0].content, '');
});

test('clipboard literal punctuation never turns into Markdown or raw HTML', () => {
  assert.equal(renderTableInline(escapeTableLiteral('**literal** <script>x</script>')), '**literal** &lt;script&gt;x&lt;/script&gt;');
  assert.match(renderTableInline('[arr\\[0\\]](https://example.com/)'), />arr\[0\]<\/a>/);
  assert.equal(renderTableInline(escapeTableLiteral('`code` \\ * [x]')), '`code` \\ * [x]');
  const literalStrikeAndUnderline = renderTableInline(escapeTableLiteral('~~lit~~ <u>raw</u>'));
  assert.equal(literalStrikeAndUnderline, '~~lit~~ &lt;u&gt;raw&lt;/u&gt;');
  assert.doesNotMatch(literalStrikeAndUnderline, /<del>|<u>/);
  const marker = '\uE000FOLIOLITERAL0\uE001';
  assert.equal(renderTableInline(`${marker}\\*`), `${marker}*`);
});

test('merged cells render spans and survive document snapshots', () => {
  const doc = createDocument('intro');
  const table = mergeCells(setCellContent(createTable(2, 2), 1, 1, '**kept**'), { top: 0, left: 0, bottom: 1, right: 1 });
  doc.blocks.push(table);
  const html = renderDocument(parseDocument(serializeDocument(doc)));
  assert.match(html, /rowspan="2" colspan="2"/);
  assert.match(html, /<strong>kept<\/strong>/);
});

test('failure keeps dirty content and retries the same captured document', async () => {
  let fail = true;
  const snapshots = [];
  const original = createDocument('original');
  const session = createDocumentSession(original, { save: snapshot => { snapshots.push(snapshot); if (fail) throw new Error('disk full'); } });
  const next = session.document; next.blocks[0].text = 'draft'; session.update(next);
  assert.equal(await session.save(), false);
  assert.equal(session.document.blocks[0].text, 'draft');
  assert.equal(session.dirty, true);
  assert.equal(session.error, 'disk full');
  assert.throws(() => session.load(original), /未保存/);
  fail = false;
  assert.equal(await session.save(), true);
  assert.equal(session.dirty, false);
  assert.deepEqual(snapshots[0], snapshots[1]);
});

test('single-flight persistence never marks edits made during save as persisted', async () => {
  let release;
  let saved;
  const session = createDocumentSession(createDocument('first'), { saved: false, save: snapshot => { saved = snapshot; return new Promise(resolve => { release = resolve; }); } });
  const saving = session.save();
  assert.equal(session.save(), saving);
  await Promise.resolve();
  const next = session.document; next.blocks[0].text = 'newer'; session.update(next);
  assert.throws(() => session.load(createDocument('other'), { discard: true }), /尚未完成/);
  release(true); assert.equal(await saving, true);
  assert.equal(saved.blocks[0].text, 'first');
  assert.equal(session.document.blocks[0].text, 'newer');
  assert.equal(session.dirty, true);
});

test('a false host change result keeps table draft and history untouched', () => {
  const table = createTable(2, 2);
  const controller = new TableController(table, () => false);
  controller.edit(0, 0); controller.updateDraft('pending');
  assert.equal(controller.flush(), false);
  assert.equal(controller.hasDraft(), true);
  assert.equal(controller.current.rows[0].cells[0].content, '');
  assert.equal(controller.history.canUndo, false);
});
