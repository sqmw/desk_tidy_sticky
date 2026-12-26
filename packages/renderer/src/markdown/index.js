// Host-independent Markdown parsing, rendering, and source-editing helpers.
/**
 * @typedef {import("./blocks/block-parser.js").MarkdownBlock} MarkdownBlock
 * @typedef {import("./blocks/block-parser.js").MarkdownBlockType} MarkdownBlockType
 * @typedef {import("./inline-style.js").InlineColorRange} InlineColorRange
 * @typedef {import("./editor-enter.js").EditorListMarker} EditorListMarker
 * @typedef {import("./command-expander.js").NoteTextCommandHandler} NoteTextCommandHandler
 * @typedef {import("./command-expander.js").NoteLineCommandHandler} NoteLineCommandHandler
 */
export * from "./note-markdown.js";
export { renderMarkdown } from "./note-renderer.js";
export { createCommandExpander } from "./command-expander.js";
export { renderMarkdownBlocks } from "./blocks/block-renderer.js";
export {
  buildImageTag,
  escapeHtml,
  isSafeUrl,
  renderInline,
  tryRenderTable,
  tryRenderTaskList,
} from "./renderer.js";
export { isTaskLine, splitMarkdownLines } from "./task-list.js";
export { applyLineIndentToText } from "./editor-indent.js";
export {
  applyHardLineBreak,
  applyListEnterContinuation,
  parseEditorListMarker,
} from "./editor-enter.js";
export {
  NOTE_COMMAND_CATALOG,
  filterNoteCommands,
  getNoteCommandPreview,
} from "./command-catalog.js";
export {
  collectMarkdownListItems,
  isBulletListLine,
  isListBlockLine,
  isOrderedListLine,
  parseMarkdownListMarker,
} from "./blocks/list-block.js";
