import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOCUMENT_VERSION,
  MEDIA_LIMITS,
  createDocument,
  createDocumentHistory,
  duplicateDocumentBlocks,
  parseDocument,
  serializeDocument,
  renderDocument,
  renderMedia,
  validateMediaBlock,
  createAssetMediaBlock,
  createUrlMediaBlock,
  isSafeMediaUrl,
  inferMediaKind,
  formatMediaSize,
  formatMediaDuration,
  hasLocalMediaAssets,
  collectMediaAssetIds,
  validateMediaUpload,
  createMemoryMediaStore,
  createMediaUrlCache,
} from '../src/index.js';
import { classifyFileBadge } from '../src/svelte/media-icons.js';

test('media blocks stay pure JSON under document version 1 and preserve extensions', () => {
  const doc = createDocument('正文');
  const img = createAssetMediaBlock({
    id: 'img-1',
    kind: 'image',
    assetId: 'asset-1',
    name: 'diagram.png',
    mimeType: 'image/png',
    size: 2048,
    caption: '架构示意图',
    alt: '架构',
    widthPct: 65,
    align: 'center',
    width: 800,
    height: 600,
  });
  img.customExt = { tag: 'keep' };
  const vid = createUrlMediaBlock({
    id: 'vid-1',
    kind: 'video',
    url: 'https://cdn.example.com/demo.mp4',
    name: 'demo.mp4',
  });
  const aud = createAssetMediaBlock({
    id: 'aud-1',
    kind: 'audio',
    assetId: 'asset-2',
    name: 'note.mp3',
    mimeType: 'audio/mpeg',
    size: 4096,
    duration: 92.4,
  });
  const file = createAssetMediaBlock({
    id: 'file-1',
    kind: 'file',
    assetId: 'asset-3',
    name: 'spec.pdf',
    mimeType: 'application/pdf',
    size: 10240,
  });

  doc.blocks.push(img, vid, aud, file);
  assert.equal(doc.version, DOCUMENT_VERSION);
  assert.equal(doc.version, 1);

  const restored = parseDocument(serializeDocument(doc));
  assert.deepEqual(restored.blocks[1].customExt, { tag: 'keep' });
  assert.equal(hasLocalMediaAssets(restored), true);
  assert.deepEqual(collectMediaAssetIds(restored), ['asset-1', 'asset-2', 'asset-3']);
  assert.equal(inferMediaKind('clip.webm', ''), 'video');
  assert.equal(inferMediaKind('voice.m4a', ''), 'audio');
  assert.equal(inferMediaKind('report.pdf', ''), 'file');
  assert.equal(formatMediaSize(1536), '1.5 KB');
  assert.equal(formatMediaDuration(3665), '1:01:05');
  assert.equal(classifyFileBadge('report.pdf', 'application/pdf').label, 'PDF');
});

test('media schema enforces mutual exclusivity, https-only external URLs, and blocks inline SVG', () => {
  for (const badUrl of ['http://example.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAA', 'blob:https://x/1', 'file:///etc/passwd', 'https://user:pass@example.com/a.png']) {
    assert.equal(isSafeMediaUrl(badUrl), false, badUrl);
    assert.throws(() => createUrlMediaBlock({ id: 'u1', kind: 'image', url: badUrl }));
  }
  assert.equal(isSafeMediaUrl('https://example.com/pic.png?w=600'), true);

  assert.throws(() => validateMediaBlock({
    id: 'm1', type: 'media', version: 1, kind: 'image', source: 'asset',
    assetId: 'a1', url: 'https://example.com/a.png', name: 'a.png', mimeType: 'image/png', size: 100,
  }), /不能同时/);

  assert.throws(() => validateMediaBlock({
    id: 'm2', type: 'media', version: 1, kind: 'image', source: 'asset',
    assetId: 'a2', name: 'evil.svg', mimeType: 'image/svg+xml', size: 100,
  }), /SVG/);

  assert.throws(() => validateMediaBlock({
    id: 'm3', type: 'media', version: 1, kind: 'image', source: 'asset',
    assetId: 'a3', name: 'huge.png', mimeType: 'image/png', size: MEDIA_LIMITS.image + 1,
  }), /上限/);
});

test('upload validation rejects empty files, inline SVG uploads, and spoofed SVG/script bytes', async () => {
  const empty = new File([], 'empty.png', { type: 'image/png' });
  assert.equal((await validateMediaUpload(empty, 'image')).ok, false);

  const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], 'vector.svg', { type: 'image/svg+xml' });
  const asImage = await validateMediaUpload(svg, 'image');
  assert.equal(asImage.ok, false);
  assert.equal(asImage.code, 'SVG_NOT_ALLOWED');
  // In auto/file mode, SVG downgrades safely to download-only attachment.
  const asAny = await validateMediaUpload(svg, 'any');
  assert.equal(asAny.ok, true);
  assert.equal(asAny.kind, 'file');

  const spoofedPng = new File(['<svg onload="alert(1)"></svg>'], 'evil.png', { type: 'image/png' });
  const spoofCheck = await validateMediaUpload(spoofedPng, 'image');
  assert.equal(spoofCheck.ok, false);
  assert.equal(spoofCheck.code, 'ACTIVE_CONTENT_IMAGE');

  const validPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13])], 'ok.png', { type: 'image/png' });
  const okRes = await validateMediaUpload(validPng, 'image');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.kind, 'image');
});

test('duplicateDocumentBlocks shares immutable assetId and undo restores deleted media blocks', () => {
  const doc = createDocument('intro');
  const media = createAssetMediaBlock({
    id: 'm-orig', kind: 'image', assetId: 'shared-asset', name: 'shot.png', mimeType: 'image/png', size: 1200,
  });
  doc.blocks.push(media);
  const history = createDocumentHistory(doc);

  const duped = duplicateDocumentBlocks(doc, ['m-orig']);
  assert.equal(duped.blocks.length, 3);
  assert.notEqual(duped.blocks[2].id, 'm-orig');
  assert.equal(duped.blocks[2].assetId, 'shared-asset');

  history.commit(duped, '复制图片');
  const removed = { ...duped, blocks: duped.blocks.filter(b => b.id !== 'm-orig') };
  history.commit(removed, '删除图片');
  assert.equal(history.undo().blocks.length, 3);
  assert.equal(history.undo().blocks[1].assetId, 'shared-asset');
});

test('MediaUrlCache deduplicates concurrent acquires, ref-counts, and revokes on dispose', async () => {
  let resolveCalls = 0;
  let revokeCalls = 0;
  const mockStore = {
    async put() { throw new Error('unused'); },
    async get() { return null; },
    async resolveUrl(id) {
      resolveCalls += 1;
      await new Promise(r => setTimeout(r, 10));
      return { url: `blob:${id}`, revoke: () => { revokeCalls += 1; } };
    },
  };

  const cache = createMediaUrlCache(mockStore, { graceMs: 25 });
  const [u1, u2] = await Promise.all([cache.acquire('a1'), cache.acquire('a1')]);
  assert.equal(u1, 'blob:a1');
  assert.equal(u2, 'blob:a1');
  assert.equal(resolveCalls, 1);

  cache.release('a1');
  await new Promise(r => setTimeout(r, 40));
  assert.equal(revokeCalls, 0, 'still held by second ref');

  cache.release('a1');
  await new Promise(r => setTimeout(r, 45));
  assert.equal(revokeCalls, 1, 'revoked after grace period when refs hit 0');

  // Late-resolving promise after dispose must revoke immediately.
  const latePromise = cache.acquire('late');
  cache.dispose();
  assert.equal(await latePromise, null);
  assert.equal(revokeCalls, 2);
});

test('createMemoryMediaStore round-trips blobs cleanly', async () => {
  const store = createMemoryMediaStore();
  const blob = new Blob(['hello world'], { type: 'text/plain' });
  const saved = await store.put({ blob, name: 'notes.txt', mimeType: 'text/plain' });
  assert.equal(saved.size, 11);
  assert.equal(await store.has(saved.assetId), true);
  assert.equal(await (await store.get(saved.assetId)).blob.text(), 'hello world');
  store.close();
  assert.equal(await store.has(saved.assetId), false);
});

test('renderDocument and renderMedia escape XSS payloads and reject unsafe resolver URLs', () => {
  const block = createAssetMediaBlock({
    id: 'xss-1',
    kind: 'image',
    assetId: 'asset-x',
    name: '"><img src=x onerror=alert(1)>.png',
    mimeType: 'image/png',
    size: 512,
    caption: '<script>alert(1)</script>',
  });
  const missingHtml = renderMedia(block);
  assert.match(missingHtml, /folio-media-missing/);
  assert.doesNotMatch(missingHtml, /<script|<img src=x/);
  assert.match(missingHtml, /&lt;script&gt;/);

  const blockedUrlHtml = renderMedia(block, { resolveMediaUrl: () => 'javascript:alert(1)' });
  assert.match(blockedUrlHtml, /folio-media-missing/);
  assert.doesNotMatch(blockedUrlHtml, /javascript:/);

  const safeHtml = renderDocument(
    { ...createDocument('文字'), blocks: [{ id: 'p1', type: 'markdown', text: 'hi' }, block] },
    { resolveMediaUrl: () => 'blob:https://local.test/123' },
  );
  assert.match(safeHtml, /src="blob:https:\/\/local\.test\/123"/);
  assert.match(safeHtml, /referrerpolicy="no-referrer"/);
});
