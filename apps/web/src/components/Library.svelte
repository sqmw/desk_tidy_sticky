<script>
  import { selectRecords, documentText } from '../data/records.js';
  let { records, view, query = $bindable(''), busy, onOpen, onCreate } = $props();
  const titles = { all: '全部文档', starred: '收藏', trash: '回收站' };
  const filtered = $derived(selectRecords(records, { view, query }));
  function date(time) { return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(time); }
</script>
<section class="library">
  <div class="page-heading"><div><p class="eyebrow">你的个人知识空间</p><h1>{titles[view]}</h1><p class="muted">{view === 'trash' ? '移入这里的文档仍然保留，可以随时恢复。' : '把零散的想法，整理成可继续的事情。'}</p></div><button class="primary" disabled={busy} onclick={onCreate}>＋ 新建文档</button></div>
  <div class="library-tools"><label class="search"><span aria-hidden="true">⌕</span><input type="search" placeholder="搜索标题、正文和表格…" aria-label="搜索文档" bind:value={query}/></label><span class="muted">{filtered.length} 篇文档</span></div>
  {#if filtered.length}
    <div class="document-list"><div class="list-heading"><span>文档</span><span>最近更新</span></div>
      {#each filtered as record (record.id)}<button class="document-row" disabled={busy} onclick={() => onOpen(record.id)}>
        <span class="document-icon" aria-hidden="true">▤</span><span class="document-summary"><strong>{record.document.title || '未命名文档'} {record.starred ? '☆' : ''}</strong><span>{documentText({ ...record.document, title: '' }).replace(/\s+/g, ' ').trim().slice(0, 110) || '还没有内容，从一个想法开始。'}</span></span><time datetime={new Date(record.updatedAt).toISOString()}>{date(record.updatedAt)}</time><span aria-hidden="true">↗</span>
      </button>{/each}
    </div>
  {:else}<div class="empty-state"><div class="empty-icon" aria-hidden="true">▤</div><h2>{query ? '没有找到匹配的文档' : view === 'trash' ? '回收站是空的' : view === 'starred' ? '还没有收藏' : '给第一个想法留一个位置'}</h2><p>{query ? '试试其他关键词，也可以搜索表格里的文字。' : view === 'all' ? '新建一篇文档，写下文字，也可以加入表格。' : '你的文档会在这里清楚地排列。'}</p>{#if view === 'all' && !query}<button class="primary" disabled={busy} onclick={onCreate}>创建第一篇文档</button>{/if}</div>{/if}
</section>
