<script lang="ts">
  import { autosizeTextarea } from './autosize-textarea.js';
  import { tick } from 'svelte';
  import type { MarkdownSection } from '../document.js';
  import { renderNoteMarkdown } from '../markdown/index.js';
  import { themeToDataAttrs } from '../theme.js';
  import { getRendererThemeContext } from './theme-context.js';
  let { value, onChange = () => {}, onDraftChange = () => {}, readonly = false, cancelable = false, seamless = false, onInsert = () => {}, onContinue = () => {} }: { value: MarkdownSection; onChange?: (next: MarkdownSection) => void | boolean; onDraftChange?: (dirty: boolean) => void; readonly?: boolean; cancelable?: boolean; seamless?: boolean; onInsert?: (anchor: HTMLElement) => void; onContinue?: () => void } = $props();
  const getInheritedTheme = getRendererThemeContext();
  const themeAttrs = $derived.by(() => {
    const t = getInheritedTheme?.();
    return t ? themeToDataAttrs(t) : {};
  });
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

<section class="markdown-editor" class:seamless {...themeAttrs}>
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
  .markdown-editor { min-width: 0; color: var(--renderer-text, inherit); font-synthesis: weight style; font-synthesis-style: auto; font-synthesis-weight: auto; }
  .prose :global(em), .prose :global(i), .prose :global([style*='italic']) { font-style: italic; font-synthesis: weight style; font-synthesis-style: auto; }
  .prose :global(u) { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1.35px; }
  .prose :global(del), .prose :global(s) { text-decoration: line-through; text-decoration-color: color-mix(in srgb, currentColor 70%, transparent); opacity: .78; }
  .prose :global(.rt-c-gray) { color: #5c665f; } .prose :global(.rt-c-red) { color: #ba2f28; } .prose :global(.rt-c-amber) { color: #945008; }
  .prose :global(.rt-c-green) { color: #216341; } .prose :global(.rt-c-blue) { color: #2250b0; } .prose :global(.rt-c-purple) { color: #6d3ab0; }
  .prose :global([class*='rt-bg-']) { padding: 0.04em 0.22em; border-radius: 3px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .prose :global(.rt-bg-yellow) { background-color: #f9eab0; } .prose :global(.rt-bg-green) { background-color: #daf1e1; } .prose :global(.rt-bg-blue) { background-color: #dbeafb; }
  .prose :global(.rt-bg-pink) { background-color: #fbe0e3; } .prose :global(.rt-bg-purple) { background-color: #ece0fd; } .prose :global(.rt-bg-gray) { background-color: #e8ece8; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-c-gray) { color: #9aa8a0; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-c-red) { color: #f28b82; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-c-amber) { color: #f0b35a; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-c-green) { color: #6fd19f; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-c-blue) { color: #85b1ff; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-c-purple) { color: #c59bff; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-bg-yellow) { background-color: #3c3318; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-bg-green) { background-color: #1b392a; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-bg-blue) { background-color: #1d304b; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-bg-pink) { background-color: #43242a; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-bg-purple) { background-color: #342549; }
  .markdown-editor[data-renderer-appearance='dark'] .prose :global(.rt-bg-gray) { background-color: #2c333a; }
  textarea { box-sizing: border-box; width: 100%; min-height: 180px; resize: vertical; padding: 16px; font: inherit; line-height: 1.8; color: inherit; border: 1px solid var(--renderer-border, #dce4d8); border-radius: var(--renderer-radius, 8px); background: var(--renderer-surface-subtle, #f5f7f3); }
  .seamless textarea { display: block; padding: 4px 0; min-height: 36px; resize: none; overflow: hidden; border: 0; border-radius: 0; background: transparent; line-height: 1.85; outline: none; }
  .seamless textarea:focus-visible { outline: none; }
  .seamless textarea::placeholder { color: var(--renderer-text-muted, #5f7063); }
  .seamless .prose { padding: 4px 0; min-height: 36px; }
  .seamless .prose :global(> :first-child) { margin-top: 0; }
  .seamless .prose :global(> :last-child) { margin-bottom: 0; }
  .editable { cursor: text; }
  .editable:focus-visible { outline: 1px solid var(--renderer-border, #dce4d8); outline-offset: 4px; border-radius: 3px; }
  .text-actions { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 12px; color: var(--renderer-text-muted, #5f7063); }
  button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 6px; padding: 5px 10px; cursor: pointer; }
  .edit-text { color: var(--renderer-text-muted, #5f7063); font-size: 12px; }
  button:focus-visible, textarea:focus-visible { outline: 2px solid var(--renderer-accent, #2f6b4e); outline-offset: 3px; }
  .prose { overflow-wrap: anywhere; line-height: 1.85; min-height: 24px; }
  .prose :global(img) { max-width: 100%; }
  .prose :global(pre) { overflow-x: auto; padding: 16px; background: var(--renderer-code-bg, #f3f4ef); border-radius: var(--renderer-radius, 8px); }
  .prose :global(blockquote) { border-left: var(--renderer-quote-bar-width, 3px) solid var(--renderer-quote-bar, #678b6f); margin-left: 0; padding-left: 16px; color: var(--renderer-quote-text, #4a5e50); }
  :where(.markdown-editor[data-render-quote='card']) .prose :global(blockquote) { background: var(--renderer-quote-tint, #f1f6f1); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 62%, transparent); border-left: 3.5px solid var(--renderer-accent, #2f6b4e); border-radius: var(--renderer-radius, 8px); padding: 10px 14px; }
  :where(.markdown-editor[data-render-quote='hairline']) .prose :global(blockquote) { border-left-width: 1.5px; }
  :where(.markdown-editor[data-render-quote='editorial']) .prose :global(blockquote) { border-left: 0; padding-left: 24px; position: relative; }
  :where(.markdown-editor[data-render-quote='editorial']) .prose :global(blockquote::before) { content: '“'; position: absolute; left: 0; top: -4px; font-family: Georgia, 'Noto Serif SC', serif; font-size: 28px; line-height: 1; color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 44%, var(--renderer-quote-bar, #678b6f)); }
  :where(.markdown-editor[data-render-heading='underline']) .prose :global(h1),
  :where(.markdown-editor[data-render-heading='underline']) .prose :global(h2) { padding-bottom: 5px; border-bottom: 1px solid var(--renderer-border, #dce4d8); }
  :where(.markdown-editor[data-render-heading='accent-bar']) .prose :global(h2) { padding-left: 10px; border-left: 3.5px solid var(--renderer-accent, #2f6b4e); }
  :where(.markdown-editor[data-render-table='booktabs']) .prose :global(td),
  :where(.markdown-editor[data-render-table='booktabs']) .prose :global(th) { border-inline: 0; }
  :where(.markdown-editor[data-render-table='booktabs']) .prose :global(table) { border-top: 2px solid color-mix(in srgb, var(--renderer-heading, #1d3228) 65%, var(--renderer-border, #dce4d8)); border-bottom: 2px solid color-mix(in srgb, var(--renderer-heading, #1d3228) 65%, var(--renderer-border, #dce4d8)); }
  .prose :global(table) { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
  .prose :global(td), .prose :global(th) { border: 1px solid var(--renderer-border, #dce4d8); padding: 8px; }
  p[role='alert'] { color: var(--renderer-danger, #b3352b); }
</style>
