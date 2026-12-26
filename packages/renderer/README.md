# Folio (`@sqmw/folio`)

Folio 是一套自研、零第三方编辑器依赖的块级文档渲染与编辑组件库：纯 JavaScript 核心负责 Markdown、结构化表格、无后端多媒体、递归折叠块、双轴主题排版与版本化文档模型，不依赖 DOM 或框架；Svelte 5 编辑器组件与静态样式表作为可选子路径入口提供。

当前定位为 **私有仓库组件库（`"private": true`，`0.1.0`）**，所有质量门禁均在本机验证，不依赖云端 CI。

## 公开入口（`exports`）

| 入口 | 职责 | 环境要求 |
| --- | --- | --- |
| `@sqmw/folio` | 根汇总入口（文档、块模型、Markdown、表格、多媒体、主题） | 现代 ESM（Node >= 18.18 / 浏览器） |
| `@sqmw/folio/document` | `folio-document@1` 校验/序列化、纯结构操作、文档历史、会话与静态 HTML 渲染 | 无 DOM / 框架依赖 |
| `@sqmw/folio/block-document` | 行级块解析/序列化、多块原子操作与跨区退格合并 | 无 DOM / 框架依赖 |
| `@sqmw/folio/markdown` | 确定性 `renderMarkdown`、行内渲染、安全 URL 校验与隔离命令扩展器 | 无 DOM / 框架依赖 |
| `@sqmw/folio/table` | 结构化表格模型、不可变操作、矩形选区、合并/拆分、TSV 与历史 | 无 DOM / 框架依赖 |
| `@sqmw/folio/media` | 媒体模型、文件头安全嗅探、`MediaStore` 契约、内存实现与 URL 引用缓存 | 无 DOM / 框架依赖 |
| `@sqmw/folio/theme` | 5 配色 × 4 排版风格 × 13 元素变体引擎、WCAG 对比度与 `folio-theme@1` JSON | 无 DOM / 框架依赖 |
| `@sqmw/folio/svelte` | `DocumentEditor`、`TableEditor`、`BlockEditor`、`ThemePicker`、`MediaBlock`、`MediaInsertDialog`、`ToggleBlock` | 宿主提供 `svelte@^5` |
| `@sqmw/folio/styles.css` | 静态/SSR `renderDocument()` 输出配套样式（`.folio-*`）与行内色板 | 纯 CSS，可选导入 |

## 快速接入

### 1. 纯核心：创建文档、表格、折叠块与静态渲染

```js
import {
  createDocument,
  createTable,
  setCellContent,
  createToggleBlock,
  serializeDocument,
  parseDocument,
  renderDocument,
} from '@sqmw/folio';

const doc = createDocument('# Folio\n\n一段结构化内容。');
const table = setCellContent(createTable(2, 2), 0, 0, '**标题**');
const toggle = createToggleBlock({ title: '展开详情', collapsed: false });
doc.blocks.push(table, toggle);

const json = serializeDocument(doc);
const restored = parseDocument(json);
const html = renderDocument(restored);
```

在 SSR 或静态预览页面中导入 `@sqmw/folio/styles.css`，即可获得 `.folio-table`、`.folio-media`、`.folio-toggle` 与行内色板样式。

### 2. Svelte 5 宿主：完整文档编辑器

```svelte
<script>
  import { createDocument, createMemoryMediaStore, DEFAULT_RENDERER_THEME_ID, DEFAULT_RENDER_STYLE_ID } from '@sqmw/folio';
  import { DocumentEditor, ThemePicker } from '@sqmw/folio/svelte';

  let doc = $state(createDocument('开始书写…'));
  let theme = $state({ base: DEFAULT_RENDERER_THEME_ID, style: DEFAULT_RENDER_STYLE_ID, tokens: {}, elements: {} });
  const mediaStore = createMemoryMediaStore();
  let editor = $state(null);
</script>

<ThemePicker value={theme} onChange={next => { theme = { ...theme, ...next }; }} />
<DocumentEditor bind:this={editor} value={doc} {theme} {mediaStore} onChange={next => { doc = next; }} />
```

## 本地验证与独立演示（无 GitHub Actions）

所有验收在本地完成，不配置付费或云端流水线：

```bash
# 核心本地门禁：svelte-check + tsc + 123 项单元测试 + svelte-package + publint --strict
pnpm verify

# 完整本地验收：核心门禁 + 多实例封装 Playwright E2E + 独立 Demo 构建
pnpm verify:all

# 启动独立浏览器演示页（默认 http://127.0.0.1:5195）
pnpm demo:dev
```

## 文档导航

文档结构遵循 AI 优先的低上下文分层规范，详细入口见 [docs/README.md](docs/README.md)：

- Agent 首读约束：[AGENTS.md](AGENTS.md)
- 代码地图与模块边界：[docs/architecture/code-map.md](docs/architecture/code-map.md)
- 数据格式、安全与兼容契约：[docs/contracts/data-and-formats.md](docs/contracts/data-and-formats.md)
- Svelte 5 组件与多实例隔离契约：[docs/contracts/svelte-components.md](docs/contracts/svelte-components.md)
- 本地验证、Demo 与独立仓库拆出指南：[docs/dev/local-verification-and-repo-split.md](docs/dev/local-verification-and-repo-split.md)
- 关键决策与待办：[docs/DECISIONS.md](docs/DECISIONS.md) · [docs/TODO.md](docs/TODO.md) · [docs/releases.md](docs/releases.md)
