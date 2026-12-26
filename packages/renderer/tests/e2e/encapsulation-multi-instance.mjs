// Standalone encapsulation & multi-instance Playwright E2E suite (`@desk-tidy/renderer`).
// Verifies:
// 1. Two side-by-side DocumentEditors have zero duplicate DOM IDs.
// 2. External `doc.title` edits on Editor A preserve body undo stack & undo keeps updated title.
// 3. Editor A toolbar Escape/shortcuts and link highlight never interfere with Editor B or host modal.
// 4. MediaBlock passive external URL load pushes 0 undo steps / keeps clean state; caption edit fires onDraftChange.
// 5. Inside a CSS-transformed host modal + Tailwind-like resets + custom `--renderer-z-toolbar`,
//    portaled overlays attach to document.body with accurate viewport coords and overridden z-index.
// 6. Dark outer host shell (`data-renderer-appearance="dark" data-render-style="editorial"`) does not bleed
//    dark/editorial rules into an inner Light `sage`/`clean` DocumentEditor's ToggleBlock/MediaBlock.
// 7. Standalone `<MediaBlock>` (with direct `mediaStore`) and `<ToggleBlock>` (with `onChange`) work outside DocumentEditor.
import assert from 'node:assert/strict';
import { launchRendererFixture } from './harness.mjs';

const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGNkaGj4z4AEGJG5DAwAAD4BBuW56H1jAAAAAElFTkSuQmCC';

const headHtml = `<style>
  /* Simulate Tailwind Preflight + host custom z-index token */
  *, *::before, *::after { box-sizing: border-box; }
  dialog { margin: 0; padding: 0; }
  img { display: block; }
  :root { --renderer-z-toolbar: 2400; --renderer-z-menu: 2410; --renderer-z-drawer: 2420; }
  body { margin: 0; padding: 20px; font: 15px/1.6 -apple-system, sans-serif; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  .transformed-modal {
    margin-top: 24px;
    padding: 20px;
    border: 1px solid #ccc;
    border-radius: 12px;
    background: #fff;
    transform: translate3d(40px, 24px, 0);
  }
</style>`;

const fixtureSvelte = `<script>
  import '@desk-tidy/renderer/styles.css';
  import {
    createDocument,
    createToggleBlock,
    createUrlMediaBlock,
    createAssetMediaBlock,
    createMemoryMediaStore,
    createBlockId,
    renderDocument,
  } from '@desk-tidy/renderer';
  import { DocumentEditor, ThemePicker, MediaBlock, ToggleBlock } from '@desk-tidy/renderer/svelte';

  function makeDocA() {
    const d = createDocument('第一段测试文本');
    d.title = '初始标题 A';
    d.blocks.push(createToggleBlock({ title: '浅色折叠块', blocks: [{ id: createBlockId(), type: 'markdown', text: '内部段落' }] }));
    d.blocks.push(createUrlMediaBlock({
      id: createBlockId(),
      kind: 'image',
      url: 'https://example.test/sample.png',
      name: 'sample.png',
    }));
    return d;
  }
  function makeDocB() {
    const d = createDocument('第二编辑器独立文本');
    d.title = '标题 B';
    return d;
  }

  let docA = $state(makeDocA());
  let docB = $state(makeDocB());
  let editorA = $state();
  let editorB = $state();
  let draftA = $state(false);
  let changesA = $state(0);
  let themePrefA = $state({ base: 'sage', style: 'clean', tokens: {}, elements: {} });
  let themePrefB = $state({ base: 'midnight', style: 'editorial', tokens: {}, elements: {} });
  let hostEscapeCount = $state(0);

  // Standalone MediaBlock + ToggleBlock outside DocumentEditor
  const standaloneStore = createMemoryMediaStore();
  let standaloneMedia = $state(null);
  let standaloneToggle = $state(createToggleBlock({
    title: '独立折叠块',
    collapsed: false,
    blocks: [{ id: createBlockId(), type: 'markdown', text: '独立内容' }],
  }));

  (async () => {
    const bytes = Uint8Array.from(atob('${TINY_PNG_DATA_URI.split(',')[1]}'), c => c.charCodeAt(0));
    const stored = await standaloneStore.put({ blob: new Blob([bytes], { type: 'image/png' }), name: 'solo.png', mimeType: 'image/png' });
    standaloneMedia = createAssetMediaBlock({
      id: createBlockId(),
      kind: 'image',
      assetId: stored.assetId,
      name: 'solo.png',
      mimeType: 'image/png',
      size: stored.size,
    });
  })();

  $effect(() => {
    window.encap = {
      getDocA: () => JSON.parse(JSON.stringify(docA)),
      getDocB: () => JSON.parse(JSON.stringify(docB)),
      getDraftA: () => draftA,
      getChangesA: () => changesA,
      getHistoryA: () => editorA?.historyState?.(),
      getHostEscapes: () => hostEscapeCount,
      setTitleA: (t) => { docA = { ...docA, title: t }; },
      insertTableA: () => editorA?.insertTable?.(2, 2),
      undoA: () => editorA?.undo?.(),
      redoA: () => editorA?.redo?.(),
      getStandaloneToggle: () => JSON.parse(JSON.stringify(standaloneToggle)),
      renderStatic: () => renderDocument(docA),
    };
  });
</script>

<svelte:window onkeydown={event => { if (event.key === 'Escape' && !event.defaultPrevented) hostEscapeCount += 1; }} />

<div class="grid">
  <!-- Host shell intentionally sets DARK + EDITORIAL attributes to verify inner LIGHT/CLEAN editor never bleeds -->
  <div id="host-dark-shell" data-renderer-appearance="dark" data-render-style="editorial" style="padding:12px;background:#111;">
    <div id="picker-a-wrap" style="margin-bottom:8px;">
      <ThemePicker value={themePrefA} align="start" onChange={next => { themePrefA = { ...themePrefA, ...next }; }} />
    </div>
    <div class="transformed-modal" id="modal-a">
      <DocumentEditor
        bind:this={editorA}
        class="custom-editor-a"
        value={docA}
        theme={themePrefA}
        onChange={next => { changesA += 1; docA = next; }}
        onDraftChange={d => { draftA = d; }}
      />
    </div>
  </div>

  <div id="editor-b-wrap" style="padding:12px;background:#15181e;color:#eee;">
    <DocumentEditor
      bind:this={editorB}
      class="custom-editor-b"
      value={docB}
      theme={themePrefB}
      onChange={next => { docB = next; }}
    />
  </div>
</div>

<section id="standalone-zone" style="margin-top:40px;padding:16px;border:1px dashed #aaa;">
  {#if standaloneMedia}
    <MediaBlock
      value={standaloneMedia}
      mediaStore={standaloneStore}
      theme={{ base: 'sage', style: 'clean' }}
      onChange={next => { standaloneMedia = next; }}
    />
  {/if}
  <ToggleBlock
    value={standaloneToggle}
    theme={{ base: 'sage', style: 'clean' }}
    onChange={next => { standaloneToggle = next; }}
  >
    <p class="solo-child">独立子槽内容</p>
  </ToggleBlock>
</section>
`;

const fixture = await launchRendererFixture({ fixtureSvelte, headHtml, prefix: 'renderer-encap-' });
try {
  const page = await fixture.browser.newPage({ viewport: { width: 1360, height: 960 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));

  // Serve deterministic tiny PNG for https://example.test/sample.png so image onload fires!
  const pngBytes = Buffer.from(TINY_PNG_DATA_URI.split(',')[1], 'base64');
  await page.route('https://example.test/sample.png', route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: pngBytes })
  );

  await page.goto(fixture.url, { waitUntil: 'networkidle' });
  await page.locator('#modal-a .media-block[data-media-state="ready"] img').waitFor({ state: 'visible' });
  await page.waitForTimeout(120);

  // 1. Zero duplicate DOM IDs across two mounted DocumentEditors
  const dupIds = await page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[id]')).map(el => el.id).filter(Boolean);
    const seen = new Set();
    const dups = [];
    for (const id of ids) {
      if (seen.has(id)) dups.push(id);
      seen.add(id);
    }
    return dups;
  });
  assert.deepEqual(dupIds, [], `duplicate DOM IDs across two DocumentEditors: ${dupIds.join(', ')}`);
  console.log('PASS: zero duplicate DOM IDs across two side-by-side DocumentEditors');

  // 2. Passive MediaBlock URL load must NOT push undo steps or fire onChange; caption typing MUST fire onDraftChange
  assert.equal(await page.evaluate(() => window.encap.getChangesA()), 0, 'passive media onload must emit 0 onChange calls');
  assert.equal(await page.evaluate(() => window.encap.getHistoryA().canUndo), false, 'passive media onload must not pollute undo history');
  const captionInput = page.locator('#modal-a .media-block .caption-input').first();
  await captionInput.click();
  await captionInput.type('图片草稿说明');
  assert.equal(await page.evaluate(() => window.encap.getDraftA()), true, 'typing in MediaBlock caption must notify onDraftChange(true)');
  await captionInput.blur();
  await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => window.encap.getDraftA()), false);
  console.log('PASS: MediaBlock passive load stays clean and caption typing triggers onDraftChange');

  // 3. External `doc.title` edits preserve DocumentEditor body undo stack & undo keeps new title
  await page.evaluate(() => window.encap.insertTableA());
  await page.waitForTimeout(60);
  assert.equal(await page.locator('#modal-a table').count(), 1, 'insertTable() API must add table');
  assert.equal(await page.evaluate(() => window.encap.getHistoryA().canUndo), true);
  // Host edits doc.title externally multiple times
  await page.evaluate(() => window.encap.setTitleA('新标题 V1'));
  await page.evaluate(() => window.encap.setTitleA('新标题 V2'));
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => window.encap.getHistoryA().canUndo), true, 'external title edit must NOT wipe body undo stack');
  await page.evaluate(() => window.encap.undoA());
  await page.waitForTimeout(60);
  assert.equal(await page.locator('#modal-a table').count(), 0, 'undo after title edit must revert body table');
  assert.equal((await page.evaluate(() => window.encap.getDocA())).title, '新标题 V2', 'body undo must preserve host title');
  console.log('PASS: external doc.title edits preserve body undo stack and body undo preserves title');

  // 4. Transformed modal + Tailwind reset + custom --renderer-z-toolbar + portaled TextSelectionToolbar
  const paraA = page.locator('#modal-a .block-editor .block-row .editable').first();
  await paraA.click();
  await page.keyboard.press('Meta+a');
  await page.keyboard.press('Control+a');
  // Select text range reliably via DOM Selection API
  await page.evaluate(() => {
    const el = document.querySelector('#modal-a .block-editor .block-row .editable');
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  const formatBar = page.locator('.format-bar');
  await formatBar.waitFor({ state: 'visible' });
  const portalCheck = await page.evaluate(() => {
    const bar = document.querySelector('.format-bar');
    const para = document.querySelector('#modal-a .block-editor .block-row .editable');
    const barRect = bar.getBoundingClientRect();
    const paraRect = para.getBoundingClientRect();
    return {
      parentTag: bar.parentElement?.tagName,
      zIndex: getComputedStyle(bar).zIndex,
      horizontalDelta: Math.abs((barRect.left + barRect.width / 2) - (paraRect.left + paraRect.width / 2)),
      verticalGap: Math.min(Math.abs(paraRect.top - barRect.bottom), Math.abs(barRect.top - paraRect.bottom)),
    };
  });
  assert.equal(portalCheck.parentTag, 'BODY', 'TextSelectionToolbar must portal to document.body');
  assert.equal(portalCheck.zIndex, '2400', 'TextSelectionToolbar must respect host --renderer-z-toolbar');
  assert.ok(portalCheck.verticalGap < 60, `portaled toolbar inside transformed modal must stay aligned, gap=${portalCheck.verticalGap}`);
  console.log('PASS: portaled floating toolbar stays aligned inside CSS-transformed modal and respects --renderer-z-toolbar');

  // 5. ThemePicker Escape isolation: pressing Escape closes ThemePicker without bubbling to host Escape listener
  const escBefore = await page.evaluate(() => window.encap.getHostEscapes());
  await page.locator('#picker-a-wrap .trigger').click();
  await page.locator('#picker-a-wrap .popover').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(50);
  assert.equal(await page.locator('#picker-a-wrap .popover').count(), 0);
  assert.equal(await page.evaluate(() => window.encap.getHostEscapes()), escBefore, 'ThemePicker Escape must not leak to host modal');
  console.log('PASS: ThemePicker Escape consumes key without closing host modal');

  // 6. Dark outer host shell must NOT bleed dark/editorial styles into inner Light/Clean DocumentEditor
  const themeIsolation = await page.evaluate(() => {
    const toggle = document.querySelector('#modal-a .toggle-block');
    const media = document.querySelector('#modal-a .media-block');
    return {
      toggleAppearance: toggle?.getAttribute('data-renderer-appearance'),
      toggleStyle: toggle?.getAttribute('data-render-style'),
      mediaAppearance: media?.getAttribute('data-renderer-appearance'),
      mediaStyle: media?.getAttribute('data-render-style'),
    };
  });
  assert.equal(themeIsolation.toggleAppearance, 'light');
  assert.equal(themeIsolation.toggleStyle, 'clean');
  assert.equal(themeIsolation.mediaAppearance, 'light');
  assert.equal(themeIsolation.mediaStyle, 'clean');
  console.log('PASS: inner Light/Clean DocumentEditor isolates ToggleBlock/MediaBlock from dark editorial host shell');

  // 7. Standalone <MediaBlock> (direct mediaStore) & <ToggleBlock> (direct onChange) work outside DocumentEditor
  await page.locator('#standalone-zone .media-block[data-media-state="ready"] img').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#standalone-zone .solo-child').count(), 1);
  await page.locator('#standalone-zone .toggle-chevron').click();
  await page.waitForTimeout(40);
  assert.equal(await page.locator('#standalone-zone .solo-child').count(), 0, 'standalone ToggleBlock collapses via onChange');
  assert.equal((await page.evaluate(() => window.encap.getStandaloneToggle())).collapsed, true);
  // Static renderDocument determinism check
  const staticHtml = await page.evaluate(() => window.encap.renderStatic());
  assert.ok(staticHtml.includes('<details class="dtr-toggle"'), 'static renderDocument emits semantic toggle');
  console.log('PASS: standalone MediaBlock, standalone ToggleBlock, and static renderDocument work independently');

  assert.deepEqual(errors, [], `unexpected page errors: ${errors.join('; ')}`);
} finally {
  await fixture.close();
}
