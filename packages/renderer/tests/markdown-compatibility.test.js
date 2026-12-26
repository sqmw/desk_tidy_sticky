// @ts-nocheck -- Compatibility fixtures exercise the standalone entry directly.
import test from "node:test";
import assert from "node:assert/strict";
import {
  appendTaskLineAfterBlock,
  applyInlineColorRange,
  createCommandExpander,
  escapeHtml,
  expandNoteCommands,
  isSafeUrl,
  parseMarkdownBlocks,
  parseMarkdownInlineStylesForEditing,
  renderInline,
  renderMarkdown,
  renderMarkdownBlocks,
  renderNoteMarkdown,
  serializeMarkdownInlineStylesFromEditing,
  toggleTaskLineAt,
  tryRenderTable,
} from "../src/markdown/index.js";

test("existing text, lists, quote, code, and divider HTML stay compatible", () => {
  const input = '# 标题\n\n普通 **加粗**、*斜体*、`代码` <script>alert(1)</script>\n\n> 引用\n> 第二行\n\n3. 第三项\n4. 第四项\n\n```js\nif (a < b) {}\n```\n---';
  const expected = '<h1>标题</h1>\n<p>普通 <strong>加粗</strong>、<em>斜体</em>、<code>代码</code> &lt;script&gt;alert(1)&lt;/script&gt;</p>\n<blockquote>引用<br/>第二行</blockquote>\n<ol start="3"><li>第三项</li><li>第四项</li></ol>\n<pre><code>if (a &lt; b) {}</code></pre>\n<hr/>';
  assert.equal(renderNoteMarkdown(input), expected);
  assert.equal(renderMarkdownBlocks(parseMarkdownBlocks(input)), expected);
  assert.equal(renderNoteMarkdown(""), "");
  assert.equal(renderNoteMarkdown("第一行\r\n第二行"), "<p>第一行</p>\n<p>第二行</p>");
});

test("inline color editing round-trips and sanitizes existing span attributes", () => {
  const input = '前<span style="color: #ef4444">红色</span>后';
  const parsed = parseMarkdownInlineStylesForEditing(input);
  assert.deepEqual(parsed, { text: "前红色后", ranges: [{ start: 1, end: 3, color: "#ef4444" }] });
  assert.equal(serializeMarkdownInlineStylesFromEditing(parsed.text, parsed.ranges), input);
  assert.equal(applyInlineColorRange([], 0, 1, "red; position:fixed", 1), null);
  assert.equal(
    renderInline('<span class="note-color" style="color: #ef4444; background: yellow; position: fixed" onclick="alert(1)">红色 **强调**</span>'),
    '<span class="note-color" style="color: #ef4444; background-color: yellow">红色 <strong>强调</strong></span>',
  );
});

test("Todo commands keep source offsets, toggle behavior, and read-only controls", () => {
  const source = "# 事项\n\n@todo 写作\n@done 整理";
  const expanded = "# 事项\n\n- [ ] 写作\n- [x] 整理";
  assert.equal(expandNoteCommands(source), expanded);
  assert.equal(toggleTaskLineAt(source, 2), "# 事项\n\n- [x] 写作\n@done 整理");
  assert.equal(appendTaskLineAfterBlock(expanded, 2), `${expanded}\n- [ ] `);
  const interactive = renderNoteMarkdown(source, { interactiveTasks: true });
  assert.match(interactive, /data-task-line="2"/);
  assert.match(interactive, /data-task-action="append" data-task-line="3"/);
  assert.match(interactive, /class="task-item is-done"/);
  assert.doesNotMatch(interactive, / disabled/);
  const readonly = renderNoteMarkdown(source);
  assert.equal((readonly.match(/ disabled/g) || []).length, 2);
  assert.doesNotMatch(readonly, /data-task-action="append"/);
});

test("URL validation enforces web-safe defaults, blocks SVG data URIs, and gates local schemes", () => {
  for (const url of [
    "javascript:alert(1)",
    " JAVASCRIPT:alert(1) ",
    "vbscript:msgbox(1)",
    "data:text/html;base64,AAAA",
    "data:image/svg+xml;base64,PHN2Zy8+",
    "DATA:image/svg+xml;base64,PHN2Zy8+",
    "",
  ]) {
    assert.equal(isSafeUrl(url, { allowRelative: true, allowDataImage: true, allowLocalSchemes: true }), false, url);
    assert.doesNotMatch(renderInline(`![unsafe](${url})`), /<img/);
  }
  for (const url of ["https://example.org/image.png", "http://example.org/image.png"]) {
    assert.equal(isSafeUrl(url), true, url);
  }
  for (const url of ["asset://localhost/image.png", "file:///image.png"]) {
    assert.equal(isSafeUrl(url), false, `local scheme must be opt-in: ${url}`);
    assert.equal(isSafeUrl(url, { allowLocalSchemes: true }), true, url);
  }
  assert.equal(isSafeUrl("./images/photo.png"), false);
  assert.equal(isSafeUrl("./images/photo.png", { allowRelative: true }), true);
  assert.equal(isSafeUrl("data:image/png;base64,aGVsbG8="), false);
  assert.equal(isSafeUrl("data:image/png;base64,aGVsbG8=", { allowDataImage: true }), true);
  // Deterministic renderMarkdown never expands sticky-note macros or allows local schemes by default.
  assert.equal(renderMarkdown("@time\n\n![local](asset://localhost/a.png)"), "<p>@time</p>\n<p>![local](asset://localhost/a.png)</p>");
  assert.match(renderNoteMarkdown("![local](asset://localhost/a.png)"), /<img src="asset:\/\/localhost\/a\.png"/);
  // Scoped command expander isolates custom handlers from the global default.
  const scoped = createCommandExpander({ textHandlers: [], lineHandlers: [] });
  const unregister = scoped.registerLineCommand((line) => line === "@custom" ? "isolated" : null);
  assert.equal(scoped.expand("@custom"), "isolated");
  assert.equal(expandNoteCommands("@custom"), "@custom");
  unregister();
  assert.equal(scoped.expand("@custom"), "@custom");
});

test("image attributes and query delimiters are escaped once without parsing generated HTML", () => {
  assert.equal(escapeHtml('<>&"\''), "&lt;&gt;&amp;&quot;&#39;");
  const html = renderInline('![a&b](https://example.org/a.png?x=1&y=2)');
  assert.match(html, /src="https:\/\/example.org\/a.png\?x=1&amp;y=2"/);
  assert.match(html, /alt="a&amp;b"/);
  assert.doesNotMatch(html, /&amp;amp;/);
  assert.match(renderInline('![photo](https://example.org/a?x="onerror="boom)'), /&quot;onerror=&quot;/);
  const nested = renderInline('![photo](https://example.org/a?next=https://other.org/*a*)');
  assert.ok(nested.includes("next=https://other.org/*a*"));
  assert.doesNotMatch(nested, /<em>|<a /);
});

test("legacy Markdown table rendering preserves headings, empty cells, and inline formatting", () => {
  const source = "| 名称 | 数量 |\n| --- | ---: |\n| **苹果** | 2 |\n| 橙子 | |";
  const html = "<table><thead><tr><th>名称</th><th>数量</th></tr></thead><tbody><tr><td><strong>苹果</strong></td><td>2</td></tr><tr><td>橙子</td><td></td></tr></tbody></table>";
  assert.equal(renderNoteMarkdown(source), html);
  assert.deepEqual(tryRenderTable([...source.split("\n"), "", "following"], 0), { html, nextIndex: 4 });
  const blocks = parseMarkdownBlocks(`${source}\n\nfollowing`);
  assert.deepEqual(blocks.map(({ type, startLine, endLine }) => ({ type, startLine, endLine })), [
    { type: "table", startLine: 0, endLine: 3 },
    { type: "paragraph", startLine: 5, endLine: 5 },
  ]);
  assert.equal(tryRenderTable(["| heading |", "not a separator"], 0), null);
});

test('image titles with entities and quoted text are rendered without attribute injection', () => {
  const html = renderInline('![alt](https://example.org/a.png "R&D says \\"yes\\"")');
  assert.match(html, /<img /);
  assert.match(html, /title="R&amp;D says \\&quot;yes\\&quot;"/);
  assert.doesNotMatch(html, /<script| onerror=/);
  assert.match(renderInline('![alt](https://example.org/a.png "R&D")'), /title="R&amp;D"/);
  assert.match(renderInline('![alt](https://example.org/a.png "R&D says "yes"")'), /title="R&amp;D says &quot;yes&quot;"/);
});

test('strikethrough and safe attribute-less underline render cleanly while blocking XSS attributes', () => {
  assert.equal(renderInline('保留 ~~删除线~~ 与 `~~代码内原样~~`'), '保留 <del>删除线</del> 与 <code>~~代码内原样~~</code>');
  assert.equal(renderInline('<u>下划线</u>'), '<u>下划线</u>');
  assert.equal(renderInline('<u>~~**组合**~~</u>'), '<u><del><strong>组合</strong></del></u>');
  assert.equal(
    renderInline('<span class="rt-c-red"><u>红字下划线</u></span>'),
    '<span class="rt-c-red"><u>红字下划线</u></span>',
  );
  assert.equal(
    renderInline('<u onclick="alert(1)">危险</u>'),
    '&lt;u onclick=&quot;alert(1)&quot;&gt;危险&lt;/u&gt;',
  );
  assert.equal(
    renderInline('<u style="color:red">带属性拒绝</u>'),
    '&lt;u style=&quot;color:red&quot;&gt;带属性拒绝&lt;/u&gt;',
  );
});
