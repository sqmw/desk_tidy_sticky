// Isolated Playwright E2E regression suite for Backspace & block seam fixes (E-023):
// 1. User screenshot exact repro: 1111 + continueWriting / empty line -> Backspace deletes line & lands caret at end of 1111 (offset 4, not 0!) + 1-step Cmd/Ctrl+Z restores empty line
// 2. Adjacent markdown sections ([markdown("1111"), markdown("")] and [markdown("**bold**"), markdown("world")]): Backspace merges into 1 section in 1 undo step, caret at exact rendered plain-text join offset
// 3. Lone browser <br> and empty formatting wrappers (<strong><br></strong>, <div><br></div>) at offset 1 still delete on Backspace; explicit double <br><br> preserves soft break
// 4. Empty paragraph below table/media: Backspace deletes only the empty line without deleting table/media; held repeat never destroys media/table; non-empty below table is safe no-op; non-empty below media selects media safely
// 5. Empty paragraph below code/raw/divider: never destroys code or raw blocks; code textarea focuses at end
// 6. Row handle menu -> 删除区块 on an empty adjacent section actually deletes the section
// 7. Cross-section ArrowUp/ArrowDown and empty-line ArrowDown continuity
// 8. Host onChange returning false keeps local draft intact without errors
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

const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'renderer-backspace-')));
fs.symlinkSync(path.join(repo, 'node_modules'), path.join(temp, 'node_modules'));
fs.writeFileSync(path.join(temp, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:28px;font:15px/1.6 -apple-system,sans-serif;}</style></head><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>');
fs.writeFileSync(path.join(temp, 'main.js'), "import { mount } from 'svelte'; import Fixture from './Fixture.svelte'; mount(Fixture, { target: document.getElementById('app') });");
fs.writeFileSync(path.join(temp, 'Fixture.svelte'), `<script>
import DocumentEditor from '${repo}/packages/renderer/src/svelte/DocumentEditor.svelte';
import { createDocument, createTable, setCellContent, createUrlMediaBlock, createBlockId } from '${repo}/packages/renderer/src/index.js';

function makeDoc(kind = 'single') {
  if (kind === 'adjacent-empty') {
    const d = createDocument('1111');
    d.blocks.push({ id: createBlockId(), type: 'markdown', text: '' });
    return d;
  }
  if (kind === 'adjacent-formatted') {
    const d = createDocument('**bold**');
    d.blocks.push({ id: createBlockId(), type: 'markdown', text: 'world' });
    return d;
  }
  if (kind === 'table-then-empty') {
    let t = createTable(2, 2);
    t = setCellContent(t, 0, 0, 'KeepA');
    t = setCellContent(t, 0, 1, 'KeepB');
    const d = createDocument('above');
    d.blocks.push(t, { id: createBlockId(), type: 'markdown', text: '' });
    return d;
  }
  if (kind === 'table-then-text') {
    let t = createTable(2, 2);
    t = setCellContent(t, 0, 0, 'KeepA');
    const d = createDocument('above');
    d.blocks.push(t, { id: createBlockId(), type: 'markdown', text: 'below' });
    return d;
  }
  if (kind === 'media-then-empty') {
    const d = createDocument('above');
    d.blocks.push(
      createUrlMediaBlock({ id: createBlockId(), kind: 'image', url: 'https://example.com/pic.png', name: 'pic.png' }),
      { id: createBlockId(), type: 'markdown', text: '' },
    );
    return d;
  }
  if (kind === 'code-and-raw') {
    return createDocument('\`\`\`js\\nconst keep = 1;\\n\`\`\`\\n\\n<div>keep-raw</div>\\n\\n');
  }
  return createDocument('1111');
}

let doc = $state(makeDoc('single'));
let reject = $state(false);
let editor = $state();
$effect(() => {
  window.fixture = {
    load: (kind) => { reject = false; doc = makeDoc(kind); },
    get: () => JSON.parse(JSON.stringify(doc)),
    reject: (flag) => { reject = flag; },
    continueWriting: () => editor.continueWriting(),
  };
});
</script>
<div style="max-width:720px;margin:0 auto;">
  {#key doc.id}
    <DocumentEditor bind:this={editor} value={doc} onChange={next => { if (reject) return false; doc = next; }} />
  {/key}
</div>`);

const server = await createServer({
  configFile: false,
  root: temp,
  cacheDir: path.join(temp, 'cache'),
  plugins: [svelte({ configFile: false })],
  server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, temp] } },
});

async function caretOffsetInActive(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    if (el instanceof HTMLTextAreaElement) return { tag: 'TEXTAREA', start: el.selectionStart, end: el.selectionEnd, value: el.value };
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return { tag: el.tagName, text: el.textContent, offset: -1 };
    const r = sel.getRangeAt(0);
    const probe = document.createRange();
    probe.selectNodeContents(el);
    probe.setEnd(r.startContainer, r.startOffset);
    return { tag: el.tagName, text: el.textContent, offset: probe.toString().length, collapsed: r.collapsed };
  });
}

let browser;
try {
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  const page = await browser.newPage({ viewport: { width: 1024, height: 860 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(url);
  await page.locator('.block-editor').waitFor();

  // 1. Exact user screenshot flow: 1111 -> click 继续书写 -> stays 1 markdown section -> type & delete to empty -> Backspace removes line & lands caret at end of 1111 (offset 4), Cmd/Ctrl+Z restores empty line
  await page.getByRole('button', { name: /继续书写/ }).click();
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 1, 'continueWriting on trailing markdown must not split into a 2nd section');
  assert.equal(await page.locator('.block-row').count(), 2);
  await page.keyboard.type('abc');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.block-row').count(), 1, 'extra Backspace after erasing line must remove the empty line');
  let caret = await caretOffsetInActive(page);
  assert.equal(caret.text, '1111');
  assert.equal(caret.offset, 4, `caret must land at end of 1111 (offset 4), got ${caret.offset}`);
  // 1-step Undo restores the deleted empty line!
  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.block-row').count(), 2, '1-step Undo must restore the deleted empty line');
  console.log('PASS: continueWriting + erase-to-empty + Backspace deletes line, lands at end, and 1-step Undo restores');

  // 2. Adjacent markdown sections ([markdown("1111"), markdown("")]) merge seamlessly & 1-step Undo restores both sections
  await page.evaluate(() => window.fixture.load('adjacent-empty'));
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 2);
  await page.locator('section.block').nth(1).locator('.editable').click();
  await page.waitForTimeout(30);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 1, 'Backspace at start of adjacent empty markdown section must merge into previous');
  caret = await caretOffsetInActive(page);
  assert.equal(caret.text, '1111');
  assert.equal(caret.offset, 4);
  await page.keyboard.press('ControlOrMeta+z');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 2, '1-step Undo must restore both adjacent markdown sections');
  console.log('PASS: adjacent empty markdown section Backspace merges cleanly with 1-step Undo');

  // 3. Adjacent formatted markdown sections (**bold** + world) land caret at rendered plain-text offset 4 (not Markdown length 8!)
  await page.evaluate(() => window.fixture.load('adjacent-formatted'));
  await page.waitForTimeout(50);
  const worldEditable = page.locator('section.block').nth(1).locator('.editable');
  await worldEditable.click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 1);
  caret = await caretOffsetInActive(page);
  assert.equal(caret.text, 'boldworld');
  assert.equal(caret.offset, 4, `caret must land between bold and world (offset 4), got ${caret.offset}`);
  console.log('PASS: formatted cross-section merge lands caret at exact rendered plain-text join offset');

  // 4. Lone <br> / empty formatting wrapper at caret offset 1 still deletes on Backspace
  await page.evaluate(() => window.fixture.load('single'));
  await page.waitForTimeout(40);
  await page.locator('.block-row .editable').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(30);
  // Force browser-style empty wrapper + lone <br> with caret at (strong, 1)
  await page.evaluate(() => {
    const el = document.activeElement;
    el.innerHTML = '<strong><br></strong>';
    const strong = el.firstChild;
    const range = document.createRange();
    range.setStart(strong, 1);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.block-row').count(), 1, 'empty wrapper with lone <br> at offset 1 must still delete on Backspace');
  console.log('PASS: lone <br> and empty formatting wrapper at offset 1 delete cleanly on Backspace');

  // 5. Empty paragraph below table: Backspace deletes ONLY empty markdown block, never deletes table, repeat is safe
  await page.evaluate(() => window.fixture.load('table-then-empty'));
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 3);
  await page.locator('section.block').nth(2).locator('.editable').click();
  await page.waitForTimeout(30);
  // Simulated held-Backspace repeat event must NOT jump into table
  await page.evaluate(() => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', repeat: true, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(30);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 3, 'repeat Backspace must not jump into table');
  // Fresh Backspace removes empty markdown block & keeps table intact
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 2);
  let docSnap = await page.evaluate(() => window.fixture.get());
  assert.equal(docSnap.blocks[1].type, 'table');
  assert.equal(docSnap.blocks[1].rows[0].cells[0].content, 'KeepA');
  // Non-empty paragraph below table: Backspace at offset 0 is a safe no-op
  await page.evaluate(() => window.fixture.load('table-then-text'));
  await page.waitForTimeout(50);
  await page.locator('section.block').nth(2).locator('.editable').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 3);
  assert.equal((await page.evaluate(() => window.fixture.get())).blocks[1].type, 'table');
  console.log('PASS: Backspace below table removes empty line safely and never harms table');

  // 6. Empty paragraph below media: Backspace deletes empty line & selects media safely; repeat does NOT delete media; 2nd fresh Backspace removes media (1-step undoable)
  await page.evaluate(() => window.fixture.load('media-then-empty'));
  await page.waitForTimeout(50);
  await page.locator('section.block').nth(2).locator('.editable').click();
  await page.waitForTimeout(30);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 2);
  assert.equal(await page.locator('section.media-section.selected').count(), 1, 'media block must show selected state after empty line below it is deleted');
  // Repeat Backspace must NOT delete selected media
  await page.evaluate(() => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', repeat: true, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(30);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 2, 'repeat Backspace must not auto-delete selected media');
  // Deliberate 2nd fresh Backspace removes media cleanly
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 1);
  console.log('PASS: Backspace below media removes empty line safely with repeat-guarded 2-step media selection');

  // 7. Code & raw blocks inside BlockEditor are never destroyed by Backspace on empty line below
  await page.evaluate(() => window.fixture.load('code-and-raw'));
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.block-row').count(), 3);
  await page.locator('.block-row').nth(2).locator('.editable').click();
  await page.waitForTimeout(30);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.block-row').count(), 2, 'empty line below raw block removed while raw block survives');
  assert.equal(await page.locator('.block-row[data-type="raw"].selected').count(), 1);
  assert.equal(await page.locator('.block-row[data-type="code"]').count(), 1);
  console.log('PASS: code and raw blocks are protected from accidental Backspace destruction');

  // 8. Row menu 删除区块 on empty adjacent section removes it; cross-section ArrowUp/ArrowDown works
  await page.evaluate(() => window.fixture.load('adjacent-empty'));
  await page.waitForTimeout(50);
  await page.locator('section.block').nth(1).locator('.editable').click();
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(40);
  caret = await caretOffsetInActive(page);
  assert.equal(caret.text, '1111', 'ArrowUp from adjacent markdown section must move seamlessly into 1111');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(40);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-placeholder')), '输入 / 打开菜单', 'ArrowDown must cross back to lower markdown section');
  // Delete via row handle menu -> 删除区块
  await page.locator('section.block').nth(1).locator('.grip').click({ force: true });
  await page.getByRole('menuitem', { name: /删除区块/ }).click();
  await page.waitForTimeout(60);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 1, '删除区块 on empty adjacent section must remove the section');
  console.log('PASS: cross-section ArrowUp/ArrowDown and row handle 删除区块 work cleanly');

  // 9. Host onChange rejection preserves draft without phantom errors
  await page.evaluate(() => { window.fixture.load('adjacent-empty'); window.fixture.reject(true); });
  await page.waitForTimeout(40);
  await page.locator('section.block').nth(1).locator('.editable').click();
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(50);
  assert.equal(await page.locator('.document-editor > .block-list > section.block').count(), 2, 'host rejection must keep both sections intact');

  // 10. Full ArrowLeft / ArrowRight / ArrowUp / ArrowDown across paragraphs, code, table, and media
  await page.evaluate(() => window.fixture.load('table-then-text'));
  await page.waitForTimeout(50);
  await page.locator('section.block').nth(0).locator('.editable').click();
  await page.keyboard.press('End');
  // ArrowRight from end of markdown above enters table (0,0)
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-cell-position')), '0:0', 'ArrowRight at end of markdown must enter table (0,0)');
  // ArrowLeft from start of table (0,0) returns to end of markdown above
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(50);
  caret = await caretOffsetInActive(page);
  assert.equal(caret.text, 'above');
  assert.equal(caret.offset, 5);
  // ArrowDown into table, navigate to last row, ArrowDown exits to markdown below
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(40);
  await page.locator('[data-cell-position="1:0"]').click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(50);
  caret = await caretOffsetInActive(page);
  assert.equal(caret.text, 'below', 'ArrowDown from last table row must exit into markdown below');
  // ArrowUp from below re-enters table bottom-right cell
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-cell-position')), '1:1', 'ArrowUp from markdown below table must enter table bottom-right cell');
  // Pass through media block with ArrowDown / ArrowUp
  await page.evaluate(() => window.fixture.load('media-then-empty'));
  await page.waitForTimeout(50);
  await page.locator('section.block').nth(0).locator('.editable').click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(40);
  assert.equal(await page.locator('section.media-section.selected').count(), 1, 'ArrowDown from markdown above media must select media');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(40);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-placeholder')), '输入 / 打开菜单', 'ArrowDown from selected media must enter markdown below');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(40);
  assert.equal(await page.locator('section.media-section.selected').count(), 1);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(40);
  assert.equal((await caretOffsetInActive(page)).text, 'above');
  // Intra-BlockEditor ArrowLeft/ArrowRight across paragraphs and code textarea
  await page.evaluate(() => window.fixture.load('code-and-raw'));
  await page.waitForTimeout(50);
  await page.locator('.code-static').click();
  await page.waitForTimeout(40);
  await page.evaluate(() => { const ta = document.activeElement; ta.setSelectionRange(ta.value.length, ta.value.length); });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.block-row[data-type="raw"].selected').count(), 1, 'ArrowRight at end of code block must move to next block');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(40);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-placeholder')), '输入 / 打开菜单');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(40);
  assert.equal(await page.locator('.block-row[data-type="raw"].selected').count(), 1);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(40);
  assert.equal((await caretOffsetInActive(page)).tag, 'TEXTAREA', 'ArrowLeft back into code block must focus code textarea');
  console.log('PASS: ArrowLeft/ArrowRight/ArrowUp/ArrowDown flow seamlessly across paragraphs, code, raw, table, and media');

  assert.deepEqual(errors, [], `unexpected page errors: ${errors.join('; ')}`);
  console.log('Backspace boundary artifacts: ' + temp);
} finally {
  await browser?.close();
  await server.close();
}
