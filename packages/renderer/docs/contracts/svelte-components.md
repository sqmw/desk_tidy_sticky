# Folio Svelte 5 组件与封装契约

本文定义 `@sqmw/folio/svelte` 对外导出组件的使用方式、状态同步合同、多实例隔离边界与样式覆盖接口。

## 1. 公开组件一览

| 组件 | 定位 | 独立挂载支持 |
| --- | --- | --- |
| `DocumentEditor` | 根文档编辑壳（单根撤销栈、快捷键、媒体弹窗、主题上下文、递归块列表） | 顶层入口 |
| `BlockEditor` | Notion 式块编辑区（斜杠菜单、多块拖拽/框选、行内浮动栏、跨区退格/方向键） | 支持独立传入 `value`/`theme` |
| `TableEditor` | 原位富文本结构化表格（矩形拖选、合并拆分、列宽调整、TSV/HTML 剪贴板） | 支持独立传入 `value`/`theme`，导出 `undo`/`redo`/`historyState` |
| `MediaBlock` | 图片/视频/音频/附件卡片、宽度拖拽缩放、灯箱与缺失资源恢复 | 支持独立传入 `value`/`mediaStore`/`resolveUrl`/`theme` |
| `MediaInsertDialog` | 上传与 `https://` 外链插入弹窗 | 支持独立调用 |
| `ToggleBlock` | 透明大纲式递归折叠容器（收起状态标题与箭头同行） | 支持独立传入 `value`/`onChange`/`theme` |
| `ThemePicker` | 两段式主题切换弹层 + 右侧非模态排版工坊抽屉 | 独立挂载，双向可控 |

## 2. 状态、草稿与撤销契约

- **标题与正文解耦**：`DocumentEditor` 仅按正文指纹 `(id, version, blocks)` 判定外部文档重置；宿主外部修改 `doc.title` 不会清空正文撤销栈，正文撤销时保留宿主最新 `title`。
- **命令式方法（`bind:this`）**：`DocumentEditor` 暴露 `flush()`、`hasDraft()`、`undo()`、`redo()`、`historyState()`、`continueWriting()`、`insertTable(rows, cols)`、`insertToggle(title)`、`insertBlock(block)`、`openMediaPicker(kind)`、`focus(where)`；并提供 `onHistoryChange`、`onDraftChange`、`class`、`style` props。
- **被动加载零脏写**：`MediaBlock` 在图片/视频/音频加载完成获取自然宽高/时长时仅触发 `onMetadataLoad`，**不调用 `onChange`**，不污染撤销栈与脏状态；用户编辑说明文字时通过 `onDraftChange` 实时通知宿主。
- **外部宿主拒绝安全**：`onChange` 返回 `false` 时，组件保持草稿与历史原状，不静默丢弃编辑内容。

## 3. 多实例与宿主环境隔离

1. **零全局 ID 冲突**：弹窗与表单控件使用 Svelte 5 `$props.id()`，同页挂载多个 `DocumentEditor` 保证零重复 DOM `id`。
2. **共享全局资源隔离**：
   - CSS Custom Highlight（`folio-link-target`）由 `src/svelte/link-highlight.js` 按实例 symbol 引用计数管理。
   - `RichTableCell` 仅在聚焦时监听 `selectionchange`，失焦与销毁即解除。
   - `ThemePicker` 仅在打开弹层或工坊抽屉时挂载 capture 阶段 `Escape` 监听，避免关闭外层宿主弹窗。
3. **Portal 与 z-index 覆写**：浮动文本工具栏、表格右键菜单、斜杠菜单、选区操作条、灯箱、弹窗与主题抽屉统一经 `src/svelte/portal.js` 挂载至 `document.body`，避免受宿主 `transform` / `overflow: hidden` 裁切；层级可通过以下 CSS 变量按需覆写：
   - `--renderer-z-toolbar`（默认 `50`）
   - `--renderer-z-menu`（默认 `40`）
   - `--renderer-z-drawer`（默认 `60`）
   - `--renderer-z-modal`（默认 `80`）
   - `--renderer-z-lightbox`（默认 `90`）
4. **嵌套主题防串色**：`ToggleBlock`、`MediaBlock`、`BlockEditor`、`TableEditor` 仅绑定自身 `data-renderer-*` / `data-render-*` 属性（禁用祖先 `:global([data-render-*])` 级联），允许在深色宿主壳内嵌浅色编辑器实例而零串色。
5. **Tailwind Preflight 兼容**：关键容器、按钮、弹窗与媒体元素均显式声明自身布局盒模型，并留有 `--renderer-editor-gutter` 覆盖点供窄屏宿主适配。
