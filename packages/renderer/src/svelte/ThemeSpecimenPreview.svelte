<script lang="ts">
  import { themeToDataAttrs, themeToStyleString } from '../theme.js';
  import type { RendererTheme } from '../theme.js';

  let { theme, focusElement = 'quote' }: { theme: RendererTheme; focusElement?: string } = $props();
  const styleStr = $derived(themeToStyleString(theme));
  const attrs = $derived(themeToDataAttrs(theme));
</script>

<div class="specimen" style={styleStr} {...attrs} aria-label="实时排版预览">
  <div class="spec-head" class:highlight={focusElement === 'heading'}>
    <span class="spec-h-bar" aria-hidden="true"></span>
    <span class="spec-h-text">二级章节标题</span>
  </div>
  <div class="spec-quote" class:highlight={focusElement === 'quote'}>
    <span class="spec-q-bar" aria-hidden="true"></span>
    <span class="spec-q-text">把计划写下来，是为了更从容地行动。</span>
  </div>
  <div class="spec-inline-row" class:highlight={focusElement === 'inlineCode' || focusElement === 'link' || focusElement === 'emphasis'}>
    正文含 <strong class="spec-strong">重点强调</strong>、<code class="spec-code">render()</code> 与 <span class="spec-link">参考链接</span>。
  </div>
  <div class="spec-lists" class:highlight={focusElement === 'bullet' || focusElement === 'numbered' || focusElement === 'todo'}>
    <span class="spec-li"><span class="spec-b" aria-hidden="true"></span>无序项</span>
    <span class="spec-li"><span class="spec-n" aria-hidden="true"><span class="n-v">1</span><span class="n-d">.</span></span>有序项</span>
    <span class="spec-li"><span class="spec-t" aria-hidden="true"></span><span class="spec-t-txt">已完成</span></span>
  </div>
  <div class="spec-divider" class:highlight={focusElement === 'divider'}>
    <hr /><span class="spec-d-dots" aria-hidden="true"></span>
  </div>
  {#if focusElement === 'callout'}
    <div class="spec-callout highlight"><span class="spec-c-mark" aria-hidden="true"></span><span>提示框用于突出关键结论与注意事项。</span></div>
  {:else if focusElement === 'code'}
    <div class="spec-codeblock highlight">
      <div class="spec-cb-head"><span class="spec-cb-dots"><i></i><i></i><i></i></span><span>ts</span></div>
      <div class="spec-cb-body">const theme = 'editorial';</div>
    </div>
  {:else if focusElement === 'table'}
    <table class="spec-table highlight">
      <tbody>
        <tr><th>维度</th><th>状态</th></tr>
        <tr><td>排版风格</td><td>进行中</td></tr>
        <tr><td>暗色适配</td><td>已完成</td></tr>
      </tbody>
    </table>
  {/if}
</div>

<style>
  .specimen {
    padding: 10px 12px;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: var(--renderer-radius, 8px);
    background: var(--renderer-surface, #fff);
    color: var(--renderer-text, #2c3e35);
    font-family: var(--renderer-font-body, inherit);
    font-synthesis: weight style;
    font-synthesis-style: auto;
    font-synthesis-weight: auto;
    font-size: 11.5px;
    line-height: 1.5;
    display: flex;
    flex-direction: column;
    gap: 6px;
    pointer-events: none;
    user-select: none;
  }

  .spec-head { display: flex; align-items: stretch; gap: 6px; }
  .spec-h-bar { display: none; width: 3px; border-radius: 99px; background: var(--renderer-accent, #2f6b4e); margin: 2px 0; flex: none; }
  .spec-h-text { font-family: var(--renderer-font-heading, inherit); font-weight: 700; font-size: 13px; color: var(--renderer-heading, inherit); }
  .specimen[data-render-heading='underline'] .spec-head { padding-bottom: 3px; border-bottom: 1px solid var(--renderer-border, #dce4d8); }
  .specimen[data-render-heading='accent-bar'] .spec-h-bar { display: block; }
  .specimen[data-render-heading='editorial'] .spec-head { padding-bottom: 3px; border-bottom: 1px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 35%, var(--renderer-border, #dce4d8)); }
  .specimen[data-render-heading='editorial'] .spec-h-text { font-weight: 600; letter-spacing: 0.03em; }

  .spec-quote { display: flex; align-items: stretch; gap: 6px; color: var(--renderer-quote-text, #4a5e50); padding: 2px 6px 2px 0; border-radius: calc(var(--renderer-radius, 8px) * 0.75); }
  .spec-q-bar { width: 3px; border-radius: 2px; background: var(--renderer-quote-bar, #678b6f); flex: none; }
  .specimen[data-render-quote='hairline'] .spec-q-bar { width: 1.5px; border-radius: 0; }
  .specimen[data-render-quote='card'] .spec-quote { background: var(--renderer-quote-tint, #f1f6f1); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 62%, transparent); padding: 5px 8px; }
  .specimen[data-render-quote='card'] .spec-q-bar { width: 3px; border-radius: 99px; background: var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-quote='editorial'] .spec-q-bar { width: 14px; background: transparent; position: relative; }
  .specimen[data-render-quote='editorial'] .spec-q-bar::before { content: '“'; font-family: Georgia, serif; font-size: 20px; line-height: 0.85; color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 48%, var(--renderer-quote-bar, #678b6f)); }

  .spec-strong { font-weight: 650; color: var(--renderer-heading, inherit); }
  .specimen[data-render-emphasis='accent'] .spec-strong { color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 72%, var(--renderer-heading, inherit)); }
  .specimen[data-render-emphasis='marker'] .spec-strong { background: linear-gradient(transparent 56%, color-mix(in srgb, var(--renderer-accent, #2f6b4e) 20%, transparent) 56%); padding: 0 2px; }
  .spec-code { background: var(--renderer-code-inline-bg, #eef1ea); color: var(--renderer-code-text, inherit); font-family: var(--renderer-font-mono, monospace); font-size: 10.5px; padding: 0 4px; border-radius: 3px; }
  .specimen[data-render-inline-code='pill'] .spec-code { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--renderer-accent, #2f6b4e) 30%, var(--renderer-border, #dce4d8)); color: var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-inline-code='plain'] .spec-code { background: transparent; color: var(--renderer-accent, #2f6b4e); }
  .spec-link { color: var(--renderer-link, #286448); text-decoration: underline; text-underline-offset: 2px; text-decoration-color: color-mix(in srgb, currentColor 50%, transparent); }
  .specimen[data-render-link='subtle'] .spec-link { text-decoration: none; }
  .specimen[data-render-link='dotted'] .spec-link { text-decoration-style: dotted; }

  .spec-lists { display: flex; align-items: center; gap: 12px; font-size: 11px; }
  .spec-li { display: inline-flex; align-items: center; gap: 5px; }
  .spec-b { width: 4.5px; height: 4.5px; border-radius: 999px; background: var(--renderer-text-muted, #5f7063); }
  .specimen[data-render-bullet='dash'] .spec-b { width: 7px; height: 1.5px; border-radius: 99px; }
  .specimen[data-render-bullet='accent-dot'] .spec-b { background: var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-bullet='square'] .spec-b { border-radius: 1px; }
  .spec-n { color: var(--renderer-text-muted, #5f7063); font-variant-numeric: tabular-nums; }
  .specimen[data-render-numbered='serif'] .spec-n { font-family: Georgia, serif; }
  .specimen[data-render-numbered='mono'] .spec-n { font-family: var(--renderer-font-mono, monospace); font-size: 10px; color: var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-numbered='badge'] .spec-n .n-d { display: none; }
  .specimen[data-render-numbered='badge'] .spec-n .n-v { display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 15px; border-radius: 999px; background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 15%, var(--renderer-surface, #fff)); color: var(--renderer-accent, #2f6b4e); font-size: 9.5px; font-weight: 600; }
  .spec-t { position: relative; width: 12px; height: 12px; border-radius: 3px; background: var(--renderer-accent, #2f6b4e); }
  .spec-t::after { content: ''; position: absolute; left: 3.5px; top: 1.5px; width: 3px; height: 6px; border: solid var(--renderer-surface, #fff); border-width: 0 1.5px 1.5px 0; transform: rotate(42deg); }
  .spec-t-txt { color: var(--renderer-text-muted, #5f7063); text-decoration: line-through; }
  .specimen[data-render-todo='circle'] .spec-t { border-radius: 999px; }
  .specimen[data-render-todo='sharp'] .spec-t { border-radius: 1.5px; }
  .specimen[data-render-todo='soft-fade'] .spec-t { background: var(--renderer-selected, #e6f0e6); box-shadow: inset 0 0 0 1px var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-todo='soft-fade'] .spec-t::after { border-color: var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-todo='soft-fade'] .spec-t-txt { text-decoration: none; opacity: 0.56; }

  .spec-divider { display: flex; align-items: center; justify-content: center; height: 10px; }
  .spec-divider hr { width: 100%; border: 0; border-top: 1px solid var(--renderer-border, #dce4d8); margin: 0; }
  .spec-d-dots { display: none; font-size: 12px; letter-spacing: 8px; padding-left: 8px; color: var(--renderer-text-muted, #5f7063); line-height: 1; }
  .spec-d-dots::before { content: '···'; }
  .specimen[data-render-divider='short'] .spec-divider hr { width: 40px; border-top-width: 2px; border-radius: 99px; border-top-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 46%, var(--renderer-border, #dce4d8)); }
  .specimen[data-render-divider='dashed'] .spec-divider hr { border-top-style: dashed; }
  .specimen[data-render-divider='dots'] .spec-divider hr { display: none; }
  .specimen[data-render-divider='dots'] .spec-d-dots { display: block; }

  .spec-callout { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: calc(var(--renderer-radius, 8px) * 0.75); background: var(--renderer-callout-bg, #fbf5e6); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 65%, transparent); font-size: 11px; }
  .spec-c-mark::before { content: '✦'; color: var(--renderer-accent, #2f6b4e); font-size: 10px; }
  .specimen[data-render-callout='accent-strip'] .spec-callout { border-left: 3px solid var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-callout='hairline'] .spec-callout { background: var(--renderer-surface, #fff); border-top: 2px solid var(--renderer-accent, #2f6b4e); }
  .specimen[data-render-callout='elevated'] .spec-callout { background: var(--renderer-surface-elevated, #fff); box-shadow: 0 2px 8px color-mix(in srgb, var(--renderer-text, #2c3e35) 10%, transparent); }

  .spec-codeblock { border-radius: calc(var(--renderer-radius, 8px) * 0.75); background: var(--renderer-code-bg, #f3f4ef); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 65%, transparent); overflow: hidden; font-family: var(--renderer-font-mono, monospace); font-size: 10.5px; }
  .spec-cb-head { display: none; align-items: center; justify-content: space-between; padding: 3px 8px; background: var(--renderer-surface-subtle, #f5f7f3); border-bottom: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 70%, transparent); font-size: 9.5px; color: var(--renderer-text-muted, #5f7063); }
  .spec-cb-dots { display: none; gap: 3px; }
  .spec-cb-dots i { width: 5px; height: 5px; border-radius: 999px; background: color-mix(in srgb, var(--renderer-text-muted, #5f7063) 45%, transparent); display: block; }
  .spec-cb-body { padding: 6px 8px; color: var(--renderer-code-text, inherit); }
  .specimen[data-render-code='framed'] .spec-cb-head,
  .specimen[data-render-code='terminal'] .spec-cb-head { display: flex; }
  .specimen[data-render-code='terminal'] .spec-cb-dots { display: inline-flex; }
  .specimen[data-render-code='accent-edge'] .spec-codeblock { border: 0; border-left: 3px solid var(--renderer-accent, #2f6b4e); border-radius: 0 6px 6px 0; }

  .spec-table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  .spec-table th, .spec-table td { padding: 3px 6px; border: 1px solid var(--renderer-border, #dce4d8); text-align: left; }
  .spec-table th { background: var(--renderer-table-header, #f2f6ef); font-weight: 600; color: var(--renderer-heading, inherit); }
  .specimen[data-render-table='booktabs'] .spec-table { border-top: 1.5px solid var(--renderer-heading, #1d3228); border-bottom: 1.5px solid var(--renderer-heading, #1d3228); }
  .specimen[data-render-table='booktabs'] .spec-table th,
  .specimen[data-render-table='booktabs'] .spec-table td { border-inline: 0; border-top: 0; background: transparent; }
  .specimen[data-render-table='striped'] .spec-table tr:nth-child(even) { background: color-mix(in srgb, var(--renderer-surface-subtle, #f5f7f3) 72%, var(--renderer-surface, #fff)); }
  .specimen[data-render-table='minimal'] .spec-table th,
  .specimen[data-render-table='minimal'] .spec-table td { border-inline: 0; border-top: 0; background: transparent; }
  .specimen[data-render-table='minimal'] .spec-table th { border-bottom: 1.5px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 48%, var(--renderer-border, #dce4d8)); }
</style>
