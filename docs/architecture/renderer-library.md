# 自研渲染器组件库：代码地图与接口

归属 T-BLOCK-EDITOR@v3 / E-002；用户明确继续自研、支持独立组件/库形态、本轮仅Web验证。竞品只作功能参考；不引入第三方编辑器引擎，不迁移真实笔记、不发布npm。

## 模块边界

- `packages/renderer/src/markdown/`：迁入现有自研解析/渲染器，全部相对导入；原 `src/lib/markdown/` 路径保留兼容转发，只有一份实现。
- `packages/renderer/src/table/`：无框架/DOM依赖的表格结构、不可变操作、TSV与历史；按下述合同实现。
- `packages/renderer/src/svelte/TableEditor.svelte`：可选Svelte 5组件，渲染和逐格编辑表格、结构操作、矩形选择、撤销；无Tauri、网络或内部存储。
- `packages/renderer/src/document*.js`：示例文档版本化快照、只读渲染、保存会话；不改变应用原有存储。
- `packages/renderer/src/table-inline.js` / `json-data.js`：单元格字面转义与纯JSON快照（兼容响应式代理、保留未知字段）。
- `examples/renderer-web/`：库的独立Web宿主，存储、文件导入导出、草稿离开提示由宿主负责。

公共包入口与使用边界见[包README](../../packages/renderer/README.md)。原 `src/lib/markdown/*` 只转发，保持旧应用与包的命令注册状态一致。完整Markdown/WYSIWYG编辑组件尚未整体迁为库，不把纯渲染器与完整编辑器混为一谈。

## 表格模型与纯函数合同

```js
// 表格内容继续使用本项目已有Markdown行内语义；cell源码编辑与渲染复用自研核心。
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
createHistory(initial, { limit = 100 } = {})
// history: { get current(), get canUndo(), get canRedo(), commit(next), undo(), redo(), reset(next) }
// return detached current snapshots; reset clears history; one commit is one undo transaction.
```

合并按行序保留所有非空content，使用换行分隔；拆分保留锚点的合并后内容，其余格恢复为空；undo可恢复各格原分布。不得用拆分冒充还原原分布。

## UI合同

`TableEditor` props：`value`（Table）、`onChange(next)`（宿主通知，不假定持久化）、`readonly=false`。公共 `flush()` 提交当前单元格草稿，`hasDraft()` 供宿主离开/保存检查。内部结构历史隔离于文档ID；外部同ID值变化遇到草稿需保留并提示，不能盲覆盖；载入不同表格用keyed实例避免串稿。

本切片保留单元格内Markdown源码输入与富文本渲染，提供格式插入按钮；完整所见即所得行内选区仍是后续能力，不宣称本轮已覆盖TB01全部。逐格编辑、行列增删移动、表头、列宽数值、合并拆分、TSV粘贴、撤销在Web验证；HTML表格粘贴由独立DOM适配解析为安全内容，不影响纯核心可在Node使用。HTML/TSV的字面星号、括号、反斜线会编码后按原文字显示，不误当作用户主动输入的Markdown格式。

示例应用由宿主负责显式保存/载入、文件导出；浏览器localStorage使用独立版本化key，错误与失败保草稿可见。真实notes.json及现有桌面组件保持现状。

## 验证

Node反向测试覆盖结构不变式、空白/越界/合并粘贴拒绝、撤销与JSON往返。浏览器验证真实组件编辑、矩形选择、合并拆分、TSV/HTML粘贴、保存重开和失败保草稿；桌面原生运行不作为本次放行条件。打包只在系统临时目录做本地pack检查，不发布。

| 验证入口 | 责任 |
| --- | --- |
| `packages/renderer/tests/markdown*.test.js` | 脱离宿主独立导入、原输出和转发身份 |
| `packages/renderer/tests/table-contract.test.js` | 结构/不可变/TSV/历史反例 |
| `packages/renderer/tests/document-session.test.js` | 文档兼容字段、代理快照、字面量、保存并发与失败 |
| `scripts/tests/renderer-web-dom.mjs` | 实际Svelte组件与Web宿主的浏览器交互 |
| `tests/frontend/` | 原应用保存、图片、导航等回归 |

`pnpm renderer:check`包含库及示例静态检查；`pnpm check`检查原应用兼容入口；`pnpm renderer:build`和`pnpm build`分别构建示例与原应用前端。实际测试结果与包验证归属[E-002](../STEPS.md#t-block-editor)。
