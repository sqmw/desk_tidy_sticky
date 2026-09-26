<script lang="ts">
  import type { RendererDocument } from '../document.js';
  import { tick, untrack } from 'svelte';
  import TableEditor from './TableEditor.svelte';
  import MarkdownEditor from './MarkdownEditor.svelte';
  import DocumentBlockMenu from './DocumentBlockMenu.svelte';
  import { serializeDocument, parseDocument } from '../document.js';
  import { insertDocumentBlock, replaceDocumentBlock, moveDocumentBlock, removeDocumentBlock } from '../document-operations.js';
  import { insertWritingBlock } from './document-insertion.js';
  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false }: { value: RendererDocument; onChange?: (next: RendererDocument) => void | boolean; onDraftChange?: (dirty: boolean) => void; readonly?: boolean } = $props();
  let current = $state(untrack(() => value));
  $effect(() => { current = value; });
  type Handle = { flush?: () => boolean; hasDraft?: () => boolean; focus?: () => Promise<void> | void };
  let editors = $state<Record<string, Handle | undefined>>(Object.create(null));
  let blocks = $state<Record<string, HTMLElement>>(Object.create(null));
  let drafts = $state(Object.create(null));
  let error = $state('');
  let removed = $state<{ block: any; index: number } | null>(null);
  type Menu = { kind: 'insert' | 'actions'; anchor: HTMLElement; index: number; blockId?: string; reuseId?: string; returnId?: string };
  let menu = $state<Menu | null>(null);
  $effect(() => { if (readonly) menu = null; });
  const lastBlock = $derived(value.blocks.at(-1));
  const trailingEmpty = $derived(lastBlock?.type === 'markdown' && lastBlock.text === '');
  const menuItems = $derived(menu?.kind === 'insert' ? [
    { id: 'markdown', icon: 'T', label: '文字', hint: '直接书写，支持 Markdown' },
    { id: 'table', icon: '▦', label: '表格', hint: '3 × 3，之后可增删行列' },
  ] : [
    { id: 'before', icon: '＋', label: '在上方插入' },
    { id: 'after', icon: '＋', label: '在下方插入' },
    { id: 'up', icon: '↑', label: '上移区块', disabled: menu?.index === 0 },
    { id: 'down', icon: '↓', label: '下移区块', disabled: menu?.index === current.blocks.length - 1 },
    { id: 'remove', icon: '−', label: '移除区块', hint: '移除后可以撤销', danger: true },
  ]);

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
    if (readonly || !flush()) return;
    try { change(); } catch (reason) { error = reason instanceof Error ? reason.message : '操作未应用。'; }
  }
  async function focusBlock(id: string) {
    await tick();
    await editors[id]?.focus?.();
    blocks[id]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  export async function focus() {
    if (readonly) return;
    if (current.blocks.length) await focusBlock(current.blocks[0].id);
    else insert('markdown', 0);
  }
  function insertAccepted(type: 'table' | 'markdown', index: number, reuseId?: string) {
    const result = insertWritingBlock(current, type, index, reuseId);
    if (result.document === current || apply(result.document)) { menu = null; void focusBlock(result.focusId); }
  }
  function insert(type: 'table' | 'markdown', index: number, reuseId?: string) {
    structural(() => insertAccepted(type, index, reuseId));
  }
  function continueWriting(index = current.blocks.length) {
    structural(() => {
      const candidate = current.blocks[index];
      if (candidate?.type === 'markdown' && candidate.text === '') { void focusBlock(candidate.id); return; }
      const last = current.blocks.at(-1);
      insertAccepted('markdown', index, index === current.blocks.length && last?.type === 'markdown' && last.text === '' ? last.id : undefined);
    });
  }
  function openInsertion(anchor: HTMLElement, index: number, reuseId?: string, returnId?: string) {
    if (!flush()) return;
    menu = { kind: 'insert', anchor, index, reuseId, returnId };
  }
  function closeMenu(restore: boolean) {
    const previous = menu; menu = null;
    if (restore && previous) { if (previous.returnId) void focusBlock(previous.returnId); else previous.anchor.focus(); }
  }
  function choose(id: string) {
    const target = menu; if (!target) return;
    if (target.kind === 'insert') { insert(id as 'table' | 'markdown', target.index, target.reuseId); return; }
    if (id === 'before' || id === 'after') { openInsertion(target.anchor, target.index + (id === 'after' ? 1 : 0)); return; }
    structural(() => {
      const index = current.blocks.findIndex(block => block.id === target.blockId);
      if (index < 0) throw new Error('区块位置已变化，请重新选择。');
      if (id === 'remove') {
        const block = current.blocks[index];
        if (apply(removeDocumentBlock(current, block.id))) {
          removed = { block, index }; menu = null; delete editors[block.id]; delete drafts[block.id]; report();
          const next = current.blocks[Math.min(index, current.blocks.length - 1)];
          if (next) void focusBlock(next.id);
        }
      } else if (apply(moveDocumentBlock(current, target.blockId!, id === 'up' ? -1 : 1))) { menu = null; void focusBlock(target.blockId!); }
    });
  }
  function restoreRemoved() {
    structural(() => { if (!removed) return; const id = removed.block.id; if (apply(insertDocumentBlock(current, removed.block, Math.min(removed.index, current.blocks.length)))) { removed = null; void focusBlock(id); } });
  }
  function report() { onDraftChange(Object.values(drafts).some(Boolean)); }
</script>

<div class="document-editor">
  {#if error}<p role="alert">{error}</p>{/if}
  {#each value.blocks as block, index (block.id)}
    <section bind:this={blocks[block.id]} class="block" class:table-block={block.type === 'table'} aria-label="内容区块 {index + 1}">
      {#if !readonly}<div class="block-handle">
        <button class="insert-handle" aria-label="在区块 {index + 1} 插入内容" title="插入内容" onclick={event => openInsertion(event.currentTarget, index + 1, block.type === 'markdown' && block.text === '' ? block.id : undefined)}>＋</button>
        <button aria-label="区块 {index + 1} 操作" title="区块操作" onclick={event => { if (flush()) menu = { kind: 'actions', anchor: event.currentTarget, index, blockId: block.id }; }}>⋮</button>
      </div>{/if}
      {#if block.type === 'table'}
        <TableEditor bind:this={editors[block.id]} value={block} onChange={updateBlock} onDraftChange={dirty => { drafts[block.id] = dirty; report(); }} {readonly} />
      {:else if block.type === 'markdown'}
        <MarkdownEditor bind:this={editors[block.id]} value={block} onChange={updateBlock} onDraftChange={dirty => { drafts[block.id] = dirty; report(); }} {readonly} seamless
          onInsert={anchor => openInsertion(anchor, index, block.id, block.id)} onContinue={() => continueWriting(index + 1)}/>
      {:else}<p>暂不支持“{block.type}”区块，保存和导出会保留原始数据。</p>{/if}
    </section>
  {/each}
  {#if !readonly}
    {#if !trailingEmpty}<div class="writing-tail"><button class="tail-insert" aria-label="插入内容" onclick={event => openInsertion(event.currentTarget, current.blocks.length)}>＋</button><button class="continue-writing" onclick={() => continueWriting()}>继续书写，或输入 / 插入内容…</button></div>{/if}
    {#if removed}<div class="undo-removal" role="status">已移除区块 <button onclick={restoreRemoved}>撤销移除</button></div>{/if}
  {/if}
  {#if menu}{#key menu.kind}<DocumentBlockMenu anchor={menu.anchor} title={menu.kind === 'insert' ? '插入内容' : '区块操作'} items={menuItems} onChoose={choose} onClose={closeMenu}/>{/key}{/if}
</div>

<style>
  .document-editor { min-width: 0; padding-left: 38px; }
  .block { min-width: 0; margin-bottom: 12px; position: relative; }
  .table-block { margin: 20px 0; }
  .block-handle { position: absolute; top: 4px; left: -42px; display: flex; opacity: 0; transition: opacity .12s; }
  .block:hover > .block-handle, .block:focus-within > .block-handle, .block-handle:focus-within { opacity: 1; }
  button { font: inherit; border: 0; border-radius: 5px; padding: 3px 5px; background: transparent; color: #72806f; cursor: pointer; }
  .block-handle button { font-size: 19px; width: 21px; height: 28px; line-height: 1; padding: 0; }
  button:hover:not(:disabled) { background: #edf3eb; color: #355a3c; }
  button:focus-visible { outline: 2px solid #397859; outline-offset: 2px; }
  .writing-tail { display: flex; align-items: center; min-height: 40px; gap: 6px; margin-left: -31px; }
  .tail-insert { font-size: 20px; width: 25px; }
  .continue-writing { padding: 8px 0; text-align: left; color: #939b8f; font-size: 14px; }
  .undo-removal { margin-top: 15px; font-size: 12px; color: #71806b; }
  .undo-removal button { color: #396044; text-decoration: underline; }
  p[role='alert'] { color: #983e2c; }
  @media (hover: none) { .block-handle { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .block-handle { transition: none; } }
</style>
