# Folio 代码地图与分层架构

本文记录 `@sqmw/folio` 的顶层目录归属、核心模块职责、公开入口、上下游边界与对应测试；定位代码时先查本表，再用 `rg` 精确定位符号。

## 四层依赖方向（单向）

```text
demo/ (独立演示宿主，仅消费公开入口)
  ↓
src/svelte/ (可选 Svelte 5 视图与交互层，可依赖纯核心与浏览器 DOM)
  ↓
src/document*.js + src/block-document.js + src/theme.js (纯核心文档与表现引擎，零 DOM/框架依赖)
  ↓
src/markdown/ + src/table/ + src/media/ + src/json-data.js + src/inline-palette.js (底层原子模型)
```

纯核心层严禁反向导入 `src/svelte/`、Svelte 运行时或浏览器专属 API（仅使用标准 Web/JS 内建能力如 `URL`、`TextEncoder`、`Blob`/`File` 等显式传参接口）。

## 核心模块映射

| 模块 | 职责 | 公开入口 | 主要源码路径 | 边界与上下游 | 对应测试 | 检索关键词 |
| --- | --- | --- | --- | --- | --- | --- |
| 汇总与文档容器 | `folio-document@1` 模型/校验、纯结构操作、统一撤销栈、单飞保存会话、静态 HTML 渲染 | `.`、`./document`、`./styles.css` | `src/index.js`、`src/document-entry.js`、`src/document.js`、`src/document-operations.js`、`src/document-history.js`、`src/document-session.js`、`src/document-renderer.js`、`src/json-data.js`、`src/styles.css` | 依赖 `markdown`/`table`/`media`；未知块与扩展字段无损透传 | `tests/document-*.test.js`、`tests/toggle.test.js` | `DOCUMENT_FORMAT`、`validateDocument`、`createDocumentSession`、`renderDocument` |
| 行级块模型 | Markdown 段内行级块解析/序列化、缩进/转换/多块移动与跨区退格合并 | `./block-document` | `src/block-document.js`、`src/inline-palette.js` | 纯字符串与块数组变换，供 `BlockEditor` 消费 | `tests/block-document.test.js`、`tests/inline-url.test.js` | `parseBlocks`、`serializeBlocks`、`mergeMarkdownSectionsBackward` |
| Markdown 引擎 | 确定性 Markdown 解析与渲染、安全 URL 过滤、任务清单与可隔离命令扩展器 | `./markdown` | `src/markdown/index.js`、`src/markdown/renderer.js`、`src/markdown/note-renderer.js`、`src/markdown/note-markdown.js`、`src/markdown/command-expander.js`、`src/markdown/command-catalog.js`、`src/markdown/commands/builtin-commands.js`、`src/markdown/blocks/*.js`、`src/markdown/task-list.js`、`src/markdown/inline-style.js`、`src/markdown/editor-*.js` | 默认零隐式全局副作用（`renderMarkdown`）；支持宿主创建独立 `createCommandExpander()` | `tests/markdown-standalone.test.js`、`tests/markdown-compatibility.test.js` | `renderMarkdown`、`isSafeUrl`、`createCommandExpander` |
| 结构化表格引擎 | 矩形网格模型、不可变行列/合并/拆分/选区复制粘贴、TSV 与表格历史 | `./table` | `src/table/index.js`、`src/table/model.js`、`src/table/operations.js`、`src/table/selection-operations.js`、`src/table/clipboard.js`、`src/table/history.js`、`src/table-inline.js` | 纯不可变快照，禁止部分覆盖合并格；供 `TableEditor` 与 `document-renderer` 消费 | `tests/table-contract.test.js`、`tests/table-selection.test.js`、`tests/table-drag-select.test.js` | `createTable`、`mergeCells`、`pasteTableSelection`、`validateTable` |
| 无后端多媒体 | 4 类媒体模型（图/视/音/附件）、文件头 SVG/脚本嗅探、`MediaStore` 契约与引用计数 URL 缓存 | `./media` | `src/media/index.js`、`src/media/model.js`、`src/media/validation.js`、`src/media/store.js` | 文档只存 `assetId` 或 `https://` 外链，不内联 base64；存储适配器由宿主注入 | `tests/media.test.js` | `validateMediaUpload`、`createMemoryMediaStore`、`createMediaUrlCache` |
| 双轴主题与排版引擎 | 5 配色 × 4 排版风格 × 13 白名单元素变体、WCAG 对比度、CSS 注入防护与 `folio-theme@1` JSON | `./theme` | `src/theme.js`、`src/inline-palette.js` | 纯数据与 CSS 变量/属性映射，不写入文档快照 | `tests/theme.test.js` | `THEME_FORMAT`、`createRendererTheme`、`themeToDataAttrs`、`themeToStyleString` |
| Svelte 文档壳与折叠树 | 根文档编辑壳（单根历史/快捷键/弹窗）、递归块列表与 6 层递归折叠块 | `./svelte` | `src/svelte/index.js`、`src/svelte/DocumentEditor.svelte`、`src/svelte/DocumentBlockList.svelte`、`src/svelte/ToggleBlock.svelte`、`src/svelte/DocumentBlockMenu.svelte`、`src/svelte/document-context.js`、`src/svelte/document-insertion.js` | 通过 `document-context` 协调嵌套子树，避免多实例与多层级事件冲突 | `tests/e2e/encapsulation-multi-instance.mjs`、`tests/document-insertion.test.js` | `DocumentEditor`、`DocumentBlockList`、`ToggleBlock`、`document-context` |
| Svelte 块/表格/媒体/主题 UI | Notion 式块编辑、原位富文本表格、媒体卡片/音频播放器、主题工坊与 Portal/高亮基础设施 | `./svelte` | `src/svelte/BlockEditor.svelte`、`src/svelte/MarkdownEditor.svelte`、`src/svelte/TextSelectionToolbar.svelte`、`src/svelte/TableEditor.svelte`、`src/svelte/RichTableCell.svelte`、`src/svelte/TableToolbar.svelte`、`src/svelte/TableContextMenu.svelte`、`src/svelte/TableSelectionBar.svelte`、`src/svelte/table-*.js`、`src/svelte/html-table-paste.js`、`src/svelte/inline-dom.js`、`src/svelte/MediaBlock.svelte`、`src/svelte/MediaAudioPlayer.svelte`、`src/svelte/MediaInsertDialog.svelte`、`src/svelte/media-*.js`、`src/svelte/ThemePicker.svelte`、`src/svelte/ThemeSpecimenPreview.svelte`、`src/svelte/theme-context.js`、`src/svelte/portal.js`、`src/svelte/link-highlight.js`、`src/svelte/toolbar-symbols.js`、`src/svelte/autosize-textarea.js` | 全部浮层经 `portal` 挂载至 `document.body`；支持独立挂载或随 `DocumentEditor` 组合 | `tests/e2e/encapsulation-multi-instance.mjs`、`tests/table-drag-select.test.js` | `BlockEditor`、`TableEditor`、`MediaBlock`、`ThemePicker`、`portal` |
| 独立验证与演示 | 便携式 Playwright 夹具、封装回归 E2E 与 Folio 独立演示页 | 无（不进 npm tarball） | `tests/e2e/harness.mjs`、`tests/e2e/encapsulation-multi-instance.mjs`、`demo/*` | 只通过 `@sqmw/folio*` 公开入口消费 `dist/`，验证外部宿主视角 | `pnpm verify:all` | `launchRendererFixture`、`demo/vite.config.js` |
