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
  const table = page.getByRole('grid', { name: '可编辑表格' });
  const cell = (r, c) => table.locator(`[data-cell-position="${r}:${c}"]`);
  const draft = () => table.locator('[contenteditable="true"]:focus');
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

  await page.getByRole('button', { name: '编辑文字', exact: true }).first().click();
  await page.getByRole('textbox', { name: '编辑文字区块' }).fill('discard source draft');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  assert.equal(await page.getByText('discard source draft', { exact: true }).count(), 0);

  const geometry = [];
  for (const [r, c] of [[1, 0], [1, 2], [4, 3]]) {
    await page.getByRole('textbox', { name: '文档标题', exact: true }).click();
    const before = await table.boundingBox(), cellBefore = await cell(r, c).boundingBox();
    const html = await cell(r, c).innerHTML();
    await cell(r, c).evaluate(el => { window.geometryCell = el; });
    await cell(r, c).click();
    const after = await table.boundingBox(), cellAfter = await cell(r, c).boundingBox();
    for (const key of ['x', 'y', 'width', 'height']) { assert.ok(Math.abs(before[key] - after[key]) <= 1, `table ${key} moved on focus`); assert.ok(Math.abs(cellBefore[key] - cellAfter[key]) <= 1, `cell ${key} changed on focus`); }
    assert.equal(await cell(r, c).evaluate(el => el === window.geometryCell), true);
    assert.equal(await cell(r, c).innerHTML(), html);
    geometry.push({ cell: [r, c], before, after });
  }
  await page.screenshot({ path: path.join(artifacts, 'editor-focused.png'), fullPage: true });
  fs.writeFileSync(path.join(artifacts, 'focus-geometry.json'), JSON.stringify(geometry, null, 2));
  console.log('PASS: plain, formatted and empty cells keep the same DOM, size and table position on focus');

  await save();
  await cell(1, 0).click(); await draft().fill('写入 自研核心');
  await page.getByText('有未保存的修改', { exact: true }).waitFor();
  await cell(1, 0).evaluate(el => { const range = document.createRange(); range.setStart(el.firstChild, 3); range.setEnd(el.firstChild, 7); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); });
  await page.getByRole('button', { name: '粗体', exact: true }).click(); await save();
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
  await page.getByRole('button', { name: '拆分', exact: true }).click();
  assert.equal(await table.locator('[colspan="2"]').count(), 0);
  await save(); assert.equal((await saved()).blocks[1].rows[1].cells[1].content, '');
  console.log('PASS: rectangular selection, content-preserving merge, undo/redo and split');

  await reset(); await cell(1, 0).click(); await cell(1, 1).click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: '合并选区', exact: true }).click();
  await cell(1, 0).click(); assert.equal(await page.getByRole('button', { name: '粗体', exact: true }).isDisabled(), false);
  await cell(1, 0).press('Escape');
  const copied = await table.evaluate(element => { const data = new DataTransfer(); element.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: data })); return Object.fromEntries([...data.types].map(type => [type, data.getData(type)])); });
  assert.ok(copied['application/x-desk-tidy-table+json']);
  await cell(4, 0).click();
  await cell(4, 0).evaluate((element, contents) => { const data = new DataTransfer(); for (const [type, text] of Object.entries(contents)) data.setData(type, text); element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })); }, copied);
  await save(); const copiedTable = (await saved()).blocks[1];
  assert.equal(copiedTable.rows[4].cells[0].colSpan, 2); assert.equal(copiedTable.rows[4].cells[1], null);
  assert.equal(copiedTable.rows[4].cells[0].content, copiedTable.rows[1].cells[0].content);
  assert.notEqual(copiedTable.rows[4].cells[0].id, copiedTable.rows[1].cells[0].id);
  await cell(4, 0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /清空选区内容/ }).click(); await save();
  assert.equal((await saved()).blocks[1].rows[4].cells[0].content, '');
  await page.getByRole('button', { name: '撤销', exact: true }).click(); await save();
  assert.equal((await saved()).blocks[1].rows[4].cells[0].content, copiedTable.rows[4].cells[0].content);
  console.log('PASS: merged-cell formatting stays enabled; structured copy/paste and contextual clear preserve spans and undo');

  await reset(); await cell(1, 0).click(); await draft().fill('刚输入后删除，可撤销恢复');
  await page.getByText('行与列', { exact: true }).click();
  await page.getByRole('button', { name: '删除行', exact: true }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await save(); assert.equal((await saved()).blocks[1].rows[1].cells[0].content, '刚输入后删除，可撤销恢复');
  await page.getByText('表格设置', { exact: true }).click();
  await page.getByLabel('当前列宽（像素）').fill('240'); await page.getByLabel('当前列宽（像素）').press('Tab');
  await save(); await page.reload(); await table.waitFor();
  assert.equal((await saved()).blocks[1].columns[0].width, 240);
  console.log('PASS: undo deletion restores the latest draft; column width survives reopening');

  await reset(); await page.getByRole('button', { name: '选择第 2 行', exact: true }).click();
  await page.getByText('行与列', { exact: true }).click(); await page.getByRole('button', { name: '复制行', exact: true }).click(); await save();
  assert.equal((await saved()).blocks[1].rows.length, 6);
  assert.deepEqual((await saved()).blocks[1].rows[1].cells.map(c => c.content), (await saved()).blocks[1].rows[2].cells.map(c => c.content));
  await page.getByRole('button', { name: '选择第 2 列', exact: true }).click();
  await page.getByText('行与列', { exact: true }).click(); await page.getByRole('button', { name: '复制列', exact: true }).click(); await save();
  assert.equal((await saved()).blocks[1].columns.length, 5);
  const handle = page.getByRole('slider', { name: '拖动第 1 列宽', exact: true });
  const bounds = await handle.boundingBox(); const originalWidth = (await saved()).blocks[1].columns[0].width;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2); await page.mouse.down(); await page.mouse.move(bounds.x + bounds.width / 2 + 60, bounds.y + bounds.height / 2, { steps: 6 }); await page.mouse.up(); await save();
  assert.equal((await saved()).blocks[1].columns[0].width, originalWidth + 60);
  await page.getByRole('button', { name: '撤销', exact: true }).click(); await save(); assert.equal((await saved()).blocks[1].columns[0].width, originalWidth);
  console.log('PASS: row/column selection and duplication; dragging width is one reversible transaction');

  await reset(); await cell(1, 0).click();
  await cell(1, 0).evaluate(el => { const range = document.createRange(); range.selectNodeContents(el); range.collapse(true); const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range); });
  await cell(1, 0).press('ArrowLeft');
  assert.equal(await cell(1, 0).evaluate(el => { const range = getSelection().getRangeAt(0); const prefix = document.createRange(); prefix.selectNodeContents(el); prefix.setEnd(range.startContainer, range.startOffset); return prefix.toString().length; }), 0);
  await cell(1, 0).fill('first'); await cell(1, 0).press('End'); await cell(1, 0).press('Shift+Enter'); await page.keyboard.type('second'); await cell(1, 0).press('Tab');
  assert.equal(await cell(1, 1).evaluate(el => el === document.activeElement), true);
  await save(); assert.equal((await saved()).blocks[1].rows[1].cells[0].content, 'first\nsecond');
  await cell(4, 3).click(); await cell(4, 3).press('Tab');
  assert.equal(await cell(5, 0).evaluate(el => el === document.activeElement), true); await save();
  assert.equal((await saved()).blocks[1].rows.length, 6);
  await cell(0, 0).click(); await cell(0, 0).press('Shift+Tab');
  assert.equal(await cell(0, 0).evaluate(el => el === document.activeElement), false);
  await cell(1, 0).click(); await cell(1, 0).fill('native undo draft');
  const intercepted = await cell(1, 0).evaluate(el => { const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'historyUndo' }); el.dispatchEvent(event); return event.defaultPrevented; });
  assert.equal(intercepted, true); assert.equal(await cell(1, 0).innerText(), 'first\nsecond');
  console.log('PASS: keyboard edges keep the caret, Shift+Enter persists a newline, Tab adds a row and reverse Tab can leave');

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
  await cell(2, 0).click(); await paste('', '<table><tr><td rowspan="2">invalid span</td></tr></table>');
  await page.getByRole('alert').filter({ hasText: '合并单元格' }).waitFor();
  await save(); assert.equal(JSON.stringify((await saved()).blocks[1]), beforeRejected);
  console.log('PASS: HTML whitelist keeps basic formatting; invalid merged spans are rejected atomically');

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

  const beforeRead = await table.boundingBox();
  await page.getByRole('button', { name: '阅读', exact: true }).click();
  assert.equal(await page.getByRole('grid', { name: '只读表格' }).count(), 1);
  const afterRead = await page.getByRole('grid', { name: '只读表格' }).boundingBox();
  for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(beforeRead[key] - afterRead[key]) <= 1, `read mode changed ${key}`);
  assert.equal(await page.getByRole('button', { name: '合并选区', exact: true }).isDisabled(), true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => { await document.fonts.ready; document.activeElement?.blur(); window.scrollTo(0, 0); });
  await page.screenshot({ path: path.join(artifacts, 'editor-mobile-read.png'), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  console.log('PASS: read-only mode and narrow viewport contain wide-table overflow');
  assert.deepEqual(errors, []);
  console.log('Browser artifacts: ' + artifacts);
} finally { await browser?.close(); await server.close(); }
