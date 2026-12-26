// Isolated Playwright E2E verification for Table Stage 1 (E-021):
// 1. 4-direction rectangular drag-select, back-to-start collapse, overlay & floating pill geometry
// 2. Intra-cell text selection, double-click word drag, outer-edge overshoot stay text selection
// 3. Unsaved draft flush on drag-out + host reject=true aborts drag keeping draft intact
// 4. Merged-cell auto-expansion, 1-click pill merge (preserves content, accurate count, split ready), undo/redo/split
// 5. Bare <td> lower-half click/drag dead-zone fix on tall wrapped rows
// 6. Shift+ArrowRight single step past merged cell, reverse Shift+Click canMerge/canSplit parity, Escape collapse
// 7. Row/col handle drag (with perpendicular drift, no spurious menu) & second-click menu preserved
// 8. 390x844 horizontal auto-scroll via extend handle, pill clamping, zero overflow, dark mode & 4 render styles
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

const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'renderer-table-select-')));
fs.symlinkSync(path.join(repo, 'node_modules'), path.join(temp, 'node_modules'));
fs.writeFileSync(path.join(temp, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:24px;font:14px/1.5 -apple-system,sans-serif;}</style></head><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>');
fs.writeFileSync(path.join(temp, 'main.js'), "import { mount } from 'svelte'; import Fixture from './Fixture.svelte'; mount(Fixture, { target: document.getElementById('app') });");
fs.writeFileSync(path.join(temp, 'Fixture.svelte'), `<script>
import TableEditor from '${repo}/packages/renderer/src/svelte/TableEditor.svelte';
import { createTable, setCellContent, setTableHeaders, setColumnWidth } from '${repo}/packages/renderer/src/table/index.js';
function buildTable(wide = false) {
  let t = createTable(4, wide ? 5 : 4);
  const rows = wide ? 4 : 4, cols = wide ? 5 : 4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const text = r === 0 && c === 0 ? 'alpha beta gamma' : r === 2 && c === 0 ? '第一行文字\\n第二行文字\\n第三行文字\\n第四行文字' : 'R' + r + 'C' + c;
      t = setCellContent(t, r, c, text);
    }
  }
  t = setTableHeaders(t, { headerRows: 1, headerColumns: 0 });
  if (wide) {
    for (let c = 0; c < 5; c++) t = setColumnWidth(t, c, 150);
  }
  return t;
}
let value = $state(buildTable(false));
let theme = $state({ base: 'sage', style: 'clean' });
let reject = $state(false);
let editor;
$effect(() => {
  window.fixture = {
    get: () => JSON.parse(JSON.stringify(value)),
    reset: (wide = false) => { value = buildTable(wide); reject = false; },
    setTheme: (next) => { theme = next; },
    reject: (flag) => { reject = flag; },
    flush: () => editor.flush(),
  };
});
</script>
<div style="width:100%;max-width:720px;box-sizing:border-box;">
  <TableEditor bind:this={editor} {value} {theme} onChange={next => { if (reject) return false; value = next; }} />
</div>`);

const server = await createServer({
  configFile: false,
  root: temp,
  cacheDir: path.join(temp, 'cache'),
  plugins: [svelte({ configFile: false })],
  server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, temp] } },
});

async function dragPoints(page, from, to, steps = 8) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

async function cellCenter(page, r, c) {
  const box = await page.locator(`td[data-cell-row="${r}"][data-cell-col="${c}"], th[data-cell-row="${r}"][data-cell-col="${c}"]`).boundingBox();
  assert.ok(box, `cell (${r},${c}) must be visible`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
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
  await page.locator('[role="grid"]').waitFor();

  // 1. Intra-cell text drag stays native selection and bolds "beta" without promoting range
  const c00 = page.locator('[data-cell-position="0:0"]');
  await c00.click();
  await page.evaluate(() => {
    const el = document.querySelector('[data-cell-position="0:0"]');
    const text = el.firstChild;
    const range = document.createRange();
    range.setStart(text, 6);
    range.setEnd(text, 10);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.locator('.toolbar').getByRole('button', { name: '粗体', exact: true }).click();
  assert.equal(await page.locator('.selection-pill').count(), 0);
  await page.evaluate(() => window.fixture.flush());
  assert.equal((await page.evaluate(() => window.fixture.get())).rows[0].cells[0].content, 'alpha **beta** gamma');
  // Outer-edge overshoot on rightmost cell (0,3) does NOT promote range drag
  const right03 = await cellCenter(page, 0, 3);
  await dragPoints(page, { x: right03.box.x + 16, y: right03.y }, { x: right03.box.x + right03.box.width + 60, y: right03.y });
  assert.equal(await page.locator('.selection-pill').count(), 0, 'dragging past outer right edge must not promote cell drag');
  console.log('PASS: intra-cell text selection and outer-edge overshoot preserved');

  // 2. 4-direction drag-select + back-to-start collapse + floating pill + 1-click merge/undo/redo/split
  await page.evaluate(() => window.fixture.reset(false));
  await page.waitForTimeout(40);
  const p00 = await cellCenter(page, 0, 0);
  const p11 = await cellCenter(page, 1, 1);
  // Forward (0,0)->(1,1)
  await dragPoints(page, p00, p11);
  await page.locator('.selection-overlay').waitFor();
  await page.locator('.selection-pill').waitFor();
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 4 格/);
  // Reverse (1,1)->(0,0)
  await dragPoints(page, p11, p00);
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 4 格/);
  // Top-right -> bottom-left (0,2)->(1,1)
  await dragPoints(page, await cellCenter(page, 0, 2), p11);
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 4 格/);
  // Bottom-left -> top-right (2,1)->(1,2)
  await dragPoints(page, await cellCenter(page, 2, 1), await cellCenter(page, 1, 2));
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 4 格/);
  // Drag out and back onto start cell collapses to 1x1 cleanly
  await page.mouse.move(p00.x, p00.y);
  await page.mouse.down();
  await page.mouse.move(p11.x, p11.y, { steps: 5 });
  await page.mouse.move(p00.x, p00.y, { steps: 5 });
  await page.mouse.up();
  assert.equal(await page.locator('.selection-pill').count(), 0, 'dragging back to start must collapse to 1x1');
  assert.equal(await page.locator('.range-selected').count(), 0);
  // Escape collapses multi-cell range
  await dragPoints(page, p00, p11);
  await page.locator('.selection-pill').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.selection-pill').count(), 0, 'Escape must collapse multi-cell range');
  // Merge via floating pill (header row 0 + body row 1 cols 0..1)
  await dragPoints(page, p11, p00);
  await page.locator('.selection-pill').getByRole('button', { name: '合并选区', exact: true }).click();
  await page.waitForTimeout(40);
  let snap = await page.evaluate(() => window.fixture.get());
  assert.equal(snap.rows[0].cells[0].rowSpan, 2);
  assert.equal(snap.rows[0].cells[0].colSpan, 2);
  assert.match(snap.rows[0].cells[0].content, /alpha beta gamma/);
  assert.match(snap.rows[0].cells[0].content, /R1C1/);
  // Post-merge: pill hidden, single merged cell reports 1 (not 4), Split ready!
  assert.equal(await page.locator('.selection-pill').count(), 0);
  assert.equal(await page.locator('.toolbar').getByRole('button', { name: '拆分', exact: true }).isEnabled(), true);
  assert.equal(await page.locator('.toolbar').getByRole('button', { name: '合并选区', exact: true }).isEnabled(), false);
  const srText = await page.locator('.toolbar .position .sr-only').innerText();
  assert.match(srText, /已选 1 格/, `single 2x2 merged cell must read 已选 1 格, got ${srText}`);
  // Shift+ArrowRight single press steps past the 2x2 merged cell to col 2!
  await page.keyboard.press('Shift+ArrowRight');
  await page.waitForTimeout(30);
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 3 格/);
  // Reverse Shift+Click from unmerged (2,0) to merged (0,0) -> canMerge=true, canSplit=false
  await (await page.locator('[data-cell-position="2:0"]')).click();
  await page.keyboard.down('Shift');
  await cellCenter(page, 0, 0).then(pt => page.mouse.click(pt.x, pt.y));
  await page.keyboard.up('Shift');
  assert.equal(await page.locator('.toolbar').getByRole('button', { name: '合并选区', exact: true }).isEnabled(), true);
  assert.equal(await page.locator('.toolbar').getByRole('button', { name: '拆分', exact: true }).isEnabled(), false);
  // Confirm the middle of the 2x2 merged cell is NOT intercepted by a resize-handle slider
  const mergedMid = await cellCenter(page, 0, 0);
  const hitRole = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('role') ?? '', mergedMid);
  assert.notEqual(hitRole, 'slider', 'column resize slider must not bisect a merged cell');
  // Undo merge restores original distribution, Redo re-merges, Split keeps combined text in (0,0)
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(30);
  snap = await page.evaluate(() => window.fixture.get());
  assert.equal(snap.rows[0].cells[0].rowSpan, 1);
  assert.equal(snap.rows[1].cells[1].content, 'R1C1');
  await page.keyboard.press('Control+Shift+Z');
  await page.waitForTimeout(30);
  // Selection still spans 3 cells so Split stays disabled until only the merged cell is selected
  assert.equal(await page.locator('.toolbar').getByRole('button', { name: '拆分', exact: true }).isEnabled(), false);
  await page.mouse.click(mergedMid.x, mergedMid.y);
  await page.waitForTimeout(30);
  await page.locator('.toolbar').getByRole('button', { name: '拆分', exact: true }).click();
  await page.waitForTimeout(30);
  snap = await page.evaluate(() => window.fixture.get());
  assert.equal(snap.rows[0].cells[0].rowSpan, 1);
  assert.equal(snap.rows[1].cells[1].content, '');
  assert.match(snap.rows[0].cells[0].content, /R1C1/);
  console.log('PASS: 4-direction drag, collapse, Escape, merge/undo/redo/split, Shift+Arrow, reverse parity');

  // 3. Unsaved draft flush on drag-out + reject=true aborts drag preserving draft
  await page.evaluate(() => window.fixture.reset(false));
  await page.waitForTimeout(40);
  await page.locator('[data-cell-position="0:0"]').click();
  await page.locator('[data-cell-position="0:0"]').fill('DRAFT KEEP');
  await page.evaluate(() => window.fixture.reject(true));
  await dragPoints(page, await cellCenter(page, 0, 0), await cellCenter(page, 1, 1));
  assert.equal(await page.locator('.selection-pill').count(), 0, 'rejected flush must abort drag promotion');
  assert.equal(await page.locator('[data-cell-position="0:0"]').innerText(), 'DRAFT KEEP');
  await page.evaluate(() => { window.fixture.reject(false); window.fixture.flush(); });
  assert.equal((await page.evaluate(() => window.fixture.get())).rows[0].cells[0].content, 'DRAFT KEEP');
  // Accepted draft commits seamlessly on drag-out
  await page.locator('[data-cell-position="0:1"]').click();
  await page.locator('[data-cell-position="0:1"]').fill('COMMITTED');
  await dragPoints(page, await cellCenter(page, 0, 1), await cellCenter(page, 1, 2));
  assert.equal((await page.evaluate(() => window.fixture.get())).rows[0].cells[1].content, 'COMMITTED');
  await page.locator('.selection-pill').waitFor();
  console.log('PASS: draft flush and host rejection protection during drag-out');

  // 4. Bare <td> lower-half click/drag dead-zone fix on tall wrapped row (row 2 has 4 lines)
  const tallCellBox = await page.locator('td[data-cell-row="2"][data-cell-col="1"]').boundingBox();
  const nextTallBox = await page.locator('td[data-cell-row="2"][data-cell-col="2"]').boundingBox();
  assert.ok(tallCellBox.height >= 90, `row 2 must be tall, got ${tallCellBox.height}`);
  // Click bare lower region of (2,1) -> focuses (2,1)
  await page.mouse.click(tallCellBox.x + tallCellBox.width / 2, tallCellBox.y + tallCellBox.height - 8);
  await page.waitForTimeout(30);
  const activePos = await page.evaluate(() => document.activeElement?.getAttribute('data-cell-position'));
  assert.equal(activePos, '2:1', 'clicking bare lower half of tall <td> must focus its RichTableCell');
  // Drag across bare lower region (2,1)->(2,2)
  await dragPoints(page,
    { x: tallCellBox.x + tallCellBox.width / 2, y: tallCellBox.y + tallCellBox.height - 8 },
    { x: nextTallBox.x + nextTallBox.width / 2, y: nextTallBox.y + nextTallBox.height - 8 }
  );
  await page.locator('.selection-pill').waitFor();
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 2 格/);
  console.log('PASS: bare <td> lower-half click and drag work on tall rows');

  // 5. Right-click context menu promotes 合并选区 to top item
  await dragPoints(page, await cellCenter(page, 0, 0), await cellCenter(page, 0, 1));
  await page.mouse.click((await cellCenter(page, 0, 0)).x, (await cellCenter(page, 0, 0)).y, { button: 'right' });
  await page.locator('.context-menu').waitFor();
  const firstMenuItem = await page.locator('.context-menu [role="menuitem"]').first().innerText();
  assert.match(firstMenuItem, /合并选区/);
  assert.equal(await page.locator('.context-menu').getByRole('menuitem', { name: '合并选区', exact: true }).count(), 1);
  await page.keyboard.press('Escape');
  console.log('PASS: context menu promotes active 合并选区 to top without duplicates');

  // 6. Row handle drag (with horizontal drift, no spurious menu) & col handle drag
  await page.locator('[data-cell-position="0:0"]').click();
  const r0Box = await page.locator('.row-handle').nth(0).boundingBox();
  const r2Box = await page.locator('.row-handle').nth(2).boundingBox();
  await dragPoints(page,
    { x: r0Box.x + r0Box.width / 2, y: r0Box.y + r0Box.height / 2 },
    { x: r0Box.x + 120, y: r2Box.y + r2Box.height / 2 },
    8
  );
  assert.equal(await page.locator('.context-menu').count(), 0, 'axis drag must not trigger spurious context menu');
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 12 格/);
  // Col handle drag 0 -> 1
  const c0Box = await page.locator('.col-handle').nth(0).boundingBox();
  const c1Box = await page.locator('.col-handle').nth(1).boundingBox();
  await dragPoints(page,
    { x: c0Box.x + c0Box.width / 2, y: c0Box.y + c0Box.height / 2 },
    { x: c1Box.x + c1Box.width / 2, y: c1Box.y + 80 },
    8
  );
  assert.equal(await page.locator('.context-menu').count(), 0);
  assert.match(await page.locator('.selection-pill .count').innerText(), /已选 8 格/);
  // Single click then second click on row handle opens menu
  await page.locator('.row-handle').nth(1).click();
  await page.locator('.row-handle').nth(1).click();
  await page.locator('.context-menu').waitFor();
  await page.keyboard.press('Escape');
  console.log('PASS: row/col axis drag resists perpendicular drift and preserves second-click menu');

  // 7. Dark mode & 4 table rendering styles keep selection fill visible
  for (const style of ['grid', 'booktabs', 'striped', 'minimal']) {
    const stylePreset = { grid: 'clean', booktabs: 'editorial', striped: 'docs', minimal: 'magazine' }[style];
    await page.evaluate((s) => window.fixture.setTheme({ base: 'midnight', style: s }), stylePreset);
    await page.waitForTimeout(30);
    await dragPoints(page, await cellCenter(page, 0, 0), await cellCenter(page, 1, 1));
    const visuals = await page.evaluate(() => {
      const overlay = document.querySelector('.selection-overlay');
      const cell = document.querySelector('td.range-selected, th.range-selected');
      const pill = document.querySelector('.selection-pill .merge-cta');
      return {
        overlayBorder: overlay ? getComputedStyle(overlay).borderTopColor : '',
        cellBg: cell ? getComputedStyle(cell).backgroundColor : '',
        pillColor: pill ? getComputedStyle(pill).color : '',
        pillBg: pill ? getComputedStyle(pill).backgroundColor : '',
      };
    });
    assert.ok(visuals.overlayBorder && visuals.overlayBorder !== 'rgba(0, 0, 0, 0)', `${style} overlay missing border`);
    assert.notEqual(visuals.cellBg, 'rgba(0, 0, 0, 0)', `${style} selected cell missing tint`);
    assert.notEqual(visuals.pillColor, visuals.pillBg, `${style} merge pill lacks contrast`);
  }
  console.log('PASS: dark mode & all 4 table rendering styles show clear overlay, tint, and pill contrast');

  // 8. Mobile 390x844 horizontal auto-scroll via extend handle + pill clamping & zero overflow
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  mobile.on('pageerror', (e) => errors.push(String(e)));
  await mobile.goto(url);
  await mobile.evaluate(() => { window.fixture.reset(true); window.fixture.setTheme({ base: 'sage', style: 'clean' }); });
  await mobile.waitForTimeout(60);
  await mobile.locator('[data-cell-position="0:0"]').click();
  await mobile.keyboard.press('Escape');
  await mobile.locator('.extend-handle').waitFor();
  const handleBox = await mobile.locator('.extend-handle').boundingBox();
  const vpBox = await mobile.locator('.viewport').boundingBox();
  await mobile.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await mobile.mouse.down();
  await mobile.mouse.move(vpBox.x + vpBox.width - 4, handleBox.y + 60, { steps: 6 });
  await mobile.waitForTimeout(350);
  await mobile.mouse.up();
  const mobileCheck = await mobile.evaluate(() => {
    const vp = document.querySelector('.viewport');
    const pill = document.querySelector('.selection-pill')?.getBoundingClientRect();
    return {
      scrollLeft: vp?.scrollLeft ?? 0,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      pillLeft: pill?.left ?? -1,
      pillRight: pill?.right ?? 999,
      mergeVisible: !!document.querySelector('.selection-pill .merge-cta span')?.textContent?.trim(),
    };
  });
  assert.ok(mobileCheck.scrollLeft > 0, `expected horizontal auto-scroll on 390px viewport, got scrollLeft=${mobileCheck.scrollLeft}`);
  assert.equal(mobileCheck.docOverflow, false, '390px page must not horizontally overflow');
  assert.ok(mobileCheck.pillLeft >= 0 && mobileCheck.pillRight <= 390, `pill escaped 390px viewport: [${mobileCheck.pillLeft}, ${mobileCheck.pillRight}]`);
  assert.equal(mobileCheck.mergeVisible, true, 'merge text label must stay visible on 390px mobile pill');
  console.log(`PASS: 390px mobile auto-scroll (scrollLeft=${Math.round(mobileCheck.scrollLeft)}), pill clamped [${Math.round(mobileCheck.pillLeft)}, ${Math.round(mobileCheck.pillRight)}], zero overflow`);

  assert.deepEqual(errors, []);
  console.log('Table selection artifacts: ' + temp);
} finally {
  await browser?.close();
  await server.close();
}
