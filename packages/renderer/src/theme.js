export const THEME_FORMAT = 'desk-tidy-renderer-theme';
export const THEME_VERSION = 1;
export const MAX_THEME_BYTES = 16 * 1024;
export const DEFAULT_RENDERER_THEME_ID = 'sage';
export const DEFAULT_RENDER_STYLE_ID = 'clean';

const SANS_STACK = "Inter, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";
const SERIF_STACK = "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', Georgia, serif";
const MONO_STACK = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

export const THEME_FONT_PRESETS = Object.freeze({
  sans: Object.freeze({ id: 'sans', label: '无衬线', fontBody: SANS_STACK, fontHeading: SANS_STACK }),
  editorial: Object.freeze({ id: 'editorial', label: '标题衬线', fontBody: SANS_STACK, fontHeading: SERIF_STACK }),
  serif: Object.freeze({ id: 'serif', label: '全衬线', fontBody: SERIF_STACK, fontHeading: SERIF_STACK }),
});

export const THEME_QUOTE_STYLES = Object.freeze({
  classic: Object.freeze({ id: 'classic', label: '经典竖线', quoteBarWidth: '3px', quoteBarRadius: '2px', tinted: false }),
  hairline: Object.freeze({ id: 'hairline', label: '细线书卷', quoteBarWidth: '2px', quoteBarRadius: '0px', tinted: false }),
  soft: Object.freeze({ id: 'soft', label: '柔和衬底', quoteBarWidth: '4px', quoteBarRadius: '99px', tinted: true }),
});

/** @template T @param {T} obj @returns {T} */
function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj)) deepFreeze(value);
  }
  return obj;
}

/**
 * Single source of truth for orthogonal Block & Inline rendering element variants.
 * Every value is a strictly allowlisted CSS data-attribute enum — never arbitrary CSS or HTML.
 */
export const THEME_ELEMENT_SPECS = deepFreeze({
  heading: {
    attr: 'data-render-heading',
    label: '标题',
    trigger: '# ',
    group: 'block',
    default: 'clean',
    values: ['clean', 'underline', 'accent-bar', 'editorial'],
    labels: {
      clean: '纯净无饰',
      underline: '底线分区',
      'accent-bar': '左侧色条',
      editorial: '书卷章题',
    },
  },
  quote: {
    attr: 'data-render-quote',
    label: '引用',
    trigger: '> ',
    group: 'block',
    default: 'bar',
    values: ['bar', 'hairline', 'card', 'editorial'],
    labels: {
      bar: '经典竖线',
      hairline: '极细书线',
      card: '柔和衬底卡',
      editorial: '书卷大引号',
    },
  },
  bullet: {
    attr: 'data-render-bullet',
    label: '无序列表',
    trigger: '- ',
    group: 'block',
    default: 'disc',
    values: ['disc', 'dash', 'accent-dot', 'square'],
    labels: {
      disc: '经典圆点',
      dash: '书卷短横',
      'accent-dot': '强调圆点',
      square: '利落方点',
    },
  },
  numbered: {
    attr: 'data-render-numbered',
    label: '有序列表',
    trigger: '1. ',
    group: 'block',
    default: 'plain',
    values: ['plain', 'serif', 'badge', 'mono'],
    labels: {
      plain: '标准数字',
      serif: '书卷衬线',
      badge: '圆点徽章',
      mono: '等宽索引',
    },
  },
  todo: {
    attr: 'data-render-todo',
    label: '待办清单',
    trigger: '- [ ] ',
    group: 'block',
    default: 'rounded',
    values: ['rounded', 'circle', 'sharp', 'soft-fade'],
    labels: {
      rounded: '圆角方框',
      circle: '柔和圆环',
      sharp: '利落方框',
      'soft-fade': '柔和勾记',
    },
  },
  callout: {
    attr: 'data-render-callout',
    label: '提示框',
    trigger: '/提示框',
    group: 'block',
    default: 'soft',
    values: ['soft', 'accent-strip', 'hairline', 'elevated'],
    labels: {
      soft: '柔和卡片',
      'accent-strip': '左彩条卡',
      hairline: '书签细框',
      elevated: '微浮标卡',
    },
  },
  code: {
    attr: 'data-render-code',
    label: '代码块',
    trigger: '```',
    group: 'block',
    default: 'subtle',
    values: ['subtle', 'framed', 'terminal', 'accent-edge'],
    labels: {
      subtle: '极简底色',
      framed: '顶栏文档框',
      terminal: '终端顶栏',
      'accent-edge': '左饰条块',
    },
  },
  divider: {
    attr: 'data-render-divider',
    label: '分割线',
    trigger: '---',
    group: 'block',
    default: 'hairline',
    values: ['hairline', 'short', 'dots', 'dashed'],
    labels: {
      hairline: '通栏细线',
      short: '居中短线',
      dots: '三点星标',
      dashed: '工程虚线',
    },
  },
  table: {
    attr: 'data-render-table',
    label: '表格',
    trigger: '/表格',
    group: 'block',
    default: 'grid',
    values: ['grid', 'booktabs', 'striped', 'minimal'],
    labels: {
      grid: '经典网格',
      booktabs: '学术三线',
      striped: '斑马纹',
      minimal: '极简无框',
    },
  },
  inlineCode: {
    attr: 'data-render-inline-code',
    label: '行内代码',
    trigger: '`code`',
    group: 'inline',
    default: 'soft',
    values: ['soft', 'pill', 'plain'],
    labels: {
      soft: '柔和底色',
      pill: '细框胶囊',
      plain: '纯等宽无框',
    },
  },
  link: {
    attr: 'data-render-link',
    label: '链接',
    trigger: '[a](url)',
    group: 'inline',
    default: 'underline',
    values: ['underline', 'subtle', 'dotted'],
    labels: {
      underline: '经典下划线',
      subtle: '悬停显线',
      dotted: '书卷虚线',
    },
  },
  emphasis: {
    attr: 'data-render-emphasis',
    label: '粗体强调',
    trigger: '**粗体**',
    group: 'inline',
    default: 'classic',
    values: ['classic', 'accent', 'marker'],
    labels: {
      classic: '标准加粗',
      accent: '主题色强调',
      marker: '荧光底纹',
    },
  },
  density: {
    attr: 'data-render-density',
    label: '版面密度',
    trigger: '节奏',
    group: 'layout',
    default: 'comfortable',
    values: ['comfortable', 'compact', 'airy'],
    labels: {
      comfortable: '标准',
      compact: '紧凑',
      airy: '舒展',
    },
  },
});

export const THEME_ELEMENT_KEYS = Object.freeze(Object.keys(THEME_ELEMENT_SPECS));

/**
 * @typedef {Record<string, string>} ThemeElements
 * @typedef {{
 *   id: string;
 *   name: string;
 *   description: string;
 *   recommendedPalette: Readonly<{ light: string; dark: string }>;
 *   typography: Readonly<{ fontBody: string; fontHeading: string; lineHeight: string; radius: string }>;
 *   elements: Readonly<ThemeElements>;
 * }} RenderStylePreset
 */

/** @type {readonly RenderStylePreset[]} */
export const RENDER_STYLE_PRESETS = deepFreeze([
  {
    id: 'clean',
    name: '清简',
    description: '现代克制工作台，层级清晰、零多余装饰',
    recommendedPalette: { light: 'sage', dark: 'pine' },
    typography: {
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      lineHeight: '1.65',
      radius: '8px',
    },
    elements: {
      heading: 'clean',
      quote: 'bar',
      bullet: 'disc',
      numbered: 'plain',
      todo: 'rounded',
      callout: 'soft',
      code: 'subtle',
      divider: 'hairline',
      table: 'grid',
      inlineCode: 'soft',
      link: 'underline',
      emphasis: 'classic',
      density: 'comfortable',
    },
  },
  {
    id: 'editorial',
    name: '书卷',
    description: '衬线章题、大引号与三线表，适合长文阅读与随笔',
    recommendedPalette: { light: 'paper', dark: 'pine' },
    typography: {
      fontBody: SANS_STACK,
      fontHeading: SERIF_STACK,
      lineHeight: '1.8',
      radius: '4px',
    },
    elements: {
      heading: 'editorial',
      quote: 'editorial',
      bullet: 'dash',
      numbered: 'serif',
      todo: 'soft-fade',
      callout: 'hairline',
      code: 'accent-edge',
      divider: 'dots',
      table: 'booktabs',
      inlineCode: 'plain',
      link: 'dotted',
      emphasis: 'classic',
      density: 'airy',
    },
  },
  {
    id: 'magazine',
    name: '专栏',
    description: '精致刊物感：左色条标题、柔和引用卡与圆点徽章',
    recommendedPalette: { light: 'sage', dark: 'pine' },
    typography: {
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      lineHeight: '1.7',
      radius: '10px',
    },
    elements: {
      heading: 'accent-bar',
      quote: 'card',
      bullet: 'accent-dot',
      numbered: 'badge',
      todo: 'circle',
      callout: 'elevated',
      code: 'terminal',
      divider: 'short',
      table: 'minimal',
      inlineCode: 'soft',
      link: 'subtle',
      emphasis: 'marker',
      density: 'comfortable',
    },
  },
  {
    id: 'docs',
    name: '研报',
    description: '底线分区、顶栏代码块与斑马纹表格，高效扫读',
    recommendedPalette: { light: 'ink', dark: 'midnight' },
    typography: {
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      lineHeight: '1.6',
      radius: '6px',
    },
    elements: {
      heading: 'underline',
      quote: 'hairline',
      bullet: 'square',
      numbered: 'mono',
      todo: 'sharp',
      callout: 'accent-strip',
      code: 'framed',
      divider: 'dashed',
      table: 'striped',
      inlineCode: 'pill',
      link: 'underline',
      emphasis: 'accent',
      density: 'compact',
    },
  },
]);

const STYLE_MAP = new Map(RENDER_STYLE_PRESETS.map(style => [style.id, style]));
export const DEFAULT_RENDER_STYLE = /** @type {RenderStylePreset} */ (STYLE_MAP.get(DEFAULT_RENDER_STYLE_ID));

/**
 * Canonical mapping between token keys and CSS custom properties.
 * @type {Readonly<Record<string, string>>}
 */
export const THEME_CSS_VAR_MAP = Object.freeze({
  colorScheme: '--renderer-color-scheme',
  surface: '--renderer-surface',
  surfaceElevated: '--renderer-surface-elevated',
  surfaceSubtle: '--renderer-surface-subtle',
  tableHeader: '--renderer-table-header',
  border: '--renderer-border',
  hover: '--renderer-hover',
  text: '--renderer-text',
  heading: '--renderer-heading',
  textMuted: '--renderer-text-muted',
  link: '--renderer-link',
  accent: '--renderer-accent',
  selected: '--renderer-selected',
  danger: '--renderer-danger',
  scrollFade: '--renderer-scroll-fade',
  quoteBar: '--renderer-quote-bar',
  quoteText: '--renderer-quote-text',
  quoteBg: '--renderer-quote-bg',
  quoteTint: '--renderer-quote-tint',
  quoteBarWidth: '--renderer-quote-bar-width',
  quoteBarRadius: '--renderer-quote-bar-radius',
  calloutBg: '--renderer-callout-bg',
  codeBg: '--renderer-code-bg',
  codeInlineBg: '--renderer-code-inline-bg',
  codeText: '--renderer-code-text',
  floatingBg: '--renderer-floating-bg',
  floatingText: '--renderer-floating-text',
  floatingBorder: '--renderer-floating-border',
  backdrop: '--renderer-backdrop',
  shadow: '--renderer-shadow',
  fontBody: '--renderer-font-body',
  fontHeading: '--renderer-font-heading',
  fontMono: '--renderer-font-mono',
  lineHeight: '--renderer-line-height',
  radius: '--renderer-radius',
});

export const THEME_TOKEN_KEYS = Object.freeze(Object.keys(THEME_CSS_VAR_MAP));

/**
 * Legacy `--table-*` compatibility bindings when a theme is explicitly active,
 * preventing stale ancestor `--table-*` light overrides from bleeding into dark themes.
 * @type {Readonly<Record<string, string>>}
 */
const TABLE_COMPAT_MAP = Object.freeze({
  '--table-text': 'var(--renderer-text)',
  '--table-surface': 'var(--renderer-surface)',
  '--table-header': 'var(--renderer-table-header)',
  '--table-toolbar': 'var(--renderer-surface-subtle)',
  '--table-border': 'var(--renderer-border)',
  '--table-accent': 'var(--renderer-accent)',
  '--table-selected': 'var(--renderer-selected)',
  '--table-hover': 'var(--renderer-hover)',
  '--table-muted': 'var(--renderer-text-muted)',
  '--table-danger': 'var(--renderer-danger)',
});

/**
 * @typedef {'light' | 'dark'} ThemeAppearance
 * @typedef {Record<string, string>} ThemeTokens
 * @typedef {{
 *   id: string;
 *   name: string;
 *   description: string;
 *   base: string;
 *   appearance: ThemeAppearance;
 *   style: string;
 *   tokens: Readonly<ThemeTokens>;
 *   elements: Readonly<ThemeElements>;
 * }} RendererTheme
 * @typedef {{
 *   id?: string;
 *   name?: string;
 *   description?: string;
 *   base?: string;
 *   appearance?: ThemeAppearance;
 *   style?: string;
 *   tokens?: Partial<ThemeTokens>;
 *   elements?: Partial<ThemeElements>;
 * }} RendererThemeInput
 */

/** @type {readonly RendererTheme[]} */
export const RENDERER_THEMES = deepFreeze([
  {
    id: 'sage',
    name: '静林',
    description: '暖白纸面与灰绿点缀，清爽克制',
    base: 'sage',
    appearance: 'light',
    style: DEFAULT_RENDER_STYLE_ID,
    elements: DEFAULT_RENDER_STYLE.elements,
    tokens: {
      colorScheme: 'light',
      surface: '#ffffff',
      surfaceElevated: '#ffffff',
      surfaceSubtle: '#f5f7f3',
      tableHeader: '#f2f6ef',
      border: '#dce4d8',
      hover: '#edf3eb',
      text: '#2c3e35',
      heading: '#1d3228',
      textMuted: '#5f7063',
      link: '#286448',
      accent: '#2f6b4e',
      selected: '#e6f0e6',
      danger: '#b3352b',
      scrollFade: 'rgba(35, 52, 40, 0.08)',
      quoteBar: '#678b6f',
      quoteText: '#4a5e50',
      quoteBg: 'transparent',
      quoteTint: '#f1f6f1',
      quoteBarWidth: '3px',
      quoteBarRadius: '2px',
      calloutBg: '#fbf5e6',
      codeBg: '#f3f4ef',
      codeInlineBg: '#eef1ea',
      codeText: '#2c3e35',
      floatingBg: '#23312a',
      floatingText: '#f6faf7',
      floatingBorder: 'transparent',
      backdrop: 'rgba(21, 38, 55, 0.34)',
      shadow: '0 10px 30px rgba(24, 44, 32, 0.14), 0 2px 6px rgba(24, 44, 32, 0.06)',
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      fontMono: MONO_STACK,
      lineHeight: '1.65',
      radius: '8px',
    },
  },
  {
    id: 'paper',
    name: '素笺',
    description: '温润米纸配暖棕点缀，柔和耐读',
    base: 'paper',
    appearance: 'light',
    style: DEFAULT_RENDER_STYLE_ID,
    elements: DEFAULT_RENDER_STYLE.elements,
    tokens: {
      colorScheme: 'light',
      surface: '#faf6ee',
      surfaceElevated: '#fffcf6',
      surfaceSubtle: '#f2ece0',
      tableHeader: '#f2eadb',
      border: '#e2d8c6',
      hover: '#efe8da',
      text: '#332b23',
      heading: '#211a14',
      textMuted: '#695d4f',
      link: '#8c471e',
      accent: '#9a5428',
      selected: '#f2e5d0',
      danger: '#ad3426',
      scrollFade: 'rgba(72, 52, 24, 0.09)',
      quoteBar: '#a57b4f',
      quoteText: '#574a3c',
      quoteBg: 'transparent',
      quoteTint: '#f4ede0',
      quoteBarWidth: '3px',
      quoteBarRadius: '2px',
      calloutBg: '#f3e8d2',
      codeBg: '#f0e9dc',
      codeInlineBg: '#ede4d3',
      codeText: '#332b23',
      floatingBg: '#2e261f',
      floatingText: '#faf6ee',
      floatingBorder: 'transparent',
      backdrop: 'rgba(46, 36, 22, 0.36)',
      shadow: '0 10px 30px rgba(68, 48, 22, 0.13), 0 2px 6px rgba(68, 48, 22, 0.06)',
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      fontMono: MONO_STACK,
      lineHeight: '1.65',
      radius: '8px',
    },
  },
  {
    id: 'ink',
    name: '墨白',
    description: '高对比中性冷灰与钴蓝点缀，极简秩序',
    base: 'ink',
    appearance: 'light',
    style: DEFAULT_RENDER_STYLE_ID,
    elements: DEFAULT_RENDER_STYLE.elements,
    tokens: {
      colorScheme: 'light',
      surface: '#ffffff',
      surfaceElevated: '#ffffff',
      surfaceSubtle: '#f5f5f6',
      tableHeader: '#f6f7f9',
      border: '#e2e4e8',
      hover: '#f1f2f5',
      text: '#22252a',
      heading: '#111317',
      textMuted: '#606670',
      link: '#2450b5',
      accent: '#2b59c3',
      selected: '#e8eefb',
      danger: '#c02d28',
      scrollFade: 'rgba(15, 20, 30, 0.08)',
      quoteBar: '#4b525e',
      quoteText: '#4c525c',
      quoteBg: 'transparent',
      quoteTint: '#f5f6f8',
      quoteBarWidth: '3px',
      quoteBarRadius: '2px',
      calloutBg: '#f4f6fa',
      codeBg: '#f4f5f7',
      codeInlineBg: '#eff1f5',
      codeText: '#22252a',
      floatingBg: '#181a1f',
      floatingText: '#f8f9fb',
      floatingBorder: 'transparent',
      backdrop: 'rgba(15, 20, 30, 0.34)',
      shadow: '0 10px 28px rgba(15, 20, 30, 0.12), 0 2px 6px rgba(15, 20, 30, 0.05)',
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      fontMono: MONO_STACK,
      lineHeight: '1.65',
      radius: '8px',
    },
  },
  {
    id: 'pine',
    name: '深林',
    description: '低眩光深炭松绿，夜晚柔和专注',
    base: 'pine',
    appearance: 'dark',
    style: DEFAULT_RENDER_STYLE_ID,
    elements: DEFAULT_RENDER_STYLE.elements,
    tokens: {
      colorScheme: 'dark',
      surface: '#151c18',
      surfaceElevated: '#1e2722',
      surfaceSubtle: '#1c2520',
      tableHeader: '#1b2520',
      border: '#2c3a32',
      hover: '#25322b',
      text: '#d6e0d9',
      heading: '#eef5f0',
      textMuted: '#8ea294',
      link: '#79cfa3',
      accent: '#6ec498',
      selected: '#22362b',
      danger: '#f08078',
      scrollFade: 'rgba(0, 0, 0, 0.34)',
      quoteBar: '#639677',
      quoteText: '#a9bcb0',
      quoteBg: 'transparent',
      quoteTint: '#1b2620',
      quoteBarWidth: '3px',
      quoteBarRadius: '2px',
      calloutBg: '#242219',
      codeBg: '#1b231e',
      codeInlineBg: '#222d26',
      codeText: '#d6e0d9',
      floatingBg: '#293730',
      floatingText: '#eef5f0',
      floatingBorder: '#3b4e43',
      backdrop: 'rgba(0, 0, 0, 0.58)',
      shadow: '0 14px 38px rgba(0, 0, 0, 0.52), 0 2px 8px rgba(0, 0, 0, 0.32)',
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      fontMono: MONO_STACK,
      lineHeight: '1.65',
      radius: '8px',
    },
  },
  {
    id: 'midnight',
    name: '夜墨',
    description: '纯净深石墨灰，适合代码与结构化笔记',
    base: 'midnight',
    appearance: 'dark',
    style: DEFAULT_RENDER_STYLE_ID,
    elements: DEFAULT_RENDER_STYLE.elements,
    tokens: {
      colorScheme: 'dark',
      surface: '#17191d',
      surfaceElevated: '#202329',
      surfaceSubtle: '#1e2127',
      tableHeader: '#1e222a',
      border: '#2e333d',
      hover: '#272b33',
      text: '#d8dde6',
      heading: '#f2f4f8',
      textMuted: '#9098a8',
      link: '#89b0ff',
      accent: '#7aa2f7',
      selected: '#222d44',
      danger: '#f27d7d',
      scrollFade: 'rgba(0, 0, 0, 0.36)',
      quoteBar: '#6b7b93',
      quoteText: '#a8b2c2',
      quoteBg: 'transparent',
      quoteTint: '#1c2028',
      quoteBarWidth: '3px',
      quoteBarRadius: '2px',
      calloutBg: '#1f2430',
      codeBg: '#1d2026',
      codeInlineBg: '#252932',
      codeText: '#d8dde6',
      floatingBg: '#2b303b',
      floatingText: '#f2f4f8',
      floatingBorder: '#3e4656',
      backdrop: 'rgba(0, 0, 0, 0.6)',
      shadow: '0 14px 38px rgba(0, 0, 0, 0.56), 0 2px 8px rgba(0, 0, 0, 0.34)',
      fontBody: SANS_STACK,
      fontHeading: SANS_STACK,
      fontMono: MONO_STACK,
      lineHeight: '1.65',
      radius: '8px',
    },
  },
]);

const PRESET_MAP = new Map(RENDERER_THEMES.map(theme => [theme.id, theme]));
export const DEFAULT_RENDERER_THEME = /** @type {RendererTheme} */ (PRESET_MAP.get(DEFAULT_RENDERER_THEME_ID));

const COLOR_KEYS = new Set([
  'surface', 'surfaceElevated', 'surfaceSubtle', 'tableHeader', 'border', 'hover',
  'text', 'heading', 'textMuted', 'link', 'accent', 'selected', 'danger', 'scrollFade',
  'quoteBar', 'quoteText', 'quoteBg', 'quoteTint', 'calloutBg', 'codeBg', 'codeInlineBg', 'codeText',
  'floatingBg', 'floatingText', 'floatingBorder', 'backdrop',
]);
const TRANSPARENT_ALLOWED_KEYS = new Set(['quoteBg', 'floatingBorder', 'scrollFade', 'backdrop']);
const FONT_KEYS = new Set(['fontBody', 'fontHeading', 'fontMono']);

const FORBIDDEN_CSS_RE = /[\u0000-\u001f\u007f;{}<>\\]|\/\*|\*\/|@import|\b(?:url|image-set|cross-fade|expression|javascript|vbscript|behavior|-moz-binding|var|calc)\b/i;
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_COLOR_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/;
const HSL_COLOR_RE = /^hsla?\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/;
const SHADOW_LAYER_RE = /^(?:inset\s+)?(?:-?\d{1,2}(?:\.\d+)?(?:px)?\s+){2,4}(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|rgba?\([^)]+\)|hsla?\([^)]+\))$/;

/** @param {unknown} value */
function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** @param {string} raw @param {boolean} allowTransparent */
function isValidColor(raw, allowTransparent) {
  if (raw === 'transparent') return allowTransparent;
  if (HEX_COLOR_RE.test(raw)) return true;
  const rgb = raw.match(RGB_COLOR_RE);
  if (rgb) return Number(rgb[1]) <= 255 && Number(rgb[2]) <= 255 && Number(rgb[3]) <= 255 && (rgb[4] === undefined || Number(rgb[4]) <= 1);
  const hsl = raw.match(HSL_COLOR_RE);
  if (hsl) return Number(hsl[1]) <= 360 && Number(hsl[2]) <= 100 && Number(hsl[3]) <= 100 && (hsl[4] === undefined || Number(hsl[4]) <= 1);
  return false;
}

/** @param {string} raw */
function normalizeFontStack(raw) {
  const normalized = raw.replace(/"/g, "'").trim();
  const families = normalized.split(',').map(part => part.trim()).filter(Boolean);
  if (!families.length || families.length > 10) return null;
  for (const family of families) {
    if (/^'[A-Za-z0-9][A-Za-z0-9 _-]{0,63}'$/.test(family)) continue;
    if (/^[A-Za-z0-9-][A-Za-z0-9 _-]{0,63}$/.test(family)) continue;
    return null;
  }
  return families.join(', ');
}

/** @param {string} raw */
function isValidShadow(raw) {
  if (raw === 'none') return true;
  if (raw.length > 220) return false;
  const layers = [];
  let depth = 0, start = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) { layers.push(raw.slice(start, i).trim()); start = i + 1; }
  }
  layers.push(raw.slice(start).trim());
  if (!layers.length || layers.length > 3) return false;
  return layers.every(layer => SHADOW_LAYER_RE.test(layer));
}

/** @param {string} key @param {unknown} value @returns {string | null} */
function sanitizeTokenValue(key, value) {
  if (!Object.prototype.hasOwnProperty.call(THEME_CSS_VAR_MAP, key)) return null;
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > 256 || FORBIDDEN_CSS_RE.test(raw)) return null;
  if (key === 'colorScheme') return raw === 'light' || raw === 'dark' ? raw : null;
  if (COLOR_KEYS.has(key)) return isValidColor(raw, TRANSPARENT_ALLOWED_KEYS.has(key)) ? raw : null;
  if (FONT_KEYS.has(key)) return normalizeFontStack(raw);
  if (key === 'shadow') return isValidShadow(raw) ? raw : null;
  if (key === 'lineHeight') {
    if (!/^\d(?:\.\d{1,3})?$/.test(raw)) return null;
    const n = Number(raw);
    return n >= 1.2 && n <= 2.2 ? raw : null;
  }
  if (key === 'radius') {
    const m = raw.match(/^(\d{1,2})px$/);
    if (!m) return null;
    const n = Number(m[1]);
    return n >= 0 && n <= 20 ? `${n}px` : null;
  }
  if (key === 'quoteBarWidth') {
    const m = raw.match(/^(\d{1,2})px$/);
    if (!m) return null;
    const n = Number(m[1]);
    return n >= 1 && n <= 8 ? `${n}px` : null;
  }
  if (key === 'quoteBarRadius') {
    const m = raw.match(/^(\d{1,3})px$/);
    if (!m) return null;
    const n = Number(m[1]);
    return n >= 0 && n <= 999 ? `${n}px` : null;
  }
  return null;
}

/** @param {string} key @param {unknown} value */
export function isSafeThemeTokenValue(key, value) {
  return sanitizeTokenValue(key, value) !== null;
}

/** @param {string} key @param {unknown} value @returns {boolean} */
export function isValidThemeElementValue(key, value) {
  if (!Object.prototype.hasOwnProperty.call(THEME_ELEMENT_SPECS, key)) return false;
  if (typeof value !== 'string') return false;
  const spec = /** @type {{ values: readonly string[] }} */ (/** @type {Record<string, unknown>} */ (THEME_ELEMENT_SPECS)[key]);
  return spec.values.includes(value);
}

/** @returns {readonly RendererTheme[]} */
export function listRendererThemes() {
  return RENDERER_THEMES;
}

/** @param {unknown} id @returns {RendererTheme | null} */
export function getRendererTheme(id) {
  if (typeof id !== 'string') return null;
  return PRESET_MAP.get(id.trim()) ?? null;
}

/** @returns {readonly RenderStylePreset[]} */
export function listRenderStyles() {
  return RENDER_STYLE_PRESETS;
}

/** @param {unknown} id @returns {RenderStylePreset | null} */
export function getRenderStyle(id) {
  if (typeof id !== 'string') return null;
  return STYLE_MAP.get(id.trim()) ?? null;
}

/**
 * Parse a color token into `{ r, g, b, a }` for WCAG 2.1 luminance calculations.
 * @param {string} color
 */
function parseColorRgba(color) {
  const s = String(color || '').trim();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (HEX_COLOR_RE.test(s)) {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1,
      };
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgb = s.match(RGB_COLOR_RE);
  if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), a: rgb[4] === undefined ? 1 : Number(rgb[4]) };
  return null;
}

/** @param {{ r: number, g: number, b: number }} c */
function relativeLuminance(c) {
  const ch = [c.r, c.g, c.b].map(v => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/**
 * Compute WCAG 2.1 contrast ratio between `foreground` and `background`.
 * Composites alpha foreground over opaque background; returns `null` if unparseable.
 * @param {string} foreground @param {string} background @returns {number | null}
 */
export function contrastRatio(foreground, background) {
  const fg = parseColorRgba(foreground);
  const bg = parseColorRgba(background);
  if (!fg || !bg) return null;
  const effBg = bg.a < 1 ? { r: Math.round(bg.r * bg.a + 255 * (1 - bg.a)), g: Math.round(bg.g * bg.a + 255 * (1 - bg.a)), b: Math.round(bg.b * bg.a + 255 * (1 - bg.a)) } : bg;
  const effFg = fg.a < 1 ? {
    r: Math.round(fg.r * fg.a + effBg.r * (1 - fg.a)),
    g: Math.round(fg.g * fg.a + effBg.g * (1 - fg.a)),
    b: Math.round(fg.b * fg.a + effBg.b * (1 - fg.a)),
  } : fg;
  const l1 = relativeLuminance(effFg);
  const l2 = relativeLuminance(effBg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/**
 * Blend two hex/rgb colors in sRGB (`weight` in 0..1 of `a` over `b`).
 * Used to derive harmonious selection/quote tint when users customize `accent`/`surface`.
 * @param {string} a @param {string} b @param {number} weight
 */
export function mixHexColors(a, b, weight) {
  const ca = parseColorRgba(a);
  const cb = parseColorRgba(b);
  if (!ca || !cb) return null;
  const w = Math.max(0, Math.min(1, weight));
  const toHex = (/** @type {number} */ v) => Math.round(v).toString(16).padStart(2, '0');
  const r = ca.r * w + cb.r * (1 - w);
  const g = ca.g * w + cb.g * (1 - w);
  const bl = ca.b * w + cb.b * (1 - w);
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

/** @param {string} surfaceColor @returns {ThemeAppearance | null} */
function inferAppearanceFromSurface(surfaceColor) {
  const c = parseColorRgba(surfaceColor);
  if (!c || c.a < 0.5) return null;
  return relativeLuminance(c) < 0.25 ? 'dark' : 'light';
}

/**
 * Baseline tokens combining a palette preset and a render style's typography.
 * @param {RendererTheme} base @param {RenderStylePreset} stylePreset @returns {ThemeTokens}
 */
function baselineTokensFor(base, stylePreset) {
  return {
    ...base.tokens,
    ...stylePreset.typography,
  };
}

/**
 * Strict creation of a complete, frozen `RendererTheme` from a base palette + optional
 * rendering style preset + partial token/element overrides.
 * Throws descriptive errors on unknown base/style, unknown keys, or unsafe values.
 * @param {RendererThemeInput} input @returns {RendererTheme}
 */
export function createRendererTheme(input) {
  if (!isPlainObject(input)) throw new Error('主题配置必须是对象。');
  const baseId = input.base === undefined ? DEFAULT_RENDERER_THEME_ID : input.base;
  const base = getRendererTheme(baseId);
  if (!base) throw new Error(`未知的基础主题：${String(baseId)}。`);

  const styleId = input.style === undefined ? DEFAULT_RENDER_STYLE_ID : input.style;
  const stylePreset = getRenderStyle(styleId);
  if (!stylePreset) throw new Error(`未知的排版风格：${String(styleId)}。`);

  if (input.name !== undefined && (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 64 || FORBIDDEN_CSS_RE.test(input.name))) {
    throw new Error('主题名称无效（需为 1–64 个安全字符）。');
  }
  if (input.appearance !== undefined && input.appearance !== 'light' && input.appearance !== 'dark') {
    throw new Error('主题明暗模式必须为 light 或 dark。');
  }
  if (input.tokens !== undefined && !isPlainObject(input.tokens)) {
    throw new Error('主题 tokens 必须是普通对象。');
  }
  if (input.elements !== undefined && !isPlainObject(input.elements)) {
    throw new Error('主题 elements 必须是普通对象。');
  }

  /** @type {ThemeTokens} */
  const merged = baselineTokensFor(base, stylePreset);
  const rawTokens = input.tokens || {};
  for (const key of Object.keys(rawTokens)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('不允许的主题字段名。');
    if (!Object.prototype.hasOwnProperty.call(THEME_CSS_VAR_MAP, key)) throw new Error(`未知的主题样式项：${key}。`);
    const safe = sanitizeTokenValue(key, rawTokens[key]);
    if (safe === null) throw new Error(`主题样式项 ${key} 的值无效或不安全。`);
    merged[key] = safe;
  }

  /** @type {ThemeElements} */
  const mergedElements = { ...stylePreset.elements };
  const rawElements = input.elements || {};
  for (const key of Object.keys(rawElements)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('不允许的元素样式字段名。');
    if (!Object.prototype.hasOwnProperty.call(THEME_ELEMENT_SPECS, key)) throw new Error(`未知的元素样式项：${key}。`);
    const val = rawElements[key];
    if (!isValidThemeElementValue(key, val)) throw new Error(`元素样式项 ${key} 的取值无效：${String(val)}。`);
    mergedElements[key] = /** @type {string} */ (val);
  }

  // Keep appearance & colorScheme coherent when caller overrides surface or appearance.
  const inferredAppearance = rawTokens.surface && !input.appearance && !rawTokens.colorScheme
    ? inferAppearanceFromSurface(merged.surface)
    : null;
  const appearance = /** @type {ThemeAppearance} */ (
    input.appearance || rawTokens.colorScheme || inferredAppearance || base.appearance
  );
  merged.colorScheme = appearance;

  // Harmonize derived tokens when user only overrides `accent` without explicit `selected`/`link`.
  if (rawTokens.accent && !rawTokens.selected) {
    const derived = mixHexColors(merged.accent, merged.surface, appearance === 'dark' ? 0.22 : 0.13);
    if (derived) merged.selected = derived;
  }
  if (rawTokens.accent && !rawTokens.link) {
    merged.link = merged.accent;
  }
  if (rawTokens.surface && !rawTokens.surfaceElevated) {
    const derived = appearance === 'dark'
      ? mixHexColors('#ffffff', merged.surface, 0.05)
      : mixHexColors('#ffffff', merged.surface, 0.5);
    if (derived) merged.surfaceElevated = derived;
  }
  if ((rawTokens.surface || rawTokens.quoteBar) && !rawTokens.quoteTint) {
    const derived = mixHexColors(merged.quoteBar, merged.surface, appearance === 'dark' ? 0.14 : 0.1);
    if (derived) merged.quoteTint = derived;
  }

  const hasTokenOverrides = Object.keys(rawTokens).length > 0;
  const hasElementOverrides = Object.keys(rawElements).some(k => mergedElements[k] !== stylePreset.elements[k]);
  const hasStyleChange = stylePreset.id !== DEFAULT_RENDER_STYLE_ID;
  const isCustom = hasTokenOverrides || hasElementOverrides;
  const id = typeof input.id === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(input.id.trim())
    ? input.id.trim()
    : (isCustom ? `${base.id}-${stylePreset.id}-custom` : hasStyleChange ? `${base.id}-${stylePreset.id}` : base.id);
  const name = input.name?.trim()
    || (isCustom ? `${stylePreset.name} · ${base.name}（自定义）` : hasStyleChange ? `${stylePreset.name} · ${base.name}` : base.name);
  const description = typeof input.description === 'string' && input.description.length <= 160 ? input.description.trim() : base.description;

  return deepFreeze({ id, name, description, base: base.id, appearance, style: stylePreset.id, tokens: merged, elements: mergedElements });
}

/** @param {RendererThemeInput} input @returns {RendererTheme} */
export function validateRendererTheme(input) {
  return createRendererTheme(input);
}

/**
 * Fault-tolerant runtime theme resolver for Svelte components.
 * Never throws; falls back safely on unknown preset IDs or invalid individual tokens/elements.
 * @param {string | RendererTheme | RendererThemeInput | null | undefined} input
 * @returns {RendererTheme}
 */
export function resolveRendererTheme(input) {
  if (!input) return DEFAULT_RENDERER_THEME;
  if (typeof input === 'string') return getRendererTheme(input) ?? DEFAULT_RENDERER_THEME;
  if (typeof input !== 'object' || Array.isArray(input)) return DEFAULT_RENDERER_THEME;
  const base = getRendererTheme(input.base ?? input.id) ?? DEFAULT_RENDERER_THEME;
  const stylePreset = getRenderStyle(input.style) ?? DEFAULT_RENDER_STYLE;
  const baseline = baselineTokensFor(base, stylePreset);

  /** @type {Record<string, string>} */
  const safeTokens = {};
  const inputTokens = input.tokens;
  if (inputTokens && isPlainObject(inputTokens)) {
    for (const key of Object.keys(inputTokens)) {
      const safe = sanitizeTokenValue(key, inputTokens[key]);
      if (safe !== null && safe !== baseline[key]) safeTokens[key] = safe;
    }
  }

  /** @type {Record<string, string>} */
  const safeElements = {};
  const inputElements = input.elements;
  if (inputElements && isPlainObject(inputElements)) {
    for (const key of Object.keys(inputElements)) {
      const val = inputElements[key];
      if (isValidThemeElementValue(key, val) && val !== stylePreset.elements[key]) {
        safeElements[key] = /** @type {string} */ (val);
      }
    }
  }

  const appearance = input.appearance === 'light' || input.appearance === 'dark' ? input.appearance : undefined;
  const name = typeof input.name === 'string' && input.name.trim() && input.name.length <= 64 && !FORBIDDEN_CSS_RE.test(input.name)
    ? input.name.trim() : undefined;

  if (
    stylePreset.id === DEFAULT_RENDER_STYLE_ID &&
    !Object.keys(safeTokens).length &&
    !Object.keys(safeElements).length &&
    (!appearance || appearance === base.appearance) &&
    (!name || name === base.name)
  ) {
    return base;
  }

  return createRendererTheme({
    id: typeof input.id === 'string' ? input.id : undefined,
    base: base.id,
    style: stylePreset.id,
    name,
    appearance,
    tokens: safeTokens,
    elements: safeElements,
  });
}

/**
 * Extract only the tokens that differ from a theme's base palette + render style typography.
 * @param {RendererTheme} theme @returns {Record<string, string>}
 */
export function extractThemeOverrides(theme) {
  const base = getRendererTheme(theme?.base) ?? DEFAULT_RENDERER_THEME;
  const stylePreset = getRenderStyle(theme?.style) ?? DEFAULT_RENDER_STYLE;
  const baseline = baselineTokensFor(base, stylePreset);
  /** @type {Record<string, string>} */
  const diff = {};
  for (const key of THEME_TOKEN_KEYS) {
    const value = theme?.tokens?.[key];
    if (typeof value === 'string' && value !== baseline[key]) diff[key] = value;
  }
  return diff;
}

/**
 * Extract only the element variants that differ from the theme's render style preset.
 * @param {RendererTheme} theme @returns {Record<string, string>}
 */
export function extractThemeElementOverrides(theme) {
  const stylePreset = getRenderStyle(theme?.style) ?? DEFAULT_RENDER_STYLE;
  /** @type {Record<string, string>} */
  const diff = {};
  for (const key of THEME_ELEMENT_KEYS) {
    const value = theme?.elements?.[key];
    if (typeof value === 'string' && isValidThemeElementValue(key, value) && value !== stylePreset.elements[key]) {
      diff[key] = value;
    }
  }
  return diff;
}

/**
 * Convert a theme input into a `{ '--renderer-...': value }` dictionary.
 * @param {string | RendererTheme | RendererThemeInput | null | undefined} input
 * @param {{ includeTableCompat?: boolean }} [options]
 * @returns {Record<string, string>}
 */
export function themeToCssVars(input, options = {}) {
  const resolved = resolveRendererTheme(input);
  const includeTableCompat = options.includeTableCompat !== false;
  /** @type {Record<string, string>} */
  const vars = {};
  for (const key of THEME_TOKEN_KEYS) {
    vars[THEME_CSS_VAR_MAP[key]] = resolved.tokens[key];
  }
  if (includeTableCompat) {
    for (const [legacyKey, mappedValue] of Object.entries(TABLE_COMPAT_MAP)) {
      vars[legacyKey] = mappedValue;
    }
  }
  return vars;
}

/**
 * Serialize a theme into a deterministic, attribute-safe inline CSS style string.
 * @param {string | RendererTheme | RendererThemeInput | null | undefined} input
 * @param {{ includeTableCompat?: boolean }} [options]
 * @returns {string}
 */
export function themeToStyleString(input, options = {}) {
  const vars = themeToCssVars(input, options);
  return Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');
}

/**
 * Convert a theme input into deterministic, safe `data-*` attributes for scoped
 * component rendering variants (`data-renderer-theme`, `data-renderer-appearance`,
 * `data-render-style`, and every `data-render-*` element attribute).
 * @param {string | RendererTheme | RendererThemeInput | null | undefined} input
 * @returns {Record<string, string>}
 */
export function themeToDataAttrs(input) {
  const resolved = resolveRendererTheme(input);
  /** @type {Record<string, string>} */
  const attrs = {
    'data-renderer-theme': resolved.id,
    'data-renderer-appearance': resolved.appearance,
    'data-render-style': resolved.style,
  };
  for (const key of THEME_ELEMENT_KEYS) {
    const spec = /** @type {{ attr: string }} */ (/** @type {Record<string, unknown>} */ (THEME_ELEMENT_SPECS)[key]);
    attrs[spec.attr] = resolved.elements[key];
  }
  return attrs;
}

/**
 * Serialize a theme preference (base palette + render style + partial overrides) to versioned JSON.
 * Backwards-compatible additive v1 format: omits `style`/`elements` when at default clean values.
 * @param {string | RendererTheme | RendererThemeInput} input @returns {string}
 */
export function serializeRendererThemeJson(input) {
  const resolved = typeof input === 'string'
    ? (() => { const preset = getRendererTheme(input); if (!preset) throw new Error(`未知的基础主题：${input}。`); return preset; })()
    : createRendererTheme(input);
  const overrides = extractThemeOverrides(resolved);
  const elementOverrides = extractThemeElementOverrides(resolved);
  const defaultName = resolved.style !== DEFAULT_RENDER_STYLE_ID
    ? `${getRenderStyle(resolved.style)?.name ?? ''} · ${getRendererTheme(resolved.base)?.name ?? ''}`
    : (getRendererTheme(resolved.base)?.name ?? '');
  const payload = {
    format: THEME_FORMAT,
    version: THEME_VERSION,
    base: resolved.base,
    ...(resolved.style !== DEFAULT_RENDER_STYLE_ID ? { style: resolved.style } : {}),
    ...(resolved.name !== defaultName ? { name: resolved.name } : {}),
    appearance: resolved.appearance,
    tokens: overrides,
    ...(Object.keys(elementOverrides).length ? { elements: elementOverrides } : {}),
  };
  const json = JSON.stringify(payload, null, 2);
  if (new TextEncoder().encode(json).length > MAX_THEME_BYTES) throw new Error('主题配置超过 16 KiB 上限。');
  return json;
}

/**
 * Strictly parse and validate a versioned renderer theme JSON string.
 * Accepts legacy v1 payloads without `style`/`elements` cleanly.
 * @param {string} json
 */
export function parseRendererThemeJson(json) {
  if (typeof json !== 'string' || !json.trim()) throw new Error('主题 JSON 为空。');
  if (new TextEncoder().encode(json).length > MAX_THEME_BYTES) throw new Error('主题 JSON 超过 16 KiB 上限。');
  let parsed;
  try { parsed = JSON.parse(json); } catch { throw new Error('主题 JSON 格式无效。'); }
  if (!isPlainObject(parsed)) throw new Error('主题 JSON 根结构必须是对象。');
  if (parsed.format !== THEME_FORMAT) throw new Error('不是受支持的渲染器主题格式。');
  if (parsed.version !== THEME_VERSION) throw new Error(`不支持的主题版本：${String(parsed.version)}。`);
  if (typeof parsed.base !== 'string' || !getRendererTheme(parsed.base)) throw new Error(`未知的基础主题：${String(parsed.base)}。`);
  if (!isPlainObject(parsed.tokens)) throw new Error('主题 JSON 缺少有效的 tokens 对象。');
  if (parsed.style !== undefined && (typeof parsed.style !== 'string' || !getRenderStyle(parsed.style))) {
    throw new Error(`未知的排版风格：${String(parsed.style)}。`);
  }
  if (parsed.elements !== undefined && !isPlainObject(parsed.elements)) {
    throw new Error('主题 JSON 的 elements 必须是普通对象。');
  }
  const resolved = createRendererTheme({
    base: parsed.base,
    style: parsed.style,
    name: parsed.name,
    appearance: parsed.appearance,
    tokens: parsed.tokens,
    elements: parsed.elements,
  });
  return deepFreeze({
    format: THEME_FORMAT,
    version: THEME_VERSION,
    base: resolved.base,
    style: resolved.style,
    name: resolved.name,
    appearance: resolved.appearance,
    tokens: extractThemeOverrides(resolved),
    elements: extractThemeElementOverrides(resolved),
    resolved,
  });
}
