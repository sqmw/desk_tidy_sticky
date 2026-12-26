# P2 能力索引（关键词路由表）

按任务关键词命中 1–2 个目标文档，再结合 `rg` 定位具体符号，不批量读取全部源码。

| 任务关键词 | 首选文档 | 主要源码位置 | 对应测试 |
| --- | --- | --- | --- |
| 文档格式、序列化、历史、会话、SSR、兼容别名 | [data-and-formats.md](../contracts/data-and-formats.md) | `src/document*.js`、`src/styles.css` | `tests/document-*.test.js` |
| Markdown、URL 安全、SVG、命令扩展、`renderMarkdown` | [data-and-formats.md](../contracts/data-and-formats.md) | `src/markdown/**` | `tests/markdown-*.test.js`、`tests/inline-url.test.js` |
| 表格模型、合并拆分、选区拖选、剪贴板、TSV | [data-and-formats.md](../contracts/data-and-formats.md)、[svelte-components.md](../contracts/svelte-components.md) | `src/table/**`、`src/svelte/Table*.svelte`、`src/svelte/table-*.js` | `tests/table-*.test.js` |
| 多媒体、上传嗅探、`MediaStore`、URL 缓存、宽度缩放 | [data-and-formats.md](../contracts/data-and-formats.md)、[svelte-components.md](../contracts/svelte-components.md) | `src/media/**`、`src/svelte/Media*.svelte` | `tests/media.test.js` |
| 递归折叠块、`toggle`、嵌套深度、收起对齐 | [data-and-formats.md](../contracts/data-and-formats.md)、[svelte-components.md](../contracts/svelte-components.md) | `src/document.js`、`src/svelte/ToggleBlock.svelte`、`src/svelte/DocumentBlockList.svelte` | `tests/toggle.test.js` |
| 主题、配色、排版风格、元素变体、WCAG、暗色隔离 | [data-and-formats.md](../contracts/data-and-formats.md)、[svelte-components.md](../contracts/svelte-components.md) | `src/theme.js`、`src/inline-palette.js`、`src/svelte/Theme*.svelte` | `tests/theme.test.js` |
| 行级块、斜杠菜单、跨区退格合并、四向光标、浮动工具栏 | [svelte-components.md](../contracts/svelte-components.md)、[code-map.md](../architecture/code-map.md) | `src/block-document.js`、`src/svelte/BlockEditor.svelte`、`src/svelte/TextSelectionToolbar.svelte` | `tests/block-document.test.js` |
| 多实例隔离、Portal、z-index、Tailwind、独立组件挂载 | [svelte-components.md](../contracts/svelte-components.md) | `src/svelte/portal.js`、`src/svelte/link-highlight.js`、`src/svelte/DocumentEditor.svelte` | `tests/e2e/encapsulation-multi-instance.mjs` |
| 本地验证、`publint`、Demo、私有拆仓、`git filter-repo` | [local-verification-and-repo-split.md](../dev/local-verification-and-repo-split.md) | `package.json`、`svelte.config.js`、`demo/**`、`tests/e2e/harness.mjs` | `pnpm verify:all` |
| 架构模块边界、文件归属、依赖方向 | [code-map.md](../architecture/code-map.md) | `src/index.js`、`src/svelte/index.js` | `pnpm check && pnpm typecheck` |
