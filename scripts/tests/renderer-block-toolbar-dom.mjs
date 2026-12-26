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
const { svelte } = await import(pathToFileURL(path.join(root, 'node_modules/@sveltejs/vite-plugin-svelte/src/index.js')).href);

const harnessFiles = {
  'index.html': `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Block Toolbar Test</title>
    <style>
      /* Hostile host CSS: disable font-synthesis at :root and force white buttons to verify component isolation */
      :root { font-synthesis: none; }
      body { margin: 0; padding: 80px 48px 160px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
      /* Intentionally hostile host-like button CSS to verify specificity isolation in dark mode */
      button { appearance: none; border: 1px solid #dce3dd; background: #fff; color: #3c4f49; border-radius: 7px; padding: 7px 12px; }
      button:hover:not(:disabled) { background: #edf3ee; border-color: #b7cabe; color: #111; }
      #host { max-width: 760px; margin: 0 auto; }
      .editor-card { padding: 24px 32px; border-radius: 12px; }
    </style>
  </head>
  <body>
    <div id="host"></div>
    <script type="module" src="/main.js"></script>
  </body>
</html>`,
  'main.js': `import { mount } from 'svelte';
import Harness from './Harness.svelte';
mount(Harness, { target: document.getElementById('host') });`,
  'Harness.svelte': `<script>
  import DocumentEditor from '${path.join(root, 'packages/renderer/src/svelte/DocumentEditor.svelte')}';
  import { createDocument } from '${path.join(root, 'packages/renderer/src/index.js')}';
  import {
    inspectInlineSelection, captureInlineBookmark, restoreInlineBookmark, formatInlineRange,
  } from '${path.join(root, 'packages/renderer/src/svelte/inline-dom.js')}';

  const initialDoc = createDocument([
    '第一段测试普通文字选中与格式工具栏。',
    '',
    '第二段用来验证三击和跨块选区边界。',
    '',
    '> 引用块里面的文字也应该支持格式。',
    '',
    '\`\`\`js',
    'const codeBlockLine = 42;',
    '\`\`\`',
    '',
    '<div>raw html block</div>',
  ].join('\\n'));
  initialDoc.title = 'Toolbar Harness';

  let doc = $state(initialDoc);
  let theme = $state('sage');
  let readonly = $state(false);
  let topMode = $state(false);

  window.__harness = {
    getDoc: () => doc,
    getMarkdown: () => doc.blocks[0]?.text ?? '',
    setDoc: (md) => {
      const next = createDocument(md);
      next.title = 'Toolbar Harness';
      doc = next;
    },
    setTheme: (next) => { theme = next; },
    setReadonly: (next) => { readonly = !!next; },
    setTopMode: (next) => {
      topMode = !!next;
      document.body.style.paddingTop = topMode ? '4px' : '80px';
    },
    inspectHelper: () => {
      const div = document.createElement('div');
      div.innerHTML = 'alpha <strong>beta</strong> <a href="https://example.com">gamma</a> delta';
      document.body.append(div);
      try {
        const range = document.createRange();
        const linkText = div.querySelector('a').firstChild;
        range.setStart(linkText, 0);
        range.setEnd(linkText, 5);
        const bm = captureInlineBookmark(div, range);
        const restored = restoreInlineBookmark(div, bm);
        const formatted = formatInlineRange(div, restored, 'bold');
        const inspected = inspectInlineSelection(div, formatted);
        return { bm, inspected };
      } finally {
        div.remove();
      }
    },
  };
</script>

<div class="editor-card" style:padding-top={topMode ? '0px' : '24px'}>
  <DocumentEditor value={doc} {theme} {readonly} onChange={(next) => { doc = next; return true; }} />
</div>`,
};

async function run() {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'renderer-block-toolbar-')));
  let server;
  let browser;
  try {
    await fs.symlink(path.join(root, 'node_modules'), path.join(dir, 'node_modules'));
    for (const [name, content] of Object.entries(harnessFiles)) {
      await fs.writeFile(path.join(dir, name), content, 'utf8');
    }
    server = await createServer({
      configFile: false,
      root: dir,
      cacheDir: path.join(dir, 'cache'),
      plugins: [svelte({ configFile: false })],
      server: { host: '127.0.0.1', port: 0, fs: { allow: [root, dir] } },
      logLevel: 'silent',
    });
    await server.listen();
    const url = server.resolvedUrls.local[0];

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await context.newPage();

    const pageErrors = [];
    let dialogCount = 0;
    page.on('pageerror', err => { pageErrors.push(String(err)); console.error('PAGEERROR:', err); });
    page.on('console', msg => { if (msg.type() === 'error') console.error('CONSOLE ERROR:', msg.text()); });
    page.on('dialog', async dialog => { dialogCount += 1; await dialog.dismiss(); });

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('.block-editor');

    // Helper: inspectInlineSelection + bookmark round-trip after formatInlineRange
    const helperRes = await page.evaluate(() => window.__harness.inspectHelper());
    assert.deepEqual(helperRes.bm, { start: 11, end: 16 });
    assert.equal(helperRes.inspected.bold, true);
    assert.equal(helperRes.inspected.link, true);
    assert.equal(helperRes.inspected.hasLink, true);
    assert.equal(helperRes.inspected.href, 'https://example.com');

    // 1. Unfocused mouse drag-select + zero mid-drag flicker
    const p1 = page.locator('.block-row[data-type="paragraph"] .editable').first();
    const p1Box = await p1.boundingBox();
    assert.ok(p1Box && p1Box.width > 120);
    await page.mouse.move(p1Box.x + 28, p1Box.y + p1Box.height / 2);
    await page.mouse.down();
    await page.mouse.move(p1Box.x + 112, p1Box.y + p1Box.height / 2, { steps: 6 });
    assert.equal(await page.locator('.format-bar').count(), 0, 'format bar must not flicker mid-drag');
    await page.mouse.up();
    await page.waitForSelector('.format-bar');
    const selectedText1 = await page.evaluate(() => window.getSelection()?.toString() || '');
    assert.ok(selectedText1.length >= 2, `expected dragged text, got ${JSON.stringify(selectedText1)}`);

    // 2. Back-to-back Bold -> Italic -> Code -> Bold(off) -> Clear Format with active-state reflection
    const boldBtn = page.locator('.format-bar button[aria-label="粗体"]');
    const italicBtn = page.locator('.format-bar button[aria-label="斜体"]');
    const codeBtn = page.locator('.format-bar button[aria-label="行内代码"]');
    const clearBtn = page.locator('.format-bar button[aria-label="清除格式"]');

    assert.equal(await boldBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(await clearBtn.isDisabled(), true);

    await boldBtn.click();
    assert.equal(await boldBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(await clearBtn.isDisabled(), false);
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).includes('**'), 'expected bold markdown');

    // Verify block promoted & focused so keyboard shortcuts work immediately
    const activeFocused = await page.evaluate(() => document.activeElement?.classList.contains('editable'));
    assert.equal(activeFocused, true, 'formatting an unfocused block should promote and focus it');

    await italicBtn.click();
    assert.equal(await boldBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(await italicBtn.getAttribute('aria-pressed'), 'true');

    await codeBtn.click();
    assert.equal(await codeBtn.getAttribute('aria-pressed'), 'true');

    await boldBtn.click();
    assert.equal(await boldBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(await italicBtn.getAttribute('aria-pressed'), 'true');

    await clearBtn.click();
    assert.equal(await boldBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(await italicBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(await codeBtn.getAttribute('aria-pressed'), 'false');
    assert.equal(await clearBtn.isDisabled(), true);
    assert.equal(
      (await page.evaluate(() => window.__harness.getMarkdown())).split('\n')[0],
      '第一段测试普通文字选中与格式工具栏。',
      'clear formatting should restore clean plain text'
    );

    // 3. Unified Undo right after formatting an initially unfocused drag-selected block
    await page.mouse.click(10, 10); // blur everything
    await page.waitForTimeout(50);
    assert.equal(await page.locator('.format-bar').count(), 0);
    await page.mouse.move(p1Box.x + 28, p1Box.y + p1Box.height / 2);
    await page.mouse.down();
    await page.mouse.move(p1Box.x + 96, p1Box.y + p1Box.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.waitForSelector('.format-bar');
    await boldBtn.click();
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).includes('**'));
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(60);
    assert.equal(
      (await page.evaluate(() => window.__harness.getMarkdown())).split('\n')[0],
      '第一段测试普通文字选中与格式工具栏。',
      'Cmd/Ctrl+Z should undo format applied to an unfocused block'
    );
    assert.equal(await page.locator('.format-bar').count(), 0, 'undo should dismiss stale format bar cleanly');

    // 4. Double-click word select on unfocused block + Keyboard Shift+Arrow selection
    await page.mouse.dblclick(p1Box.x + 60, p1Box.y + p1Box.height / 2);
    await page.waitForSelector('.format-bar');
    const dblLen = await page.evaluate(() => (window.getSelection()?.toString() || '').length);
    assert.ok(dblLen > 0, 'double-click on unfocused block must preserve word selection');

    await page.keyboard.press('Home');
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.format-bar').count(), 0, 'collapsed caret hides format bar');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
    await page.waitForSelector('.format-bar');
    assert.equal(await page.evaluate(() => window.getSelection()?.toString()), '第一段测');

    // 5. Inline Link Editor (no window.prompt, reject javascript:, auto-upgrade bare domain, prefill, Escape, Unlink)
    const linkBtn = page.locator('.format-bar button[aria-label="链接"]');
    assert.equal((await linkBtn.innerText()).trim(), '', 'link button must be pure icon-only matching TableToolbar');
    await linkBtn.click();
    const linkInput = page.locator('.format-bar .link-input');
    await linkInput.waitFor({ state: 'visible' });
    assert.equal(dialogCount, 0, 'must never invoke window.prompt');

    await linkInput.fill('javascript:alert(1)');
    await linkInput.press('Enter');
    await page.locator('.format-bar .link-error').waitFor({ state: 'visible' });

    await linkInput.fill('example.com/notes');
    await linkInput.press('Enter');
    await page.locator('.format-bar button[aria-label="编辑链接"]').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.format-bar button[aria-label="编辑链接"]').getAttribute('aria-pressed'), 'true');
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).includes('[第一段测](https://example.com/notes)'));

    // Re-open link editor and verify prefill + Escape cancel
    await page.locator('.format-bar button[aria-label="编辑链接"]').click();
    await linkInput.waitFor({ state: 'visible' });
    assert.equal(await linkInput.inputValue(), 'https://example.com/notes');
    await linkInput.press('Escape');
    await page.locator('.format-bar button[aria-label="编辑链接"]').waitFor({ state: 'visible' });
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).includes('[第一段测](https://example.com/notes)'));

    // Unlink
    await page.locator('.format-bar button[aria-label="编辑链接"]').click();
    await page.locator('.format-bar .link-remove').click();
    await page.locator('.format-bar button[aria-label="链接"]').waitFor({ state: 'visible' });
    assert.equal(
      (await page.evaluate(() => window.__harness.getMarkdown())).split('\n')[0],
      '第一段测试普通文字选中与格式工具栏。'
    );

    // 6. Turn-Into from floating toolbar (Paragraph -> H2 -> Paragraph)
    await page.locator('.format-bar .turn-trigger').click();
    await page.locator('.format-bar .turn-item', { hasText: '二级标题' }).click();
    assert.equal(await page.locator('.block-row[data-type="heading"][data-level="2"]').count(), 1);
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).startsWith('## 第一段'));
    // Selection preserved after turn-into so toolbar stays open and can bold inside H2
    await page.waitForSelector('.format-bar');
    await boldBtn.click();
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).startsWith('## **第一段测**'));
    await clearBtn.click();
    await page.locator('.format-bar .turn-trigger').click();
    await page.locator('.format-bar .turn-item', { hasText: '正文' }).click();

    // 7. Forbidden targets (code-static, active textarea.code, raw, cross-block, readonly) + triple-click normalization
    await page.mouse.click(10, 10);
    // Code static drag
    const codeBox = await page.locator('.code-static').boundingBox();
    await page.mouse.move(codeBox.x + 16, codeBox.y + codeBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(codeBox.x + 110, codeBox.y + codeBox.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.format-bar').count(), 0, 'no format bar on static code block');

    // Active textarea.code selection
    await page.locator('.code-static').click();
    await page.locator('textarea.code').waitFor({ state: 'visible' });
    await page.keyboard.press('ControlOrMeta+a');
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.format-bar').count(), 0, 'no format bar inside code textarea');

    // Raw block drag
    const rawBox = await page.locator('pre.raw').boundingBox();
    await page.mouse.move(rawBox.x + 16, rawBox.y + rawBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(rawBox.x + 100, rawBox.y + rawBox.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.format-bar').count(), 0, 'no format bar on raw block');

    // Cross-block drag (p1 -> p2)
    const p1b = await page.locator('.block-row[data-type="paragraph"] .editable').nth(0).boundingBox();
    const p2b = await page.locator('.block-row[data-type="paragraph"] .editable').nth(1).boundingBox();
    await page.mouse.move(p1b.x + 30, p1b.y + p1b.height / 2);
    await page.mouse.down();
    await page.mouse.move(p2b.x + 80, p2b.y + p2b.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.format-bar').count(), 0, 'no format bar on genuine cross-block selection');

    // Triple-click single paragraph normalization (endContainer at next block offset 0)
    await page.mouse.click(p1b.x + 50, p1b.y + p1b.height / 2, { clickCount: 3 });
    await page.waitForSelector('.format-bar');
    await boldBtn.click();
    const mdAfterTriple = await page.evaluate(() => window.__harness.getMarkdown());
    assert.equal(mdAfterTriple.split('\n')[0], '**第一段测试普通文字选中与格式工具栏。**');
    assert.equal(mdAfterTriple.split('\n')[2], '第二段用来验证三击和跨块选区边界。');
    await clearBtn.click();

    // Readonly mode
    await page.evaluate(() => window.__harness.setReadonly(true));
    await page.mouse.move(p1b.x + 28, p1b.y + p1b.height / 2);
    await page.mouse.down();
    await page.mouse.move(p1b.x + 96, p1b.y + p1b.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.format-bar').count(), 0, 'no format bar in readonly mode');
    await page.evaluate(() => window.__harness.setReadonly(false));

    // 8. Geometry: top-edge auto-flip below & 390px narrow viewport clamping
    await page.evaluate(() => window.__harness.setTopMode(true));
    await page.waitForTimeout(40);
    const topP1Box = await page.locator('.block-row[data-type="paragraph"] .editable').first().boundingBox();
    await page.mouse.move(topP1Box.x + 20, topP1Box.y + topP1Box.height / 2);
    await page.mouse.down();
    await page.mouse.move(topP1Box.x + 90, topP1Box.y + topP1Box.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForSelector('.format-bar');
    const placement = await page.locator('.format-bar').getAttribute('data-placement');
    const barTopBox = await page.locator('.format-bar').boundingBox();
    assert.equal(placement, 'below', 'toolbar near top edge should flip below selection');
    assert.ok(barTopBox.y >= topP1Box.y + topP1Box.height - 2, 'flipped bar must sit below selected line');

    // Narrow 390px clamping (including Link mode)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(80);
    const barMobileBox = await page.locator('.format-bar').boundingBox();
    assert.ok(barMobileBox.x >= 0 && barMobileBox.x + barMobileBox.width <= 390, 'toolbar must stay within 390px viewport');
    await page.locator('.format-bar button[aria-label="链接"]').click();
    await page.locator('.format-bar .link-input').waitFor({ state: 'visible' });
    await page.waitForTimeout(40);
    const linkMobileBox = await page.locator('.format-bar').boundingBox();
    assert.ok(linkMobileBox.x >= 0 && linkMobileBox.x + linkMobileBox.width <= 390, 'link bar must stay within 390px viewport');
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflowX, false, 'fixed format bar must never cause horizontal overflow');
    await page.locator('.format-bar .link-cancel').click();

    // 9. Dark-mode glare check (pine & midnight) against hostile host button CSS
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.evaluate(() => { window.__harness.setTopMode(false); window.__harness.setTheme('pine'); });
    await page.mouse.click(10, 10);
    await page.waitForTimeout(60);
    const p1DarkBox = await page.locator('.block-row[data-type="paragraph"] .editable').first().boundingBox();
    await page.mouse.move(p1DarkBox.x + 24, p1DarkBox.y + p1DarkBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(p1DarkBox.x + 96, p1DarkBox.y + p1DarkBox.height / 2, { steps: 4 });
    await page.mouse.up();
    await page.waitForSelector('.format-bar');

    await boldBtn.hover();
    const pineColors = await page.evaluate(() => {
      const bar = document.querySelector('.format-bar');
      const bold = document.querySelector('.format-bar button[aria-label="粗体"]');
      return {
        barBg: getComputedStyle(bar).backgroundColor,
        hoverBg: getComputedStyle(bold).backgroundColor,
      };
    });
    assert.equal(pineColors.barBg, 'rgb(30, 39, 34)', 'pine format-bar must use dark elevated surface');
    assert.notEqual(pineColors.hoverBg, 'rgb(237, 243, 238)', 'host white button hover must not bleed into dark format-bar');
    assert.notEqual(pineColors.hoverBg, 'rgb(255, 255, 255)', 'host white button bg must not bleed into dark format-bar');

    await page.locator('.format-bar button[aria-label="链接"]').click();
    await page.locator('.format-bar .link-input').waitFor({ state: 'visible' });
    const linkInputBg = await page.evaluate(() => getComputedStyle(document.querySelector('.format-bar .link-input')).backgroundColor);
    assert.equal(linkInputBg, 'rgb(21, 28, 24)', 'pine link input must use dark surface');
    await page.locator('.format-bar .link-cancel').click();

    // 10. CJK Italic synthesis fix + Enriched inline toolbar (U, S, Quick Highlight, Color Popover, dark/light, reload, mobile width)
    await page.evaluate(() => {
      window.__harness.setTheme('sage');
      window.__harness.setDoc('回看这一周的小进展\n\n第二行对照');
    });
    await page.waitForTimeout(50);
    const cjkBox = await page.locator('.block-row[data-type="paragraph"] .editable').first().boundingBox();
    await page.mouse.move(cjkBox.x + 2, cjkBox.y + cjkBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(cjkBox.x + 76, cjkBox.y + cjkBox.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForSelector('.format-bar');

    await page.locator('.format-bar button[aria-label="斜体"]').click();
    const emInfo = await page.evaluate(() => {
      const em = document.querySelector('.block-row .editable em');
      if (!em) return null;
      const cs = getComputedStyle(em);
      return { text: em.textContent, fontStyle: cs.fontStyle, synthStyle: cs.fontSynthesisStyle };
    });
    assert.ok(emInfo && emInfo.text.length >= 2, 'italic click must wrap CJK selection in <em>');
    assert.equal(emInfo.fontStyle, 'italic', 'em must compute font-style: italic');
    assert.equal(emInfo.synthStyle, 'auto', 'BlockEditor must override host :root font-synthesis: none so CJK slants');

    // Toggle Underline & Strike & Quick Highlight
    const uBtn = page.locator('.format-bar button[aria-label="下划线"]');
    const sBtn = page.locator('.format-bar button[aria-label="删除线"]');
    const qhBtn = page.locator('.format-bar button[aria-label="高亮"]');
    await uBtn.click();
    assert.equal(await uBtn.getAttribute('aria-pressed'), 'true');
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).includes('<u>'));

    await sBtn.click();
    assert.equal(await sBtn.getAttribute('aria-pressed'), 'true');
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).includes('~~'));

    await qhBtn.click();
    assert.equal(await qhBtn.getAttribute('aria-pressed'), 'true');
    assert.ok((await page.evaluate(() => window.__harness.getMarkdown())).includes('rt-bg-yellow'));

    // Open A color popover, apply red text + green highlight, compare light vs dark computed colors
    await page.locator('.format-bar button[aria-label="文字颜色与高亮"]').click();
    await page.locator('.format-bar .color-popover').waitFor({ state: 'visible' });
    await page.locator('.format-bar .color-popover button[aria-label="文字红色"]').click();
    await page.locator('.format-bar .color-popover button[aria-label="绿色高亮"]').click();
    const lightSpan = await page.evaluate(() => {
      const el = document.querySelector('.block-row .editable .rt-c-red');
      const bgEl = document.querySelector('.block-row .editable .rt-bg-green');
      return {
        color: el ? getComputedStyle(el).color : '',
        bg: bgEl ? getComputedStyle(bgEl).backgroundColor : '',
        md: window.__harness.getMarkdown(),
      };
    });
    assert.equal(lightSpan.color, 'rgb(186, 47, 40)', 'light rt-c-red should match WCAG calibrated light red');
    assert.equal(lightSpan.bg, 'rgb(218, 241, 225)', 'light rt-bg-green should match light green highlight');

    await page.evaluate(() => window.__harness.setTheme('midnight'));
    await page.waitForTimeout(40);
    const darkSpan = await page.evaluate(() => {
      const el = document.querySelector('.block-row .editable .rt-c-red');
      const bgEl = document.querySelector('.block-row .editable .rt-bg-green');
      return {
        color: el ? getComputedStyle(el).color : '',
        bg: bgEl ? getComputedStyle(bgEl).backgroundColor : '',
      };
    });
    assert.equal(darkSpan.color, 'rgb(242, 139, 130)', 'dark rt-c-red must adapt automatically for midnight theme');
    assert.equal(darkSpan.bg, 'rgb(27, 57, 42)', 'dark rt-bg-green must adapt automatically for midnight theme');

    // Reload markdown starting with <u> / <span class="rt-c-red"> must remain a paragraph, not raw
    await page.evaluate(() => window.__harness.setDoc(window.__harness.getMarkdown()));
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row[data-type="raw"]').count(), 0, 'inline-HTML formatted paragraph must not parse as raw on reload');
    assert.equal(await page.locator('.block-row[data-type="paragraph"]').count(), 2);

    // Clear format strips all marks (em, u, del, rt-c, rt-bg) cleanly
    await page.mouse.click(cjkBox.x + 20, cjkBox.y + cjkBox.height / 2, { clickCount: 3 });
    await page.waitForSelector('.format-bar');
    await clearBtn.click();
    assert.equal((await page.evaluate(() => window.__harness.getMarkdown())).split('\n')[0], '回看这一周的小进展');

    // Verify enriched toolbar fits inside 390px narrow viewport without overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(60);
    const narrowBox = await page.locator('.format-bar').boundingBox();
    assert.ok(narrowBox && narrowBox.x >= 0 && narrowBox.x + narrowBox.width <= 390, `enriched toolbar overflowed 390px: ${JSON.stringify(narrowBox)}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'no horizontal overflow at 390px');
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.waitForTimeout(40);

    // 11. Multi-line drag selection (from active & static blocks) + spanning outer group grip + DnD + batch menu + keyboard
    const todoDoc = [
      '### 想法收集',
      '',
      '- [ ] 回看这一周的小进展',
      '- [ ] 为最重要的一件事留出整段时间',
      '- [ ] 整理下周计划',
      '',
      '> 把计划写下来，是为了更从容地行动。',
    ].join('\n');
    await page.evaluate((md) => { window.__harness.setTheme('midnight'); window.__harness.setDoc(md); }, todoDoc);
    await page.waitForTimeout(60);

    // 11a. Drag from an ACTIVE block (with blinking caret and unsaved edit) down across 3 todos
    const h3Editable = page.locator('.block-row[data-type="heading"] .editable').first();
    const h3Box = await h3Editable.boundingBox();
    await page.mouse.click(h3Box.x + h3Box.width - 6, h3Box.y + h3Box.height / 2);
    await page.waitForSelector('.block-row[data-type="heading"].active');
    await page.keyboard.type('更新');
    const todo3Row = page.locator('.block-row[data-type="todo"]').nth(2);
    const todo3Box = await todo3Row.boundingBox();
    await page.mouse.move(h3Box.x + 20, h3Box.y + h3Box.height / 2);
    await page.mouse.down();
    await page.mouse.move(todo3Box.x + 40, todo3Box.y + todo3Box.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(60);

    const mdAfterActiveDrag = await page.evaluate(() => window.__harness.getMarkdown());
    assert.ok(mdAfterActiveDrag.startsWith('### 想法收集更新'), `unsaved active block edit must flush on drag promotion, got: ${JSON.stringify(mdAfterActiveDrag)}`);
    assert.equal(await page.locator('.block-row.selected').count(), 4, 'active drag from heading to 3rd todo must select 4 rows');
    assert.equal(await page.locator('.format-bar').count(), 0, 'format bar must stay hidden during block multi-select');
    const perRowHandleHidden = await page.evaluate(() => {
      const h = document.querySelector('.block-row .handle');
      const cs = getComputedStyle(h);
      return cs.opacity === '0' && cs.pointerEvents === 'none';
    });
    assert.equal(perRowHandleHidden, true, 'per-row handles must hide while multi-selected');

    const groupGrip = page.locator('.group-grip');
    assert.equal(await groupGrip.count(), 1, 'exactly one spanning group grip for contiguous 4-row selection');
    const gripBox = await groupGrip.boundingBox();
    const firstSelBox = await page.locator('.block-row.selected').first().boundingBox();
    const lastSelBox = await page.locator('.block-row.selected').last().boundingBox();
    assert.ok(gripBox.x >= 0, 'spanning group grip must stay inside viewport');
    assert.ok(Math.abs(gripBox.y - firstSelBox.y) <= 2, 'group grip top must align with first selected row');
    assert.ok(Math.abs((gripBox.y + gripBox.height) - (lastSelBox.y + lastSelBox.height)) <= 2, 'group grip bottom must align with last selected row');
    assert.equal((await page.locator('.group-count').innerText()).trim(), '4');

    // 11b. Escape clears selection, then intra-block horizontal drag still opens format-bar
    await page.keyboard.press('Escape');
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row.selected').count(), 0);
    assert.equal(await page.locator('.group-grip').count(), 0);
    const todo1EdBox = await page.locator('.block-row[data-type="todo"] .editable').first().boundingBox();
    await page.mouse.move(todo1EdBox.x + 10, todo1EdBox.y + todo1EdBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(todo1EdBox.x + 80, todo1EdBox.y + todo1EdBox.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForSelector('.format-bar');
    assert.equal(await page.locator('.block-row.selected').count(), 0, 'intra-block horizontal drag must stay text selection');

    // 11c. Static upward drag across the 3 todos -> spanning grip covers the 3 todos
    await page.mouse.click(10, 10);
    await page.waitForTimeout(40);
    const t1Box = await page.locator('.block-row[data-type="todo"]').nth(0).boundingBox();
    const t3Box = await page.locator('.block-row[data-type="todo"]').nth(2).boundingBox();
    await page.mouse.move(t3Box.x + 80, t3Box.y + t3Box.height / 2);
    await page.mouse.down();
    await page.mouse.move(t1Box.x + 80, t1Box.y + t1Box.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(50);
    assert.equal(await page.locator('.block-row.selected').count(), 3, 'upward static drag across 3 todos selects 3 rows');
    assert.equal((await page.locator('.group-count').innerText()).trim(), '3');

    // 11d. Self-drop onto a selected row is a clean no-op; dropping above heading moves all 3 atomically; single Undo restores
    const beforeDropMd = await page.evaluate(() => window.__harness.getMarkdown());
    await page.evaluate(() => {
      const grip = document.querySelector('.group-grip');
      const target = document.querySelectorAll('.block-row[data-type="todo"]')[1];
      const dt = new DataTransfer();
      grip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      const r = target.getBoundingClientRect();
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: r.top + r.height / 2, dataTransfer: dt }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientY: r.top + r.height / 2, dataTransfer: dt }));
      grip.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    });
    assert.equal(await page.evaluate(() => window.__harness.getMarkdown()), beforeDropMd, 'self-drop onto selected row must be a no-op');

    await page.evaluate(() => {
      const grip = document.querySelector('.group-grip');
      const heading = document.querySelector('.block-row[data-type="heading"]');
      const dt = new DataTransfer();
      grip.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
      const r = heading.getBoundingClientRect();
      heading.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientY: r.top + 2, dataTransfer: dt }));
      heading.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientY: r.top + 2, dataTransfer: dt }));
      grip.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    });
    await page.waitForTimeout(50);
    const afterDropLines = (await page.evaluate(() => window.__harness.getMarkdown())).split('\n');
    assert.equal(afterDropLines[0], '- [ ] 回看这一周的小进展');
    assert.equal(afterDropLines[2], '- [ ] 整理下周计划');
    assert.equal(afterDropLines[4], '### 想法收集更新');

    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(60);
    assert.equal(await page.evaluate(() => window.__harness.getMarkdown()), beforeDropMd, 'single Cmd/Ctrl+Z must undo multi-block drag atomically');

    // 11e. Single-row grip menu "选中连续待办（共 3 项）" + spanning grip Batch Menu (check all, convert, delete + undo)
    const todo2Row = page.locator('.block-row[data-type="todo"]').nth(1);
    await todo2Row.hover();
    await todo2Row.locator('.grip').click();
    const runSelectBtn = page.locator('.menu .run-select-item');
    await runSelectBtn.waitFor({ state: 'visible' });
    assert.ok((await runSelectBtn.innerText()).includes('选中连续待办（共 3 项）'));
    await runSelectBtn.click();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row.selected').count(), 3);
    assert.equal(await page.locator('.group-grip').count(), 1);

    // Open Batch Menu from spanning group grip -> mark all done -> convert to bullet -> undo -> delete -> undo
    await page.locator('.group-grip').click();
    await page.locator('.batch-menu').waitFor({ state: 'visible' });
    await page.locator('.batch-menu button', { hasText: '全部标记完成' }).click();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row[data-type="todo"] input:checked').count(), 3);

    await page.locator('.group-grip').click();
    await page.locator('.batch-menu').waitFor({ state: 'visible' });
    await page.locator('.batch-menu .batch-chip', { hasText: '无序' }).click();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row[data-type="bullet"]').count(), 3);
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(50);
    assert.equal(await page.locator('.block-row[data-type="todo"]').count(), 3);

    // Double-click single-row grip to quickly select contiguous same-type run
    await page.locator('.block-row[data-type="todo"]').nth(0).hover();
    await page.locator('.block-row[data-type="todo"]').nth(0).locator('.grip').dblclick();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row.selected').count(), 3, 'double-clicking single-row grip selects contiguous same-type run');

    // Copy selected blocks as Markdown via copy event on .block-editor
    const copiedMd = await page.evaluate(() => {
      const editor = document.querySelector('.block-editor');
      const dt = new DataTransfer();
      editor.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: dt }));
      return dt.getData('text/plain');
    });
    assert.equal(copiedMd.split('\n').length, 3);
    assert.ok(copiedMd.includes('回看这一周的小进展') && copiedMd.includes('整理下周计划'));

    // Batch delete via batch menu + atomic undo
    await page.locator('.group-grip').click();
    await page.locator('.batch-menu button', { hasText: '删除 3 个区块' }).click();
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row[data-type="todo"]').count(), 0);
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(50);
    assert.equal(await page.locator('.block-row[data-type="todo"]').count(), 3);

    // 11f. Two-stage Cmd/Ctrl+A (1st inline, 2nd all blocks) & Shift+ArrowDown boundary promotion
    await h3Editable.click();
    await page.keyboard.press('ControlOrMeta+a');
    assert.equal(await page.locator('.block-row.selected').count(), 0, '1st Cmd/Ctrl+A selects inline text');
    await page.keyboard.press('ControlOrMeta+a');
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row.selected').count(), 5, '2nd Cmd/Ctrl+A selects all blocks in BlockEditor');
    await page.keyboard.press('Escape');

    await page.mouse.click(h3Box.x + h3Box.width - 6, h3Box.y + h3Box.height / 2);
    await page.waitForSelector('.block-row[data-type="heading"].active');
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(40);
    assert.equal(await page.locator('.block-row.selected').count(), 2, 'Shift+ArrowDown at block end promotes to 2-block selection');

    assert.equal(dialogCount, 0, 'no native prompts should ever appear');
    assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join('\n')}`);
    console.log('PASS: drag/dblclick/keyboard/triple-click selection, italic synthesis, enriched toolbar, multi-line drag, spanning group grip, batch menu, DnD, undo, clamping, dark-mode isolation');
  } finally {
    await browser?.close();
    await server?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
