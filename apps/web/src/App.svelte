<script>
  import { onMount, tick } from 'svelte';
  import { createDocument, hasLocalMediaAssets, collectMediaAssetIds, DEFAULT_RENDERER_THEME_ID, DEFAULT_RENDER_STYLE_ID, resolveRendererTheme, themeToStyleString, serializeRendererThemeJson, parseRendererThemeJson } from '../../../packages/renderer/src/index.js';
  import { DocumentEditor, ThemePicker } from '../../../packages/renderer/src/svelte/index.js';
  import { openLocalRepository } from './data/indexeddb.js';
  import { createWorkspace } from './workspace.js';
  import { importFile, exportFile } from './files.js';
  import Library from './components/Library.svelte';

  const THEME_STORAGE_KEY = 'desk-tidy-web:theme:v1';
  let state = $state({ active: null, records: [], dirty: false, saving: false, busy: false, error: '' });
  let themePref = $state({ base: DEFAULT_RENDERER_THEME_ID, style: DEFAULT_RENDER_STYLE_ID, tokens: {}, elements: {} });
  const resolvedTheme = $derived(resolveRendererTheme(themePref));
  const themeStyle = $derived(themeToStyleString(resolvedTheme));
  let ready = $state(false), startupError = $state(''), notice = $state(''), view = $state('all'), query = $state('');
  let localDraft = $state(false), sidebar = $state(false), localError = $state('');
  let workspace, fileInput, timer;
  let repository = $state(null);
  let editor = $state(null);
  let titleInput = $state(null);
  let narrow = $state(false);
  let titleComposing = $state(false);
  const active = $derived(state.active);
  const unsaved = $derived(state.dirty || localDraft || titleComposing);
  const error = $derived(localError || state.error);
  const readonly = $derived(!!active?.trashed || state.busy);
  function currentId() { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } }
  function address() { const hash = active ? `#${encodeURIComponent(active.id)}` : ''; if (location.hash !== hash) history.pushState(null, '', `${location.pathname}${location.search}${hash}`); }
  const configuredDelay = Number(import.meta.env.VITE_WEB_AUTOSAVE_MS);
  const autosaveDelay = Number.isFinite(configuredDelay) && configuredDelay >= 50 && configuredDelay <= 10000 ? configuredDelay : 800;
  function schedule() { clearTimeout(timer); timer = setTimeout(() => save(false), autosaveDelay); }
  function changed(document) { const accepted = workspace.update(document); if (accepted) schedule(); return accepted; }
  async function flush() {
    if (titleComposing || editor?.flush?.() === false) { localError = '请先完成输入或处理编辑区提示。当前草稿仍保留。'; return false; }
    await tick(); localError = ''; return true;
  }
  async function save(manual = true) {
    clearTimeout(timer);
    if (!workspace || state.busy || !await flush()) return false;
    const ok = await workspace.save();
    if (ok && manual) notice = '已保存到此浏览器';
    return ok;
  }
  async function run(action) {
    if (!ready || state.busy || !await flush()) return false;
    clearTimeout(timer); notice = '';
    const previous = active?.id;
    const ok = await action();
    if (ok) { localError = ''; sidebar = false; if (previous !== state.active?.id) { localDraft = false; } address(); }
    return ok;
  }
  async function createNewDocument() {
    const document = createDocument(); document.title = '';
    if (await run(() => workspace.create(document))) { await tick(); titleInput?.focus(); titleInput?.select(); }
  }
  async function titleKeydown(event) {
    if (event.isComposing || titleComposing || event.keyCode === 229 || event.key !== 'Enter') return;
    event.preventDefault(); if (await flush()) await editor?.focus?.();
  }
  async function toggleNavigation(open) {
    sidebar = open; await tick();
    document.querySelector(open ? '.sidebar button:not(:disabled)' : '.mobile-menu')?.focus();
  }
  async function navigate(next) { if (await run(() => workspace.close())) { view = next; query = ''; await workspace.refresh(); } }
  async function readFile(event) {
    const input = event.currentTarget, file = input.files?.[0]; if (!file) return;
    try {
      const document = await importFile(file);
      if (await run(() => workspace.create(document))) {
        const assetIds = collectMediaAssetIds(document);
        let missing = 0;
        if (assetIds.length && repository?.media) {
          for (const id of assetIds) {
            if (!(await repository.media.has(id))) missing += 1;
          }
        }
        notice = missing > 0
          ? `已导入文档；有 ${missing} 个本地媒体未在当前浏览器中找到，可在对应卡片重新选择。`
          : '已导入为新文档';
      }
    }
    catch (reason) { localError = reason instanceof Error ? reason.message : '导入失败，原内容保持不变。'; }
    finally { input.value = ''; }
  }
  async function download() {
    if (await flush()) {
      exportFile(state.active.document);
      notice = hasLocalMediaAssets(state.active.document)
        ? '已导出文档副本。本地媒体文件保存在当前浏览器，换设备打开时可一键重新选择。'
        : '已导出完整文档副本';
    }
  }
  function updateTheme(next) {
    const resolved = resolveRendererTheme(next);
    themePref = {
      base: resolved.base,
      style: resolved.style,
      tokens: next?.tokens ? { ...next.tokens } : {},
      elements: next?.elements ? { ...next.elements } : {},
    };
    try { localStorage.setItem(THEME_STORAGE_KEY, serializeRendererThemeJson(themePref)); } catch { /* ignore */ }
  }
  onMount(() => {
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
    } catch { /* ignore */ }
    let disposed = false;
    async function start() {
      try {
        repository = await openLocalRepository(); if (disposed) { repository.close(); return; }
        workspace = createWorkspace(repository, next => state = next);
        if (!await workspace.init(currentId())) throw new Error(state.error);
        ready = true;
      } catch (reason) { startupError = reason instanceof Error ? reason.message : '资料库无法打开。'; }
    }
    start();
    const media = matchMedia('(max-width: 700px)');
    const resize = () => { narrow = media.matches; if (!narrow) sidebar = false; };
    resize(); media.addEventListener('change', resize);
    const beforeLeave = event => { if (workspace?.snapshot().dirty || titleComposing || editor?.hasDraft?.()) { event.preventDefault(); event.returnValue = ''; } };
    const shortcut = event => {
      if (narrow && sidebar) {
        if (event.key === 'Escape') { event.preventDefault(); toggleNavigation(false); return; }
        if (event.key === 'Tab') {
          const controls = [...document.querySelectorAll('.sidebar button:not(:disabled)')];
          const first = controls[0], last = controls.at(-1);
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save(); } };
    const route = async () => {
      if (!ready) return;
      const id = currentId();
      if (id === active?.id || (!id && !active)) return;
      if (!await run(() => id ? workspace.open(id) : workspace.close())) history.replaceState(null, '', `${location.pathname}${location.search}${active ? '#' + encodeURIComponent(active.id) : ''}`);
    };
    window.addEventListener('beforeunload', beforeLeave); window.addEventListener('keydown', shortcut); window.addEventListener('hashchange', route);
    return () => { disposed = true; media.removeEventListener('change', resize); clearTimeout(timer); repository?.close(); window.removeEventListener('beforeunload', beforeLeave); window.removeEventListener('keydown', shortcut); window.removeEventListener('hashchange', route); };
  });
</script>

<svelte:head><title>{active?.document.title || '文档工作台'} · Desk Tidy</title></svelte:head>
<div class="workspace-shell" class:reading-document={!!active} data-appearance={resolvedTheme.appearance} style={themeStyle}>
  {#if sidebar}<button class="sidebar-scrim" aria-label="关闭导航" onclick={() => toggleNavigation(false)}></button>{/if}
  <aside id="workspace-navigation" inert={narrow && !sidebar} class:open={sidebar} class="sidebar" aria-label="工作台导航">
    <button class="brand" onclick={() => navigate('all')} disabled={!ready || state.busy}><span class="brand-mark" aria-hidden="true">▦</span><span>Desk Tidy<small>文档工作台</small></span></button>
    <button class="create-button" disabled={!ready || state.busy} onclick={createNewDocument}>＋ 新建文档</button>
    <div class="nav-label">资料库</div>
    <nav>{#each [['all', '▤', '全部文档'], ['starred', '☆', '收藏'], ['trash', '♧', '回收站']] as item}<button class:active={!active && view === item[0]} aria-current={!active && view === item[0] ? 'page' : undefined} disabled={!ready || state.busy} onclick={() => navigate(item[0])}><span aria-hidden="true">{item[1]}</span>{item[2]}<small>{state.records.filter(record => item[0] === 'trash' ? record.trashed : !record.trashed && (item[0] !== 'starred' || record.starred)).length}</small></button>{/each}</nav>
    <div class="nav-label recent-label">最近文档</div>
    <div class="recent-documents">{#each state.records.filter(record => !record.trashed).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 7) as record (record.id)}<button class:active={active?.id === record.id} disabled={state.busy} onclick={() => run(() => workspace.open(record.id))}><span aria-hidden="true">▱</span><span>{record.document.title || '未命名文档'}</span></button>{/each}</div>
    <div class="sidebar-bottom"><button disabled={!ready || state.busy} onclick={() => fileInput?.click()}>↥ 导入文档</button><input class="hidden" type="file" accept=".json,.md,.markdown,.txt" bind:this={fileInput} onchange={readFile} aria-label="导入文档文件"/><div class="storage-note"><span class="status-dot"></span> 此浏览器保存<p>文档与本地媒体保存在当前浏览器。<br/>重要文档请导出备份。</p></div></div>
  </aside>

  <main class="workspace-main" inert={narrow && sidebar}>
    <header class="topbar"><div class="breadcrumbs"><button class="mobile-menu" aria-label="打开导航" aria-expanded={sidebar} aria-controls="workspace-navigation" onclick={() => toggleNavigation(true)}>☰</button><button disabled={!ready || state.busy} onclick={() => navigate('all')}>个人空间</button><span>/</span><span>{active ? active.document.title || '未命名文档' : { all: '全部文档', starred: '收藏', trash: '回收站' }[view]}</span></div><span class="local-indicator">本地资料库</span></header>
    {#if startupError}<section class="startup-error" role="alert"><h1>资料库暂时无法打开</h1><p>{startupError}</p><button onclick={() => location.reload()}>重新连接</button></section>
    {:else if !ready}<div class="empty-state" role="status">正在打开资料库…</div>
    {:else}
      {#if error}<div class="banner error" role="alert">{error}{#if active}<button onclick={download}>导出草稿</button><button disabled={state.busy} onclick={() => run(() => workspace.saveCopy())}>另存副本</button>{/if}</div>{/if}
      {#if notice && !error}<div class="notice" role="status">{notice}</div>{/if}
      {#if active}
        <div class="document-toolbar"><span class="save-status" class:unsaved>{state.saving ? '正在保存…' : unsaved ? '待保存' : '已保存到此浏览器'}</span>
          <div class="document-tools"><ThemePicker value={themePref} onChange={updateTheme} /><button onclick={() => editor?.openMediaPicker?.()} disabled={readonly}>插入媒体</button><button onclick={() => save()} disabled={state.busy || state.saving}>保存</button><button onclick={download}>导出</button><button aria-label={active.starred ? '取消收藏' : '收藏文档'} aria-pressed={active.starred} disabled={state.busy || active.trashed} onclick={() => run(() => workspace.metadata({ starred: !active.starred }))}>{active.starred ? '★' : '☆'}</button><button disabled={state.busy} onclick={() => run(() => workspace.metadata({ trashed: !active.trashed }))}>{active.trashed ? '恢复文档' : '移入回收站'}</button></div>
        </div>
        {#if active.trashed}<div class="banner">这篇文档在回收站中，恢复后可以继续编辑。</div>{/if}
        <article class="document-paper"><div class="document-meta">个人文档</div><input bind:this={titleInput} onkeydown={titleKeydown} class="document-title" aria-label="文档标题" placeholder="未命名文档" oncompositionstart={() => titleComposing = true} oncompositionend={() => { titleComposing = false; schedule(); }} readonly={readonly} value={active.document.title} oninput={event => changed({ ...active.document, title: event.currentTarget.value })}/>
          {#key active.id}<DocumentEditor bind:this={editor} value={active.document} theme={resolvedTheme} mediaStore={repository?.media ?? null} onChange={changed} onDraftChange={dirty => { localDraft = dirty; if (dirty) schedule(); }} {readonly}/>{/key}
          <footer class="document-footer">让想法有迹可循。</footer>
        </article>
      {:else}<Library records={state.records} {view} bind:query busy={state.busy} onOpen={id => run(() => workspace.open(id))} onCreate={createNewDocument}/>{/if}
    {/if}
  </main>
</div>
