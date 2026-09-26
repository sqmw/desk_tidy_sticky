<script>
  import MarkdownEditor from '../../packages/renderer/src/svelte/MarkdownEditor.svelte';
  let props = $props();
  let editor = $state(null);
  export function flush() { return editor?.flush() ?? true; }
  export function hasDraft() { return editor?.hasDraft() ?? false; }
</script>

<MarkdownEditor bind:this={editor} {...props} cancelable/>
