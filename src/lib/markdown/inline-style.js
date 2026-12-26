// Compatibility entry point; implementation lives in `@desk-tidy/renderer/markdown`.
export {
  adjustInlineColorRangesForTextChange,
  applyInlineColorRange,
  isSafeInlineColor,
  parseMarkdownInlineStylesForEditing,
  serializeMarkdownInlineStylesFromEditing,
  wrapMarkdownSelectionWithColor,
} from "@desk-tidy/renderer/markdown";
