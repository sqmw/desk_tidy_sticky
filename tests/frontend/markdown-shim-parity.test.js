// @ts-nocheck -- Desktop app compatibility parity check against public `@desk-tidy/renderer/markdown` entry.
import test from "node:test";
import assert from "node:assert/strict";
import * as packaged from "@desk-tidy/renderer/markdown";
import * as legacyNoteMarkdown from "../../src/lib/markdown/note-markdown.js";
import * as legacyRenderer from "../../src/lib/markdown/renderer.js";
import * as legacyTaskList from "../../src/lib/markdown/task-list.js";
import * as legacyBlockParser from "../../src/lib/markdown/blocks/block-parser.js";
import * as legacyBlockRenderer from "../../src/lib/markdown/blocks/block-renderer.js";
import * as legacyCommandCatalog from "../../src/lib/markdown/command-catalog.js";
import * as legacyCommandExpander from "../../src/lib/markdown/command-expander.js";
import * as legacyEditorEnter from "../../src/lib/markdown/editor-enter.js";
import * as legacyEditorIndent from "../../src/lib/markdown/editor-indent.js";

test("desktop src/lib/markdown shims forward cleanly to @desk-tidy/renderer/markdown with one command registry", () => {
  for (const [name, fn] of Object.entries(legacyNoteMarkdown)) {
    assert.equal(packaged[name], fn, `note-markdown mismatch: ${name}`);
  }
  assert.equal(legacyRenderer.renderInline, packaged.renderInline);
  assert.equal(legacyRenderer.isSafeUrl, packaged.isSafeUrl);
  assert.equal(legacyTaskList.toggleTaskLineAt, packaged.toggleTaskLineAt);
  assert.equal(legacyBlockParser.parseMarkdownBlocks, packaged.parseMarkdownBlocks);
  assert.equal(legacyBlockRenderer.renderMarkdownBlocks, packaged.renderMarkdownBlocks);
  assert.equal(legacyCommandCatalog.filterNoteCommands, packaged.filterNoteCommands);
  assert.equal(legacyCommandExpander.expandNoteCommands, packaged.expandNoteCommands);
  assert.equal(legacyEditorEnter.applyListEnterContinuation, packaged.applyListEnterContinuation);
  assert.equal(legacyEditorIndent.applyLineIndentToText, packaged.applyLineIndentToText);

  const unregister = legacyNoteMarkdown.registerNoteLineCommand((line) =>
    line === "@desktop-shim-parity-test" ? "shared command" : null
  );
  try {
    assert.equal(packaged.expandNoteCommands("@desktop-shim-parity-test"), "shared command");
  } finally {
    unregister?.();
  }
});
