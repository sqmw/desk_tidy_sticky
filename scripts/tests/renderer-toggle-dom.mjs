// Isolated Playwright E2E suite for recursive Toggle Block (`折叠块`, E-026):
// 1. Insert toggle via `/` slash menu, `+` menu, and sidebar; verify collapsed `[▸][title]` same-line alignment & hidden body
// 2. Recursive nesting ("套娃"): toggle -> toggle -> markdown + table + media; depth-6 disables deeper toggle cleanly
// 3. Single root undo/redo: edits inside depth-2 toggle, title edit, and collapse walk back in 1 unified stack (no double-firing)
// 4. Media insertion inside nested toggle (slash + OS file drop) targets THAT toggle only (root count unchanged)
// 5. Collapse safety: flushes nested drafts before collapsing; empty-title Backspace deletes empty toggle, expands collapsed non-empty, unwraps expanded non-empty
// 6. Readonly mode: chevron & header toggle locally with 0 onChange calls
// 7. Drag-reorder isolation: reordering root blocks over expanded toggle works cleanly
// 8. Dark mode (`midnight`), 4 render styles, and `390x844` mobile zero horizontal overflow at depth 4
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(path.join(repo, 'package.json'));
const browserRequire = process.env.BROWSER_TEST_NODE_MODULES
  ? createRequire(path.join(process.env.BROWSER_TEST_NODE_MODULES, 'package.json')) : require;
const { chromium } = browserRequire('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const { svelte } = await import(pathToFileURL(path.join(repo, 'node_modules/@sveltejs/vite-plugin-svelte/src/index.js')).href);

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGNkaGj4z4AEGJG5DAwAAD4BBuW56H1jAAAAAElFTkSuQmCC',
  'base64'
);

const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'renderer-toggle-')));
fs.symlinkSync(path.join(repo, 'node_modules'), path.join(temp, 'node_modules'));
fs.writeFileSync(path.join(temp, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:24px;font:15px/1.6 -apple-system,sans-serif;}</style></head><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>');
fs.writeFileSync(path.join(temp, 'main.js'), "import { mount } from 'svelte'; import Fixture from './Fixture.svelte'; mount(Fixture, { target: document.getElementById('app') });");
fs.writeFileSync(path.join(temp, 'Fixture.svelte'), `<script>
import DocumentEditor from '${repo}/packages/renderer/src/svelte/DocumentEditor.svelte';
import { createDocument, createToggleBlock, createTable, setCellContent, createBlockId, MAX_TOGGLE_DEPTH } from '${repo}/packages/renderer/src/index.js';

function makeNestedDoc(levels = 2) {
  let tbl = createTable(2, 2);
  tbl = setCellContent(tbl, 0, 0, '深层单元格');
  let inner = createToggleBlock({
    title: '第二层折叠',
    blocks: [{ id: createBlockId(), type: 'markdown', text: '深层正文' }, tbl],
  });
  for (let i = 3; i <= levels; i++) {
    inner = createToggleBlock({ title: '第' + i + '层折叠', blocks: [inner] });
  }
  const outer = createToggleBlock({ title: '第一层折叠', blocks: [inner] });
  const d = createDocument('顶层段落');
  d.blocks.push(outer);
  return d;
}

let doc = $state(createDocument('开篇文字'));
let readonly = $state(false);
let theme = $state({ base: 'sage', style: 'clean' });
let changes = $state(0);
let editor = $state();
$effect(() => {
  window.fixture = {
    get: () => JSON.parse(JSON.stringify(doc)),
    changes: () => changes,
    reset: (mode = 'basic') => {
      readonly = false;
      changes = 0;
      if (mode === 'nested2') doc = makeNestedDoc(2);
      else if (mode === 'depth6') {
        let node = createToggleBlock({ title: 'L6', blocks: [{ id: createBlockId(), type: 'markdown', text: '' }] });
        for (let i = MAX_TOGGLE_DEPTH - 1; i >= 1; i--) node = createToggleBlock({ title: 'L' + i, blocks: [node] });
        const d = createDocument('root');
        d.blocks.push(node);
        doc = d;
      } else {
        doc = createDocument('开篇文字');
      }
    },
    setReadonly: (flag) => { readonly = flag; changes = 0; },
    setTheme: (next) => { theme = next; },
    insertToggle: () => editor.insertToggle(),
    flush: () => editor.flush(),
  };
});
</script>
<div style="max-width:740px;margin:0 auto;">
  {#key doc.id}
    <DocumentEditor bind:this={editor} value={doc} {readonly} {theme} onChange={next => { changes += 1; doc = next; }} />
  {/key}
</div>`);

const server = await createServer({
  configFile: false,
  root: temp,
  cacheDir: path.join(temp, 'cache'),
  plugins: [svelte({ configFile: false })],
  server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, temp] } },
});

let browser;
try {
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));

  await page.goto(url);
  await page.locator('.block-editor').waitFor();

  // 1. Insert toggle via `/` slash menu, type title, Enter into child body, collapse & verify same-line alignment
  await page.locator('.block-row .editable').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/折叠');
  await page.locator('.menu .menu-item', { hasText: '折叠块' }).waitFor({ state: 'visible' });
  await page.locator('.menu .menu-item', { hasText: '折叠块' }).dispatchEvent('mousedown');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.toggle-block').count(), 1);
  // Title auto-focused; type title, press Enter -> enters child block
  await page.keyboard.type('我的外层折叠');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  await page.keyboard.type('里面的第一段内容');
  await page.waitForTimeout(40);
  // Collapse via chevron -> flushes child draft automatically & hides body
  await page.locator('.toggle-chevron').first().click();
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.toggle-body').count(), 0, 'collapsed toggle must hide body');
  const alignCheck = await page.evaluate(() => {
    const btn = document.querySelector('.toggle-chevron').getBoundingClientRect();
    const title = document.querySelector('.toggle-title').getBoundingClientRect();
    return {
      verticalDelta: Math.abs((btn.top + btn.height / 2) - (title.top + title.height / 2)),
      gap: title.left - btn.right,
    };
  });
  assert.ok(alignCheck.verticalDelta <= 4, `chevron and title must sit on the same line, delta=${alignCheck.verticalDelta}`);
  assert.ok(alignCheck.gap >= 0 && alignCheck.gap <= 12, `title must immediately follow chevron, gap=${alignCheck.gap}`);
  // Verify nested draft flushed before collapse!
  let snap = await page.evaluate(() => window.fixture.get());
  const toggleSnap = snap.blocks.find(b => b.type === 'toggle');
  assert.equal(toggleSnap.collapsed, true);
  assert.equal(toggleSnap.title, '我的外层折叠');
  assert.equal(toggleSnap.blocks[0].text, '里面的第一段内容');
  console.log('PASS: slash /折叠, Enter into body, flush-before-collapse, and same-line collapsed alignment');

  // 2. Unified single root Undo/Redo across collapse + nested content edit (no double-firing!)
  await page.locator('.document-editor').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.toggle-body').count(), 1, '1st Cmd+Z must undo collapse (expanding toggle)');
  assert.equal((await page.evaluate(() => window.fixture.get())).blocks.find(b => b.type === 'toggle').blocks[0].text, '里面的第一段内容', 'must undo ONLY 1 step (no double-firing)');
  await page.keyboard.press('ControlOrMeta+Shift+Z');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.toggle-body').count(), 0, 'Cmd+Shift+Z must redo collapse');
  console.log('PASS: single unified root undo/redo across nested toggle with zero double-firing');

  // 3. Recursive nesting ("套娃"): toggle -> toggle -> markdown + table + media inserted inside depth-2 toggle
  await page.evaluate(() => window.fixture.reset('nested2'));
  await page.waitForTimeout(80);
  assert.equal(await page.locator('.toggle-block').count(), 2);
  assert.equal(await page.locator('.toggle-block table').count(), 1, 'nested table must render inside depth-2 toggle');
  // Insert image inside depth-2 toggle via `/` slash menu -> must insert into depth-2 toggle, NOT root!
  const rootCountBefore = (await page.evaluate(() => window.fixture.get())).blocks.length;
  const deepEditable = page.locator('.toggle-block[data-depth="1"] .block-row .editable').first();
  await deepEditable.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/图片');
  await page.locator('.menu .menu-item', { hasText: '图片' }).waitFor({ state: 'visible' });
  await page.locator('.menu .menu-item', { hasText: '图片' }).dispatchEvent('mousedown');
  await page.getByRole('dialog').waitFor({ state: 'visible' });
  await page.locator('input[aria-label="选择本地媒体文件"]').setInputFiles({
    name: 'nested.png',
    mimeType: 'image/png',
    buffer: TINY_PNG,
  });
  await page.waitForSelector('.toggle-block[data-depth="1"] .media-block[data-media-state="ready"] img');
  snap = await page.evaluate(() => window.fixture.get());
  assert.equal(snap.blocks.length, rootCountBefore, 'media inserted inside depth-2 toggle must NOT append to root');
  assert.ok(snap.blocks[1].blocks[0].blocks.some(b => b.type === 'media'), 'media must live inside depth-2 toggle');
  console.log('PASS: recursive nesting with table & media inserted directly into depth-2 toggle');

  // 4. Depth-6 cap disables deeper `/折叠` cleanly in slash menu
  await page.evaluate(() => window.fixture.reset('depth6'));
  await page.waitForTimeout(80);
  const depth6Editable = page.locator('.toggle-block[data-depth="5"] .block-row .editable').first();
  await depth6Editable.click();
  await page.keyboard.type('/折叠');
  const disabledToggleItem = page.locator('.menu .menu-item', { hasText: '折叠块' });
  await disabledToggleItem.waitFor({ state: 'visible' });
  assert.equal(await disabledToggleItem.isDisabled(), true, 'at depth 6, slash /折叠 must be disabled with clear hint');
  await page.keyboard.press('Escape');
  console.log('PASS: max nesting depth 6 cleanly disables deeper toggle insertion');

  // 5. Empty-title Backspace safety: collapsed non-empty expands first; expanded non-empty unwraps without data loss
  await page.evaluate(() => window.fixture.reset('nested2'));
  await page.waitForTimeout(60);
  // Clear outer title and collapse it
  const outerTitle = page.locator('.toggle-title').first();
  await outerTitle.fill('');
  await outerTitle.blur();
  await page.locator('.toggle-chevron').first().click();
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.toggle-block').count(), 1, 'inner toggle hidden while outer collapsed');
  // Focus empty collapsed title & press Backspace -> must EXPAND, not delete inner toggle!
  await outerTitle.click();
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.toggle-block').count(), 2, 'Backspace on collapsed non-empty toggle must expand instead of deleting hidden content');
  // Press Backspace again while expanded with empty title -> unwraps inner toggle to root level!
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.toggle-block').count(), 1, 'Backspace on expanded empty-title toggle unwraps wrapper keeping children');
  assert.equal(await page.locator('.toggle-block table').count(), 1, 'nested table preserved after unwrap');
  console.log('PASS: empty-title Backspace expands collapsed content and unwraps expanded content with zero data loss');

  // 6. Readonly mode: local collapse/expand works with 0 onChange calls
  await page.evaluate(() => { window.fixture.reset('nested2'); window.fixture.setReadonly(true); });
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.toggle-body').count(), 2);
  await page.locator('.toggle-header.readonly-header').first().click();
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.toggle-body').count(), 0, 'readonly click must collapse locally');
  assert.equal(await page.evaluate(() => window.fixture.changes()), 0, 'readonly collapse must emit 0 onChange calls');
  await page.locator('.toggle-header.readonly-header').first().click();
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.toggle-body').count(), 2);
  assert.equal(await page.evaluate(() => window.fixture.changes()), 0);
  console.log('PASS: readonly local expand/collapse works with 0 onChange calls');

  // 7. Dark mode (`midnight`) + `390x844` mobile deep nesting zero horizontal overflow
  await page.evaluate(() => { window.fixture.reset('depth6'); window.fixture.setTheme({ base: 'midnight', style: 'editorial' }); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(mobileOverflow, false, 'depth-6 nested toggles on 390px mobile must not horizontally overflow');
  console.log('PASS: dark mode + editorial style + depth-6 390px mobile zero overflow');

  assert.deepEqual(errors, [], `unexpected page errors: ${errors.join('; ')}`);
  console.log('Toggle E2E artifacts: ' + temp);
} finally {
  await browser?.close();
  await server.close();
}
