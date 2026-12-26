import { parseMarkdownBlocks } from "./blocks/block-parser.js";
import { renderMarkdownBlocks } from "./blocks/block-renderer.js";
import { expandNoteCommands } from "./command-expander.js";

/**
 * Deterministic Markdown renderer without sticky-note macro expansion.
 * Safe web URL defaults (`allowLocalSchemes: false`).
 * @param {string} input
 * @param {{ interactiveTasks?: boolean; allowLocalSchemes?: boolean }} [options]
 */
export function renderMarkdown(input, options = {}) {
  const text = String(input ?? "");
  return renderMarkdownBlocks(parseMarkdownBlocks(text), {
    interactiveTasks: !!options.interactiveTasks,
    allowLocalSchemes: !!options.allowLocalSchemes,
  });
}

/**
 * Sticky-note Markdown renderer with built-in `@time`/`@table` command expansion
 * and desktop local scheme support (`allowLocalSchemes` defaults to `true`).
 * @param {string} input
 * @param {{ interactiveTasks?: boolean; allowLocalSchemes?: boolean }} [options]
 */
export function renderNoteMarkdown(input, options = {}) {
  const text = expandNoteCommands(input ?? "");
  return renderMarkdownBlocks(parseMarkdownBlocks(text), {
    interactiveTasks: !!options.interactiveTasks,
    allowLocalSchemes: options.allowLocalSchemes ?? true,
  });
}
