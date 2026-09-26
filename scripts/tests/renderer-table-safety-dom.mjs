// Controlled host and clipboard mocks: never touches the OS clipboard or note storage.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(path.join(repo, 'package.json'));
const browserRequire = process.env.BROWSER_TEST_NODE_MODULES ? createRequire(path.join(process.env.BROWSER_TEST_NODE_MODULES, 'package.json')) : require;
const { chromium } = browserRequire('playwright');
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const { svelte } = await import(pathToFileURL(path.join(repo, 'node_modules/@sveltejs/vite-plugin-svelte/src/index.js')).href);
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'renderer-table-safety-')));
fs.symlinkSync(path.join(repo, 'node_modules'), path.join(temp, 'node_modules'));
fs.writeFileSync(path.join(temp, 'index.html'), '<html><head><meta charset="utf-8"></head><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>');
fs.writeFileSync(path.join(temp, 'main.js'), "import {mount} from 'svelte';import Fixture from './Fixture.svelte';mount(Fixture,{target:document.getElementById('app')});");
fs.writeFileSync(path.join(temp, 'Fixture.svelte'), `<script>
import TableEditor from '${repo}/packages/renderer/src/svelte/TableEditor.svelte';
import {createTable} from '${repo}/packages/renderer/src/table/index.js';
const initial=createTable(3,2);initial.rows.forEach((r,i)=>r.cells.forEach((c,j)=>c.content='R'+i+'C'+j));
let value=$state(initial);let editor;let reject=false;
$effect(()=>{window.fixture={get:()=>JSON.parse(JSON.stringify(value)),external:next=>value=next,reject:flag=>reject=flag,flush:()=>editor.flush()};});
</script><div style="width:800px;font:14px/1.5 sans-serif"><TableEditor bind:this={editor} {value} onChange={next=>{if(reject)return false;value=next;}} /></div>`);
const server = await createServer({ configFile: false, root: temp, cacheDir: path.join(temp, 'cache'), plugins: [svelte({ configFile: false })], server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, temp] } } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const errors = []; page.on('pageerror', error => errors.push(String(error)));
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  const cell = (r, c) => page.locator(`[data-cell-position="${r}:${c}"]`);
  const get = () => page.evaluate(() => window.fixture.get());
  await page.goto(url); await cell(0, 0).waitFor();
  await cell(1, 0).click();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
    read: () => new Promise(resolve => { window.releasePaste = () => resolve([{ types: ['text/plain'], getType: async () => new Blob(['PASTED'], { type: 'text/plain' }) }]); }),
  } }));
  await page.getByText('单元格', { exact: true }).click();
  await page.getByRole('button', { name: '粘贴', exact: true }).click();
  await page.getByText('行与列', { exact: true }).click();
  await page.getByRole('button', { name: '上方插入', exact: true }).click();
  const inserted = get();
  await page.evaluate(() => window.releasePaste());
  await page.getByRole('alert').filter({ hasText: '等待剪贴板期间' }).waitFor();
  assert.deepEqual(await get(), await inserted);
  console.log('PASS: delayed clipboard read cannot write to a moved target');

  await page.goto(url); await cell(1, 0).click(); await cell(1, 0).press('End');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: '中文', selectionStart: 2, selectionEnd: 2 });
  await page.evaluate(() => { const next = window.fixture.get(); next.rows[1].cells[0].content = 'EXTERNAL'; window.fixture.external(next); });
  await page.getByRole('alert').filter({ hasText: '外部更新' }).waitFor();
  await cdp.send('Input.insertText', { text: '中文' });
  assert.equal(await page.evaluate(() => window.fixture.flush()), false);
  assert.equal((await get()).rows[1].cells[0].content, 'EXTERNAL');
  assert.match(await cell(1, 0).innerText(), /R1C0中文/);
  await page.getByRole('button', { name: '保留当前版本', exact: true }).click();
  assert.equal((await get()).rows[1].cells[0].content, 'R1C0中文');
  console.log('PASS: IME composition protects both external update and local draft until explicit choice');

  await page.goto(url); await cell(0, 0).click(); await cell(0, 0).fill('DRAFT');
  await page.evaluate(() => window.fixture.reject(true));
  await cell(0, 1).evaluate(element => { const data = new DataTransfer(); data.setData('text/plain', 'DROPPED'); element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); });
  assert.equal(await cell(0, 0).innerText(), 'DRAFT');
  assert.equal(await cell(0, 1).innerText(), 'R0C1');
  await page.evaluate(() => { window.fixture.reject(false); window.fixture.flush(); });
  assert.equal((await get()).rows[0].cells[0].content, 'DRAFT');
  assert.equal((await get()).rows[0].cells[1].content, 'R0C1');
  console.log('PASS: rejected focus and drop never transfer another cell into the active draft');

  await page.goto(url); await cell(0, 0).click(); await cell(0, 0).fill('CUT DRAFT');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async () => { throw new Error('clipboard denied'); } } }));
  await page.getByText('单元格', { exact: true }).click();
  await page.getByRole('button', { name: '剪切', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'clipboard denied' }).waitFor();
  assert.equal(await cell(0, 0).innerText(), 'CUT DRAFT');
  assert.equal(await page.evaluate(() => window.fixture.flush()), true);
  assert.equal((await get()).rows[0].cells[0].content, 'CUT DRAFT');
  console.log('PASS: denied clipboard write never clears the cut selection');
  assert.deepEqual(errors, []);
  console.log('Safety artifacts: ' + temp);
} finally { await browser?.close(); await server.close(); }
