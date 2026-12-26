# Folio 数据格式、安全边界与兼容契约

本文定义 `@sqmw/folio` 的持久化 wire format、核心不变量、安全策略，以及更名为 Folio 后的标准术语与历史兼容映射。

## 1. 文档格式（`folio-document@1`）

```json
{
  "format": "folio-document",
  "version": 1,
  "id": "doc-id",
  "title": "文档标题",
  "blocks": [
    { "id": "b1", "type": "markdown", "text": "# 标题\n\n正文" },
    { "id": "b2", "type": "table", "version": 1, "columns": [], "rows": [], "headerRows": 1, "headerColumns": 0 },
    { "id": "b3", "type": "media", "version": 1, "kind": "image", "source": "asset", "assetId": "m1", "name": "a.png", "mimeType": "image/png", "size": 1024 },
    { "id": "b4", "type": "toggle", "version": 1, "title": "章节", "collapsed": false, "blocks": [] }
  ]
}
```

### 核心不变量

- **严格校验、零静默篡改**：`validateDocument` / `parseDocument` 拒绝未知 `format`、未来 `version`、坏 JSON、非普通对象/循环引用、重复区块 ID、超过 `500` 块总量上限、超过 `6` 层折叠嵌套深度或超过 `8 MiB` 序列化体积；未知块类型及合法扩展字段原样保留。
- **静态渲染与样式类**：`renderDocument()` 基于确定性 `renderMarkdown()` 输出纯 HTML，使用 `.folio-table`、`.folio-media`（及其变体）、`.folio-toggle`、`.folio-unknown` 类名，可配合 `@sqmw/folio/styles.css` 渲染。
- **单飞保存会话**：`createDocumentSession` 串行化保存请求；保存期间发生的新编辑不会被本次完成回执误标为已保存，保存失败保留草稿与错误消息。

## 2. 主题格式（`folio-theme@1`）

- 采用「配色（5 套内置，WCAG 2.1 AA 对比度门禁）× 排版渲染风格（4 套内置，13 项白名单 `data-render-*` 变体）」双轴模型。
- 主题偏好属于宿主表现层，不写入文档 JSON；导入导出使用 `folio-theme@1` JSON（上限 `16 KiB`），通过严格 CSS 值白名单防御注入（拒绝 `url()`、`expression()`、`var()`、`;`、`{}`、原型污染键等）。
- `createRendererTheme` / `parseRendererThemeJson` 严格抛错；`resolveRendererTheme` 面向组件运行时容错回退。

## 3. 表格、多媒体与折叠块契约

- **结构化表格（`src/table/`）**：矩形网格、`Cell | null` 锚点覆盖模型；所有结构变更不可变且原子校验，拒绝部分覆盖合并区域；剪贴板使用 `application/x-folio-table+json` 与 `data-folio-table`。
- **无后端多媒体（`src/media/`）**：支持 `image` / `video` / `audio` / `file`，文档内只存 `assetId` 或 `https://` 外链（严禁内联 base64）；上传校验硬拦截 `image/svg+xml` 以及伪装扩展名的 `<svg`/`<script`/`<html` 文件头字节（`any`/附件模式下将 SVG 降级为仅下载附件）。
- **递归折叠块（`type: 'toggle', version: 1`）**：标题单行清洗（上限 500 字，无控制字符），支持嵌套 `markdown`/`table`/`media`/`toggle`，全局块数与全局唯一 ID 跨子树校验，递归复制重映射 ID 同时共享不可变 `assetId`。

## 4. 安全边界（Markdown 与 URL）

- `isSafeUrl(url, options)` 默认仅放行 `http:`、`https:`、`mailto:`、`tel:` 以及非 SVG 的安全光栅 `data:image/(png|jpeg|gif|webp|avif);base64,...`。
- `data:image/svg+xml` 永久禁止。
- `file:` 与 `asset:` 协议默认拒绝，仅在桌面宿主显式传入 `{ allowLocalSchemes: true }` 时放行。
- `renderMarkdown()` 默认不读取全局可变命令注册表；若需行级自定义命令，显式创建隔离实例 `createCommandExpander()` 并传入。

## 5. 标准术语与历史兼容别名映射

Folio 对外与默认写入统一使用下表左侧标准术语；仅在解析读取路径保留只读兼容别名以无损读取早期持久化数据，禁止在新代码、默认导出、文档或 UI 文案中重新使用旧称。

| 标准术语（Canonical） | 兼容别名（Legacy Read-Only） | 解析位置 | 状态 | 退出条件 |
| --- | --- | --- | --- | --- |
| 包名 `@sqmw/folio` | 无运行时别名 | `package.json` | 已完成迁移 | 全部宿主已切换至 `@sqmw/folio` |
| 文档格式 `folio-document` | `desk-tidy-renderer` | `src/document.js`（`validateDocument`） | 只读兼容 | 所有存量宿主完成数据迁移并发布 `v1.0.0` 时经 Decision 移除 |
| 主题格式 `folio-theme` | `desk-tidy-renderer-theme` | `src/theme.js`（`parseRendererThemeJson`） | 只读兼容 | 同上（解析后统一归一为 `folio-theme`） |
| 表格剪贴板 MIME `application/x-folio-table+json` | `application/x-desk-tidy-table+json` | `src/svelte/table-clipboard.js` | 只读兼容 | 旧版客户端退役后移除 |
| 表格剪贴板属性 `data-folio-table` | `data-desk-tidy-table` | `src/svelte/table-clipboard.js` | 只读兼容 | 同上 |
| 静态 HTML 类前缀 `.folio-*` | 无（`renderDocument` 仅输出 `.folio-*`） | `src/document-renderer.js`、`src/styles.css` | 已完成迁移 | — |
