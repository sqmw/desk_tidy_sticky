/**
 * Shared toolbar modifiers, inline format descriptors, and 16x16 stroke SVG path
 * definitions so TextSelectionToolbar and TableToolbar stay visually synchronized
 * without duplicating glyphs, paths, or OS shortcut labels.
 */

/** @typedef {{ isMac: boolean, mod: string, shiftMod: string }} ToolbarModifiers */
/** @typedef {'bold' | 'italic' | 'underline' | 'strike' | 'code'} InlineFormatKind */
/** @typedef {{ kind: InlineFormatKind, glyph: string, label: string, className: string, shortcut: (mods: ToolbarModifiers) => string }} InlineFormatSpec */

/** @returns {ToolbarModifiers} */
export function getToolbarModifiers() {
  const isMac =
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  return {
    isMac,
    mod: isMac ? '⌘' : 'Ctrl+',
    shiftMod: isMac ? '⌘⇧' : 'Ctrl+Shift+',
  };
}

/** @type {readonly InlineFormatSpec[]} */
export const INLINE_FORMAT_SPECS = Object.freeze([
  Object.freeze({ kind: 'bold', glyph: 'B', label: '粗体', className: 'mark-bold', shortcut: /** @param {ToolbarModifiers} m */ m => `${m.mod}B` }),
  Object.freeze({ kind: 'italic', glyph: 'I', label: '斜体', className: 'mark-italic', shortcut: /** @param {ToolbarModifiers} m */ m => `${m.mod}I` }),
  Object.freeze({ kind: 'underline', glyph: 'U', label: '下划线', className: 'mark-underline', shortcut: /** @param {ToolbarModifiers} m */ m => `${m.mod}U` }),
  Object.freeze({ kind: 'strike', glyph: 'S', label: '删除线', className: 'mark-strike', shortcut: /** @param {ToolbarModifiers} m */ m => `${m.shiftMod}X` }),
  Object.freeze({ kind: 'code', glyph: '</>', label: '行内代码', className: 'mark-code', shortcut: /** @param {ToolbarModifiers} m */ m => `${m.mod}E` }),
]);

/** 16x16 outline icon path lists (fill="none", stroke="currentColor", round caps/joins). */
export const TOOLBAR_ICONS = Object.freeze({
  undo: Object.freeze([
    'M6.2 3.8L3 7l3.2 3.2',
    'M3.2 7h6.3a3.5 3.5 0 0 1 0 7H7.2',
  ]),
  redo: Object.freeze([
    'M9.8 3.8L13 7l-3.2 3.2',
    'M12.8 7H6.5a3.5 3.5 0 0 0 0 7h2.3',
  ]),
  link: Object.freeze([
    'M6.7 9.3a3.2 3.2 0 0 0 4.5 0l1.6-1.6a3.2 3.2 0 0 0-4.5-4.5L7.4 4.1',
    'M9.3 6.7a3.2 3.2 0 0 0-4.5 0L3.2 8.3a3.2 3.2 0 1 0 4.5 4.5l.9-.9',
  ]),
  clearFormat: Object.freeze([
    'M3.5 3.5h9',
    'M8 3.5l-1.6 9',
    'M2.5 13.5l11-11',
  ]),
  merge: Object.freeze([
    'M2 3.5h12v9H2z',
    'M4.3 8h2.6',
    'M5.8 6.7L7.1 8l-1.3 1.3',
    'M11.7 8H9.1',
    'M10.2 6.7L8.9 8l1.3 1.3',
  ]),
  split: Object.freeze([
    'M2 3.5h12v9H2z',
    'M8 3.5v9',
    'M5.9 6.6L4.5 8l1.4 1.4',
    'M10.1 6.6L11.5 8l-1.4 1.4',
  ]),
});
