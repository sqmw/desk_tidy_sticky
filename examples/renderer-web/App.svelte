<script>
  import { onMount, untrack } from 'svelte';
  import DocumentEditor from '../../packages/renderer/src/svelte/DocumentEditor.svelte';
  import ThemePicker from '../../packages/renderer/src/svelte/ThemePicker.svelte';
  import { createDocumentSession, parseDocument, serializeDocument, createTable, createBlockId, hasLocalMediaAssets, collectMediaAssetIds, DEFAULT_RENDERER_THEME_ID, DEFAULT_RENDER_STYLE_ID, resolveRendererTheme, themeToStyleString, serializeRendererThemeJson, parseRendererThemeJson } from '../../packages/renderer/src/index.js';
  import { createSample } from './sample.js';
  import { openDemoMediaStore } from './media-store.js';

  const STORAGE_KEY = 'desk-tidy-renderer:web-demo:v1';
  const THEME_STORAGE_KEY = 'desk-tidy-renderer:web-demo:theme:v1';
  let doc = $state(createSample());
  let mediaStore = $state(null);
  let themePref = $state({ base: DEFAULT_RENDERER_THEME_ID, style: DEFAULT_RENDER_STYLE_ID, tokens: {}, elements: {} });
  const resolvedTheme = $derived(resolveRendererTheme(themePref));
  const themeStyle = $derived(themeToStyleString(resolvedTheme));
  let notice = $state('');
  let error = $state('');
  let dirty = $state(false);
  let saving = $state(false);
  let storageBlocked = $state(false);
  let pendingDocument = $state(null);
  let pendingSaved = false;
  let fileInput;
  let dialog = $state(null);
  let editor = $state(null);
  let editorDraft = $state(false);
  const unsaved = $derived(dirty || editorDraft);
  $effect(() => { if (pendingDocument) dialog?.showModal(); else dialog?.close(); });
  const session = createDocumentSession(untrack(() => doc), {
    saved: false,
    save: snapshot => {
      if (storageBlocked) throw new Error('浏览器内的副本无法读取。可以下载原始副本或导出当前文档，本页不会覆盖它。');
      localStorage.setItem(STORAGE_KEY, serializeDocument(snapshot));
    },
  });
  onMount(() => {
    let disposed = false;
    void openDemoMediaStore().then(store => {
      if (disposed) { store.close?.(); return; }
      mediaStore = store;
    });
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme) {
        const parsedTheme = parseRendererThemeJson(savedTheme);
        themePref = {
          base: parsedTheme.base,
          style: parsedTheme.style,
          tokens: { ...parsedTheme.tokens },
          elements: { ...parsedTheme.elements },
        };
      }
    } catch { /* ignore invalid or blocked theme storage; keep default preset */ }
    try {
      const existing = localStorage.getItem(STORAGE_KEY);
      if (existing) { session.load(parseDocument(existing), { discard: true }); doc = session.document; notice = '已打开上次保存在此浏览器的文档'; }
    } catch (reason) { storageBlocked = true; error = reason instanceof Error ? reason.message : '无法读取浏览器副本。'; }
    dirty = session.dirty;
    function beforeLeave(event) {
      if (session.dirty || editor?.hasDraft?.()) { event.preventDefault(); event.returnValue = ''; }
    }
    window.addEventListener('beforeunload', beforeLeave);
    return () => {
      disposed = true;
      mediaStore?.close?.();
      window.removeEventListener('beforeunload', beforeLeave);
    };
  });

  function apply(next) {
    try { session.update(next); doc = session.document; dirty = session.dirty; error = ''; notice = ''; return true; }
    catch (reason) { error = reason instanceof Error ? reason.message : '修改未应用。'; return false; }
  }
  function flush() {
    if (editor?.flush?.() === false) { error = '有一处编辑尚未完成，请先处理编辑器中的提示。'; return false; }
    return true;
  }
  async function save() {
    if (!flush()) return;
    saving = true;
    const ok = await session.save();
    saving = false; dirty = session.dirty;
    if (ok) { notice = dirty ? '已保存刚才的版本，仍有新的修改' : '已保存到此浏览器，刷新后仍可继续'; error = ''; }
    else { error = session.error; notice = ''; }
  }
  function download(text, filename, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportDocument() {
    if (!flush()) return;
    download(serializeDocument(doc), 'desk-tidy-document.json');
    notice = hasLocalMediaAssets(doc)
      ? '已导出文档副本。本地媒体文件保存在当前浏览器，换设备打开时可一键重新选择。'
      : '已导出包含表格结构的文档副本';
  }
  function exportRecovery() {
    try { download(localStorage.getItem(STORAGE_KEY) || '', 'renderer-saved-backup.txt', 'text/plain'); }
    catch { error = '浏览器拒绝读取副本；当前内容仍可通过导出文档保存。'; }
  }
  async function installDocument(next, saved = false) {
    session.load(next, { discard: true, saved }); doc = session.document; editorDraft = false; dirty = session.dirty; error = ''; pendingDocument = null;
    const assetIds = collectMediaAssetIds(next);
    if (assetIds.length && mediaStore) {
      let missing = 0;
      for (const id of assetIds) {
        const exists = mediaStore.has ? await mediaStore.has(id) : Boolean(await mediaStore.get(id));
        if (!exists) missing += 1;
      }
      notice = missing > 0
        ? `已打开文档；有 ${missing} 个本地媒体未在当前浏览器中找到，可在对应卡片重新选择。`
        : '已打开文档';
    } else {
      notice = '已打开文档';
    }
  }
  function requestDocument(next, saved = false) {
    if (saving || !flush()) return;
    if (session.dirty) { pendingDocument = next; pendingSaved = saved; }
    else installDocument(next, saved);
  }
  async function readFile(event) {
    const input = event.currentTarget;
    const file = input.files?.[0]; if (!file) return;
    try { if (file.size > 8 * 1024 * 1024) throw new Error('文档超过 8 MiB 上限。'); requestDocument(parseDocument(await file.text())); }
    catch (reason) { error = reason instanceof Error ? reason.message : '文档无法读取，当前内容保持不变。'; }
    finally { input.value = ''; }
  }
  function updateTheme(next) {
    const resolved = resolveRendererTheme(next);
    themePref = {
      base: resolved.base,
      style: resolved.style,
      tokens: next?.tokens ? { ...next.tokens } : {},
      elements: next?.elements ? { ...next.elements } : {},
    };
    try { localStorage.setItem(THEME_STORAGE_KEY, serializeRendererThemeJson(themePref)); } catch { /* ignore storage quota/privacy mode */ }
  }
  function addBlock(type) {
    if (type === 'markdown' && editor?.continueWriting) {
      editor.continueWriting();
      return;
    }
    if (type === 'toggle' && editor?.insertToggle) {
      editor.insertToggle();
      return;
    }
    if (!flush()) return;
    const block = type === 'table' ? createTable(3, 3) : { id: createBlockId(), type: 'markdown', text: '' };
    apply({ ...doc, blocks: [...doc.blocks, block] });
  }
</script>

<svelte:head><title>{doc.title} · Desk Tidy 编辑器</title></svelte:head>
<div class="app-shell" data-appearance={resolvedTheme.appearance} style={themeStyle}>
  <header class="app-header">
    <a class="brand" href="#document"><span class="brand-mark" aria-hidden="true">▦</span><strong>Desk Tidy</strong><span class="brand-divider"></span><span class="brand-section">编辑器</span></a>
    <div class="header-actions"><span class="local-badge"><span></span> 本地优先</span><a href="https://github.com/sqmw/desk_tidy_sticky" target="_blank" rel="noreferrer">项目 ↗</a></div>
  </header>

  <main>
    <div class="workspace-heading"><div><p class="eyebrow">想法有了自己的形状</p><h1>自在书写，清楚整理。</h1><p class="subtitle">文字与表格，一份轻盈的文档。</p></div><div class="edition">WEB PREVIEW<span>自研渲染组件</span></div></div>
    <div class="workspace-grid">
      <aside class="sidebar" aria-label="文档操作">
        <div class="sidebar-label">当前文档</div><div class="document-link"><span>▤</span><strong>{doc.title}</strong></div>
        <div class="sidebar-section"><span class="sidebar-label">添加内容</span><button onclick={() => addBlock('markdown')}><span>¶</span> 文字区块 <small>＋</small></button><button onclick={() => addBlock('table')}><span>▦</span> 表格 <small>＋</small></button><button onclick={() => addBlock('toggle')}><span>▸</span> 折叠块 <small>＋</small></button><button onclick={() => editor?.openMediaPicker?.()}><span>▣</span> 媒体 / 附件 <small>＋</small></button></div>
        <div class="sidebar-section"><span class="sidebar-label">文档副本</span><button onclick={() => fileInput?.click()} disabled={saving}>打开文档文件</button><button onclick={exportDocument}>导出文档</button><button onclick={() => requestDocument(createSample())} disabled={saving}>打开示例</button></div>
        <input class="visually-hidden" type="file" accept=".json,application/json" bind:this={fileInput} onchange={readFile} aria-label="打开文档文件" />
        <div class="help-card"><span class="help-icon">↗</span><strong>直接点文字就能改</strong><p>只有点中的那一块进入编辑，其余保持静态。输入 / 打开插入菜单，# 空格变标题。</p><p>支持拖放文件或粘贴截屏插入媒体，拖动手柄排序。</p></div>
        <div class="local-note">文档与本地媒体均留在此浏览器。<br/>重要内容请导出一份副本。</div>
      </aside>

      <section class="paper" id="document" aria-label="文档编辑区域">
        <div class="paper-toolbar"><div class="document-kicker">个人文档 <span>·</span> {doc.blocks.length} 个内容区块</div><div class="save-actions"><ThemePicker value={themePref} onChange={updateTheme} /><span class:unsaved={unsaved}>{saving ? '保存中…' : unsaved ? '有未保存的修改' : '已保存'}</span><button class="primary" onclick={save} disabled={saving || storageBlocked}>{saving ? '保存中…' : '保存文档'}</button></div></div>
        {#if error}<div class="banner error" role="alert">{error}{#if storageBlocked}<button onclick={exportRecovery}>下载保存的原始副本</button>{/if}</div>{/if}
        {#if notice && !error}<div class="banner notice" role="status">{notice}</div>{/if}
        <div class="paper-body"><input class="document-title" aria-label="文档标题" value={doc.title} oninput={event => apply({ ...doc, title: event.currentTarget.value })} />
          <DocumentEditor bind:this={editor} value={doc} theme={resolvedTheme} {mediaStore} onChange={apply} onDraftChange={value => editorDraft = value} />
        </div>
        <footer class="paper-footer"><span>给思考留白，给行动留路。</span><span>点击内容即可编辑</span></footer>
      </section>
    </div>
    <footer class="site-footer"><span>Desk Tidy · 让桌面和想法都更有条理。</span><span>自研核心 / 浏览器预览</span></footer>
  </main>
</div>
<dialog bind:this={dialog} class="confirm-dialog" aria-labelledby="switch-title" oncancel={() => { pendingDocument = null; }}><h2 id="switch-title">当前修改还没有保存</h2><p>打开另一份文档会替换本页内容。可以先保存，或取消后导出副本。</p><div><button onclick={() => { pendingDocument = null; }}>取消</button><button onclick={() => installDocument(pendingDocument, pendingSaved)}>放弃本页修改并打开</button><button class="primary" onclick={async () => { const target = pendingDocument; const wasSaved = pendingSaved; await save(); if (target && pendingDocument === target && !session.dirty && !error) installDocument(target, wasSaved); }}>保存并打开</button></div></dialog>
