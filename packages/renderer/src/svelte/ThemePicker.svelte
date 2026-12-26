<script lang="ts">
  import {
    RENDERER_THEMES,
    RENDER_STYLE_PRESETS,
    THEME_FONT_PRESETS,
    THEME_ELEMENT_SPECS,
    DEFAULT_RENDER_STYLE_ID,
    getRendererTheme,
    getRenderStyle,
    resolveRendererTheme,
    extractThemeOverrides,
    extractThemeElementOverrides,
    serializeRendererThemeJson,
    parseRendererThemeJson,
    themeToStyleString,
    themeToDataAttrs,
    contrastRatio,
    mixHexColors,
  } from '../theme.js';
  import type { RendererTheme, RendererThemeInput } from '../theme.js';
  import ThemeSpecimenPreview from './ThemeSpecimenPreview.svelte';
  import { portal } from './portal.js';

  let {
    value = null,
    align = 'end',
    class: className = '',
    style: customStyle = '',
    onChange = () => {},
  }: {
    value?: string | RendererTheme | RendererThemeInput | null;
    align?: 'start' | 'end';
    class?: string;
    style?: string;
    onChange?: (next: RendererThemeInput) => void;
  } = $props();

  const resolved = $derived(resolveRendererTheme(value));
  const ownThemeStyle = $derived(themeToStyleString(resolved, { includeTableCompat: false }));
  const rootStyle = $derived([ownThemeStyle, customStyle].filter(Boolean).join(';'));
  const ownThemeAttrs = $derived(themeToDataAttrs(resolved));
  const activeStyle = $derived(getRenderStyle(resolved.style) ?? RENDER_STYLE_PRESETS[0]);
  const activePalette = $derived(getRendererTheme(resolved.base) ?? RENDERER_THEMES[0]);
  const tokenOverrides = $derived(extractThemeOverrides(resolved));
  const elementOverrides = $derived(extractThemeElementOverrides(resolved));
  const isCustomized = $derived(Object.keys(tokenOverrides).length > 0 || Object.keys(elementOverrides).length > 0);
  const textContrast = $derived(contrastRatio(resolved.tokens.text, resolved.tokens.surface));
  const lowContrast = $derived(textContrast !== null && textContrast < 4.5);
  const recommendedPaletteId = $derived(activeStyle.recommendedPalette[resolved.appearance]);

  let rootEl = $state<HTMLDivElement>();
  let drawerEl = $state<HTMLDivElement>();
  let open = $state(false);
  let studioOpen = $state(false);
  let activeTab = $state<'style' | 'elements' | 'colors'>('elements');
  let previewElement = $state('quote');
  let showSpecimen = $state(true);
  let importOpen = $state(false);
  let importText = $state('');
  let feedback = $state('');
  let feedbackError = $state(false);

  const BLOCK_ELEMENT_KEYS = ['heading', 'quote', 'bullet', 'numbered', 'todo', 'callout', 'code', 'divider', 'table'] as const;
  const INLINE_ELEMENT_KEYS = ['inlineCode', 'link', 'emphasis'] as const;

  const activeFontPreset = $derived.by(() => {
    for (const preset of Object.values(THEME_FONT_PRESETS)) {
      if (resolved.tokens.fontBody === preset.fontBody && resolved.tokens.fontHeading === preset.fontHeading) return preset.id;
    }
    return '';
  });

  function emit(next: RendererThemeInput) {
    feedback = '';
    feedbackError = false;
    onChange(next);
  }

  function selectStyle(styleId: string) {
    emit({
      base: resolved.base,
      style: styleId,
      tokens: {},
      elements: {},
    });
  }

  function selectPalette(paletteId: string) {
    emit({
      base: paletteId,
      style: resolved.style,
      tokens: {},
      elements: { ...elementOverrides },
    });
  }

  function patchTokens(patch: Record<string, string>) {
    emit({
      base: resolved.base,
      style: resolved.style,
      tokens: { ...tokenOverrides, ...patch },
      elements: { ...elementOverrides },
    });
  }

  function setElementVariant(key: string, val: string) {
    previewElement = key;
    const nextElements = { ...elementOverrides, [key]: val };
    if (activeStyle.elements[key] === val) delete nextElements[key];
    emit({
      base: resolved.base,
      style: resolved.style,
      tokens: { ...tokenOverrides },
      elements: nextElements,
    });
  }

  function resetElementVariant(key: string) {
    const nextElements = { ...elementOverrides };
    delete nextElements[key];
    emit({
      base: resolved.base,
      style: resolved.style,
      tokens: { ...tokenOverrides },
      elements: nextElements,
    });
  }

  function setColor(key: string, hex: string) {
    const patch: Record<string, string> = { [key]: hex };
    if (key === 'accent') {
      const sel = mixHexColors(hex, resolved.tokens.surface, resolved.appearance === 'dark' ? 0.22 : 0.13);
      if (sel) patch.selected = sel;
      patch.link = hex;
    }
    patchTokens(patch);
  }

  function setFontPreset(id: keyof typeof THEME_FONT_PRESETS) {
    const preset = THEME_FONT_PRESETS[id];
    patchTokens({ fontBody: preset.fontBody, fontHeading: preset.fontHeading });
  }

  function resetAll() {
    emit({ base: resolved.base, style: resolved.style, tokens: {}, elements: {} });
  }

  function openStudio(tab: 'style' | 'elements' | 'colors' = 'elements') {
    open = false;
    activeTab = tab;
    studioOpen = true;
    feedback = '';
  }

  async function copyThemeJson() {
    try {
      const json = serializeRendererThemeJson({
        base: resolved.base,
        style: resolved.style,
        tokens: tokenOverrides,
        elements: elementOverrides,
      });
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(json);
      feedback = '已复制主题 JSON';
      feedbackError = false;
    } catch {
      feedback = '复制失败，请检查剪贴板权限';
      feedbackError = true;
    }
  }

  function applyImportJson() {
    try {
      const parsed = parseRendererThemeJson(importText);
      emit({
        base: parsed.base,
        style: parsed.style,
        name: parsed.name,
        appearance: parsed.appearance,
        tokens: { ...parsed.tokens },
        elements: { ...parsed.elements },
      });
      importOpen = false;
      importText = '';
      feedback = `已应用主题「${parsed.name}」`;
      feedbackError = false;
    } catch (reason) {
      feedback = reason instanceof Error ? reason.message : '主题 JSON 无效';
      feedbackError = true;
    }
  }

  function onWindowPointerDown(event: PointerEvent) {
    if (!open) return;
    if (rootEl && !rootEl.contains(event.target as Node)) {
      open = false;
    }
  }

  $effect(() => {
    if (!open && !studioOpen) return;
    const onCaptureKeydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        open = false;
        return;
      }
      if (studioOpen && drawerEl?.contains(document.activeElement)) {
        event.preventDefault();
        event.stopPropagation();
        studioOpen = false;
      }
    };
    window.addEventListener('keydown', onCaptureKeydown, true);
    return () => window.removeEventListener('keydown', onCaptureKeydown, true);
  });

  function specOf(key: string) {
    return (THEME_ELEMENT_SPECS as Record<string, {
      attr: string;
      label: string;
      trigger: string;
      group: string;
      default: string;
      values: readonly string[];
      labels: Record<string, string>;
    }>)[key];
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

<div class={['theme-picker', align === 'start' ? 'align-start' : '', className].filter(Boolean).join(' ')} bind:this={rootEl} {...ownThemeAttrs} style={rootStyle}>
  <button
    type="button"
    class="trigger"
    aria-haspopup="dialog"
    aria-expanded={open || studioOpen}
    aria-label="切换或自定义主题"
    onclick={() => {
      if (studioOpen) { studioOpen = false; }
      else { open = !open; feedback = ''; }
    }}
  >
    <span class="swatch-dot" style:background={resolved.tokens.surface} style:border-color={resolved.tokens.border}>
      <span class="swatch-accent" style:background={resolved.tokens.accent}></span>
    </span>
    <span class="trigger-label">{activeStyle.name} · {activePalette.name}</span>
    {#if isCustomized}<span class="custom-dot" title="已自定义"></span>{/if}
    <span class="caret" aria-hidden="true">▾</span>
  </button>

  {#if open}
    <div class="popover" role="dialog" aria-label="文档主题设置">
      <div class="popover-head">
        <strong>排版风格</strong>
        {#if isCustomized || resolved.style !== DEFAULT_RENDER_STYLE_ID}
          <button type="button" class="link-btn" onclick={resetAll}>重置微调</button>
        {/if}
      </div>

      <div class="style-grid" role="radiogroup" aria-label="排版渲染风格">
        {#each RENDER_STYLE_PRESETS as stylePreset (stylePreset.id)}
          {@const active = resolved.style === stylePreset.id}
          <button
            type="button"
            class="style-card"
            class:active
            role="radio"
            aria-checked={active}
            aria-label={stylePreset.name}
            title={stylePreset.description}
            onclick={() => selectStyle(stylePreset.id)}
          >
            <span class="style-specimen style-{stylePreset.id}" aria-hidden="true">
              <span class="sp-h"><i class="sp-h-accent"></i><i class="sp-h-line"></i></span>
              <span class="sp-q"><i class="sp-q-mark"></i><i class="sp-q-line"></i></span>
              <span class="sp-l"><i class="sp-l-dot"></i><i class="sp-l-line"></i></span>
              <span class="sp-d"></span>
            </span>
            <span class="style-meta">
              <span class="style-name">{stylePreset.name}</span>
              <span class="style-sub">{stylePreset.id === 'clean' ? '现代克制' : stylePreset.id === 'editorial' ? '衬线三线' : stylePreset.id === 'magazine' ? '色条徽章' : '底线斑马'}</span>
            </span>
          </button>
        {/each}
      </div>

      <div class="palette-section">
        <div class="section-row">
          <span class="section-title">纸面配色</span>
          {#if recommendedPaletteId !== resolved.base}
            <button
              type="button"
              class="hint-chip"
              onclick={() => selectPalette(recommendedPaletteId)}
              title="切换为当前排版风格推荐配色"
            >搭配「{getRendererTheme(recommendedPaletteId)?.name}」</button>
          {/if}
        </div>
        <div class="preset-grid" role="radiogroup" aria-label="纸面配色方案">
          {#each RENDERER_THEMES as preset (preset.id)}
            {@const active = resolved.base === preset.id}
            {@const recommended = recommendedPaletteId === preset.id}
            <button
              type="button"
              class="preset-card"
              class:active
              class:recommended
              role="radio"
              aria-checked={active}
              aria-label={preset.name}
              title={recommended ? `${preset.name}（推荐搭配）· ${preset.description}` : preset.description}
              onclick={() => selectPalette(preset.id)}
            >
              <span class="mini-paper" style:background={preset.tokens.surface} style:border-color={preset.tokens.border}>
                <span class="mini-head" style:background={preset.tokens.heading}></span>
                <span class="mini-quote">
                  <span class="mini-bar" style:background={preset.tokens.quoteBar}></span>
                  <span class="mini-line" style:background={preset.tokens.textMuted}></span>
                </span>
                <span class="mini-accent" style:background={preset.tokens.accent}></span>
              </span>
              <span class="preset-name">{preset.name}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="expand-row">
        <button type="button" class="studio-cta" onclick={() => openStudio('elements')}>
          <span>自定义每个元素与样式</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  {/if}

  {#if studioOpen}
    <div
      bind:this={drawerEl}
      use:portal={{ theme: resolved }}
      class="studio-drawer"
      role="dialog"
      aria-modal="false"
      aria-label="主题与排版工坊"
    >
      <header class="studio-head">
        <div class="studio-title">
          <strong>主题与排版工坊</strong>
          <span>可直接编辑左侧文档实时预览</span>
        </div>
        <div class="studio-head-actions">
          {#if isCustomized}
            <button type="button" class="link-btn" onclick={resetAll}>恢复默认</button>
          {/if}
          <button type="button" class="close-btn" aria-label="关闭工坊" onclick={() => { studioOpen = false; }}>×</button>
        </div>
      </header>

      <div class="studio-tabs" role="tablist" aria-label="工坊分组">
        <button type="button" role="tab" aria-selected={activeTab === 'elements'} class:active={activeTab === 'elements'} onclick={() => { activeTab = 'elements'; }}>元素造型</button>
        <button type="button" role="tab" aria-selected={activeTab === 'style'} class:active={activeTab === 'style'} onclick={() => { activeTab = 'style'; }}>风格排版</button>
        <button type="button" role="tab" aria-selected={activeTab === 'colors'} class:active={activeTab === 'colors'} onclick={() => { activeTab = 'colors'; }}>色彩与导入</button>
      </div>

      <div class="studio-body">
        {#if activeTab === 'elements'}
          <div class="specimen-wrap">
            <div class="specimen-bar">
              <span>实时样本预览</span>
              <button type="button" class="mini-toggle" onclick={() => { showSpecimen = !showSpecimen; }}>{showSpecimen ? '收起' : '展开'}</button>
            </div>
            {#if showSpecimen}
              <ThemeSpecimenPreview theme={resolved} focusElement={previewElement} />
            {/if}
          </div>

          <div class="el-group-label">区块元素（输入 Markdown 语法即刻生效）</div>
          <div class="el-list">
            {#each BLOCK_ELEMENT_KEYS as key (key)}
              {@const spec = specOf(key)}
              {@const currentVal = resolved.elements[key]}
              {@const overridden = elementOverrides[key] !== undefined}
              <div class="el-row" role="group" aria-label={spec.label}>
                <div class="el-row-head">
                  <span class="el-name">{spec.label}</span>
                  <code class="el-trigger">{spec.trigger.trim()}</code>
                  {#if overridden}
                    <button type="button" class="el-reset" title="恢复该项默认" aria-label="恢复{spec.label}默认" onclick={() => resetElementVariant(key)}>↺</button>
                  {/if}
                </div>
                <div class="chip-grid">
                  {#each spec.values as val (val)}
                    <button
                      type="button"
                      class="var-chip"
                      class:active={currentVal === val}
                      aria-pressed={currentVal === val}
                      onmouseenter={() => { previewElement = key; }}
                      onfocus={() => { previewElement = key; }}
                      onclick={() => setElementVariant(key, val)}
                    >{spec.labels[val]}</button>
                  {/each}
                </div>
              </div>
            {/each}
          </div>

          <div class="el-group-label">行内样式</div>
          <div class="el-list">
            {#each INLINE_ELEMENT_KEYS as key (key)}
              {@const spec = specOf(key)}
              {@const currentVal = resolved.elements[key]}
              {@const overridden = elementOverrides[key] !== undefined}
              <div class="el-row" role="group" aria-label={spec.label}>
                <div class="el-row-head">
                  <span class="el-name">{spec.label}</span>
                  <code class="el-trigger">{spec.trigger}</code>
                  {#if overridden}
                    <button type="button" class="el-reset" title="恢复该项默认" aria-label="恢复{spec.label}默认" onclick={() => resetElementVariant(key)}>↺</button>
                  {/if}
                </div>
                <div class="chip-grid inline-chips">
                  {#each spec.values as val (val)}
                    <button
                      type="button"
                      class="var-chip"
                      class:active={currentVal === val}
                      aria-pressed={currentVal === val}
                      onmouseenter={() => { previewElement = key; }}
                      onfocus={() => { previewElement = key; }}
                      onclick={() => setElementVariant(key, val)}
                    >{spec.labels[val]}</button>
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        {:else if activeTab === 'style'}
          <div class="el-group-label">内置排版风格</div>
          <div class="style-grid" role="radiogroup" aria-label="排版渲染风格">
            {#each RENDER_STYLE_PRESETS as stylePreset (stylePreset.id)}
              {@const active = resolved.style === stylePreset.id}
              <button
                type="button"
                class="style-card"
                class:active
                role="radio"
                aria-checked={active}
                aria-label={stylePreset.name}
                onclick={() => selectStyle(stylePreset.id)}
              >
                <span class="style-specimen style-{stylePreset.id}" aria-hidden="true">
                  <span class="sp-h"><i class="sp-h-accent"></i><i class="sp-h-line"></i></span>
                  <span class="sp-q"><i class="sp-q-mark"></i><i class="sp-q-line"></i></span>
                  <span class="sp-l"><i class="sp-l-dot"></i><i class="sp-l-line"></i></span>
                  <span class="sp-d"></span>
                </span>
                <span class="style-meta">
                  <span class="style-name">{stylePreset.name}</span>
                  <span class="style-sub">{stylePreset.id === 'clean' ? '现代克制' : stylePreset.id === 'editorial' ? '衬线三线' : stylePreset.id === 'magazine' ? '色条徽章' : '底线斑马'}</span>
                </span>
              </button>
            {/each}
          </div>

          <div class="el-group-label">纸面配色</div>
          <div class="preset-grid" role="radiogroup" aria-label="纸面配色方案">
            {#each RENDERER_THEMES as preset (preset.id)}
              {@const active = resolved.base === preset.id}
              <button
                type="button"
                class="preset-card"
                class:active
                role="radio"
                aria-checked={active}
                aria-label={preset.name}
                onclick={() => selectPalette(preset.id)}
              >
                <span class="mini-paper" style:background={preset.tokens.surface} style:border-color={preset.tokens.border}>
                  <span class="mini-head" style:background={preset.tokens.heading}></span>
                  <span class="mini-quote">
                    <span class="mini-bar" style:background={preset.tokens.quoteBar}></span>
                    <span class="mini-line" style:background={preset.tokens.textMuted}></span>
                  </span>
                  <span class="mini-accent" style:background={preset.tokens.accent}></span>
                </span>
                <span class="preset-name">{preset.name}</span>
              </button>
            {/each}
          </div>

          <div class="el-group-label">全局版式参数</div>
          <div class="seg-stack">
            <div class="seg-row">
              <span class="seg-name">字体</span>
              <div class="seg-group">
                {#each Object.values(THEME_FONT_PRESETS) as font (font.id)}
                  <button type="button" class:active={activeFontPreset === font.id} onclick={() => setFontPreset(font.id as keyof typeof THEME_FONT_PRESETS)}>{font.label}</button>
                {/each}
              </div>
            </div>
            <div class="seg-row">
              <span class="seg-name">行距</span>
              <div class="seg-group">
                {#each [['1.55', '紧凑'], ['1.65', '舒适'], ['1.8', '舒展']] as [lh, label]}
                  <button type="button" class:active={resolved.tokens.lineHeight === lh} onclick={() => patchTokens({ lineHeight: lh })}>{label}</button>
                {/each}
              </div>
            </div>
            <div class="seg-row">
              <span class="seg-name">圆角</span>
              <div class="seg-group">
                {#each [['4px', '利落'], ['8px', '平衡'], ['12px', '柔和']] as [rad, label]}
                  <button type="button" class:active={resolved.tokens.radius === rad} onclick={() => patchTokens({ radius: rad })}>{label}</button>
                {/each}
              </div>
            </div>
            <div class="seg-row">
              <span class="seg-name">密度</span>
              <div class="seg-group">
                {#each [['compact', '紧凑'], ['comfortable', '标准'], ['airy', '舒展']] as [den, label]}
                  <button type="button" class:active={resolved.elements.density === den} onclick={() => setElementVariant('density', den)}>{label}</button>
                {/each}
              </div>
            </div>
          </div>
        {:else}
          <div class="el-group-label">核心色彩微调</div>
          <div class="color-grid">
            <label class="color-chip">
              <input type="color" value={resolved.tokens.surface} oninput={e => setColor('surface', (e.currentTarget as HTMLInputElement).value)} />
              <span>纸面</span>
            </label>
            <label class="color-chip">
              <input type="color" value={resolved.tokens.text} oninput={e => setColor('text', (e.currentTarget as HTMLInputElement).value)} />
              <span>正文</span>
            </label>
            <label class="color-chip">
              <input type="color" value={resolved.tokens.accent} oninput={e => setColor('accent', (e.currentTarget as HTMLInputElement).value)} />
              <span>强调</span>
            </label>
            <label class="color-chip">
              <input type="color" value={resolved.tokens.quoteBar} oninput={e => setColor('quoteBar', (e.currentTarget as HTMLInputElement).value)} />
              <span>引用线</span>
            </label>
            <label class="color-chip">
              <input type="color" value={resolved.tokens.calloutBg} oninput={e => setColor('calloutBg', (e.currentTarget as HTMLInputElement).value)} />
              <span>提示框</span>
            </label>
            <label class="color-chip">
              <input type="color" value={resolved.tokens.codeBg} oninput={e => setColor('codeBg', (e.currentTarget as HTMLInputElement).value)} />
              <span>代码块</span>
            </label>
          </div>
          {#if lowContrast}
            <p class="contrast-warn" role="alert">正文与纸面对比度偏低（{textContrast?.toFixed(1)}:1，建议 ≥ 4.5:1）</p>
          {:else if textContrast !== null}
            <p class="contrast-ok">正文/纸面对比度 {textContrast.toFixed(1)}:1（符合 WCAG AA）</p>
          {/if}

          <div class="el-group-label">导入与分享（含配色与全部元素造型）</div>
          <div class="json-actions">
            <button type="button" class="ghost-btn" onclick={copyThemeJson}>复制 JSON</button>
            <button type="button" class="ghost-btn" onclick={() => { importOpen = !importOpen; feedback = ''; }}>{importOpen ? '收起导入' : '导入 JSON'}</button>
          </div>

          {#if importOpen}
            <div class="import-box">
              <textarea rows="5" bind:value={importText} placeholder="粘贴 desk-tidy-renderer-theme JSON…" aria-label="主题 JSON 配置"></textarea>
              <button type="button" class="apply-btn" onclick={applyImportJson}>应用主题 JSON</button>
            </div>
          {/if}
        {/if}

        {#if feedback}
          <p class="feedback" class:error={feedbackError} role={feedbackError ? 'alert' : 'status'}>{feedback}</p>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .theme-picker { position: relative; display: inline-flex; align-items: center; }
  .theme-picker .trigger { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; min-height: 28px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 7px; background: var(--renderer-surface-elevated, #fff); color: var(--renderer-text, #2c3e35); font: inherit; font-size: 12px; line-height: 1.2; cursor: pointer; white-space: nowrap; }
  .theme-picker .trigger:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: var(--renderer-border, #dce4d8); color: var(--renderer-text, #2c3e35); }
  .theme-picker .trigger:focus-visible { outline: 2px solid var(--renderer-accent, #2f6b4e); outline-offset: 2px; }
  .swatch-dot { position: relative; width: 13px; height: 13px; border-radius: 999px; border: 1px solid; overflow: hidden; flex: none; }
  .swatch-accent { position: absolute; right: 0; top: 0; bottom: 0; width: 50%; }
  .trigger-label { font-weight: 500; }
  .custom-dot { width: 5px; height: 5px; border-radius: 999px; background: var(--renderer-accent, #2f6b4e); }
  .caret { font-size: 10px; color: var(--renderer-text-muted, #5f7063); }

  /* Stage 1 Quick Popover */
  .popover { box-sizing: border-box; position: absolute; right: 0; top: calc(100% + 8px); z-index: var(--renderer-z-popover, 60); width: min(352px, calc(100vw - 24px)); padding: 12px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 12px; background: var(--renderer-surface-elevated, #fff); color: var(--renderer-text, #2c3e35); box-shadow: var(--renderer-shadow, 0 12px 36px rgba(24,44,32,.16)); font-size: 12px; color-scheme: var(--renderer-color-scheme, light); }
  .theme-picker.align-start .popover { right: auto; left: 0; }
  .popover-head, .section-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .popover-head strong, .section-title { font-size: 12px; font-weight: 600; color: var(--renderer-heading, inherit); }
  .theme-picker .link-btn, .studio-drawer .link-btn { border: 0; padding: 2px 6px; background: transparent; color: var(--renderer-accent, #2f6b4e); font: inherit; font-size: 11.5px; cursor: pointer; border-radius: 4px; }
  .theme-picker .link-btn:hover:not(:disabled), .studio-drawer .link-btn:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: transparent; color: var(--renderer-accent, #2f6b4e); }
  .theme-picker .hint-chip, .studio-drawer .hint-chip { border: 1px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 30%, var(--renderer-border, #dce4d8)); padding: 1px 7px; border-radius: 999px; background: var(--renderer-selected, #e6f0e6); color: var(--renderer-accent, #2f6b4e); font: inherit; font-size: 10.5px; cursor: pointer; }
  .theme-picker .hint-chip:hover:not(:disabled), .studio-drawer .hint-chip:hover:not(:disabled) { border-color: var(--renderer-accent, #2f6b4e); background: var(--renderer-selected, #e6f0e6); color: var(--renderer-accent, #2f6b4e); }

  /* 2x2 Rendering Style Gallery (rendered dynamically with active palette tokens!) */
  .style-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .theme-picker .style-card, .studio-drawer .style-card { display: flex; flex-direction: column; gap: 6px; padding: 7px; border: 1.5px solid var(--renderer-border, #dce4d8); border-radius: 9px; background: var(--renderer-surface-subtle, #f5f7f3); color: var(--renderer-text, inherit); font: inherit; text-align: left; cursor: pointer; transition: border-color .12s, background .12s; }
  .theme-picker .style-card:hover:not(:disabled), .studio-drawer .style-card:hover:not(:disabled) { border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 55%, var(--renderer-border, #dce4d8)); background: var(--renderer-hover, #edf3eb); color: var(--renderer-text, inherit); }
  .theme-picker .style-card.active, .studio-drawer .style-card.active { border-color: var(--renderer-accent, #2f6b4e); background: var(--renderer-selected, #e6f0e6); }
  .style-specimen { display: flex; flex-direction: column; gap: 4px; padding: 7px 8px; border-radius: 6px; background: var(--renderer-surface, #fff); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 70%, transparent); }
  .sp-h, .sp-q, .sp-l { display: flex; align-items: center; gap: 4px; }
  .sp-h-accent { display: none; width: 2.5px; height: 7px; border-radius: 99px; background: var(--renderer-accent, #2f6b4e); }
  .sp-h-line { width: 58%; height: 4px; border-radius: 2px; background: var(--renderer-heading, #1d3228); opacity: .88; }
  .sp-q-mark { width: 2.5px; height: 9px; border-radius: 1.5px; background: var(--renderer-quote-bar, #678b6f); flex: none; }
  .sp-q-line { flex: 1; height: 2.5px; border-radius: 1px; background: var(--renderer-text-muted, #5f7063); opacity: .7; }
  .sp-l-dot { width: 4px; height: 4px; border-radius: 999px; background: var(--renderer-text-muted, #5f7063); flex: none; }
  .sp-l-line { width: 72%; height: 2.5px; border-radius: 1px; background: var(--renderer-text-muted, #5f7063); opacity: .52; }
  .sp-d { display: block; height: 1px; width: 100%; background: var(--renderer-border, #dce4d8); margin-top: 1px; }

  .style-editorial .sp-h { padding-bottom: 2px; border-bottom: 1px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 42%, var(--renderer-border, #dce4d8)); }
  .style-editorial .sp-q-mark { width: 8px; height: 8px; background: transparent; border-radius: 0; position: relative; }
  .style-editorial .sp-q-mark::before { content: '“'; position: absolute; left: 0; top: -5px; font-family: Georgia, serif; font-size: 14px; color: var(--renderer-accent, #2f6b4e); }
  .style-editorial .sp-l-dot { width: 6px; height: 1.5px; border-radius: 99px; }
  .style-editorial .sp-d { width: 24px; margin: 1px auto 0; background: transparent; border-top: 2px dotted var(--renderer-text-muted, #5f7063); }

  .style-magazine .sp-h-accent { display: block; }
  .style-magazine .sp-q { padding: 3px 4px; border-radius: 4px; background: var(--renderer-quote-tint, #f1f6f1); }
  .style-magazine .sp-q-mark { background: var(--renderer-accent, #2f6b4e); }
  .style-magazine .sp-l-dot { width: 6px; height: 6px; background: var(--renderer-accent, #2f6b4e); opacity: .82; }
  .style-magazine .sp-d { width: 28px; height: 2px; border-radius: 99px; margin: 1px auto 0; background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 55%, var(--renderer-border, #dce4d8)); }

  .style-docs .sp-h { padding-bottom: 2px; border-bottom: 1.5px solid var(--renderer-border, #dce4d8); }
  .style-docs .sp-q-mark { width: 1.5px; border-radius: 0; }
  .style-docs .sp-l-dot { border-radius: 1px; }
  .style-docs .sp-d { background: transparent; border-top: 1px dashed var(--renderer-border, #dce4d8); }

  .style-meta { display: flex; align-items: baseline; justify-content: space-between; gap: 4px; padding: 0 2px; }
  .style-name { font-size: 12px; font-weight: 600; color: var(--renderer-heading, inherit); }
  .style-sub { font-size: 10.5px; color: var(--renderer-text-muted, #5f7063); }

  /* 5 Palette Swatches */
  .palette-section { margin-top: 11px; padding-top: 10px; border-top: 1px solid var(--renderer-border, #dce4d8); }
  .preset-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
  .theme-picker .preset-card { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 5px 3px 6px; border: 1.5px solid transparent; border-radius: 8px; background: transparent; color: var(--renderer-text, inherit); font: inherit; cursor: pointer; }
  .theme-picker .preset-card:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: var(--renderer-border, #dce4d8); color: var(--renderer-text, inherit); }
  .theme-picker .preset-card.recommended:not(.active) { border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 35%, transparent); }
  .theme-picker .preset-card.active { border-color: var(--renderer-accent, #2f6b4e); background: var(--renderer-selected, #e6f0e6); }
  .mini-paper { position: relative; display: flex; flex-direction: column; gap: 4px; width: 42px; height: 30px; padding: 5px; box-sizing: border-box; border-radius: 5px; border: 1px solid; }
  .mini-head { width: 65%; height: 3px; border-radius: 1.5px; opacity: .88; }
  .mini-quote { display: flex; align-items: center; gap: 3px; }
  .mini-bar { width: 2.5px; height: 7px; border-radius: 1px; flex: none; }
  .mini-line { flex: 1; height: 2.5px; border-radius: 1px; opacity: .65; }
  .mini-accent { position: absolute; right: 4px; bottom: 4px; width: 5px; height: 5px; border-radius: 999px; }
  .preset-name { font-size: 11px; line-height: 1.1; }

  .expand-row { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--renderer-border, #dce4d8); }
  .theme-picker .studio-cta { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 6px 8px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 7px; background: var(--renderer-surface-subtle, #f5f7f3); color: var(--renderer-text, inherit); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; }
  .theme-picker .studio-cta:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: var(--renderer-accent, #2f6b4e); color: var(--renderer-accent, #2f6b4e); }

  /* Stage 2 Non-Modal Floating Right Studio Drawer */
  .studio-drawer {
    box-sizing: border-box;
    position: fixed;
    top: 12px;
    right: 12px;
    bottom: 12px;
    z-index: var(--renderer-z-drawer, 65);
    width: min(358px, calc(100vw - 24px));
    display: flex;
    flex-direction: column;
    border: 1px solid var(--renderer-border, #dce4d8);
    border-radius: 14px;
    background: var(--renderer-surface-elevated, #fff);
    color: var(--renderer-text, #2c3e35);
    box-shadow: var(--renderer-shadow, 0 18px 48px rgba(24,44,32,.2));
    font-family: var(--renderer-font-body, inherit);
    font-size: 12px;
    color-scheme: var(--renderer-color-scheme, light);
    overflow: hidden;
  }
  .studio-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 14px 10px; border-bottom: 1px solid var(--renderer-border, #dce4d8); background: var(--renderer-surface-subtle, #f5f7f3); }
  .studio-title { display: flex; flex-direction: column; gap: 2px; }
  .studio-title strong { font-size: 13px; color: var(--renderer-heading, inherit); }
  .studio-title span { font-size: 10.5px; color: var(--renderer-text-muted, #5f7063); }
  .studio-head-actions { display: flex; align-items: center; gap: 4px; }
  .studio-drawer .close-btn { width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--renderer-text-muted, #5f7063); font-size: 17px; line-height: 1; cursor: pointer; }
  .studio-drawer .close-btn:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); color: var(--renderer-text, inherit); border-color: transparent; }

  .studio-tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; padding: 8px 12px; border-bottom: 1px solid var(--renderer-border, #dce4d8); }
  .studio-drawer .studio-tabs button { padding: 5px 6px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--renderer-text-muted, #5f7063); font: inherit; font-size: 11.5px; font-weight: 500; cursor: pointer; }
  .studio-drawer .studio-tabs button:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); color: var(--renderer-text, inherit); border-color: transparent; }
  .studio-drawer .studio-tabs button.active { background: var(--renderer-selected, #e6f0e6); border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 35%, var(--renderer-border, #dce4d8)); color: var(--renderer-accent, #2f6b4e); }

  .studio-body { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 14px 16px; display: flex; flex-direction: column; gap: 10px; }
  .specimen-wrap { display: flex; flex-direction: column; gap: 6px; }
  .specimen-bar { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--renderer-text-muted, #5f7063); }
  .studio-drawer .mini-toggle { border: 0; padding: 1px 5px; background: transparent; color: var(--renderer-accent, #2f6b4e); font: inherit; font-size: 11px; cursor: pointer; border-radius: 4px; }
  .studio-drawer .mini-toggle:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: transparent; color: var(--renderer-accent, #2f6b4e); }

  .el-group-label { font-size: 11px; font-weight: 600; color: var(--renderer-text-muted, #5f7063); margin-top: 2px; }
  .el-list { display: flex; flex-direction: column; gap: 8px; }
  .el-row { display: flex; flex-direction: column; gap: 5px; padding: 8px 9px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 72%, transparent); background: var(--renderer-surface-subtle, #f5f7f3); }
  .el-row-head { display: flex; align-items: center; gap: 6px; }
  .el-name { font-size: 12px; font-weight: 600; color: var(--renderer-heading, inherit); }
  .el-trigger { font-family: var(--renderer-font-mono, monospace); font-size: 10px; padding: 1px 5px; border-radius: 4px; background: var(--renderer-surface, #fff); color: var(--renderer-text-muted, #5f7063); border: 1px solid color-mix(in srgb, var(--renderer-border, #dce4d8) 80%, transparent); }
  .studio-drawer .el-reset { margin-left: auto; border: 0; padding: 1px 5px; border-radius: 4px; background: transparent; color: var(--renderer-accent, #2f6b4e); font: inherit; font-size: 12px; cursor: pointer; }
  .studio-drawer .el-reset:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: transparent; color: var(--renderer-accent, #2f6b4e); }

  .chip-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
  .chip-grid.inline-chips { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .studio-drawer .var-chip { padding: 4px 6px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 6px; background: var(--renderer-surface, #fff); color: var(--renderer-text, inherit); font: inherit; font-size: 11px; text-align: center; cursor: pointer; white-space: nowrap; }
  .studio-drawer .var-chip:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 48%, var(--renderer-border, #dce4d8)); color: var(--renderer-text, inherit); }
  .studio-drawer .var-chip.active { background: var(--renderer-selected, #e6f0e6); border-color: var(--renderer-accent, #2f6b4e); color: var(--renderer-accent, #2f6b4e); font-weight: 500; }

  .seg-stack { display: flex; flex-direction: column; gap: 8px; }
  .seg-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .seg-name { font-size: 11.5px; color: var(--renderer-text-muted, #5f7063); flex: none; }
  .seg-group { display: inline-flex; padding: 2px; border-radius: 7px; background: var(--renderer-surface-subtle, #f5f7f3); border: 1px solid var(--renderer-border, #dce4d8); gap: 2px; }
  .studio-drawer .seg-group button { border: 0; border-radius: 5px; padding: 3px 8px; background: transparent; color: var(--renderer-text-muted, #5f7063); font: inherit; font-size: 11px; cursor: pointer; }
  .studio-drawer .seg-group button:hover:not(:disabled) { color: var(--renderer-text, inherit); background: var(--renderer-hover, #edf3eb); border-color: transparent; }
  .studio-drawer .seg-group button.active { background: var(--renderer-surface-elevated, #fff); color: var(--renderer-accent, #2f6b4e); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.08); }

  .color-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .color-chip { display: flex; align-items: center; gap: 6px; padding: 5px 7px; border-radius: 7px; border: 1px solid var(--renderer-border, #dce4d8); background: var(--renderer-surface-subtle, #f5f7f3); font-size: 11px; color: var(--renderer-text, inherit); cursor: pointer; }
  .color-chip input[type='color'] { width: 22px; height: 20px; padding: 1px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 4px; background: var(--renderer-surface, #fff); cursor: pointer; flex: none; }
  .contrast-warn { margin: 0; padding: 6px 8px; border-radius: 6px; font-size: 11px; color: var(--renderer-danger, #b3352b); background: color-mix(in srgb, var(--renderer-danger, #b3352b) 10%, var(--renderer-surface, #fff)); }
  .contrast-ok { margin: 0; padding: 5px 8px; border-radius: 6px; font-size: 11px; color: var(--renderer-accent, #2f6b4e); background: var(--renderer-selected, #e6f0e6); }

  .json-actions { display: flex; gap: 6px; }
  .studio-drawer .ghost-btn { flex: 1; padding: 6px 8px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 7px; background: var(--renderer-surface-subtle, #f5f7f3); color: var(--renderer-text, inherit); font: inherit; font-size: 11.5px; cursor: pointer; }
  .studio-drawer .ghost-btn:hover:not(:disabled) { background: var(--renderer-hover, #edf3eb); border-color: var(--renderer-border, #dce4d8); color: var(--renderer-text, inherit); }
  .import-box { display: flex; flex-direction: column; gap: 6px; }
  .import-box textarea { width: 100%; box-sizing: border-box; padding: 7px 8px; border: 1px solid var(--renderer-border, #dce4d8); border-radius: 7px; background: var(--renderer-surface, #fff); color: var(--renderer-text, inherit); font-family: var(--renderer-font-mono, monospace); font-size: 11px; resize: vertical; }
  .studio-drawer .apply-btn { align-self: flex-end; padding: 5px 11px; border: 1px solid color-mix(in srgb, var(--renderer-accent, #2f6b4e) 48%, var(--renderer-border, #dce4d8)); border-radius: 6px; background: var(--renderer-selected, #e6f0e6); color: var(--renderer-accent, #2f6b4e); font: inherit; font-size: 11.5px; font-weight: 500; cursor: pointer; }
  .studio-drawer .apply-btn:hover:not(:disabled) { border-color: var(--renderer-accent, #2f6b4e); background: var(--renderer-selected, #e6f0e6); color: var(--renderer-accent, #2f6b4e); }
  .feedback { margin: 2px 0 0; font-size: 11px; color: var(--renderer-accent, #2f6b4e); }
  .feedback.error { color: var(--renderer-danger, #b3352b); }

  @media (max-width: 700px) {
    .studio-drawer { top: auto; left: 8px; right: 8px; bottom: 8px; width: auto; max-height: 70vh; }
  }
</style>
