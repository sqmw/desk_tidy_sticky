import { getContext, setContext } from 'svelte';

const RENDERER_THEME_CONTEXT_KEY = Symbol('desk-tidy-renderer-theme');

/**
 * Provide a reactive getter for the active resolved `RendererTheme` to child
 * renderer components (`BlockEditor`, `TableEditor`, `RichTableCell`, `MarkdownEditor`)
 * without duplicating inline CSS variable strings onto every descendant.
 * @param {() => import('../theme.js').RendererTheme | null} getTheme
 */
export function setRendererThemeContext(getTheme) {
  setContext(RENDERER_THEME_CONTEXT_KEY, getTheme);
}

/**
 * Read the nearest ancestor `DocumentEditor` theme getter, if any.
 * @returns {(() => import('../theme.js').RendererTheme | null) | undefined}
 */
export function getRendererThemeContext() {
  return getContext(RENDERER_THEME_CONTEXT_KEY);
}
