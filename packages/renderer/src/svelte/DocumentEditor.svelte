<script lang="ts">
  import type { RendererDocument } from '../document.js';
  import { untrack } from 'svelte';
  import TableEditor from './TableEditor.svelte';
  import MarkdownEditor from './MarkdownEditor.svelte';
  import { createBlockId, serializeDocument, parseDocument } from '../document.js';
  import { insertDocumentBlock, replaceDocumentBlock, moveDocumentBlock, removeDocumentBlock } from '../document-operations.js';
  import { createTable } from '../table/index.js';
  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false }: { value: RendererDocument; onChange?: (next: RendererDocument) => void | boolean; onDraftChange?: (dirty: boolean) => void; readonly?: boolean } = $props();
  let current = $state(untrack(() => value));
  $effect(() => { current = value; });
  let editors = $state<Record<string, { flush?: () => boolean; hasDraft?: () => boolean } | undefined>>(Object.create(null));
  let drafts = $state(Object.create(null));
  let error = $state('');
  let removed = $state<{ block: any; index: number } | null>(null);
  export function hasDraft() { return Object.values(editors).some(editor => editor?.hasDraft?.()); }
  export function flush() {
    for (const editor of Object.values(editors)) if (editor?.flush?.() === false) { error = '有一处输入尚未完成或存在冲突，请处理后再继续。'; return false; }
    error = ''; return true;
  }
  function apply(next: RendererDocument) {
    if (readonly) return false;
    try {
      const copy = parseDocument(serializeDocument(next));
      if (onChange(copy) === false) throw new Error('宿主未接受修改，当前内容和草稿仍保留。');
      current = copy; error = ''; return true;
    } catch (reason) { error = reason instanceof Error ? reason.message : '修改未应用。'; return false; }
  }
  function updateBlock(block: any) { return apply(replaceDocumentBlock(current, block)); }
  function structural(change: () => unknown) {
    if (!flush()) return;
    try { change(); } catch (reason) { error = reason instanceof Error ? reason.message : '操作未应用。'; }
  }
  function add(type: 'table' | 'markdown') { structural(() => apply(insertDocumentBlock(current, type === 'table' ? createTable(3, 3) : { id: createBlockId(), type: 'markdown', text: '' }))); }
  function move(index: number, offset: number) { structural(() => { apply(moveDocumentBlock(current, current.blocks[index].id, offset)); }); }
  function remove(index: number) { structural(() => { const block = current.blocks[index]; if (apply(removeDocumentBlock(current, block.id))) { removed = { block, index }; delete editors[block.id]; delete drafts[block.id]; report(); } }); }
  function report() { onDraftChange(Object.values(drafts).some(Boolean)); }
</script>

<div class="document-editor">
  {#if error}<p role="alert">{error}</p>{/if}
  {#each value.blocks as block, index (block.id)}
    <section class="block" aria-label="内容区块 {index + 1}">
      <div class="block-actions" style:visibility={readonly ? 'hidden' : 'visible'}>
        <span>{block.type === 'table' ? '表格' : block.type === 'markdown' ? '文字' : '扩展区块'}</span>
        <button aria-label="上移区块 {index + 1}" disabled={readonly || index === 0} onclick={() => move(index, -1)}>↑</button>
        <button aria-label="下移区块 {index + 1}" disabled={readonly || index === value.blocks.length - 1} onclick={() => move(index, 1)}>↓</button>
        <button aria-label="移除区块 {index + 1}" disabled={readonly} onclick={() => remove(index)}>移除</button>
      </div>
      {#if block.type === 'table'}
        <TableEditor bind:this={editors[block.id]} value={block} onChange={updateBlock} onDraftChange={dirty => { drafts[block.id] = dirty; report(); }} {readonly} />
      {:else if block.type === 'markdown'}
        <MarkdownEditor bind:this={editors[block.id]} value={block} onChange={updateBlock} onDraftChange={dirty => { drafts[block.id] = dirty; report(); }} {readonly} />
      {:else}<p>暂不支持“{block.type}”区块，保存和导出会保留原始数据。</p>{/if}
    </section>
  {/each}
  {#if !readonly}
    <div class="add-block"><button onclick={() => add('markdown')}>＋ 文字</button><button onclick={() => add('table')}>＋ 表格</button>
      {#if removed}<button onclick={() => structural(() => { if (!removed) return; if (apply(insertDocumentBlock(current, removed.block, Math.min(removed.index, current.blocks.length)))) removed = null; })}>撤销移除</button>{/if}
    </div>
  {/if}
</div>

<style>
  .document-editor { min-width: 0; }
  .block { min-width: 0; margin-bottom: 24px; }
  .block-actions { display: flex; align-items: center; gap: 5px; color: #718077; margin-bottom: 9px; font-size: 12px; }
  .block-actions span { margin-right: auto; }
  button { font: inherit; border: 1px solid #dce4df; border-radius: 6px; padding: 4px 9px; background: #fff; color: #53665b; cursor: pointer; }
  button:hover:not(:disabled) { background: #eff5f1; }
  button:disabled { opacity: .35; cursor: default; }
  button:focus-visible { outline: 2px solid #397859; outline-offset: 3px; }
  .add-block { display: flex; gap: 8px; padding: 16px 0; border-top: 1px solid #edf0ec; }
  p[role='alert'] { color: #983e2c; }
</style>
