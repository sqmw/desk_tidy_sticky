<script lang="ts">
  import { autosizeTextarea } from './autosize-textarea.js';
  import { tick } from 'svelte';
  import type { MarkdownSection } from '../document.js';
  import { renderNoteMarkdown } from '../markdown/index.js';
  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false, cancelable = false, seamless = false, onInsert = () => {}, onContinue = () => {} }: { value: MarkdownSection; onChange?: (next: MarkdownSection) => void | boolean; onDraftChange?: (dirty: boolean) => void; readonly?: boolean; cancelable?: boolean; seamless?: boolean; onInsert?: (anchor: HTMLElement) => void; onContinue?: () => void } = $props();
  let editing = $state(false);
  let draft = $state('');
  let initial = $state('');
  let composing = $state(false);
  let error = $state('');
  let textarea = $state<HTMLTextAreaElement>();
  let preview = $state<HTMLDivElement>();
  $effect(() => { if (!editing) { draft = value.text; initial = value.text; } });
  const conflict = $derived(editing && value.text !== initial);
  $effect(() => onDraftChange(composing || (editing && draft !== initial)));
  function begin() { if (editing) return; initial = value.text; draft = value.text; error = ''; editing = true; }
  export async function focus(where: 'start' | 'end' = 'end') {
    if (readonly) return;
    begin(); await tick();
    textarea?.focus({ preventScroll: true });
    const offset = where === 'start' ? 0 : draft.length;
    textarea?.setSelectionRange(offset, offset);
  }
  function finish() { if (seamless && flush()) editing = false; }
  function keydown(event: KeyboardEvent) {
    if (event.isComposing || composing || event.keyCode === 229) return;
    if (seamless && event.key === '/' && draft === '') { event.preventDefault(); if (textarea) onInsert(textarea); return; }
    if (cancelable && event.key === 'Escape') { event.preventDefault(); cancel(); return; }
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault(); if (seamless) onContinue(); else if (flush()) editing = false;
    }
  }
  function cancel() { if (composing) return; editing = false; error = ''; }
  export function hasDraft() { return composing || (editing && draft !== initial); }
  export function flush() {
    if (composing) return false;
    if (!hasDraft()) return true;
    if (conflict) return false;
    try {
      if (onChange({ ...value, text: draft }) === false) throw new Error('修改暂未被接受，草稿仍保留。');
      initial = draft; error = '';
      if (seamless && textarea !== document.activeElement) editing = false;
      return true;
    } catch (reason) { error = reason instanceof Error ? reason.message : '修改未应用。'; return false; }
  }
</script>

<section class="markdown-editor" class:seamless>
  {#if !readonly && (editing || (seamless && !value.text))}
    <textarea bind:this={textarea} use:autosizeTextarea={seamless ? draft : null} aria-label="编辑文字区块" rows="1" placeholder={seamless ? '写点什么，或输入 / 插入内容…' : ''} bind:value={draft}
      onfocus={begin} onblur={finish} oncompositionstart={() => composing = true} oncompositionend={() => composing = false} onkeydown={keydown}></textarea>
    {#if !seamless}<div class="text-actions"><span>支持 Markdown · Ctrl / ⌘ + Enter 完成</span>{#if cancelable}<button onclick={cancel} disabled={composing}>取消</button>{/if}<button onclick={() => { if (flush()) editing = false; }}>完成编辑</button></div>{/if}
    {#if error || conflict}<p role="alert">{conflict ? '外部内容已变化，请先复制保留当前草稿。' : error}</p>{/if}
  {:else}
    {#if seamless && !readonly}
      <div bind:this={preview} class="prose editable" role="textbox" aria-label="文字区块" aria-readonly="true" aria-multiline="true" tabindex="0"
        onclick={event => { if (!(event.target as Element).closest('a,button,input') && (window.getSelection()?.isCollapsed ?? true)) void focus(); }}
        onkeydown={event => { if (event.target === preview && event.key === 'Enter' && !event.isComposing) { event.preventDefault(); void focus(); } }}>{@html renderNoteMarkdown(value.text || '')}</div>
    {:else}<div class="prose">{@html renderNoteMarkdown(value.text || '')}</div>{/if}
    {#if !seamless}<button class="edit-text" style:visibility={readonly ? 'hidden' : 'visible'} disabled={readonly} onclick={() => void focus()}>{value.text ? '编辑文字' : '开始书写…'}</button>{/if}
  {/if}
</section>

<style>
  .markdown-editor { min-width: 0; }
  textarea { box-sizing: border-box; width: 100%; min-height: 180px; resize: vertical; padding: 16px; font: inherit; line-height: 1.8; color: inherit; border: 1px solid #cbd8d0; border-radius: 8px; background: #fafcfb; }
  .seamless textarea { display: block; padding: 4px 0; min-height: 36px; resize: none; overflow: hidden; border: 0; border-radius: 0; background: transparent; line-height: 1.85; outline: none; }
  .seamless textarea:focus-visible { outline: none; }
  .seamless textarea::placeholder { color: #929b90; }
  .seamless .prose { padding: 4px 0; min-height: 36px; }
  .seamless .prose :global(> :first-child) { margin-top: 0; }
  .seamless .prose :global(> :last-child) { margin-bottom: 0; }
  .editable { cursor: text; }
  .editable:focus-visible { outline: 1px solid #b7c9bb; outline-offset: 4px; border-radius: 3px; }
  .text-actions { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 12px; color: #617069; }
  button { font: inherit; color: inherit; background: transparent; border: 1px solid #dce3df; border-radius: 6px; padding: 5px 10px; cursor: pointer; }
  .edit-text { color: #62746a; font-size: 12px; }
  button:focus-visible, textarea:focus-visible { outline: 2px solid #397859; outline-offset: 3px; }
  .prose { overflow-wrap: anywhere; line-height: 1.85; min-height: 24px; }
  .prose :global(img) { max-width: 100%; }
  .prose :global(pre) { overflow-x: auto; padding: 16px; background: #f3f5f3; border-radius: 8px; }
  .prose :global(blockquote) { border-left: 3px solid #a6bfaf; margin-left: 0; padding-left: 20px; color: #65756c; }
  .prose :global(table) { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
  .prose :global(td), .prose :global(th) { border: 1px solid #d8e0db; padding: 8px; }
  p[role='alert'] { color: #983e2c; }
</style>
