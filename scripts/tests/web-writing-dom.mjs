// Creation/insertion UX regression. Own browser profile and loopback Vite only.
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
const artifacts = fs.mkdtempSync(path.join(os.tmpdir(), 'desk-tidy-writing-'));
const server = await createServer({ configFile: path.join(repo, 'apps/web/vite.config.js'), server: { port: 0, strictPort: false } });
let browser;
try {
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = []; page.on('pageerror', error => errors.push(String(error)));
  // Only inject a host acceptance failure; renderer DOM and interactions remain real.
  await page.route('**/src/workspace.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace('update(document) {', 'update(document) { if (window.rejectWritingChange) return false;') });
  });
  const records = () => page.evaluate(async () => { const { openLocalRepository } = await import('/src/data/indexeddb.js'); const repository = await openLocalRepository(); try { return await repository.list(); } finally { repository.close(); } });
  const save = async () => { await page.getByRole('button', { name: '保存', exact: true }).click(); await page.getByText('已保存到此浏览器', { exact: true }).first().waitFor(); };
  await page.goto(url); await page.getByRole('button', { name: '创建第一篇文档' }).click();
  const title = page.getByRole('textbox', { name: '文档标题' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '文档标题');
  assert.equal(await title.inputValue(), '');
  await title.fill('随手记录'); await title.press('Enter');
  let input = page.getByRole('textbox', { name: '编辑文字区块' });
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.ok((await input.boundingBox()).height < 80);
  assert.equal(await page.getByRole('button', { name: /开始书写|完成编辑|编辑文字/ }).count(), 0);
  await page.screenshot({ path: path.join(artifacts, 'new-document.png'), fullPage: true });
  console.log('PASS: new document focuses blank title; Enter enters a compact directly editable body');

  await input.press('/'); await page.getByRole('menu', { name: '插入内容' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  assert.equal(await input.inputValue(), '');
  for (let index = 0; index < 2; index++) {
    await input.press('/'); await page.getByRole('menuitem', { name: /文字/ }).click();
    assert.equal(await input.evaluate(el => el === document.activeElement), true);
  }
  await save(); assert.equal((await records())[0].document.blocks.length, 1);
  await input.dispatchEvent('compositionstart', { data: '' });
  await input.press('/'); assert.equal(await page.getByRole('menu').count(), 0);
  await input.dispatchEvent('compositionend', { data: '/' });
  await input.fill('');
  console.log('PASS: slash is transient, Escape restores focus, text reuses empty block, IME owns its keys');

  await input.press('/'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await page.getByRole('grid').waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-cell-position') === '0:0');
  assert.equal((await page.locator('[aria-label^="内容区块"]').count()), 1);
  await page.locator('[contenteditable="true"]:focus').fill('直接输入表格');
  await page.getByRole('button', { name: /继续书写/ }).click();
  input = page.getByRole('textbox', { name: '编辑文字区块' });
  assert.equal(await input.evaluate(el => el === document.activeElement), true);
  await input.fill('表格之后的文字'); await input.press('Control+Enter');
  await page.waitForFunction(() => document.activeElement?.tagName === 'TEXTAREA' && document.activeElement.value === '');
  await page.locator('textarea:focus').fill('最后的文字'); await save();
  let doc = (await records())[0].document;
  assert.deepEqual(doc.blocks.map(block => block.type), ['table', 'markdown', 'markdown']);
  assert.equal(doc.blocks[0].rows[0].cells[0].content, '直接输入表格');
  assert.equal(doc.blocks[1].text, '表格之后的文字'); assert.equal(doc.blocks[2].text, '最后的文字');
  console.log('PASS: keyboard table insertion replaces empty block, focuses first cell, and continues into text');

  await page.getByRole('button', { name: '区块 3 操作', exact: true }).click();
  await page.getByRole('menuitem', { name: '在上方插入', exact: true }).click();
  await page.getByRole('menuitem', { name: /表格/ }).click();
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-cell-position') === '0:0');
  await save(); doc = (await records())[0].document;
  assert.deepEqual(doc.blocks.map(block => block.type), ['table', 'markdown', 'table', 'markdown']);
  assert.equal(doc.blocks[1].text, '表格之后的文字'); assert.equal(doc.blocks[3].text, '最后的文字');
  console.log('PASS: insertion at an interior position preserves both neighboring blocks');

  const textBlock = page.getByRole('textbox', { name: '文字区块', exact: true }).last();
  await textBlock.click(); input = page.getByRole('textbox', { name: '编辑文字区块' });
  await page.evaluate(() => window.rejectWritingChange = true);
  await input.fill('宿主拒绝时保留草稿');
  await page.getByRole('button', { name: '在区块 4 插入内容', exact: true }).click();
  assert.equal(await page.getByRole('menu').count(), 0);
  assert.equal(await input.inputValue(), '宿主拒绝时保留草稿');
  assert.equal((await records())[0].document.blocks[3].text, '最后的文字');
  await page.evaluate(() => window.rejectWritingChange = false);
  await save(); assert.equal((await records())[0].document.blocks[3].text, '宿主拒绝时保留草稿');
  console.log('PASS: a rejected flush keeps draft and blocks insertion; retry succeeds');

  const lastSection = page.getByRole('region', { name: '内容区块 4', exact: true });
  const lastPreview = lastSection.getByRole('textbox', { name: '文字区块', exact: true });
  if (await lastPreview.count()) await lastPreview.click();
  input = lastSection.getByRole('textbox', { name: '编辑文字区块' });
  await input.fill('这是一段测试自动换行和高度适应的文字。'.repeat(20));
  const wide = await input.boundingBox();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => { const el = document.querySelector('textarea'); return el && el.scrollHeight <= el.clientHeight + 1; });
  assert.ok((await input.boundingBox()).height > wide.height);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await input.fill('在小屏幕上也能自然书写。'); await save();
  await page.getByRole('button', { name: '在区块 4 插入内容', exact: true }).click();
  const menu = page.getByRole('menu'); const box = await menu.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 391 && box.y + box.height <= 845);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 0);
  await page.screenshot({ path: path.join(artifacts, 'writing-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: path.join(artifacts, 'writing-desktop.png'), fullPage: true });
  await page.reload(); await page.getByRole('grid').first().waitFor();
  doc = (await records())[0].document; assert.equal(doc.blocks[3].text, '在小屏幕上也能自然书写。');
  assert.deepEqual(errors, []);
  console.log('PASS: text resizes after viewport change; mobile menu stays visible; all content survives reload');
  console.log(`Artifacts: ${artifacts}`);
} finally { await browser?.close(); await server.close(); }
