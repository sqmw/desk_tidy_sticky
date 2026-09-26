<script>
  import { onMount, untrack } from 'svelte';
  import TableEditor from '../../packages/renderer/src/svelte/TableEditor.svelte';
  import { createDocumentSession, parseDocument, serializeDocument, createTable, createBlockId } from '../../packages/renderer/src/index.js';
  import MarkdownSection from './MarkdownSection.svelte';
  import { createSample } from './sample.js';

  const STORAGE_KEY = 'desk-tidy-renderer:web-demo:v1';
  let doc = $state(createSample());
  let mode = $state('edit');
  let notice = $state('');
  let error = $state('');
  let dirty = $state(false);
  let saving = $state(false);
  let storageBlocked = $state(false);
  let pendingDocument = $state(null);
  let pendingSaved = false;
  let fileInput;
  let dialog = $state(null);
  let sectionEditors = $state(Object.create(null));
  let tableDrafts = $state(Object.create(null));
  const unsaved = $derived(dirty || Object.values(tableDrafts).some(Boolean));
  $effect(() => { if (pendingDocument) dialog?.showModal(); else dialog?.close(); });
  const session = createDocumentSession(untrack(() => doc), {
    saved: false,
    save: snapshot => {
      if (storageBlocked) throw new Error('浏览器内的副本无法读取。可以下载原始副本或导出当前文档，本页不会覆盖它。');
      localStorage.setItem(STORAGE_KEY, serializeDocument(snapshot));
    },
  });
  onMount(() => {
    try {
      const existing = localStorage.getItem(STORAGE_KEY);
      if (existing) { session.load(parseDocument(existing), { discard: true }); doc = session.document; notice = '已打开上次保存在此浏览器的文档'; }
    } catch (reason) { storageBlocked = true; error = reason instanceof Error ? reason.message : '无法读取浏览器副本。'; }
    dirty = session.dirty;
    function beforeLeave(event) {
      if (session.dirty || Object.values(sectionEditors).some(editor => editor?.hasDraft?.())) { event.preventDefault(); event.returnValue = ''; }
    }
    window.addEventListener('beforeunload', beforeLeave);
    return () => window.removeEventListener('beforeunload', beforeLeave);
  });

  function apply(next) {
    try { session.update(next); doc = session.document; dirty = session.dirty; error = ''; notice = ''; return true; }
    catch (reason) { error = reason instanceof Error ? reason.message : '修改未应用。'; return false; }
  }
  function updateBlock(block) { return apply({ ...doc, blocks: doc.blocks.map(item => item.id === block.id ? block : item) }); }
  function setTableDraft(id, value) {
    if (tableDrafts[id] === value) return;
    tableDrafts = Object.assign(Object.create(null), tableDrafts, { [id]: value });
  }
  function flush() {
    for (const editor of Object.values(sectionEditors)) if (editor?.flush?.() === false) { error = '有一处编辑尚未完成，请先处理表格或文字区块中的提示。'; return false; }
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
  function exportDocument() { if (flush()) { download(serializeDocument(doc), 'desk-tidy-document.json'); notice = '已导出包含表格结构的文档副本'; } }
  function exportRecovery() {
    try { download(localStorage.getItem(STORAGE_KEY) || '', 'renderer-saved-backup.txt', 'text/plain'); }
    catch { error = '浏览器拒绝读取副本；当前内容仍可通过导出文档保存。'; }
  }
  function installDocument(next, saved = false) {
    session.load(next, { discard: true, saved }); doc = session.document; sectionEditors = Object.create(null); tableDrafts = Object.create(null); dirty = session.dirty; error = ''; notice = '已打开文档'; pendingDocument = null;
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
  function setMode(next) { if (flush()) mode = next; }
  function addBlock(type) {
    if (!flush()) return;
    const block = type === 'table' ? createTable(3, 3) : { id: createBlockId(), type: 'markdown', text: '写下新的想法…' };
    apply({ ...doc, blocks: [...doc.blocks, block] });
  }
</script>

<svelte:head><title>{doc.title} · Desk Tidy 编辑器</title></svelte:head>
<div class="app-shell">
  <header class="app-header">
    <a class="brand" href="#document"><span class="brand-mark" aria-hidden="true">▦</span><strong>Desk Tidy</strong><span class="brand-divider"></span><span class="brand-section">编辑器</span></a>
    <div class="header-actions"><span class="local-badge"><span></span> 本地优先</span><a href="https://github.com/sqmw/desk_tidy_sticky" target="_blank" rel="noreferrer">项目 ↗</a></div>
  </header>

  <main>
    <div class="workspace-heading"><div><p class="eyebrow">想法有了自己的形状</p><h1>自在书写，清楚整理。</h1><p class="subtitle">文字与表格，一份轻盈的文档。</p></div><div class="edition">WEB PREVIEW<span>自研渲染组件</span></div></div>
    <div class="workspace-grid">
      <aside class="sidebar" aria-label="文档操作">
        <div class="sidebar-label">当前文档</div><div class="document-link"><span>▤</span><strong>{doc.title}</strong></div>
        <div class="sidebar-section"><span class="sidebar-label">添加内容</span><button onclick={() => addBlock('markdown')} disabled={mode !== 'edit'}><span>¶</span> 文字区块 <small>＋</small></button><button onclick={() => addBlock('table')} disabled={mode !== 'edit'}><span>▦</span> 表格 <small>＋</small></button></div>
        <div class="sidebar-section"><span class="sidebar-label">文档副本</span><button onclick={() => fileInput?.click()} disabled={saving}>打开文档文件</button><button onclick={exportDocument}>导出文档</button><button onclick={() => requestDocument(createSample())} disabled={saving}>打开示例</button></div>
        <input class="visually-hidden" type="file" accept=".json,application/json" bind:this={fileInput} onchange={readFile} aria-label="打开文档文件" />
        <div class="help-card"><span class="help-icon">↗</span><strong>从一个格子开始</strong><p>点击单元格编辑。按住 Shift 再点另一格，选择一片区域。</p><p>粘贴表格时会自动扩展空间。</p></div>
        <div class="local-note">保存仅留在此浏览器。<br/>重要内容请导出一份副本。</div>
      </aside>

      <section class="paper" id="document" aria-label="文档编辑区域">
        <div class="paper-toolbar"><div class="view-tabs" aria-label="文档模式"><button class:active={mode === 'edit'} aria-pressed={mode === 'edit'} onclick={() => setMode('edit')}>编辑</button><button class:active={mode === 'read'} aria-pressed={mode === 'read'} onclick={() => setMode('read')}>阅读</button></div><div class="save-actions"><span class:unsaved={unsaved}>{saving ? '保存中…' : unsaved ? '有未保存的修改' : '已保存'}</span><button class="primary" onclick={save} disabled={saving || storageBlocked}>{saving ? '保存中…' : '保存文档'}</button></div></div>
        {#if error}<div class="banner error" role="alert">{error}{#if storageBlocked}<button onclick={exportRecovery}>下载保存的原始副本</button>{/if}</div>{/if}
        {#if notice && !error}<div class="banner notice" role="status">{notice}</div>{/if}
        <div class="paper-body"><div class="document-kicker">个人文档 <span>·</span> {doc.blocks.length} 个内容区块</div><input class="document-title" aria-label="文档标题" value={doc.title} readonly={mode === 'read'} oninput={event => apply({ ...doc, title: event.currentTarget.value })} />
          {#each doc.blocks as block (block.id)}
            {#if block.type === 'table'}
              <div class="table-section"><div class="section-heading"><span>表格</span><small>{block.rows.length} 行 · {block.columns.length} 列</small></div><TableEditor bind:this={sectionEditors[block.id]} value={block} onChange={updateBlock} onDraftChange={value => setTableDraft(block.id, value)} readonly={mode === 'read'} /></div>
            {:else if block.type === 'markdown'}
              <MarkdownSection bind:this={sectionEditors[block.id]} value={block} onChange={updateBlock} onDraftChange={value => setTableDraft(block.id, value)} readonly={mode === 'read'} />
            {:else}<aside class="unknown-block">暂不支持“{block.type}”区块，原数据会保留在文档中。</aside>{/if}
          {/each}
        </div>
        <footer class="paper-footer"><span>给思考留白，给行动留路。</span><span>{mode === 'edit' ? '可以编辑' : '阅读模式'}</span></footer>
      </section>
    </div>
    <footer class="site-footer"><span>Desk Tidy · 让桌面和想法都更有条理。</span><span>自研核心 / 浏览器预览</span></footer>
  </main>
</div>
<dialog bind:this={dialog} class="confirm-dialog" aria-labelledby="switch-title" oncancel={() => { pendingDocument = null; }}><h2 id="switch-title">当前修改还没有保存</h2><p>打开另一份文档会替换本页内容。可以先保存，或取消后导出副本。</p><div><button onclick={() => { pendingDocument = null; }}>取消</button><button onclick={() => installDocument(pendingDocument, pendingSaved)}>放弃本页修改并打开</button><button class="primary" onclick={async () => { const target = pendingDocument; const wasSaved = pendingSaved; await save(); if (target && pendingDocument === target && !session.dirty && !error) installDocument(target, wasSaved); }}>保存并打开</button></div></dialog>
