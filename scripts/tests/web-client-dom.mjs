// Isolated browser profiles and a loopback server; never touch the user's database.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(process.env.BROWSER_TEST_NODE_MODULES ? path.join(process.env.BROWSER_TEST_NODE_MODULES, 'package.json') : path.join(repo, 'package.json'));
const { chromium } = require('playwright');
const artifacts = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-tidy-web-browser-'));
const server = await createServer({ configFile: path.join(repo, 'apps/web/vite.config.js'), server: { port: 0, strictPort: false } });
let browser;
try {
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('dialog', dialog => dialog.accept());
  const saved = () => page.getByText('已保存到此浏览器', { exact: true }).first().waitFor();
  const records = () => page.evaluate(async () => { const { openLocalRepository } = await import('/src/data/indexeddb.js'); const db = await openLocalRepository(); try { return await db.list(); } finally { db.close(); } });
  await page.goto(url); await page.getByRole('button', { name: '创建第一篇文档' }).click();
  const title = page.getByRole('textbox', { name: '文档标题', exact: true });
  await title.fill('产品规划');
  await title.press('Enter');
  await page.getByRole('textbox', { name: '编辑文字区块' }).fill('# 规划\n\n这是一篇真正保存在资料库中的文档。');
  await page.getByRole('button', { name: '在区块 1 插入内容', exact: true }).click();
  await page.getByRole('menuitem', { name: /表格/ }).click();
  const grid = page.getByRole('grid', { name: '可编辑表格' }); await grid.waitFor();
  const cell = grid.locator('[data-cell-position="0:0"]');
  await cell.click(); await cell.fill('里程碑线索');
  await page.getByRole('button', { name: '保存', exact: true }).click(); await saved();
  const first = (await records())[0]; assert.equal(first.document.blocks.length, 2);
  assert.equal(first.document.blocks[0].text, '# 规划\n\n这是一篇真正保存在资料库中的文档。');
  assert.equal(first.document.blocks[1].rows[0].cells[0].content, '里程碑线索');
  await page.reload(); await grid.waitFor(); assert.equal(await title.inputValue(), '产品规划'); assert.equal(await cell.innerText(), '里程碑线索');
  console.log('PASS: multi-block document, table, save, reload and hash deep link');
  await page.screenshot({ path: path.join(artifacts, 'document-desktop.png'), fullPage: true });

  await title.fill('产品规划 · 自动保存');
  await page.getByText('待保存', { exact: true }).waitFor(); await saved();
  assert.equal((await records()).find(record => record.id === first.id).document.title, '产品规划 · 自动保存');
  await title.fill('产品规划'); await saved();
  await title.dispatchEvent('compositionstart', { data: '' });
  await page.getByRole('button', { name: '个人空间', exact: true }).click();
  assert.equal(await title.inputValue(), '产品规划');
  await title.dispatchEvent('compositionend', { data: '' });
  await page.getByRole('button', { name: '保存', exact: true }).click();
  console.log('PASS: debounced autosave persists without a button; title composition blocks navigation');

  // Multiple dirty child editors must be flushed against the latest accepted snapshot.
  await page.getByRole('textbox', { name: '文字区块', exact: true }).click();
  await page.getByRole('textbox', { name: '编辑文字区块' }).fill('文字与表格同时修改');
  await cell.click(); await cell.fill('表格新内容');
  await page.getByRole('button', { name: '保存', exact: true }).click(); await saved();
  let doc = (await records()).find(record => record.id === first.id).document;
  assert.equal(doc.blocks[0].text, '文字与表格同时修改'); assert.equal(doc.blocks[1].rows[0].cells[0].content, '表格新内容');
  console.log('PASS: flush across text and table preserves both drafts');

  await page.getByRole('button', { name: '区块 1 操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '下移区块', exact: true }).click();
  await page.getByRole('button', { name: '区块 1 操作', exact: true }).click();
  await page.getByRole('menuitem', { name: /移除区块/ }).click();
  await page.getByRole('button', { name: '撤销移除', exact: true }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click(); await saved();
  doc = (await records()).find(record => record.id === first.id).document;
  assert.equal(doc.blocks[0].type, 'table'); assert.equal(doc.blocks[0].rows[0].cells[0].content, '表格新内容');
  console.log('PASS: block reorder and reversible removal preserve content');

  // Composition must prevent navigation even before the first input.
  await title.click();
  await page.getByRole('textbox', { name: '文字区块', exact: true }).click();
  const textarea = page.getByRole('textbox', { name: '编辑文字区块' });
  await textarea.dispatchEvent('compositionstart', { data: '' });
  await page.getByRole('button', { name: '个人空间', exact: true }).click();
  assert.equal(await title.inputValue(), '产品规划'); await page.getByRole('alert').filter({ hasText: '输入' }).first().waitFor();
  await textarea.dispatchEvent('compositionend', { data: '' });
  await title.click();
  console.log('PASS: in-progress composition prevents leaving the document');

  await page.getByRole('button', { name: '收藏文档', exact: true }).click();
  await page.getByRole('button', { name: '移入回收站', exact: true }).click();
  await page.getByRole('button', { name: '恢复文档', exact: true }).waitFor();
  assert.equal(await title.getAttribute('readonly'), '');
  await page.getByRole('button', { name: '恢复文档', exact: true }).click();
  await page.getByRole('button', { name: '个人空间', exact: true }).click();
  await page.getByRole('searchbox', { name: '搜索文档' }).fill('表格新内容');
  await page.getByRole('button', { name: /产品规划.*表格新内容/ }).last().waitFor();
  await page.screenshot({ path: path.join(artifacts, 'library-desktop.png'), fullPage: true });
  console.log('PASS: favorite, trash, restore and full-text search including table cells');

  await page.getByRole('button', { name: /产品规划.*表格新内容/ }).last().click();
  const other = await context.newPage(); await other.goto(`${url}/#${first.id}`);
  await other.getByRole('textbox', { name: '文档标题' }).waitFor();
  await title.fill('标签页 A'); await page.getByRole('button', { name: '保存', exact: true }).click(); await saved();
  await other.getByRole('textbox', { name: '文档标题' }).fill('标签页 B 草稿');
  await other.getByRole('button', { name: '保存', exact: true }).click();
  await other.getByRole('alert').filter({ hasText: '其他页面' }).waitFor();
  assert.equal((await records()).find(record => record.id === first.id).document.title, '标签页 A');
  await other.getByRole('button', { name: '另存副本', exact: true }).click();
  await other.getByRole('textbox', { name: '文档标题' }).filter({ visible: true }).waitFor();
  await other.waitForFunction(() => document.querySelector('[aria-label="文档标题"]')?.value.includes('副本'));
  assert.equal((await records()).length, 2);
  console.log('PASS: real IndexedDB revision conflict and recovery copy keep both versions');

  // Two truly concurrent readwrite transactions: exactly one accepted revision.
  const atomic = await page.evaluate(async id => {
    const { openLocalRepository } = await import('/src/data/indexeddb.js');
    const left = await openLocalRepository(), right = await openLocalRepository();
    try { const record = await left.get(id); return (await Promise.allSettled([left.save(record.document, record.revision), right.save(record.document, record.revision)])).map(item => item.status); }
    finally { left.close(); right.close(); }
  }, first.id);
  assert.deepEqual(atomic.sort(), ['fulfilled', 'rejected']);
  console.log('PASS: concurrent CAS writes are atomic across independent database connections');

  await page.getByRole('button', { name: '个人空间', exact: true }).click();
  const countBefore = (await records()).length;
  await page.getByLabel('导入文档文件').setInputFiles({ name: 'future.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...first.document, version: 99 })) });
  await page.getByRole('alert').filter({ hasText: '版本' }).waitFor();
  assert.equal((await records()).length, countBefore);
  await page.getByLabel('导入文档文件').setInputFiles({ name: '每日记录.md', mimeType: 'text/markdown', buffer: Buffer.from('# 今日\n\n保持专注。') });
  await page.waitForFunction(() => document.querySelector('[aria-label="文档标题"]')?.value === '每日记录');
  const downloadEvent = page.waitForEvent('download'); await page.getByRole('button', { name: '导出', exact: true }).click();
  const download = await downloadEvent; await download.saveAs(path.join(artifacts, 'export.json'));
  const exported = JSON.parse(fs.readFileSync(path.join(artifacts, 'export.json'), 'utf8')); assert.equal(exported.blocks[0].text, '# 今日\n\n保持专注。');
  console.log('PASS: invalid import preserves library; Markdown import and full JSON export');

  await page.evaluate(() => {
    window.originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function() { throw new DOMException('test quota', 'QuotaExceededError'); };
  });
  await title.fill('保存失败仍保留');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByRole('alert').first().waitFor();
  await page.getByRole('button', { name: '个人空间', exact: true }).click();
  assert.equal(await title.inputValue(), '保存失败仍保留');
  assert.equal((await records()).find(record => record.id === exported.id).document.title, '每日记录');
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.originalPut; });
  await page.getByRole('button', { name: '保存', exact: true }).click(); await saved();
  assert.equal((await records()).find(record => record.id === exported.id).document.title, '保存失败仍保留');
  console.log('PASS: transaction abort preserves draft, blocks navigation, and retry persists it');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '打开导航' }).click(); await page.getByRole('button', { name: '全部文档', exact: false }).first().click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
  await page.screenshot({ path: path.join(artifacts, 'library-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: '打开导航' }).click();
  await page.getByRole('button', { name: /标签页 A/ }).first().click();
  await page.getByRole('grid').waitFor(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
  await page.screenshot({ path: path.join(artifacts, 'document-mobile.png'), fullPage: true });
  console.log('PASS: 390px navigation and document viewport have no page overflow');
  await page.getByRole('button', { name: '打开导航' }).click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '打开导航');
  assert.equal(await page.locator('.sidebar').getAttribute('inert'), '');
  console.log('PASS: mobile drawer closes with Escape and restores keyboard focus');
  assert.deepEqual(errors, []);
  console.log(`Artifacts: ${artifacts}`);
} finally { await browser?.close(); await server.close(); }
