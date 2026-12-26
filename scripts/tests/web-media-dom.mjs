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

async function run() {
  const tempDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'desk-web-media-')));
  const webServer = await createServer({
    configFile: path.join(root, 'apps/web/vite.config.js'),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'silent',
  });
  let browser;
  try {
    await webServer.listen();
    const webUrl = webServer.resolvedUrls.local[0];
    browser = await chromium.launch({ headless: true });

    // apps/web IndexedDB v1 -> v2 zero-loss upgrade + media persistence + library search + readonly trash view
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(webUrl, { waitUntil: 'networkidle' });

    // Seed a genuine v1 database BEFORE upgrading to v2 (verifies legacy document format read-compat too)
    await page.evaluate(async () => {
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

    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('.document-row', { hasText: '旧版 v1 文档' }).click();
    await page.waitForSelector('.block-editor');
    assert.ok((await page.locator('.block-editor').innerText()).includes('升级后必须保留的正文。'));

    // Insert local PNG via toolbar button and verify v2 'media' store persistence across reload
    await page.getByRole('button', { name: '插入媒体', exact: true }).click();
    await page.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
      name: 'web-cover.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await page.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.waitForTimeout(150);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.media-block[data-media-kind="image"][data-media-state="ready"] img');
    assert.equal(await page.locator('.media-block img').evaluate(img => img.naturalWidth), 2);

    // Search Library by media filename
    await page.getByRole('button', { name: '个人空间', exact: true }).click();
    await page.getByRole('searchbox').fill('web-cover');
    await page.waitForTimeout(60);
    assert.ok((await page.locator('main').innerText()).includes('旧版 v1 文档'), 'Library search should index media filename');

    // Trash (readonly) hides edit buttons while keeping image visible
    await page.locator('.document-row', { hasText: '旧版 v1 文档' }).click();
    await page.getByRole('button', { name: '移入回收站', exact: true }).click();
    await page.waitForSelector('.media-block.readonly img');
    assert.equal(await page.locator('.media-block button[aria-label="删除图片"]').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: apps/web IndexedDB v1->v2 zero-loss upgrade, media persistence, library search, readonly trash view');
  } finally {
    await browser?.close();
    await webServer.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
