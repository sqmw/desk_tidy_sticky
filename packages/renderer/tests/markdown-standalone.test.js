// @ts-nocheck -- Node test harness; no host aliases or browser globals.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as markdown from "../src/markdown/index.js";
import * as legacy from "../../../src/lib/markdown/note-markdown.js";

const sourceDirectory = path.resolve(fileURLToPath(new URL("../src/markdown/", import.meta.url)));

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(filename) : [filename];
  });
}

test("Markdown imports and renders after copying only its source outside the host", async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "desk-renderer-markdown-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(path.join(directory, "package.json"), '{"type":"module"}');
  cpSync(sourceDirectory, path.join(directory, "markdown"), { recursive: true });
  const standalone = await import(pathToFileURL(path.join(directory, "markdown/index.js")).href);
  assert.equal(standalone.renderNoteMarkdown("# 独立核心\n**内容**"), "<h1>独立核心</h1>\n<p><strong>内容</strong></p>");
  assert.equal(typeof globalThis.document, "undefined");
  assert.equal(typeof globalThis.window, "undefined");
});

test("all Markdown module dependencies remain relative and inside the source tree", () => {
  for (const filename of sourceFiles(sourceDirectory)) {
    const source = readFileSync(filename, "utf8");
    const imports = source.matchAll(/(?:from\s+|import\s*\()\s*["']([^"']+)["']/g);
    for (const [, specifier] of imports) {
      assert.match(specifier, /^\.{1,2}\//, `${filename}: ${specifier}`);
      const resolved = path.resolve(path.dirname(filename), specifier);
      assert.ok(resolved.startsWith(`${sourceDirectory}${path.sep}`), `${filename}: ${specifier} escapes Markdown`);
    }
  }
});

test("the package entry preserves every old note-markdown export and its identity", () => {
  for (const [name, implementation] of Object.entries(legacy)) {
    assert.equal(markdown[name], implementation, name);
  }
  for (const name of ["renderMarkdownBlocks", "renderInline", "escapeHtml", "isSafeUrl", "applyLineIndentToText", "applyListEnterContinuation"]) {
    assert.equal(typeof markdown[name], "function", name);
  }
});

test("every legacy module forwards to the same implementation without a second command registry", async () => {
  for (const filename of sourceFiles(sourceDirectory)) {
    const relative = path.relative(sourceDirectory, filename).split(path.sep).join("/");
    if (relative === "index.js") continue;
    const original = await import(new URL(`../../../src/lib/markdown/${relative}`, import.meta.url));
    const packaged = await import(pathToFileURL(filename).href);
    assert.deepEqual(Object.keys(original), Object.keys(packaged), relative);
    for (const name of Object.keys(original)) assert.equal(original[name], packaged[name], `${relative}: ${name}`);
  }
  legacy.registerNoteLineCommand((line) => line === "@renderer-package-test" ? "shared command" : null);
  assert.equal(markdown.expandNoteCommands("@renderer-package-test"), "shared command");
});
