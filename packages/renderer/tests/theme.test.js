import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_FORMAT, THEME_VERSION, DEFAULT_RENDERER_THEME, DEFAULT_RENDERER_THEME_ID,
  DEFAULT_RENDER_STYLE, DEFAULT_RENDER_STYLE_ID,
  RENDERER_THEMES, RENDER_STYLE_PRESETS, THEME_TOKEN_KEYS, THEME_ELEMENT_KEYS, THEME_ELEMENT_SPECS,
  getRendererTheme, listRendererThemes, getRenderStyle, listRenderStyles,
  createRendererTheme, resolveRendererTheme, extractThemeOverrides, extractThemeElementOverrides,
  themeToCssVars, themeToStyleString, themeToDataAttrs,
  serializeRendererThemeJson, parseRendererThemeJson, isSafeThemeTokenValue, isValidThemeElementValue, contrastRatio,
} from '../src/theme.js';
import { INLINE_TEXT_COLORS, INLINE_HIGHLIGHT_COLORS } from '../src/inline-palette.js';

test('built-in presets are complete, deeply frozen, and cover light and dark modes', () => {
  assert.equal(RENDERER_THEMES.length, 5);
  assert.equal(listRendererThemes(), RENDERER_THEMES);
  assert.equal(DEFAULT_RENDERER_THEME.id, DEFAULT_RENDERER_THEME_ID);
  assert.ok(Object.isFrozen(RENDERER_THEMES));

  const appearances = new Set();
  for (const preset of RENDERER_THEMES) {
    assert.ok(Object.isFrozen(preset));
    assert.ok(Object.isFrozen(preset.tokens));
    appearances.add(preset.appearance);
    assert.equal(preset.tokens.colorScheme, preset.appearance);
    for (const key of THEME_TOKEN_KEYS) {
      assert.equal(typeof preset.tokens[key], 'string', `${preset.id}.${key} missing`);
      assert.equal(isSafeThemeTokenValue(key, preset.tokens[key]), true, `${preset.id}.${key} failed safety`);
    }
  }
  assert.deepEqual([...appearances].sort(), ['dark', 'light']);
});

test('all built-in presets meet WCAG 2.1 AA contrast across text, UI, and dark elevation', () => {
  for (const preset of RENDERER_THEMES) {
    const t = preset.tokens;
    const check = (fg, bg, min, label) => {
      const ratio = contrastRatio(fg, bg);
      assert.ok(ratio !== null && ratio >= min, `${preset.id} ${label} contrast ${ratio?.toFixed(2)} < ${min}`);
    };
    check(t.text, t.surface, 7.0, 'text/surface');
    check(t.heading, t.surface, 7.0, 'heading/surface');
    check(t.textMuted, t.surface, 4.5, 'muted/surface');
    check(t.textMuted, t.surfaceElevated, 4.5, 'muted/surfaceElevated');
    check(t.text, t.surfaceSubtle, 4.5, 'text/surfaceSubtle');
    check(t.text, t.tableHeader, 4.5, 'text/tableHeader');
    check(t.text, t.selected, 4.5, 'text/selected');
    check(t.text, t.hover, 4.5, 'text/hover');
    check(t.text, t.calloutBg, 4.5, 'text/calloutBg');
    check(t.codeText, t.codeBg, 4.5, 'codeText/codeBg');
    check(t.codeText, t.codeInlineBg, 4.5, 'codeText/codeInlineBg');
    check(t.quoteText, t.quoteBg === 'transparent' ? t.surface : t.quoteBg, 4.5, 'quoteText/quoteBg');
    check(t.quoteBar, t.quoteBg === 'transparent' ? t.surface : t.quoteBg, 3.0, 'quoteBar/quoteBg');
    check(t.quoteText, t.quoteTint, 4.5, 'quoteText/quoteTint');
    check(t.quoteBar, t.quoteTint, 3.0, 'quoteBar/quoteTint');
    check(t.accent, t.surface, 4.5, 'accent/surface');
    check(t.accent, t.selected, 4.5, 'accent/selected');
    check(t.link, t.surface, 4.5, 'link/surface');
    check(t.danger, t.surface, 4.5, 'danger/surface');
    check(t.danger, t.surfaceElevated, 4.5, 'danger/surfaceElevated');
    check(t.floatingText, t.floatingBg, 7.0, 'floatingText/floatingBg');
  }
});

test('partial overrides merge cleanly onto any base preset and derive harmonious accent states', () => {
  const custom = createRendererTheme({
    base: 'pine',
    name: '琥珀深林',
    tokens: { accent: '#e09f3e', quoteBar: '#c98838', radius: '12px' },
  });
  assert.equal(custom.base, 'pine');
  assert.equal(custom.appearance, 'dark');
  assert.equal(custom.tokens.accent, '#e09f3e');
  assert.equal(custom.tokens.link, '#e09f3e');
  assert.notEqual(custom.tokens.selected, getRendererTheme('pine').tokens.selected);
  assert.equal(custom.tokens.surface, getRendererTheme('pine').tokens.surface);
  assert.equal(custom.tokens.radius, '12px');
  assert.ok(Object.isFrozen(custom));
});

test('resolveRendererTheme is fault-tolerant while createRendererTheme rejects invalid input strictly', () => {
  assert.equal(getRendererTheme('nonexistent'), null);
  assert.equal(resolveRendererTheme('nonexistent'), DEFAULT_RENDERER_THEME);
  assert.equal(resolveRendererTheme(null), DEFAULT_RENDERER_THEME);

  const partial = resolveRendererTheme({
    base: 'unknown',
    tokens: { accent: '#2b59c3', border: 'red; background: url(https://evil.example)' },
  });
  assert.equal(partial.base, DEFAULT_RENDERER_THEME_ID);
  assert.equal(partial.tokens.accent, '#2b59c3');
  assert.equal(partial.tokens.border, DEFAULT_RENDERER_THEME.tokens.border);

  assert.throws(() => createRendererTheme({ base: 'unknown' }), /未知的基础主题/);
  assert.throws(() => createRendererTheme({ base: 'sage', tokens: { unknownKey: '#fff' } }), /未知的主题样式项/);
});

test('strict CSS sanitization blocks injection payloads, escapes, and out-of-range values', () => {
  const malicious = [
    ['accent', '#fff; background: red'],
    ['accent', '#fff} body { display: none'],
    ['accent', 'url(https://evil.test/x.png)'],
    ['accent', '\\75rl(https://evil.test)'],
    ['accent', 'expression(alert(1))'],
    ['accent', 'var(--other)'],
    ['accent', 'transparent'],
    ['fontBody', 'Arial</style><script>alert(1)</script>'],
    ['fontBody', '@import url(x)'],
    ['radius', '99999px'],
    ['lineHeight', '9.5'],
    ['shadow', '0 0 10px url(x)'],
  ];
  for (const [key, value] of malicious) {
    assert.equal(isSafeThemeTokenValue(key, value), false, `expected reject for ${key}=${value}`);
    assert.throws(() => createRendererTheme({ base: 'sage', tokens: { [key]: value } }));
  }
  const style = themeToStyleString('paper');
  assert.equal(style.includes('"'), false);
  assert.equal(style.includes('<'), false);
  assert.equal(style.includes('\\'), false);
});

test('themeToCssVars emits table compatibility bridge by default and allows opting out', () => {
  const withCompat = themeToCssVars('midnight');
  assert.equal(withCompat['--renderer-surface'], '#17191d');
  assert.equal(withCompat['--table-surface'], 'var(--renderer-surface)');
  assert.equal(withCompat['--table-accent'], 'var(--renderer-accent)');

  const withoutCompat = themeToCssVars('midnight', { includeTableCompat: false });
  assert.equal(withoutCompat['--renderer-surface'], '#17191d');
  assert.equal(withoutCompat['--table-surface'], undefined);
});

test('theme JSON round-trips partial overrides and rejects malformed or prototype-polluting JSON', () => {
  const json = serializeRendererThemeJson({
    base: 'paper',
    name: '书房笔记',
    tokens: { quoteBar: '#7a5230', quoteBarWidth: '4px', radius: '10px' },
  });
  const parsed = parseRendererThemeJson(json);
  assert.equal(parsed.format, THEME_FORMAT);
  assert.equal(THEME_FORMAT, 'folio-theme');
  assert.equal(parsed.version, THEME_VERSION);
  // Read-only backward compatibility for historical theme JSON persisted before the Folio rename
  const legacyTheme = parseRendererThemeJson(JSON.stringify({
    format: 'desk-tidy-renderer-theme',
    version: 1,
    base: 'paper',
    tokens: { quoteBar: '#7a5230' },
  }));
  assert.equal(legacyTheme.format, THEME_FORMAT);
  assert.equal(legacyTheme.resolved.tokens.quoteBar, '#7a5230');
  assert.equal(parsed.base, 'paper');
  assert.equal(parsed.name, '书房笔记');
  assert.equal(parsed.resolved.tokens.quoteBar, '#7a5230');
  assert.equal(parsed.resolved.tokens.quoteBarWidth, '4px');
  assert.equal(parsed.resolved.tokens.radius, '10px');

  assert.throws(() => parseRendererThemeJson('{broken'), /JSON/);
  assert.throws(() => parseRendererThemeJson(JSON.stringify({ format: 'other', version: 1, base: 'sage', tokens: {} })), /格式/);
  assert.throws(() => parseRendererThemeJson(JSON.stringify({ format: THEME_FORMAT, version: 99, base: 'sage', tokens: {} })), /版本/);
  assert.throws(() => parseRendererThemeJson(`{"format":"${THEME_FORMAT}","version":1,"base":"sage","tokens":{"__proto__":{"polluted":true}}}`), /不允许/);
});

test('orthogonal render style presets are deeply frozen and compose across all 5x4 palette-style combinations', () => {
  assert.equal(RENDER_STYLE_PRESETS.length, 4);
  assert.equal(listRenderStyles(), RENDER_STYLE_PRESETS);
  assert.equal(DEFAULT_RENDER_STYLE.id, DEFAULT_RENDER_STYLE_ID);
  assert.ok(Object.isFrozen(RENDER_STYLE_PRESETS));
  assert.ok(Object.isFrozen(THEME_ELEMENT_SPECS));

  for (const style of RENDER_STYLE_PRESETS) {
    assert.ok(Object.isFrozen(style));
    assert.ok(Object.isFrozen(style.elements));
    assert.ok(getRendererTheme(style.recommendedPalette.light));
    assert.ok(getRendererTheme(style.recommendedPalette.dark));
    for (const key of THEME_ELEMENT_KEYS) {
      assert.equal(isValidThemeElementValue(key, style.elements[key]), true, `${style.id}.${key} invalid`);
    }
  }

  for (const palette of RENDERER_THEMES) {
    for (const style of RENDER_STYLE_PRESETS) {
      const combined = createRendererTheme({ base: palette.id, style: style.id });
      assert.equal(combined.base, palette.id);
      assert.equal(combined.style, style.id);
      assert.equal(combined.appearance, palette.appearance);
      assert.equal(combined.tokens.surface, palette.tokens.surface);
      assert.equal(combined.tokens.lineHeight, style.typography.lineHeight);
      assert.equal(combined.tokens.radius, style.typography.radius);
      assert.deepEqual(extractThemeOverrides(combined), {});
      assert.deepEqual(extractThemeElementOverrides(combined), {});

      const attrs = themeToDataAttrs(combined);
      assert.equal(attrs['data-render-style'], style.id);
      assert.equal(attrs['data-renderer-appearance'], palette.appearance);
      for (const [attr, val] of Object.entries(attrs)) {
        assert.match(attr, /^data-[a-z0-9-]+$/);
        assert.match(val, /^[a-z0-9_-]+$/);
      }
      assert.equal(themeToStyleString(combined).includes('<'), false);
    }
  }
});

test('per-element overrides, allowlist rejection, and additive v1 JSON compatibility', () => {
  // Legacy v1 JSON without style/elements resolves cleanly to clean defaults
  const legacy = parseRendererThemeJson(JSON.stringify({
    format: THEME_FORMAT,
    version: 1,
    base: 'pine',
    appearance: 'dark',
    tokens: { accent: '#58b88a' },
  }));
  assert.equal(legacy.style, 'clean');
  assert.deepEqual(legacy.elements, {});
  assert.equal(legacy.resolved.elements.quote, 'bar');

  // New additive v1 JSON with style + partial elements round-trips cleanly
  const json = serializeRendererThemeJson({
    base: 'midnight',
    style: 'editorial',
    elements: { quote: 'card', table: 'striped', divider: 'dots' },
    tokens: { quoteBar: '#89b0ff' },
  });
  const parsed = parseRendererThemeJson(json);
  assert.equal(parsed.base, 'midnight');
  assert.equal(parsed.style, 'editorial');
  assert.equal(parsed.resolved.elements.quote, 'card');
  assert.equal(parsed.resolved.elements.table, 'striped');
  assert.equal(parsed.resolved.elements.heading, 'editorial');
  // divider === 'dots' matches editorial default, so compact diff prunes it
  assert.deepEqual(parsed.elements, { quote: 'card', table: 'striped' });

  // Fault-tolerant resolve falls back per invalid element without throwing
  const safe = resolveRendererTheme({
    base: 'sage',
    style: 'unknown-style',
    elements: { quote: 'editorial', heading: 'evil"><script>', unknownEl: 'foo' },
  });
  assert.equal(safe.style, 'clean');
  assert.equal(safe.elements.quote, 'editorial');
  assert.equal(safe.elements.heading, 'clean');

  // Strict create & parse reject unknown styles, unknown element values, and prototype pollution
  assert.throws(() => createRendererTheme({ base: 'sage', style: 'nope' }), /未知的排版风格/);
  assert.throws(() => createRendererTheme({ base: 'sage', elements: { quote: 'evil' } }), /取值无效/);
  assert.throws(() => createRendererTheme({ base: 'sage', elements: { bogus: 'bar' } }), /未知的元素样式项/);
  assert.throws(
    () => parseRendererThemeJson(`{"format":"${THEME_FORMAT}","version":1,"base":"sage","style":"editorial","tokens":{},"elements":{"__proto__":{"polluted":true}}}`),
    /不允许/
  );
});

test('inline text colors and highlights meet WCAG 2.1 AA contrast across every built-in theme', () => {
  assert.ok(Object.isFrozen(INLINE_TEXT_COLORS));
  assert.ok(Object.isFrozen(INLINE_HIGHLIGHT_COLORS));
  for (const preset of RENDERER_THEMES) {
    const mode = preset.appearance;
    for (const swatch of INLINE_TEXT_COLORS) {
      const fg = swatch[mode];
      const ratio = contrastRatio(fg, preset.tokens.surface);
      assert.ok(
        ratio !== null && ratio >= 4.5,
        `${preset.id} inline text ${swatch.id} (${fg} on ${preset.tokens.surface}) contrast ${ratio?.toFixed(2)} < 4.5`
      );
    }
    for (const swatch of INLINE_HIGHLIGHT_COLORS) {
      const bg = swatch[mode];
      const ratio = contrastRatio(preset.tokens.text, bg);
      assert.ok(
        ratio !== null && ratio >= 4.5,
        `${preset.id} inline highlight ${swatch.id} (${preset.tokens.text} on ${bg}) contrast ${ratio?.toFixed(2)} < 4.5`
      );
    }
  }
});
