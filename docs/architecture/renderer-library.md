# 自研渲染器组件库：代码地图与接口

归属 T-BLOCK-EDITOR@v3；E-002为首版，E-003完善原位表格。用户明确自研、独立组件/库和Web先验收；不引入第三方编辑器引擎，不迁移真实笔记、不发布npm。

## 模块边界

当前属于**demo验证阶段**（[D-BLOCK-006](../DECISIONS.md#d-block-006)）：已经验证的功能与独立打包能力有效，但不代表交互成熟或达到正式发布标准。用户本轮反馈的“操作机械”归入UI/交互体验；不据此改写既有功能验证结果。

| 层 | 职责 | 变化边界 |
| --- | --- | --- |
| 功能核心 | 表格数据、合法性、合并/复制/粘贴语义、事务与历史 | 不知道按钮、菜单、DOM、快捷键或demo布局；同一操作来自不同入口应得到相同结果 |
| 编辑交互 | 选区、光标、输入法、拖动、输入与命令映射 | 把手势转换为核心操作；可换交互策略，不能重复实现合并或数据校验规则 |
| 视图控件 | 菜单/工具栏、视觉反馈、入口布局 | 手感与呈现调整优先留在此层及交互层，不让核心导入Svelte组件或样式 |
| Demo宿主 | 示例文档、页面布局、浏览器存储、导入导出接线 | 只作为库的消费者；示例文案、侧栏与localStorage策略不反向成为核心API前提 |

验收分开记录：功能正确性用纯操作和数据反例验证；交互体验用实际任务路径、焦点/选区与几何连续性验证；宿主可替换性用脱离demo的导入/运行验证。菜单或快捷方式改动后无需修改数据模型与纯核心合同，才说明边界成立；如果操作本身改变了数据语义，则应显式修改核心合同及对应测试。此处是后续设计和review约束，不声称当前每个模块已经达到最终拆分形态。

- `packages/renderer/src/markdown/`：迁入现有自研解析/渲染器，全部相对导入；原 `src/lib/markdown/` 路径保留兼容转发，只有一份实现。
- `packages/renderer/src/table/`：无框架/DOM依赖的表格结构、不可变操作、TSV与历史；按下述合同实现。
- `packages/renderer/src/svelte/TableEditor.svelte`：可选Svelte 5组件，渲染和逐格编辑表格、结构操作、矩形选择、撤销；无Tauri、网络或内部存储。
- `src/svelte/RichTableCell.svelte` / `inline-dom.js`：同DOM原位编辑、Range格式、允许的DOM与Markdown序列化、IME与输入归属保护。
- `src/svelte/table-actions.js` / `table-drag-select.js` / `TableToolbar.svelte` / `TableContextMenu.svelte` / `TableSelectionBar.svelte`：常用操作、矩形拖选与行列轴拖拽/扩展圆点、稳定工具区、右键菜单（激活时置顶合并/拆分）与选区就近合并胶囊条。
- `src/svelte/table-controller.js`：组件本地草稿/历史生命周期，`flush()` 无草稿快路径、`setSelectionRange()` 低开销实时拖选与 `selectionStats()`/`countSelectedCells()`（按唯一锚点格计数并保证 `canMerge`/`canSplit` 互斥）。
- `src/svelte/table-clipboard.js`：浏览器剪贴板适配；纯表格结构操作仍在 `src/table/selection-operations.js`，不混入DOM依赖。
- `packages/renderer/src/document*.js`：版本化文档快照、只读渲染、保存会话与纯区块结构命令；不改变桌面原有存储。
- `packages/renderer/src/theme.js`：无 DOM / 框架依赖的双轴主题引擎（5 套纸面配色 × 4 套排版渲染风格 + 13 项白名单元素变体、partial override、WCAG 对比度计算、严格 CSS 值白名单校验与向后兼容的增量 v1 JSON 导入导出）；不写入文档快照。
- `packages/renderer/src/media/`：无 DOM / 宿主依赖的统一 `type: 'media', version: 1` 模型、上传校验（大小上限/MIME/512 字节 SVG 与脚本嗅探）、可插拔 `MediaStore` 接口、内存回退与引用计数 `MediaUrlCache`；文档 JSON 不内联 base64，未来接后端仅替换适配器。
- `packages/renderer/src/svelte/MediaBlock.svelte` / `MediaAudioPlayer.svelte` / `MediaInsertDialog.svelte` / `media-icons.js` / `media-context.js`：图片（对齐/缩放/灯箱/浮动操作栏）、视频、自定义暗色安全音频播放器、附件下载卡（强制 `application/octet-stream`）与缺失资源恢复卡。
- `packages/renderer/src/svelte/DocumentEditor.svelte` / `DocumentBlockList.svelte` / `ToggleBlock.svelte` / `document-context.js` / `portal.js` / `link-highlight.js` / `BlockEditor.svelte` / `TextSelectionToolbar.svelte` / `ThemePicker.svelte` / `theme-context.js`：薄根文档壳（持有唯一 `DocumentHistory`/`<svelte:window>`/`MediaInsertDialog`/全局协调上下文；正文指纹与外部标题解耦；暴露 `insertTable`/`insertToggle`/`insertBlock`/`onHistoryChange`）、自递归块列表、透明大纲式递归折叠块（支持 6 层嵌套各类区块）、多实例隔离（`$props.id()`、引用计数链接高亮、聚焦级表格选区监听、Body Portal 浮层与可覆写 `--renderer-z-*` token）、Notion 式块编辑与两段式主题排版工坊；包已正式定名为 **Folio（`@sqmw/folio`，`"private": true`）**，经 `@sveltejs/package` 输出 `dist/` 与 `.d.ts` + `./styles.css`，全部内部宿主统一通过 `@sqmw/folio*` 公开入口消费。
- `src/svelte/DocumentBlockMenu.svelte`、`document-insertion.js`、`autosize-textarea.js`：区块菜单、无DOM插入策略、自动高度适配；纯数据命令与宿主存储不依赖这些视图选择。[交互合同](../ui/2026-09-26-web-writing-flow.md)。
- `apps/web/`：独立正式Web客户端的本地前端首版，文档管理/持久化/导航归宿主；见[Web代码地图](web-client.md)。
- `packages/renderer/src/table-inline.js` / `json-data.js`：单元格字面转义与纯JSON快照（兼容响应式代理、保留未知字段）。
- `examples/renderer-web/`：库的独立Web宿主，存储、文件导入导出、草稿离开提示由宿主负责。

公共包入口、独立文档树（P0/P1/P2/P3）与拆仓指南见 [Folio 包 README](../../packages/renderer/README.md) 与 [Folio 文档入口](../../packages/renderer/docs/README.md)；包内另自带独立演示应用 `packages/renderer/demo/`。独立私有上游仓库已于 `2026-12-26` 通过 `git filter-repo` 抽离并发布至 `https://github.com/sqmw/folio`（首版标签 `v0.1.0`，提交 `fc023d0`，私有仓且已关闭 GitHub Actions，同根工作区路径 `ts/code/folio`）；本主仓暂保留 `packages/renderer/` workspace 副本以保证现有桌面/Web 脚本与本地联调零中断。原 `src/lib/markdown/*` 只转发至 `@sqmw/folio/markdown`，保持桌面旧应用与包的命令注册状态一致。完整Markdown/WYSIWYG编辑组件尚未整体迁为库，不把纯渲染器与完整编辑器混为一谈。

## 表格模型与纯函数合同

```js
// 表格content继续序列化为已有Markdown行内语义；用户直接在富文本DOM里编辑。
Table = {
  type: 'table', version: 1, id: string,
  columns: [{ id: string, width: number }],
  rows: [{ id: string, cells: [Cell | null] }],
  headerRows: 0 | 1, headerColumns: 0 | 1
};
Cell = { id: string, content: string, rowSpan: number, colSpan: number };
// 被合并覆盖的格为null；每个位置必须且只能归属一个anchor。
Rect = { top: number, left: number, bottom: number, right: number }; // inclusive
```

所有修改函数先校验完整输入/边界，返回新表格，失败抛Error且不修改原值。ID在编辑和序列化往返中保持；重复/非法ID、孤立null、跨度重叠、非矩形行、超限输入拒绝。跨越合并区域的插删/移动允许明确拒绝，不能默默丢内容。

公共接口（`src/table/index.js`）：

```js
createTable(rowCount = 3, columnCount = 3)
validateTable(table) // throws on invalid; returns table
getCellAt(table, row, column) // { cell, row, column } resolved to anchor
setCellContent(table, row, column, content)
setColumnWidth(table, column, width)
setTableHeaders(table, { headerRows, headerColumns })
insertRow(table, index); deleteRow(table, index); moveRow(table, from, to)
insertColumn(table, index); deleteColumn(table, index); moveColumn(table, from, to)
mergeCells(table, rect); splitCell(table, row, column)
pasteCells(table, row, column, matrix) // string[][]; grows table within limits, merged collision refuses atomically
parseTsv(text); toTsv(table) // preserve cells/empty rows/leading+trailing text whitespace; covered positions export empty
clearCells(table, rect); duplicateRow(table, index); duplicateColumn(table, index)
copyTableSelection(table, rect); pasteTableSelection(table, row, column, sourceTable)
createHistory(initial, { limit = 100 } = {})
// history: { get current(), get canUndo(), get canRedo(), commit(next), undo(), redo(), reset(next) }
// return detached current snapshots; reset clears history; one commit is one undo transaction.
```

合并按行序保留所有非空content，使用换行分隔；拆分保留锚点的合并后内容，其余格恢复为空；undo可恢复各格原分布。不得用拆分冒充还原原分布。

## UI合同

`TableEditor` props：`value`（Table）、`onChange(next)`（宿主通知，不假定持久化）、`readonly=false`。公共 `flush()` 提交当前单元格草稿，`hasDraft()` 供宿主离开/保存检查。内部结构历史隔离于文档ID；外部同ID值变化遇到草稿需保留并提示，不能盲覆盖；载入不同表格用keyed实例避免串稿。

单元格保持同一contenteditable DOM与统一盒模型，聚焦无结构性重绘；工具区常驻，不因开始编辑新插入一行。内容真正修改/换行或手动调整列宽可以自然改变高度，不能固定高度裁切来伪造稳定。无输入时不重序列化原content，输入时仅保存允许的行内结构；普通文本星号/括号按字面编码。

RichTableCell私有输入回调可以返回false拒绝，组件还原本单元格DOM；父级同时核对目标cell.id和draft归属。`onCompositionChange`将尚未提交文字的IME状态报告给Controller，外部更新在此期间挂pending，flush拒绝绕过组合输入；异步粘贴、剪切及列宽拖动在提交前核对发起时的目标/内容。

文字选区复制使用原生行为，网格选区输出plain/HTML与结构快照。结构化粘贴支持完整合并覆盖与扩容，部分覆盖、跨复制轴合并、非法HTML/span均拒绝且不改原文。权限或宿主拒绝时不清空剪切源或丢失草稿。

示例应用由宿主负责显式保存/载入、文件导出；浏览器localStorage使用独立版本化key，错误与失败保草稿可见。真实notes.json及现有桌面组件保持现状。

## 验证

Node反向测试覆盖结构不变式、空白/越界/合并粘贴拒绝、撤销与JSON往返。浏览器验证真实组件编辑、矩形选择、合并拆分、TSV/HTML粘贴、保存重开和失败保草稿；桌面原生运行不作为本次放行条件。打包只在系统临时目录做本地pack检查，不发布。

| 验证入口 | 责任 |
| --- | --- |
| `packages/renderer/tests/markdown*.test.js` | 脱离宿主独立导入、原输出和转发身份 |
| `packages/renderer/tests/table-contract.test.js` | 结构/不可变/TSV/历史反例 |
| `packages/renderer/tests/table-selection.test.js` | 清空、复制行列、选区快照、合并覆盖/拒绝与ID重映射 |
| `packages/renderer/tests/table-drag-select.test.js` | 合并跨度四向扩展、`selectionStats` 互斥计数、`flush` 快路径与 `setSelectionRange`、轴坐标钳位与自动横滚步长 |
| `packages/renderer/tests/document-session.test.js` | 文档兼容字段、代理快照、字面量、保存并发与失败 |
| `scripts/tests/renderer-web-dom.mjs` | 实际Svelte组件与Web宿主的浏览器交互 |
| `scripts/tests/renderer-inline-dom.mjs` | 几何与DOM稳定、Range、样式、真实CDP组合输入 |
| `scripts/tests/renderer-table-safety-dom.mjs` | 剪贴板等待期间目标漂移、IME外部更新、拒绝后跨格拖放/剪切 |
| `scripts/tests/renderer-table-selection-dom.mjs` | 表格 Stage 1：四向跨格拖选、双门控格内文字选区、草稿 flush/拒绝保护、高行 `<td>` 下半部盲区、合并格中心不被列宽滑块拦截、选区内右键保活、`Shift+方向键`、行列手柄拖拽与 390px 自动横滚 |
| `packages/renderer/tests/e2e/encapsulation-multi-instance.mjs` | 独立包封装与多实例回归：双编辑器零重复 ID、改标题保正文撤销栈、MediaBlock 被动加载不脏写 + 说明草稿通知、transform 弹窗内 Portal 浮层与 `--renderer-z-*` 覆写、深色宿主壳零串色及独立 `MediaBlock`/`ToggleBlock` |
| `packages/renderer/tests/toggle.test.js` | 折叠块 v1 契约、全局唯一 ID/500 块/6 层深度校验、递归复制换 ID、递归媒体引用与 XSS 安全 `<details>` 渲染 |
| `scripts/tests/renderer-toggle-dom.mjs` | 递归折叠块：`/折叠` 与同行收起对齐、收起前 flush、单根撤销防双触发、深层嵌套表格与媒体、深度 6 置灰、空标题退格展开/解包防丢数据、只读本地展开及暗色/390px 移动端无溢出 |
| `scripts/tests/renderer-backspace-boundary-dom.mjs` | 跨 Markdown 区块退格合并与一步撤销、格式行纯文本光标落点、孤立 `<br>`/空壳退格、`table`/`media`/`code`/`raw` 防连按误删、跨区四向方向键导航与行菜单删除空区块 |
| `tests/frontend/` | 原应用保存、图片、导航等回归 |

`pnpm renderer:check`包含库及示例静态检查；`pnpm check`检查原应用兼容入口；`pnpm renderer:build`和`pnpm build`分别构建示例与原应用前端。实际测试结果见[执行记录](../STEPS.md#t-block-editor)和[原位编辑修复证据](../reviews/2026-09-26-table-in-place-editing.md)。
