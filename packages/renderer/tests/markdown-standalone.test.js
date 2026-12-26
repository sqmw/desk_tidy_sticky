// @ts-nocheck -- Node test harness; strictly self-contained with zero parent monorepo imports.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as markdown from "../src/markdown/index.js";

const srcRoot = path.resolve(fileURLToPath(new URL("../src/", import.meta.url)));
const markdownDirectory = path.join(srcRoot, "markdown");

function collectFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? collectFiles(filename) : [filename];
  });
}

test("Markdown imports and renders after copying only its source outside the host", async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), "desk-renderer-markdown-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(path.join(directory, "package.json"), '{"type":"module"}');
  cpSync(markdownDirectory, path.join(directory, "markdown"), { recursive: true });
  const standalone = await import(pathToFileURL(path.join(directory, "markdown/index.js")).href);
  assert.equal(standalone.renderMarkdown("# 独立核心\n**内容**"), "<h1>独立核心</h1>\n<p><strong>内容</strong></p>");
  assert.equal(standalone.renderNoteMarkdown("# 独立核心\n**内容**"), "<h1>独立核心</h1>\n<p><strong>内容</strong></p>");
  assert.equal(typeof globalThis.document, "undefined");
  assert.equal(typeof globalThis.window, "undefined");
});

test("all renderer source imports stay strictly inside packages/renderer/src (or svelte peer)", () => {
  for (const filename of collectFiles(srcRoot)) {
    if (!filename.endsWith(".js") && !filename.endsWith(".svelte")) continue;
    const source = readFileSync(filename, "utf8");
    const imports = source.matchAll(/(?:from\s+|import\s*\()\s*["']([^"']+)["']/g);
    for (const [, specifier] of imports) {
      if (specifier === "svelte" || specifier.startsWith("svelte/")) {
        assert.ok(filename.startsWith(`${path.join(srcRoot, "svelte")}${path.sep}`), `pure core must not import svelte: ${filename}`);
        continue;
      }
      assert.match(specifier, /^\.{1,2}\//, `unexpected external runtime import in ${filename}: ${specifier}`);
      const resolved = path.resolve(path.dirname(filename), specifier);
      assert.ok(resolved.startsWith(`${srcRoot}${path.sep}`), `${filename}: ${specifier} escapes renderer src/`);
    }
  }
});

test("all pure-core modules import cleanly in Node without DOM globals", async () => {
  assert.equal(typeof globalThis.document, "undefined");
  assert.equal(typeof globalThis.window, "undefined");
  for (const name of ["renderMarkdown", "renderNoteMarkdown", "renderMarkdownBlocks", "renderInline", "escapeHtml", "isSafeUrl", "createCommandExpander", "applyLineIndentToText", "applyListEnterContinuation"]) {
    assert.equal(typeof markdown[name], "function", name);
  }
  const rootPkg = await import("../src/index.js");
  assert.equal(typeof rootPkg.createDocument, "function");
  assert.equal(typeof rootPkg.createToggleBlock, "function");
  assert.equal(typeof rootPkg.createTable, "function");
  assert.equal(typeof rootPkg.resolveRendererTheme, "function");
  assert.equal(typeof rootPkg.createMemoryMediaStore, "function");
  // Internal unvalidated list helpers must NOT leak from root package barrel.
  assert.equal(rootPkg.insertBlockInList, undefined);
  assert.equal(rootPkg.removeBlocksInList, undefined);
});
