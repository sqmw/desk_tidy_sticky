// Isolated browser context and loopback server. Never opens application note data.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(path.join(repo, 'package.json'));
const browserRequire = process.env.BROWSER_TEST_NODE_MODULES
  ? createRequire(path.join(process.env.BROWSER_TEST_NODE_MODULES, 'package.json')) : require;
const { chromium } = browserRequire('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const artifacts = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'desk-tidy-renderer-browser-')));
const server = await createServer({
  configFile: path.join(repo, 'examples/renderer-web/vite.config.js'),
  server: { host: '127.0.0.1', port: 0 },
});
const KEY = 'desk-tidy-renderer:web-demo:v1';
let browser;
try {
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('dialog', dialog => dialog.accept());
  const table = page.getByRole('table', { name: '可编辑表格' });
  const cell = (r, c) => table.locator(`[data-cell-position="${r}:${c}"]`);
  const draft = () => table.locator('textarea');
  const save = () => page.getByRole('button', { name: '保存文档', exact: true }).click();
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
  const reset = async () => {
    await page.evaluate(key => localStorage.removeItem(key), KEY);
    await page.reload(); await table.waitFor();
  };
  const paste = async (text, html = '') => {
    const target = await draft().count() ? draft() : table;
    await target.evaluate((element, data) => {
      const transfer = new DataTransfer(); transfer.setData('text/plain', data.text);
      if (data.html) transfer.setData('text/html', data.html);
      element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
    }, { text, html });
  };
  await page.goto(url); await table.waitFor();
  await page.screenshot({ path: path.join(artifacts, 'editor-desktop.png'), fullPage: true });

  await cell(1, 0).click(); await draft().fill('写入 **自研核心**'); await save();
  assert.equal((await saved()).blocks[1].rows[1].cells[0].content, '写入 **自研核心**');
  await page.reload(); await table.waitFor();
  assert.match(await cell(1, 0).innerText(), /自研核心/);
  console.log('PASS: real cell edit, flush on save and reload preserve content');

  await cell(1, 0).click(); await cell(1, 1).click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: '合并选区', exact: true }).click();
  assert.equal(await table.locator('[colspan="2"]').count(), 1);
  await save(); const merged = (await saved()).blocks[1];
  assert.match(merged.rows[1].cells[0].content, /自研核心/);
  assert.match(merged.rows[1].cells[0].content, /周一/);
  assert.equal(merged.rows[1].cells[1], null);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  assert.equal(await table.locator('[colspan="2"]').count(), 0);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  assert.equal(await table.locator('[colspan="2"]').count(), 1);
  await page.getByRole('button', { name: '拆分单元格', exact: true }).click();
  assert.equal(await table.locator('[colspan="2"]').count(), 0);
  await save(); assert.equal((await saved()).blocks[1].rows[1].cells[1].content, '');
  console.log('PASS: rectangular selection, content-preserving merge, undo/redo and split');

  await reset(); await cell(1, 0).click(); await draft().fill('刚输入后删除，可撤销恢复');
  await page.getByText('行与列', { exact: true }).click();
  await page.getByRole('button', { name: '删除当前行', exact: true }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await save(); assert.equal((await saved()).blocks[1].rows[1].cells[0].content, '刚输入后删除，可撤销恢复');
  await page.getByText('行与列', { exact: true }).click();
  await page.getByLabel('当前列宽（像素）').fill('240'); await page.getByLabel('当前列宽（像素）').press('Tab');
  await save(); await page.reload(); await table.waitFor();
  assert.equal((await saved()).blocks[1].columns[0].width, 240);
  console.log('PASS: undo deletion restores the latest draft; column width survives reopening');

  await reset(); await cell(4, 3).click();
  await paste('  left \t\t right \nsecond\t**strong**\tlast'); await save();
  const expanded = (await saved()).blocks[1];
  assert.equal(expanded.rows.length, 6); assert.equal(expanded.columns.length, 6);
  assert.deepEqual(expanded.rows[4].cells.slice(3).map(c => c.content), ['  left ', '', ' right ']);
  assert.equal(expanded.rows[5].cells[4].content, '\\*\\*strong\\*\\*');
  assert.equal(await cell(5, 4).innerText(), '**strong**');
  await page.getByRole('button', { name: '撤销', exact: true }).click(); await save();
  assert.equal((await saved()).blocks[1].columns.length, 4);
  console.log('PASS: TSV rectangle expands without trimming blanks; one undo restores shape');

  await cell(1, 0).click();
  await paste('', '<table><tr><td><b>Bold</b></td><td>  kept <script>window.injected=true</script><a href="javascript:alert(1)">link</a></td><td><a href="https://example.com">arr[0]</a></td><td>**literal**</td></tr></table>');
  await save(); const htmlTable = (await saved()).blocks[1];
  assert.equal(htmlTable.rows[1].cells[0].content, '**Bold**');
  assert.equal(htmlTable.rows[1].cells[1].content, '  kept link');
  assert.equal(htmlTable.rows[1].cells[2].content, '[arr\\[0\\]](https://example.com/)');
  assert.match(await cell(1, 2).innerText(), /arr\[0\]/);
  assert.equal(await cell(1, 3).innerText(), '**literal**');
  assert.equal(await page.evaluate(() => window.injected), undefined);
  const beforeRejected = JSON.stringify(htmlTable);
  await cell(2, 0).click(); await paste('', '<table><tr><td colspan="2">unsupported span</td></tr></table>');
  await page.getByRole('alert').filter({ hasText: '合并单元格' }).waitFor();
  await save(); assert.equal(JSON.stringify((await saved()).blocks[1]), beforeRejected);
  console.log('PASS: HTML whitelist keeps basic formatting; unsupported merged HTML is atomic');

  await reset(); await cell(1, 0).click(); await draft().fill('不会被吞掉的草稿');
  await page.evaluate(() => {
    window.originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) { if (key === 'desk-tidy-renderer:web-demo:v1') throw new Error('模拟存储空间不足'); return window.originalSetItem.call(this, key, value); };
  });
  await save(); await page.getByRole('alert').filter({ hasText: '模拟存储空间不足' }).waitFor();
  assert.match(await cell(1, 0).innerText(), /不会被吞掉/);
  await page.getByRole('button', { name: '打开示例', exact: true }).click();
  await page.getByRole('dialog').waitFor(); await page.getByRole('button', { name: '取消', exact: true }).click();
  assert.match(await cell(1, 0).innerText(), /不会被吞掉/);
  await page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem; }); await save();
  assert.equal((await saved()).blocks[1].rows[1].cells[0].content, '不会被吞掉的草稿');
  console.log('PASS: storage failure retains edits; document switch asks; retry persists');

  const previous = JSON.stringify(await saved());
  await page.getByLabel('打开文档文件', { exact: true }).setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{broken') });
  await page.getByRole('alert').filter({ hasText: 'JSON' }).waitFor();
  assert.equal(JSON.stringify(await saved()), previous);
  console.log('PASS: invalid document import does not replace current content');

  await page.getByRole('button', { name: '阅读', exact: true }).click();
  assert.equal(await page.getByRole('table', { name: '只读表格' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: '合并选区', exact: true }).count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(artifacts, 'editor-mobile-read.png'), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  console.log('PASS: read-only mode and narrow viewport contain wide-table overflow');
  assert.deepEqual(errors, []);
  console.log('Browser artifacts: ' + artifacts);
} finally { await browser?.close(); await server.close(); }
