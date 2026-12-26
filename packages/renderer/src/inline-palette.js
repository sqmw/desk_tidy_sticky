/**
 * Theme-aware semantic inline text color & background highlight definitions.
 * Persisted as safe allowlisted classes (`rt-c-<id>`, `rt-bg-<id>`) so light and
 * dark renderer themes automatically map each color to WCAG AA calibrated values.
 */

/** @template T @param {T} obj @returns {T} */
function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

/** @typedef {{ id: string, label: string, className: string, light: string, dark: string }} InlinePaletteSwatch */

/** @type {readonly InlinePaletteSwatch[]} */
export const INLINE_TEXT_COLORS = deepFreeze([
  { id: 'gray', label: '灰色', className: 'rt-c-gray', light: '#5c665f', dark: '#9aa8a0' },
  { id: 'red', label: '红色', className: 'rt-c-red', light: '#ba2f28', dark: '#f28b82' },
  { id: 'amber', label: '琥珀', className: 'rt-c-amber', light: '#945008', dark: '#f0b35a' },
  { id: 'green', label: '绿色', className: 'rt-c-green', light: '#216341', dark: '#6fd19f' },
  { id: 'blue', label: '蓝色', className: 'rt-c-blue', light: '#2250b0', dark: '#85b1ff' },
  { id: 'purple', label: '紫色', className: 'rt-c-purple', light: '#6d3ab0', dark: '#c59bff' },
]);

/** @type {readonly InlinePaletteSwatch[]} */
export const INLINE_HIGHLIGHT_COLORS = deepFreeze([
  { id: 'yellow', label: '黄色高亮', className: 'rt-bg-yellow', light: '#f9eab0', dark: '#3c3318' },
  { id: 'green', label: '绿色高亮', className: 'rt-bg-green', light: '#daf1e1', dark: '#1b392a' },
  { id: 'blue', label: '蓝色高亮', className: 'rt-bg-blue', light: '#dbeafb', dark: '#1d304b' },
  { id: 'pink', label: '粉色高亮', className: 'rt-bg-pink', light: '#fbe0e3', dark: '#43242a' },
  { id: 'purple', label: '紫色高亮', className: 'rt-bg-purple', light: '#ece0fd', dark: '#342549' },
  { id: 'gray', label: '灰色高亮', className: 'rt-bg-gray', light: '#e8ece8', dark: '#2c333a' },
]);

export const DEFAULT_QUICK_HIGHLIGHT_ID = 'yellow';

export const INLINE_TEXT_COLOR_IDS = Object.freeze(INLINE_TEXT_COLORS.map(c => c.id));
export const INLINE_HIGHLIGHT_IDS = Object.freeze(INLINE_HIGHLIGHT_COLORS.map(c => c.id));

const TEXT_COLOR_SET = new Set(INLINE_TEXT_COLOR_IDS);
const HIGHLIGHT_SET = new Set(INLINE_HIGHLIGHT_IDS);

/** @param {string} id */
export function isInlineTextColorId(id) {
  return TEXT_COLOR_SET.has(id);
}

/** @param {string} id */
export function isInlineHighlightId(id) {
  return HIGHLIGHT_SET.has(id);
}

/** @param {string} id @returns {string} */
export function inlineTextColorClass(id) {
  return TEXT_COLOR_SET.has(id) ? `rt-c-${id}` : '';
}

/** @param {string} id @returns {string} */
export function inlineHighlightClass(id) {
  return HIGHLIGHT_SET.has(id) ? `rt-bg-${id}` : '';
}

/** @param {Iterable<string>} classes @returns {string} */
export function findInlineTextColorId(classes) {
  let found = '';
  for (const cls of classes) {
    if (cls.startsWith('rt-c-')) {
      const id = cls.slice(5);
      if (TEXT_COLOR_SET.has(id)) found = id;
    }
  }
  return found;
}

/** @param {Iterable<string>} classes @returns {string} */
export function findInlineHighlightId(classes) {
  let found = '';
  for (const cls of classes) {
    if (cls.startsWith('rt-bg-')) {
      const id = cls.slice(6);
      if (HIGHLIGHT_SET.has(id)) found = id;
    }
  }
  return found;
}
