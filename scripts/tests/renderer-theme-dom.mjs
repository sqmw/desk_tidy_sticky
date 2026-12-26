// Isolated Playwright theme & rendering-style verification:
// 1. Multi-editor isolation, Svelte 5 reactive context propagation, dark-mode glare & striped white-hole audit
// 2. View-vs-edit geometry parity across all 4 rendering styles (including wrapped code block & editorial quote)
// 3. ArrowUp/Down cross-block navigation on styled callout/heading & zero ornament leakage on editorial quote
// 4. Zero layout shift across 5 pure color palettes & legacy unthemed --table-* compatibility
// 5. Two-stage ThemePicker (quick gallery + non-modal right studio drawer), per-element override, JSON guard & reload persistence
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

const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'renderer-theme-dom-')));
fs.symlinkSync(path.join(repo, 'node_modules'), path.join(temp, 'node_modules'));
fs.writeFileSync(path.join(temp, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><style>
  /* Host-like aggressive button rules to prove dark themes resist bleed */
  button { background: #fff; color: #3c4f49; border: 1px solid #dce3dd; }
  button:hover:not(:disabled) { background: #edf3ee; border-color: #b7cabe; }
</style></head><body><div id="app"></div><script type="module" src="/main.js"></script></body></html>`);
fs.writeFileSync(path.join(temp, 'main.js'), "import { mount } from 'svelte'; import Fixture from './Fixture.svelte'; mount(Fixture, { target: document.getElementById('app') });");
fs.writeFileSync(path.join(temp, 'Fixture.svelte'), `<script>
import DocumentEditor from '${repo}/packages/renderer/src/svelte/DocumentEditor.svelte';
import TableEditor from '${repo}/packages/renderer/src/svelte/TableEditor.svelte';
import { createDocument, createTable, setCellContent, setTableHeaders } from '${repo}/packages/renderer/src/index.js';
function makeDoc() {
  const d = createDocument([
    '## 主题验证章节',
    '',
    '正文含 **重点**、\`行内代码\` 与 [链接](https://example.com)。',
    '',
    '- 无序第一项',
    '1. 有序第一项',
    '- [x] 已完成待办',
    '',
    '> 一段安静的引用文字',
    '',
    '> [!NOTE]',
    '> 提示框内容与跨块导航验证',
    '',
    '---',
    '',
    '\`\`\`js',
    'const ok = true;',
    'const wrappedLine = "验证代码块静态与编辑态几何一致";',
    '\`\`\`',
  ].join('\\n'));
  let t = createTable(3, 2);
  t = setCellContent(t, 0, 0, '列一'); t = setCellContent(t, 0, 1, '列二');
  t = setCellContent(t, 1, 0, '内容 \`code\`'); t = setCellContent(t, 1, 1, '值一');
  t = setCellContent(t, 2, 0, '偶行测试'); t = setCellContent(t, 2, 1, '值二');
  t = setTableHeaders(t, { headerRows: 1, headerColumns: 0 });
  d.blocks.push(t);
  return d;
}
let docA = $state(makeDoc());
let docB = $state(makeDoc());
let legacyTable = $state(createTable(2, 2));
let themeB = $state({ base: 'pine', style: 'clean' });
$effect(() => {
  window.setThemeB = next => themeB = next;
  window.getDocBMarkdown = () => docB.blocks[0]?.text ?? '';
});
</script>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:24px">
  <div id="host-light"><DocumentEditor value={docA} theme={{ base: 'sage', style: 'clean' }} onChange={next => docA = next} /></div>
  <div id="host-dark"><DocumentEditor value={docB} theme={themeB} onChange={next => docB = next} /></div>
</div>
<div id="host-legacy" style="padding:24px;--table-accent:rgb(180, 40, 120);--table-surface:rgb(245, 240, 230)">
  <TableEditor value={legacyTable} onChange={next => legacyTable = next} />
</div>`);

const fixtureServer = await createServer({
  configFile: false,
  root: temp,
  cacheDir: path.join(temp, 'cache'),
  plugins: [svelte({ configFile: false })],
  server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, temp] } },
});
const demoServer = await createServer({
  configFile: path.join(repo, 'examples/renderer-web/vite.config.js'),
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});

let browser;
try {
  await Promise.all([fixtureServer.listen(), demoServer.listen()]);
  const fixtureUrl = `http://127.0.0.1:${fixtureServer.httpServer.address().port}`;
  const demoUrl = `http://127.0.0.1:${demoServer.httpServer.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) });

  // 1. Multi-editor isolation, dark glare audit, zero palette shift, legacy --table-* compat
  const p1 = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const err1 = []; p1.on('pageerror', e => err1.push(String(e)));
  await p1.goto(fixtureUrl);
  await p1.locator('#host-dark [role="grid"]').waitFor();

  const isolation = await p1.evaluate(() => {
    const rootStyle = document.documentElement.getAttribute('style') || '';
    const lightBg = getComputedStyle(document.querySelector('#host-light .document-editor')).backgroundColor;
    const darkBg = getComputedStyle(document.querySelector('#host-dark .document-editor')).backgroundColor;
    const darkCodeBg = getComputedStyle(document.querySelector('#host-dark .code-wrap')).backgroundColor;
    const darkCalloutBg = getComputedStyle(document.querySelector('#host-dark .block-row[data-type="callout"]')).backgroundColor;
    const darkTableBg = getComputedStyle(document.querySelector('#host-dark .viewport')).backgroundColor;
    const legacyTableBg = getComputedStyle(document.querySelector('#host-legacy .viewport')).backgroundColor;
    return { rootStyle, lightBg, darkBg, darkCodeBg, darkCalloutBg, darkTableBg, legacyTableBg };
  });
  assert.equal(isolation.rootStyle.includes('--renderer-'), false, ':root must not be polluted');
  assert.equal(isolation.lightBg, 'rgb(255, 255, 255)');
  assert.equal(isolation.darkBg, 'rgb(21, 28, 24)');
  assert.notEqual(isolation.darkCodeBg, 'rgb(255, 255, 255)');
  assert.notEqual(isolation.darkCalloutBg, 'rgb(253, 246, 227)');
  assert.equal(isolation.darkTableBg, 'rgb(21, 28, 24)');
  assert.equal(isolation.legacyTableBg, 'rgb(245, 240, 230)', 'legacy unthemed --table-surface must still work');

  // Focus dark table cell & check toolbar resists host white button bleed
  await p1.locator('#host-dark [data-cell-position="1:0"]').click();
  const darkToolbar = p1.locator('#host-dark .toolbar');
  const toolbarBg = await darkToolbar.evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(toolbarBg, 'rgb(30, 39, 34)', 'dark table toolbar must use elevated dark surface');

  // Verify TableToolbar tiered visual parity, WCAG 28px targets, honest shortcuts, ARIA names, and dark-mode hover isolation
  const tbCheck = await darkToolbar.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const btns = Array.from(el.querySelectorAll('.primary button, .secondary > details > summary'));
    const heights = btns.map(b => b.getBoundingClientRect().height);
    const formatBtns = Array.from(el.querySelectorAll('.format button')).map(b => ({
      ariaLabel: b.getAttribute('aria-label'),
      text: b.textContent?.trim(),
      title: b.getAttribute('title'),
      hasAriaPressed: b.hasAttribute('aria-pressed'),
      svgHidden: b.querySelector('svg')?.getAttribute('aria-hidden') ?? null,
    }));
    const summaries = Array.from(el.querySelectorAll('.secondary > details > summary')).map(s => s.textContent?.trim());
    const posSrOnly = el.querySelector('.position .sr-only')?.textContent?.trim() || '';
    const role = el.getAttribute('role');
    return { width: rect.width, height: rect.height, minBtnHeight: Math.min(...heights), formatBtns, summaries, posSrOnly, role };
  });
  assert.equal(tbCheck.role, 'toolbar');
  assert.ok(tbCheck.height <= 42, `TableToolbar should stay single-row on desktop, got height ${tbCheck.height}`);
  assert.ok(tbCheck.minBtnHeight >= 28, `TableToolbar controls must meet >=28px height parity, got ${tbCheck.minBtnHeight}`);
  assert.deepEqual(tbCheck.summaries, ['单元格', '行与列', '表格设置']);
  assert.deepEqual(tbCheck.formatBtns.map(b => b.ariaLabel), ['粗体', '斜体', '下划线', '删除线', '行内代码', '链接']);
  assert.deepEqual(tbCheck.formatBtns.slice(0, 5).map(b => b.text), ['B', 'I', 'U', 'S', '</>']);
  assert.equal(tbCheck.formatBtns[5].text, '');
  assert.equal(tbCheck.formatBtns[5].svgHidden, 'true');
  assert.equal(tbCheck.formatBtns[5].title?.includes('K'), false, 'TableToolbar Link tooltip must not advertise unbound Mod+K');
  assert.equal(tbCheck.formatBtns.some(b => b.hasAriaPressed), false, 'TableToolbar must not fake static aria-pressed before Phase 2');
  assert.ok(tbCheck.posSrOnly.includes('第 2 行，第 1 列'), 'position readout must expose .sr-only Chinese description');

  // Verify exact accessible names for history, merge/split buttons
  for (const name of ['撤销', '重做', '粗体', '斜体', '下划线', '删除线', '行内代码', '链接', '合并选区', '拆分']) {
    assert.equal(await darkToolbar.getByRole('button', { name, exact: true }).count(), 1, `missing exact accessible name: ${name}`);
  }

  // Hover dark symbol button & summary against hostile host white-button CSS
  await darkToolbar.getByRole('button', { name: '粗体', exact: true }).hover();
  const hoverBoldBg = await darkToolbar.getByRole('button', { name: '粗体', exact: true }).evaluate(el => getComputedStyle(el).backgroundColor);
  assert.notEqual(hoverBoldBg, 'rgb(255, 255, 255)');
  assert.notEqual(hoverBoldBg, 'rgb(237, 243, 238)');
  await darkToolbar.getByText('行与列', { exact: true }).hover();
  const hoverSummaryBg = await darkToolbar.getByText('行与列', { exact: true }).evaluate(el => getComputedStyle(el).backgroundColor);
  assert.notEqual(hoverSummaryBg, 'rgb(255, 255, 255)');
  assert.notEqual(hoverSummaryBg, 'rgb(237, 243, 238)');

  // Legacy unthemed #host-legacy --table-* fallback still applies to .toolbar
  await p1.locator('#host-legacy [data-cell-position="0:0"]').click();
  const legacyToolbarBg = await p1.locator('#host-legacy .toolbar').evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(legacyToolbarBg, 'rgb(245, 240, 230)', 'legacy unthemed --table-surface must still fall back cleanly on .toolbar');
  await p1.mouse.click(10, 10);

  // Zero layout shift across all 5 pure color palettes (same render style)
  const beforeBox = await p1.locator('#host-dark table').boundingBox();
  for (const preset of ['midnight', 'paper', 'ink', 'sage', 'pine']) {
    await p1.evaluate(id => window.setThemeB({ base: id, style: 'clean' }), preset);
    await p1.waitForTimeout(40);
    const box = await p1.locator('#host-dark table').boundingBox();
    for (const k of ['x', 'y', 'width', 'height']) {
      assert.ok(Math.abs(beforeBox[k] - box[k]) <= 1, `palette ${preset} shifted table ${k}: ${beforeBox[k]} -> ${box[k]}`);
    }
  }

  // 2. Reactive Svelte 5 context propagation + dark-mode glare + geometry parity across all 4 Render Styles
  for (const styleId of ['clean', 'editorial', 'magazine', 'docs']) {
    await p1.evaluate(s => window.setThemeB({ base: 'pine', style: s }), styleId);
    await p1.waitForTimeout(50);

    // Confirm child BlockEditor, TableEditor, and RichTableCell reactively received data-render-* attributes
    const propagated = await p1.evaluate(() => ({
      lightStyle: document.querySelector('#host-light .block-editor')?.getAttribute('data-render-style'),
      darkBlockStyle: document.querySelector('#host-dark .block-editor')?.getAttribute('data-render-style'),
      darkTableStyle: document.querySelector('#host-dark .table-editor')?.getAttribute('data-render-table'),
      darkCellCode: document.querySelector('#host-dark .rich-cell')?.getAttribute('data-render-inline-code'),
    }));
    assert.equal(propagated.lightStyle, 'clean', 'host-light must stay isolated');
    assert.equal(propagated.darkBlockStyle, styleId, 'child BlockEditor must reflect style reactively');
    assert.ok(propagated.darkTableStyle, 'child TableEditor must reflect table style reactively');
    assert.ok(propagated.darkCellCode, 'child RichTableCell must reflect inlineCode style reactively');

    // View-vs-edit geometry parity on quote, callout, heading, and code block
    for (const sel of [
      '#host-dark .block-row[data-type="heading"] .editable',
      '#host-dark .block-row[data-type="quote"] .editable',
      '#host-dark .block-row[data-type="callout"] .editable',
    ]) {
      const loc = p1.locator(sel).first();
      const b0 = await loc.boundingBox();
      await loc.click();
      await p1.waitForTimeout(30);
      const b1 = await loc.boundingBox();
      assert.ok(Math.abs(b0.x - b1.x) <= 1 && Math.abs(b0.y - b1.y) <= 1 && Math.abs(b0.height - b1.height) <= 1.5,
        `${styleId} ${sel} shifted on click: (${b0.x},${b0.y},${b0.height}) -> (${b1.x},${b1.y},${b1.height})`);
    }
    const codeStatic = p1.locator('#host-dark .code-static').first();
    const cb0 = await codeStatic.boundingBox();
    await codeStatic.click();
    const codeArea = p1.locator('#host-dark textarea.code').first();
    await codeArea.waitFor({ state: 'visible' });
    const cb1 = await codeArea.boundingBox();
    assert.ok(Math.abs(cb0.x - cb1.x) <= 1 && Math.abs(cb0.y - cb1.y) <= 1 && Math.abs(cb0.height - cb1.height) <= 2,
      `${styleId} code block jumped on click: h ${cb0.height} -> ${cb1.height}`);
    await p1.mouse.click(10, 10);

    // Editorial quote must keep ornament cleanly outside .editable and never leak “ into Markdown
    if (styleId === 'editorial') {
      const quoteLoc = p1.locator('#host-dark .block-row[data-type="quote"] .editable').first();
      await quoteLoc.click();
      await p1.keyboard.press('End');
      await p1.keyboard.type('！');
      await p1.mouse.click(10, 10);
      const md = await p1.evaluate(() => window.getDocBMarkdown());
      assert.equal(md.includes('“'), false, 'editorial quote ornament must never leak into Markdown');
      assert.ok(md.includes('> 一段安静的引用文字！'));
    }

    // Striped table unfocused must never punch a white hole on row 0/2
    if (styleId === 'docs') {
      const evenRowBg = await p1.evaluate(() => getComputedStyle(document.querySelector('#host-dark tbody tr:nth-child(even)')).backgroundColor);
      assert.notEqual(evenRowBg, 'rgb(255, 255, 255)', 'dark striped even row must not glare white');
    }
  }

  // ArrowUp/ArrowDown cross-block navigation out of styled callout
  await p1.locator('#host-dark .block-row[data-type="callout"] .editable').first().click();
  await p1.keyboard.press('ArrowUp');
  const focusedType = await p1.evaluate(() => document.activeElement?.closest('[data-type]')?.getAttribute('data-type'));
  assert.equal(focusedType, 'quote', 'ArrowUp from styled callout must cross cleanly into previous quote block');

  assert.deepEqual(err1, []);
  console.log('PASS: dual-axis isolation, reactive context, 4 styles x dark parity, 0px palette shift, zero quote ornament leak');

  // 3. Host two-stage ThemePicker (quick gallery + non-modal studio drawer), per-element override, JSON guard & reload persistence
  const p2 = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  const err2 = []; p2.on('pageerror', e => err2.push(String(e)));
  await p2.goto(demoUrl);
  await p2.getByRole('grid', { name: '可编辑表格' }).waitFor();

  await p2.getByRole('button', { name: '切换或自定义主题', exact: true }).click();
  // Switch Render Style to 书卷 (editorial) and Palette to 深林 (pine)
  await p2.getByRole('radio', { name: '书卷', exact: true }).click();
  await p2.getByRole('radio', { name: '深林', exact: true }).click();
  assert.equal(await p2.locator('.app-shell').getAttribute('data-appearance'), 'dark');
  assert.equal(await p2.locator('.document-editor').getAttribute('data-render-style'), 'editorial');
  assert.equal(await p2.locator('.table-editor').getAttribute('data-render-table'), 'booktabs');

  // Open non-modal Right Studio Drawer, override quote to 柔和衬底卡, verify clicking editor keeps drawer open
  await p2.getByRole('button', { name: /自定义每个元素与样式/ }).click();
  await p2.getByRole('dialog', { name: '主题与排版工坊' }).waitFor({ state: 'visible' });
  await p2.getByRole('button', { name: '柔和衬底卡', exact: true }).click();
  assert.equal(await p2.locator('.block-editor').first().getAttribute('data-render-quote'), 'card');
  // Clicking inside the live document must NOT dismiss the non-modal studio drawer
  await p2.locator('.block-row[data-type="quote"] .editable').first().click();
  assert.equal(await p2.getByRole('dialog', { name: '主题与排版工坊' }).isVisible(), true, 'non-modal studio drawer must stay open while editing');

  // Switch to Colors & Import tab, verify malformed JSON rejection keeps active theme
  await p2.getByRole('tab', { name: '色彩与导入' }).click();
  await p2.getByRole('button', { name: '导入 JSON', exact: true }).click();
  await p2.getByLabel('主题 JSON 配置', { exact: true }).fill('{broken');
  await p2.getByRole('button', { name: '应用主题 JSON', exact: true }).click();
  await p2.getByRole('alert').filter({ hasText: 'JSON' }).waitFor();
  assert.equal(await p2.locator('.app-shell').getAttribute('data-appearance'), 'dark', 'bad JSON must keep active theme');

  // Reload persists palette + style + per-element override independently of document storage
  await p2.reload();
  await p2.getByRole('grid', { name: '可编辑表格' }).waitFor();
  assert.equal(await p2.locator('.app-shell').getAttribute('data-appearance'), 'dark');
  assert.equal(await p2.locator('.document-editor').getAttribute('data-render-style'), 'editorial');
  assert.equal(await p2.locator('.block-editor').first().getAttribute('data-render-quote'), 'card');
  const docJson = await p2.evaluate(() => localStorage.getItem('desk-tidy-renderer:web-demo:v1'));
  assert.equal(docJson, null, 'theme change must not dirty or write document storage');

  // 390px focused TableToolbar: <= 2 balanced rows, zero horizontal overflow, menu stays inside viewport
  await p2.setViewportSize({ width: 390, height: 844 });
  await p2.waitForTimeout(80);
  await p2.locator('[data-cell-position="1:0"]').click();
  await p2.waitForTimeout(60);
  const mobileTb = await p2.locator('.toolbar').evaluate(el => {
    const r = el.getBoundingClientRect();
    const primaryH = el.querySelector('.primary')?.getBoundingClientRect().height || 0;
    const secondaryH = el.querySelector('.secondary')?.getBoundingClientRect().height || 0;
    const mergeLabelVisible = el.querySelector('.action-label')
      ? getComputedStyle(el.querySelector('.action-label')).display !== 'none'
      : false;
    return { x: r.x, right: r.right, height: r.height, primaryH, secondaryH, mergeLabelVisible, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
  });
  assert.ok(mobileTb.x >= 0 && mobileTb.right <= 390, `390px TableToolbar escaped viewport: ${JSON.stringify(mobileTb)}`);
  assert.equal(mobileTb.mergeLabelVisible, false, 'merge/split labels must collapse to icon-only at <=540px');
  assert.ok(mobileTb.primaryH <= 32 && mobileTb.secondaryH <= 32, `390px TableToolbar must wrap into exactly 2 clean rows, got primary=${mobileTb.primaryH}, secondary=${mobileTb.secondaryH}`);
  assert.ok(mobileTb.scrollW <= mobileTb.innerW + 1, `horizontal overflow at 390px: ${mobileTb.scrollW} > ${mobileTb.innerW}`);
  await p2.locator('.toolbar').getByText('行与列', { exact: true }).click();
  await p2.waitForTimeout(40);
  const menuBox = await p2.locator('.toolbar details[open] .menu').boundingBox();
  assert.ok(menuBox && menuBox.x >= 0 && menuBox.x + menuBox.width <= 390, `390px dropdown menu overflowed: ${JSON.stringify(menuBox)}`);

  assert.deepEqual(err2, []);
  console.log('PASS: two-stage ThemePicker, non-modal studio drawer, per-element override, malformed JSON guard, reload persistence');
} finally {
  await browser?.close();
  await Promise.all([fixtureServer.close(), demoServer.close()]);
  fs.rmSync(temp, { recursive: true, force: true });
}
