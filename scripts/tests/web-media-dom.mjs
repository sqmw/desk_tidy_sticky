import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const repoRequire = createRequire(path.join(root, 'package.json'));
const browserRequire = process.env.BROWSER_TEST_NODE_MODULES
  ? createRequire(path.join(process.env.BROWSER_TEST_NODE_MODULES, 'package.json'))
  : repoRequire;
const { chromium } = browserRequire('playwright');
const { createServer } = await import(pathToFileURL(repoRequire.resolve('vite')).href);

// Valid 2x2 PNG (bright sage green)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGNkaGj4z4AEGJG5DAwAAD4BBuW56H1jAAAAAElFTkSuQmCC',
  'base64'
);

// Valid tiny mono WAV (0.1s silence)
function makeTinyWav() {
  const sampleRate = 8000;
  const numSamples = 800;
  const buf = Buffer.alloc(44 + numSamples);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + numSamples, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(numSamples, 40);
  buf.fill(128, 44);
  return buf;
}

async function run() {
  const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'desk-web-media-')));
  const demoServer = await createServer({
    configFile: path.join(root, 'examples/renderer-web/vite.config.js'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'silent',
  });
  const webServer = await createServer({
    configFile: path.join(root, 'apps/web/vite.config.js'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'silent',
  });
  let browser;
  try {
    await Promise.all([demoServer.listen(), webServer.listen()]);
    const demoUrl = demoServer.resolvedUrls.local[0];
    const webUrl = webServer.resolvedUrls.local[0];
    browser = await chromium.launch({ headless: true });

    // --- Part 1: examples/renderer-web (localStorage JSON + dedicated IndexedDB media store) ---
    const p1 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const err1 = [];
    p1.on('pageerror', e => err1.push(String(e)));
    await p1.goto(demoUrl, { waitUntil: 'networkidle' });
    await p1.waitForSelector('.block-editor');

    // 1a. Insert local PNG via sidebar quick button -> renders naturalWidth > 0, zero base64 in localStorage
    await p1.getByRole('button', { name: /媒体 \/ 附件/ }).click();
    await p1.getByRole('dialog').waitFor({ state: 'visible' });
    await p1.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await p1.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    const naturalW = await p1.locator('.media-block img').evaluate(img => img.naturalWidth);
    assert.ok(naturalW > 0, 'uploaded local PNG must render');

    // 1b. No flicker on caption edit (objectURL stays identical)
    const beforeSrc = await p1.locator('.media-block img').getAttribute('src');
    const captionInput = p1.locator('.media-block .caption-input').first();
    await captionInput.fill('第一版示意图');
    await captionInput.blur();
    await p1.waitForTimeout(80);
    const afterSrc = await p1.locator('.media-block img').getAttribute('src');
    assert.equal(afterSrc, beforeSrc, 'editing caption must not revoke/recreate objectURL');

    // 1c. Upload audio (custom dark-safe MediaAudioPlayer) + PDF attachment
    await p1.getByRole('button', { name: /媒体 \/ 附件/ }).click();
    await p1.locator('input[aria-label="选择本地媒体文件"]').setInputFiles([
      { name: 'memo.wav', mimeType: 'audio/wav', buffer: makeTinyWav() },
      { name: 'quarterly-report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') },
    ]);
    await p1.waitForSelector('.media-block[data-media-kind="audio"][data-media-state="ready"] .audio-player');
    await p1.waitForSelector('.media-block[data-media-kind="file"][data-media-state="ready"] .file-card');

    // 1c-2. Width controls work across image (stepper + edge drag), audio, and file cards & persist
    const imgStage = p1.locator('.media-block[data-media-kind="image"] .image-stage').first();
    await imgStage.hover();
    await p1.locator('.media-block[data-media-kind="image"] button[aria-label="缩小宽度"]').first().click();
    await p1.waitForTimeout(40);
    assert.equal(await imgStage.evaluate(el => el.style.width), '75%', 'image width stepper must step 100% -> 75%');
    // Drag right resize grip to shrink further
    const gripBox = await p1.locator('.media-block[data-media-kind="image"] .resize-grip.right').first().boundingBox();
    assert.ok(gripBox, 'image resize grip must be visible');
    await p1.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
    await p1.mouse.down();
    await p1.mouse.move(gripBox.x - 80, gripBox.y + gripBox.height / 2, { steps: 6 });
    await p1.mouse.up();
    await p1.waitForTimeout(40);
    const draggedWidth = await imgStage.evaluate(el => parseInt(el.style.width, 10));
    assert.ok(draggedWidth < 75 && draggedWidth >= 25, `dragging image grip must shrink width, got ${draggedWidth}%`);
    // Resize audio & file cards via stepper
    await p1.locator('.media-block[data-media-kind="audio"] button[aria-label="缩小音频宽度"]').first().click();
    await p1.locator('.media-block[data-media-kind="file"] button[aria-label="缩小附件宽度"]').first().click();
    await p1.waitForTimeout(40);
    assert.equal(await p1.locator('.media-block[data-media-kind="audio"] .audio-card').first().evaluate(el => el.style.width), '75%');
    assert.equal(await p1.locator('.media-block[data-media-kind="file"] .file-card').first().evaluate(el => el.style.width), '75%');

    // 1d. Save & verify localStorage contains NO base64 payload, then reload persists all 3 from IndexedDB
    await p1.getByRole('button', { name: '保存文档', exact: true }).click();
    await p1.waitForTimeout(150);
    const rawLs = await p1.evaluate(() => localStorage.getItem('desk-tidy-renderer:web-demo:v1') || '');
    assert.equal(rawLs.includes('data:image'), false, 'localStorage JSON must not embed base64 image data');
    assert.ok(rawLs.includes('"type":"media"'));

    await p1.reload({ waitUntil: 'networkidle' });
    await p1.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    await p1.waitForSelector('.media-block[data-media-kind="audio"][data-media-state="ready"] .audio-player');
    await p1.waitForSelector('.media-block[data-media-kind="file"][data-media-state="ready"] .file-card');
    assert.equal(await p1.locator('.media-block[data-media-kind="image"] .image-stage').first().evaluate(el => el.style.width), `${draggedWidth}%`, 'resized image width must persist across reload');
    assert.equal(await p1.locator('.media-block[data-media-kind="audio"] .audio-card').first().evaluate(el => el.style.width), '75%', 'resized audio width must persist across reload');
    assert.equal(await p1.locator('.media-block[data-media-kind="file"] .file-card').first().evaluate(el => el.style.width), '75%', 'resized file width must persist across reload');
    assert.equal(await p1.locator('.media-block img').evaluate(img => img.naturalWidth), 2);
    assert.equal(await p1.locator('.media-block .caption-input').first().inputValue(), '第一版示意图');

    // 1e. Delete image + Cmd/Ctrl+Z restores image intact (blob was NOT eagerly deleted!)
    await p1.locator('.media-block[data-media-kind="image"]').hover();
    await p1.locator('.media-block[data-media-kind="image"] button[aria-label="删除图片"]').click();
    await p1.waitForTimeout(60);
    assert.equal(await p1.locator('.media-block[data-media-kind="image"]').count(), 0);
    await p1.getByRole('button', { name: '撤销移除', exact: true }).click();
    await p1.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    assert.ok((await p1.locator('.media-block img').evaluate(img => img.naturalWidth)) > 0);

    // 1f. SVG XSS rejection & spoofed PNG rejection + bad URL rejection
    await p1.getByRole('button', { name: /媒体 \/ 附件/ }).click();
    await p1.getByRole('button', { name: '图片', exact: true }).click();
    await p1.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
      name: 'evil.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>window.__xss=1</script></svg>'),
    });
    await p1.getByRole('dialog').getByRole('alert').waitFor({ state: 'visible' });
    await p1.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
      name: 'fake.png',
      mimeType: 'image/png',
      buffer: Buffer.from('<svg onload="window.__xss=1"></svg>'),
    });
    await p1.getByRole('dialog').getByRole('alert').filter({ hasText: '安全拦截' }).waitFor({ state: 'visible' });
    await p1.getByRole('tab', { name: '网络链接' }).click();
    await p1.locator('.url-form input[type="url"]').fill('http://example.com/insecure.png');
    await p1.getByRole('dialog').getByRole('button', { name: '插入', exact: true }).click();
    await p1.getByRole('dialog').getByRole('alert').filter({ hasText: 'https://' }).waitFor({ state: 'visible' });
    await p1.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
    assert.equal(await p1.evaluate(() => window.__xss), undefined);

    // 1g. Clipboard screenshot paste inside BlockEditor inserts image block
    const pEdit = p1.locator('.block-row[data-type="paragraph"] .editable').first();
    await pEdit.click();
    const beforeImgCount = await p1.locator('.media-block[data-media-kind="image"]').count();
    await pEdit.evaluate((el, b64) => {
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const file = new File([bin], 'image.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
    }, TINY_PNG.toString('base64'));
    await p1.waitForFunction(n => document.querySelectorAll('.media-block[data-media-kind="image"]').length === n, beforeImgCount + 1);

    // 1h. Import JSON with missing local assetId -> renders Recovery Card & 1-click relink works
    const missingDoc = {
      format: 'desk-tidy-renderer',
      version: 1,
      id: 'missing-media-doc',
      title: '缺失媒体测试',
      blocks: [
        {
          id: 'm-missing',
          type: 'media',
          version: 1,
          kind: 'image',
          source: 'asset',
          assetId: 'does-not-exist-in-idb',
          name: 'old-device-photo.png',
          mimeType: 'image/png',
          size: 4096,
          caption: '原说明保留',
        },
      ],
    };
    await p1.getByRole('button', { name: '保存文档', exact: true }).click();
    await p1.waitForTimeout(100);
    await p1.locator('input[aria-label="打开文档文件"]').setInputFiles({
      name: 'missing.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(missingDoc)),
    });
    await p1.waitForSelector('.media-block[data-media-state="missing"] .missing-card');
    assert.ok((await p1.locator('.missing-card').innerText()).includes('old-device-photo.png'));
    assert.equal(await p1.locator('.media-block .caption-input').first().inputValue(), '原说明保留');
    // Relink
    await p1.getByRole('button', { name: '重新选择文件' }).click();
    await p1.getByRole('dialog').waitFor({ state: 'visible' });
    await p1.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
      name: 'relinked.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await p1.waitForSelector('.media-block[data-media-state="ready"] img');
    assert.equal(await p1.locator('.media-block .caption-input').first().inputValue(), '原说明保留');

    // 1i. Slash menu /图片 splits markdown section in-place (not appended at end)
    await p1.getByRole('button', { name: '打开示例', exact: true }).click();
    await p1.waitForTimeout(80);
    if (await p1.getByRole('dialog').isVisible()) {
      await p1.getByRole('button', { name: '放弃本页修改并打开', exact: true }).click();
    }
    await p1.waitForSelector('.block-row[data-type="paragraph"] .editable');
    const firstP = p1.locator('.block-row[data-type="paragraph"] .editable').first();
    await firstP.click();
    await p1.keyboard.press('Enter');
    await p1.keyboard.type('/图片');
    await p1.locator('.menu .menu-item', { hasText: '图片' }).waitFor({ state: 'visible' });
    await p1.locator('.menu .menu-item', { hasText: '图片' }).dispatchEvent('mousedown');
    await p1.getByRole('dialog').waitFor({ state: 'visible' });
    await p1.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
      name: 'inline-split.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await p1.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    const sectionOrder = await p1.evaluate(() =>
      Array.from(document.querySelectorAll('.document-editor > .block-list > section.block')).map(el =>
        el.classList.contains('media-section') ? 'media' : el.classList.contains('table-block') ? 'table' : 'md'
      )
    );
    assert.ok(sectionOrder.indexOf('media') < sectionOrder.indexOf('table'), `slash /图片 must insert in-place before table, got ${JSON.stringify(sectionOrder)}`);

    // 1j. 390px mobile viewport zero horizontal overflow
    await p1.setViewportSize({ width: 390, height: 844 });
    await p1.waitForTimeout(80);
    assert.equal(await p1.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'demo 390px must not overflow');
    assert.deepEqual(err1, []);
    console.log('PASS: demo media upload, audio/file cards, no-flicker caption, IndexedDB reload, undo restore, SVG/XSS guard, paste screenshot, missing-asset relink, 390px');

    // --- Part 2: apps/web IndexedDB v1 -> v2 zero-loss upgrade + media persistence + library search + readonly ---
    const p2 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const err2 = [];
    p2.on('pageerror', e => err2.push(String(e)));
    await p2.goto(webUrl, { waitUntil: 'networkidle' });
    // Seed a genuine v1 database BEFORE upgrading to v2
    await p2.evaluate(async () => {
      await new Promise((resolve, reject) => {
        const del = indexedDB.deleteDatabase('desk-tidy-web-v1');
        del.onsuccess = resolve;
        del.onerror = reject;
        del.onblocked = resolve;
      });
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('desk-tidy-web-v1', 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('documents', { keyPath: 'id' });
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('documents', 'readwrite');
          tx.objectStore('documents').put({
            id: 'legacy-v1-doc',
            revision: 1,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            starred: false,
            trashed: false,
            document: {
              format: 'desk-tidy-renderer',
              version: 1,
              id: 'legacy-v1-doc',
              title: '旧版 v1 文档',
              blocks: [{ id: 'p-1', type: 'markdown', text: '升级后必须保留的正文。' }],
            },
          });
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });

    await p2.reload({ waitUntil: 'networkidle' });
    await p2.locator('.document-row', { hasText: '旧版 v1 文档' }).click();
    await p2.waitForSelector('.block-editor');
    assert.ok((await p2.locator('.block-editor').innerText()).includes('升级后必须保留的正文。'));

    // Insert local PNG via toolbar button and verify v2 'media' store persistence across reload
    await p2.getByRole('button', { name: '插入媒体', exact: true }).click();
    await p2.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
      name: 'web-cover.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await p2.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    await p2.getByRole('button', { name: '保存', exact: true }).click();
    await p2.waitForTimeout(150);

    await p2.reload({ waitUntil: 'networkidle' });
    await p2.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    assert.equal(await p2.locator('.media-block img').evaluate(img => img.naturalWidth), 2);

    // Search Library by media filename
    await p2.getByRole('button', { name: '个人空间', exact: true }).click();
    await p2.getByRole('searchbox').fill('web-cover');
    await p2.waitForTimeout(60);
    assert.ok((await p2.locator('main').innerText()).includes('旧版 v1 文档'), 'Library search should index media filename');

    // Trash (readonly) hides edit buttons while keeping image visible
    await p2.locator('.document-row', { hasText: '旧版 v1 文档' }).click();
    await p2.getByRole('button', { name: '移入回收站', exact: true }).click();
    await p2.waitForSelector('.media-block.readonly img');
    assert.equal(await p2.locator('.media-block button[aria-label="删除图片"]').count(), 0);
    assert.deepEqual(err2, []);
    console.log('PASS: apps/web IndexedDB v1->v2 zero-loss upgrade, media persistence, library search, readonly trash view');
  } finally {
    await browser?.close();
    await Promise.all([demoServer.close(), webServer.close()]);
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
