<script lang="ts">
  import { onMount } from 'svelte';
  import { portal } from './portal.js';
  import { getRendererThemeContext } from './theme-context.js';
  type Item = { id: string; label: string; hint?: string; icon?: string; iconPaths?: readonly string[]; groupBefore?: string; disabled?: boolean; danger?: boolean };
  let { anchor, title, items, onChoose, onClose }: { anchor: HTMLElement; title: string; items: Item[]; onChoose: (id: string) => void; onClose: (restore: boolean) => void } = $props();
  const getInheritedTheme = getRendererThemeContext();
  const activeTheme = $derived(getInheritedTheme?.() ?? null);
  let panel: HTMLDivElement;
  let position = $state({ left: 0, top: 0 });
  function buttons() { return [...panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]; }
  function keydown(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Escape' || event.key === 'Tab') { if (event.key === 'Escape') event.preventDefault(); onClose(event.key === 'Escape'); return; }
    const controls = buttons(), index = controls.indexOf(document.activeElement as HTMLButtonElement);
    let next = index;
    if (event.key === 'ArrowDown') next = (index + 1) % controls.length;
    else if (event.key === 'ArrowUp') next = (index - 1 + controls.length) % controls.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = controls.length - 1;
    else return;
    event.preventDefault(); controls[next]?.focus();
  }
  onMount(() => {
    const rect = anchor.getBoundingClientRect();
    position = { left: Math.max(12, Math.min(rect.left, innerWidth - panel.offsetWidth - 12)), top: Math.max(12, Math.min(rect.bottom + 6, innerHeight - panel.offsetHeight - 12)) };
    buttons()[0]?.focus();
    const outside = (event: PointerEvent) => { if (!panel.contains(event.target as Node)) onClose(false); };
    const reposition = () => onClose(false);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', reposition);
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', reposition); };
  });
</script>

<div class="block-menu" role="menu" aria-label={title} tabindex="-1" bind:this={panel} use:portal={{ theme: activeTheme }} style:left="{position.left}px" style:top="{position.top}px" onkeydown={keydown}>
  <div class="menu-title">{title}<span>Esc 关闭</span></div>
  {#each items as item}
    {#if item.groupBefore}<div class="menu-group" role="separator">{item.groupBefore}</div>{/if}
    <button role="menuitem" disabled={item.disabled} class:danger={item.danger} onclick={() => onChoose(item.id)}>
      <span class="menu-icon" aria-hidden="true">
        {#if item.iconPaths}
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            {#each item.iconPaths as d}<path {d} />{/each}
          </svg>
        {:else}{item.icon || '·'}{/if}
      </span>
      <span><strong>{item.label}</strong>{#if item.hint}<small>{item.hint}</small>{/if}</span>
    </button>
  {/each}
</div>

<style>
  .block-menu { box-sizing: border-box; position: fixed; z-index: var(--renderer-z-menu, 50); width: 260px; max-width: calc(100vw - 24px); max-height: calc(100vh - 24px); overflow-y: auto; padding: 7px; background: var(--renderer-surface-elevated, #fff); border: 1px solid var(--renderer-border, #dce4d8); border-radius: calc(var(--renderer-radius, 8px) + 2px); box-shadow: var(--renderer-shadow, 0 10px 40px #203b2726); color: var(--renderer-text, #2c3e35); font-family: var(--renderer-font-body, inherit); color-scheme: var(--renderer-color-scheme, light); }
  .menu-title { padding: 5px 8px 9px; font-size: 11px; color: var(--renderer-text-muted, #5f7063); display: flex; justify-content: space-between; }
  .menu-title span { color: var(--renderer-text-muted, #5f7063); opacity: .8; }
  .menu-group { margin: 6px 8px 4px; padding-top: 6px; border-top: 1px solid var(--renderer-border, #dce4d8); font-size: 10.5px; color: var(--renderer-text-muted, #5f7063); }
  .block-menu button { display: flex; align-items: center; gap: 12px; width: 100%; border: 0; padding: 8px 10px; border-radius: calc(var(--renderer-radius, 8px) * 0.75); text-align: left; background: transparent; color: inherit; font: inherit; cursor: pointer; }
  .block-menu button:hover:not(:disabled), .block-menu button:focus-visible { background: var(--renderer-hover, #edf3eb); border-color: transparent; outline: none; }
  .block-menu button:disabled { opacity: .35; cursor: default; }
  .block-menu button.danger { color: var(--renderer-danger, #b3352b); }
  strong { font-size: 13.5px; font-weight: 500; }
  small { display: block; margin-top: 1px; font-size: 11px; color: var(--renderer-text-muted, #5f7063); }
  .menu-icon { display: grid; place-items: center; flex: none; font-size: 18px; width: 24px; height: 24px; text-align: center; color: var(--renderer-text-muted, #5f7063); }
  .menu-icon svg { display: block; }
</style>
