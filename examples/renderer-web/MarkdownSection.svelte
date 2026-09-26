<script>
  import { renderNoteMarkdown } from '../../packages/renderer/src/index.js';
  let { value, onChange, readonly = false } = $props();
  let editing = $state(false);
  let draft = $state('');
  let initial = '';
  let conflict = $state(false);
  $effect(() => {
    if (editing && value.text !== initial) conflict = true;
  });
  function begin() { initial = value.text; draft = value.text; conflict = false; editing = true; }
  export function flush() {
    if (conflict) return false;
    if (editing) { onChange({ ...value, text: draft }); editing = false; }
    return true;
  }
  export function hasDraft() { return editing && draft !== initial; }
  function cancel() { editing = false; conflict = false; }
</script>

<section class="markdown-section">
  {#if editing && !readonly}
    <div class="source-label"><span>编辑文字 · Markdown</span><span>⌘ / Ctrl + Enter 完成</span></div>
    <textarea aria-label="编辑文字区块" bind:value={draft} onkeydown={(event) => {
      if (event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); flush(); }
      if (event.key === 'Escape') cancel();
    }}></textarea>
    {#if conflict}<p role="alert">内容已在其他位置变化，草稿仍保留。请复制草稿后重新打开。</p>{/if}
    <div class="section-actions"><button onclick={cancel}>取消</button><button class="primary" onclick={flush} disabled={conflict}>完成编辑</button></div>
  {:else}
    <div class="prose">{@html renderNoteMarkdown(value.text || '')}</div>
    <button class="edit-text" style:visibility={readonly ? 'hidden' : 'visible'} disabled={readonly} aria-hidden={readonly} onclick={begin}>编辑文字</button>
  {/if}
</section>
