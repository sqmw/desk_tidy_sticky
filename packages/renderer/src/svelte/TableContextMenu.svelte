<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { portal } from './portal.js';
  import { getRendererThemeContext } from './theme-context.js';
  let { x, y, row, column, selectedCount, canMerge, canSplit, onAction, onClose }: {
    x: number; y: number; row: number; column: number; selectedCount: number;
    canMerge: boolean; canSplit: boolean; onAction: (name: string) => void; onClose: () => void;
  } = $props();
  const getInheritedTheme = getRendererThemeContext();
  const activeTheme = $derived(getInheritedTheme?.() ?? null);
  let menu: HTMLDivElement;
  let left = $state(untrack(() => x)), top = $state(untrack(() => y));
  onMount(() => {
    const bounds = menu.getBoundingClientRect();
    left = Math.min(x, window.innerWidth - bounds.width - 8);
    top = Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8));
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const outside = (event: PointerEvent) => { if (!menu.contains(event.target as Node)) onClose(); };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  });
  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' || event.key === 'Tab') { onClose(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    }
  }
</script>

<div class="context-menu" role="menu" aria-label="单元格操作" use:portal={{ theme: activeTheme }} style:left="{left}px" style:top="{top}px" bind:this={menu} onkeydown={keydown} tabindex="-1">
  <div class="caption">{selectedCount > 1 ? `已选 ${selectedCount} 格` : `单元格 ${row + 1} : ${column + 1}`}</div>
  {#if canMerge || canSplit}
    <button role="menuitem" class="accent-item" onclick={() => onAction(canMerge ? 'merge' : 'split')}>{canMerge ? '合并选区' : '拆分单元格'}</button>
    <hr />
  {/if}
  <button role="menuitem" onclick={() => onAction('copy')}>复制选区 <kbd>⌘/Ctrl C</kbd></button>
  <button role="menuitem" onclick={() => onAction('cut')}>剪切选区 <kbd>⌘/Ctrl X</kbd></button>
  <button role="menuitem" onclick={() => onAction('paste')}>粘贴 <kbd>⌘/Ctrl V</kbd></button>
  <button role="menuitem" onclick={() => onAction('clear')}>清空选区内容 <kbd>Delete</kbd></button>
  <hr />
  <button role="menuitem" onclick={() => onAction('select-row')}>选择整行</button>
  <button role="menuitem" onclick={() => onAction('select-column')}>选择整列</button>
  <button role="menuitem" onclick={() => onAction('select-all')}>选择整个表格</button>
  <hr />
  {#if !canMerge}<button role="menuitem" onclick={() => onAction('merge')} disabled>合并选区</button>{/if}
  {#if !canSplit}<button role="menuitem" onclick={() => onAction('split')} disabled>拆分单元格</button>{/if}
  <hr />
  <button role="menuitem" onclick={() => onAction('row-after')}>下方插入行</button>
  <button role="menuitem" onclick={() => onAction('row-duplicate')}>复制当前行</button>
  <button role="menuitem" onclick={() => onAction('column-after')}>右侧插入列</button>
  <button role="menuitem" onclick={() => onAction('column-duplicate')}>复制当前列</button>
</div>

<style>
  .context-menu { box-sizing: border-box; position: fixed; z-index: var(--renderer-z-context, 80); min-width: 220px; max-height: calc(100vh - 16px); overflow: auto; padding: 6px; border: 1px solid var(--renderer-border, var(--table-border, #dce4d8)); border-radius: calc(var(--renderer-radius, 8px) + 1px); background: var(--renderer-surface-elevated, var(--table-surface, #fff)); color: var(--renderer-text, var(--table-text, #2c3e35)); box-shadow: var(--renderer-shadow, 0 10px 40px #15263724); font-family: var(--renderer-font-body, inherit); font-size: 12px; color-scheme: var(--renderer-color-scheme, light); }
  .caption { color: var(--renderer-text-muted, var(--table-muted, #5f7063)); padding: 7px 9px; font-size: 11px; }
  .context-menu button { display: flex; align-items:center; justify-content:space-between; gap:18px; width:100%; font:inherit; color:inherit; text-align:left; padding:7px 9px; border:0; border-radius:5px; background:transparent; cursor:pointer; }
  .context-menu button:hover:not(:disabled), .context-menu button:focus-visible { outline:0; background:var(--renderer-selected, var(--table-selected, #e6f0e6)); border-color:transparent; color:inherit; }
  .context-menu button:disabled { opacity:.4; cursor:not-allowed; }
  .context-menu button.accent-item { font-weight:600; color:var(--renderer-accent, var(--table-accent, #2f6b4e)); background:color-mix(in srgb,var(--renderer-selected, var(--table-selected, #e6f0e6)) 65%,transparent); }
  .context-menu button.accent-item:hover:not(:disabled),.context-menu button.accent-item:focus-visible { background:var(--renderer-selected, var(--table-selected, #e6f0e6)); color:var(--renderer-accent, var(--table-accent, #2f6b4e)); }
  kbd { font:inherit; color:var(--renderer-text-muted, var(--table-muted, #5f7063)); font-size:10px; }
  hr { border:0; border-top:1px solid var(--renderer-border, var(--table-border, #dce4d8)); margin:5px 3px; }
</style>
