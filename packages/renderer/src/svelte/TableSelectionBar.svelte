<script lang="ts">
  import { tick } from 'svelte';
  import { TOOLBAR_ICONS } from './toolbar-symbols.js';

  type Box = { top: number; left: number; width: number; height: number };

  let {
    selectedCount,
    nonEmptyCount = 0,
    stageEl,
    viewportEl,
    selectionBox,
    chromeBelow = false,
    chromeHeight = 36,
    onMerge,
    onCopy,
    onClear,
    onMore,
  }: {
    selectedCount: number;
    nonEmptyCount?: number;
    stageEl: HTMLDivElement | undefined;
    viewportEl: HTMLDivElement | undefined;
    selectionBox: Box;
    chromeBelow?: boolean;
    chromeHeight?: number;
    onMerge: () => void;
    onCopy: () => void;
    onClear: () => void;
    onMore: (anchor: { x: number; y: number }) => void;
  } = $props();

  let pillEl = $state<HTMLDivElement | undefined>(undefined);
  let left = $state(4);
  let top = $state(0);
  let positioned = $state(false);

  const mergeTitle = $derived(
    nonEmptyCount >= 2
      ? '合并选区（按行序保留全部非空内容，可撤销）'
      : '合并选区（可撤销）'
  );

  function preserve(event: Event) {
    event.preventDefault();
  }

  function updatePosition() {
    if (!stageEl || !viewportEl || !pillEl) return;
    const stageRect = stageEl.getBoundingClientRect();
    const vpRect = viewportEl.getBoundingClientRect();
    const pillRect = pillEl.getBoundingClientRect();
    const pillW = pillRect.width || 240;
    const pillH = pillRect.height || 34;

    const selLeft = vpRect.left - stageRect.left + (selectionBox.left - viewportEl.scrollLeft);
    const selRight = selLeft + selectionBox.width;
    const selTop = vpRect.top - stageRect.top + selectionBox.top;
    const selBot = selTop + selectionBox.height;

    const visLeft = Math.max(0, selLeft);
    const visRight = Math.min(stageRect.width, selRight);
    const centerX = visRight >= visLeft ? (visLeft + visRight) / 2 : stageRect.width / 2;
    const maxLeft = Math.max(4, stageRect.width - pillW - 4);
    left = Math.round(Math.max(4, Math.min(maxLeft, centerX - pillW / 2)));

    const belowTop = selBot + 8;
    const belowBottomInVp = stageRect.top + belowTop + pillH;
    const collidesChromeBelow =
      chromeBelow && belowTop + pillH > stageRect.height + 2 && belowTop < stageRect.height + chromeHeight + 6;
    const aboveTop = selTop - pillH - 8;
    const aboveTopInVp = stageRect.top + aboveTop;
    const collidesChromeAbove = !chromeBelow && aboveTop < 2 && aboveTop > -(chromeHeight + 6);

    if (belowBottomInVp <= window.innerHeight - 8 && !collidesChromeBelow) {
      top = Math.round(belowTop);
    } else if (aboveTopInVp >= 8 && !collidesChromeAbove) {
      top = Math.round(aboveTop);
    } else {
      const vpSafeBottom = window.innerHeight - 10 - stageRect.top - pillH;
      const vpSafeTop = 8 - stageRect.top;
      const desired = Math.min(selBot - pillH - 8, vpSafeBottom);
      top = Math.round(Math.max(selTop + 6, Math.max(vpSafeTop, desired)));
    }
    positioned = true;
  }

  $effect(() => {
    void selectionBox;
    void chromeBelow;
    void chromeHeight;
    void selectedCount;
    void tick().then(updatePosition);
  });

  $effect(() => {
    if (!stageEl || !viewportEl) return;
    const onScroll = () => updatePosition();
    const onResize = () => updatePosition();
    viewportEl.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('resize', onResize, { passive: true });
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updatePosition);
      observer.observe(stageEl);
      if (pillEl) observer.observe(pillEl);
    }
    return () => {
      viewportEl.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
    };
  });

  function handleMore(event: MouseEvent) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    onMore({ x: rect.left, y: rect.bottom + 4 });
  }
</script>

<div
  bind:this={pillEl}
  class="selection-pill"
  class:ready={positioned}
  role="toolbar"
  tabindex="-1"
  aria-label="选区操作"
  style:left="{left}px"
  style:top="{top}px"
  onpointerdown={preserve}
  onmousedown={preserve}
>
  <span class="count" aria-live="polite">已选 {selectedCount} 格</span>
  <span class="sep" aria-hidden="true"></span>
  <button
    type="button"
    class="pill-btn merge-cta"
    aria-label="合并选区"
    title={mergeTitle}
    onpointerdown={preserve}
    onmousedown={preserve}
    onclick={onMerge}
  >
    <svg viewBox="0 0 16 16" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {#each TOOLBAR_ICONS.merge as d}<path {d} />{/each}
    </svg>
    <span>合并</span>
  </button>
  <button
    type="button"
    class="pill-btn"
    title="复制选区"
    onpointerdown={preserve}
    onmousedown={preserve}
    onclick={onCopy}
  >复制</button>
  <button
    type="button"
    class="pill-btn"
    title="清空选区内容，可撤销"
    onpointerdown={preserve}
    onmousedown={preserve}
    onclick={onClear}
  >清空</button>
  <button
    type="button"
    class="pill-btn more-btn"
    aria-label="更多表格操作"
    title="更多表格操作"
    onpointerdown={preserve}
    onmousedown={preserve}
    onclick={handleMore}
  >⋯</button>
</div>

<style>
  .selection-pill {
    position: absolute;
    z-index: 24;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    max-width: calc(100% - 8px);
    padding: 3px 4px;
    border: 1px solid var(--renderer-border, var(--table-border, #dce4d8));
    border-radius: 999px;
    background: var(--renderer-surface-elevated, var(--table-surface, #fff));
    color: var(--renderer-text, var(--table-text, #2c3e35));
    box-shadow: var(--renderer-shadow, 0 8px 24px rgba(24, 44, 32, 0.16));
    font-family: var(--renderer-font-body, inherit);
    font-size: 12px;
    line-height: 1.2;
    white-space: nowrap;
    color-scheme: var(--renderer-color-scheme, light);
    user-select: none;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.1s;
  }

  .selection-pill.ready {
    opacity: 1;
    pointer-events: auto;
  }

  .count {
    padding: 0 5px 0 7px;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    color: var(--renderer-text-muted, var(--table-muted, #5f7063));
  }

  .sep {
    flex: none;
    width: 1px;
    height: 14px;
    margin: 0 2px;
    background: var(--renderer-border, var(--table-border, #dce4d8));
  }

  .selection-pill .pill-btn {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 26px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 999px;
    background: transparent;
    color: var(--renderer-text, var(--table-text, #2c3e35));
    font: inherit;
    font-size: 12px;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s, color 0.12s;
  }

  .selection-pill .pill-btn:hover {
    background: var(--renderer-hover, var(--table-hover, #edf3eb));
    border-color: transparent;
    color: var(--renderer-text, var(--table-text, #2c3e35));
  }

  .selection-pill .pill-btn:focus-visible {
    outline: 2px solid var(--renderer-accent, var(--table-accent, #2f6b4e));
    outline-offset: 1px;
  }

  .selection-pill .merge-cta {
    padding: 0 9px 0 7px;
    font-weight: 600;
    background: var(--table-selected, var(--renderer-selected, #e6f0e6));
    border-color: color-mix(
      in srgb,
      var(--table-accent, var(--renderer-accent, #2f6b4e)) 52%,
      var(--table-border, var(--renderer-border, #dce4d8))
    );
    color: var(--table-accent, var(--renderer-accent, #2f6b4e));
  }

  .selection-pill .merge-cta:hover {
    background: color-mix(
      in srgb,
      var(--table-accent, var(--renderer-accent, #2f6b4e)) 18%,
      var(--table-selected, var(--renderer-selected, #e6f0e6))
    );
    border-color: var(--table-accent, var(--renderer-accent, #2f6b4e));
    color: var(--table-accent, var(--renderer-accent, #2f6b4e));
  }

  .selection-pill .more-btn {
    min-width: 26px;
    padding: 0 6px;
    font-size: 14px;
    letter-spacing: 0.02em;
    color: var(--renderer-text-muted, var(--table-muted, #5f7063));
  }

  .selection-pill svg {
    display: block;
    flex: none;
  }
</style>
