import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDocument,
  createBlockId,
  createToggleBlock,
  validateToggleBlock,
  serializeDocument,
  parseDocument,
  countDocumentBlocks,
  maxToggleSubtreeDepth,
  MAX_TOGGLE_DEPTH,
  MAX_DOCUMENT_BLOCKS,
  createTable,
  setCellContent,
  createAssetMediaBlock,
  collectMediaAssetIds,
  hasLocalMediaAssets,
  duplicateDocumentBlocks,
  renderDocument,
  renderToggle,
} from '../src/index.js';
import { insertWritingBlock } from '../src/svelte/document-insertion.js';

test('createToggleBlock defaults, round-trips under document v1, and preserves unknown extensions', () => {
  const toggle = createToggleBlock({ title: '章节一\n换行会归一' });
  assert.equal(toggle.type, 'toggle');
  assert.equal(toggle.version, 1);
  assert.equal(toggle.collapsed, false);
  assert.equal(toggle.title, '章节一 换行会归一');
  assert.equal(toggle.blocks.length, 1);
  assert.equal(toggle.blocks[0].type, 'markdown');

  const doc = createDocument('正文');
  toggle.customMeta = { badge: 'keep' };
  doc.blocks.push(toggle);
  const restored = parseDocument(serializeDocument(doc));
  assert.equal(restored.version, 1);
  assert.deepEqual(restored.blocks[1].customMeta, { badge: 'keep' });
  assert.equal(countDocumentBlocks(restored.blocks), 3);
});

test('validateDocument enforces global unique IDs, 500-block tree cap, and 6-level max nesting depth', () => {
  // Global duplicate ID across parent and nested toggle rejected
  const dupDoc = createDocument('root');
  const nested = createToggleBlock({ title: 'dup', blocks: [{ id: dupDoc.blocks[0].id, type: 'markdown', text: 'boom' }] });
  dupDoc.blocks.push(nested);
  assert.throws(() => serializeDocument(dupDoc), /重复身份/);

  // Depth 6 (root depth 0 -> level 6 toggle at depth 5, leaf content at depth 6) succeeds
  let deep = createToggleBlock({ title: 'L6', blocks: [{ id: createBlockId(), type: 'markdown', text: 'leaf' }] });
  for (let lvl = MAX_TOGGLE_DEPTH - 1; lvl >= 1; lvl -= 1) {
    deep = createToggleBlock({ title: `L${lvl}`, blocks: [deep] });
  }
  assert.equal(maxToggleSubtreeDepth(deep), MAX_TOGGLE_DEPTH);
  const okDoc = createDocument();
  okDoc.blocks = [deep];
  assert.doesNotThrow(() => serializeDocument(okDoc));

  // Depth 7 fails with clear error
  const tooDeep = {
    id: createBlockId(),
    type: 'toggle',
    version: 1,
    title: 'L0',
    collapsed: false,
    blocks: [deep],
  };
  const badDoc = createDocument();
  badDoc.blocks = [tooDeep];
  assert.throws(() => serializeDocument(badDoc), /最多支持嵌套 6 层/);

  // Global 500-block cap counts nested blocks too
  const many = Array.from({ length: MAX_DOCUMENT_BLOCKS }, () => ({ id: createBlockId(), type: 'markdown', text: '' }));
  const capDoc = createDocument();
  capDoc.blocks = [{ id: createBlockId(), type: 'toggle', version: 1, title: 'big', collapsed: false, blocks: many }];
  assert.throws(() => serializeDocument(capDoc), /最多包含 500 个内容区块/);
});

test('validateToggleBlock rejects bad version, non-boolean collapsed, control chars, and >500 char title', () => {
  assert.throws(() => validateToggleBlock({ id: 't1', type: 'toggle', version: 2, title: '', collapsed: false, blocks: [] }), /版本无效/);
  assert.throws(() => validateToggleBlock({ id: 't1', type: 'toggle', version: 1, title: '', collapsed: 'no', blocks: [] }), /展开状态无效/);
  assert.throws(() => validateToggleBlock({ id: 't1', type: 'toggle', version: 1, title: 'a\nb', collapsed: false, blocks: [] }), /标题无效/);
  assert.throws(() => validateToggleBlock({ id: 't1', type: 'toggle', version: 1, title: 'x'.repeat(501), collapsed: false, blocks: [] }), /500 字/);
});

test('duplicateDocumentBlocks remaps nested toggle & table IDs while sharing immutable media assetId', () => {
  let tbl = createTable(2, 2);
  tbl = setCellContent(tbl, 0, 0, 'nested-cell');
  const media = createAssetMediaBlock({
    id: createBlockId(),
    kind: 'image',
    assetId: 'asset-shared-1',
    name: 'pic.png',
    mimeType: 'image/png',
    size: 128,
  });
  const inner = createToggleBlock({ title: 'inner', blocks: [tbl, media] });
  const outer = createToggleBlock({ title: 'outer', blocks: [inner] });
  const doc = createDocument();
  doc.blocks = [outer];

  const dup = duplicateDocumentBlocks(doc, [outer.id]);
  assert.equal(dup.blocks.length, 2);
  const copyOuter = dup.blocks[1];
  const copyInner = copyOuter.blocks[0];
  const copyTable = copyInner.blocks[0];
  const copyMedia = copyInner.blocks[1];

  assert.notEqual(copyOuter.id, outer.id);
  assert.notEqual(copyInner.id, inner.id);
  assert.notEqual(copyTable.id, tbl.id);
  assert.notEqual(copyTable.rows[0].id, tbl.rows[0].id);
  assert.notEqual(copyTable.columns[0].id, tbl.columns[0].id);
  assert.notEqual(copyTable.rows[0].cells[0].id, tbl.rows[0].cells[0].id);
  assert.notEqual(copyMedia.id, media.id);
  assert.equal(copyMedia.assetId, 'asset-shared-1');
  assert.doesNotThrow(() => serializeDocument(dup));
});

test('collectMediaAssetIds and hasLocalMediaAssets recursively find media nested inside toggles', () => {
  const media = createAssetMediaBlock({
    id: createBlockId(),
    kind: 'audio',
    assetId: 'asset-deep-audio',
    name: 'voice.mp3',
    mimeType: 'audio/mpeg',
    size: 2048,
  });
  const doc = createDocument();
  doc.blocks.push(createToggleBlock({
    title: 'L1',
    collapsed: true,
    blocks: [createToggleBlock({ title: 'L2', blocks: [media] })],
  }));
  assert.deepEqual(collectMediaAssetIds(doc), ['asset-deep-audio']);
  assert.equal(hasLocalMediaAssets(doc), true);
});

test('renderToggle and renderDocument emit semantic XSS-safe <details> with recursive media resolution', () => {
  const media = createAssetMediaBlock({
    id: createBlockId(),
    kind: 'image',
    assetId: 'asset-1',
    name: 'photo.png',
    mimeType: 'image/png',
    size: 512,
    widthPct: 50,
  });
  const collapsed = createToggleBlock({
    title: '<script>alert(1)</script>',
    collapsed: true,
    blocks: [media],
  });
  const expanded = createToggleBlock({ title: '', collapsed: false, blocks: [{ id: createBlockId(), type: 'markdown', text: 'hello' }] });
  const doc = createDocument();
  doc.blocks = [collapsed, expanded];

  const html = renderDocument(doc, { resolveMediaUrl: () => 'https://cdn.example.com/photo.png' });
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('<details class="folio-toggle"><summary'));
  assert.ok(html.includes('<details class="folio-toggle" open><summary class="folio-toggle-summary">未命名折叠块</summary>'));
  assert.ok(html.includes('https://cdn.example.com/photo.png'));
  assert.ok(renderToggle(expanded).includes('open'));
});

test('insertWritingBlock supports toggle and drops stale text when reusing empty markdown block', () => {
  const doc = createDocument('');
  doc.blocks[0].ext = { keep: true };
  const result = insertWritingBlock(doc, 'toggle', 0, doc.blocks[0].id);
  const block = result.document.blocks[0];
  assert.equal(block.type, 'toggle');
  assert.equal(block.id, doc.blocks[0].id);
  assert.equal('text' in block, false);
  assert.deepEqual(block.ext, { keep: true });
});
