# @desk-tidy/renderer

Desk Tidy 自研的 Markdown 渲染器与结构化表格组件。纯 JavaScript 核心不依赖 DOM、Tauri、应用别名或第三方编辑器；Svelte 5 表格组件是可选入口。本仓库版本为 `0.1.0` 开发首版，尚未发布到 npm。

## 入口

| 入口 | 内容 | 运行条件 |
| --- | --- | --- |
| `@desk-tidy/renderer` | Markdown、表格、文档快照、保存会话 | 支持ES模块的现代Node/浏览器 |
| `@desk-tidy/renderer/markdown` | 原自研Markdown API与编辑辅助函数 | 无框架/DOM依赖 |
| `@desk-tidy/renderer/table` | 表格模型、不可变操作、TSV、历史 | 无框架/DOM依赖 |
| `@desk-tidy/renderer/svelte` | `TableEditor`、`DocumentEditor`、`MarkdownEditor` | 宿主使用Svelte 5与相应编译器 |

包保留源码与JSDoc类型；可选Svelte组件以源码发布，由宿主构建。当前没有另行承诺预编译UMD/Web Component产物。

```js
import {
  renderNoteMarkdown, createTable, setCellContent, mergeCells,
  createDocument, serializeDocument, parseDocument, renderDocument,
} from '@desk-tidy/renderer';

const html = renderNoteMarkdown('# 标题\n\n自己的 **渲染器**');
let table = createTable(3, 3);
table = setCellContent(table, 0, 0, '**计划**');
table = setCellContent(table, 0, 1, '内容不会丢失');
table = mergeCells(table, { top: 0, left: 0, bottom: 0, right: 1 });
const document = createDocument('一段原样保留的 Markdown');
document.blocks.push(table);
const restored = parseDocument(serializeDocument(document));
const documentHtml = renderDocument(restored);
```

`renderNoteMarkdown` 等旧入口保持原有语义；结构化表格额外使用 `renderTableInline` 支持反斜线字面量转义。`escapeTableLiteral` 把剪贴板中的普通文字转成不会误触发Markdown格式的单元格内容。

## Svelte组件

```svelte
<script>
  import { createTable } from '@desk-tidy/renderer';
  import { TableEditor } from '@desk-tidy/renderer/svelte';
  let table = $state(createTable(3, 3));
  let editor;
</script>

<TableEditor bind:this={editor} value={table}
  onChange={(next) => { table = next; }} />
```

`onChange(next)` 是**同步的内容接纳通知**，不是磁盘保存成功；宿主可以返回 `false` 或抛错拒绝，组件会保留草稿。保存按钮、切换文档和离开页面前调用 `editor.flush()`，仅当返回 `true` 才继续；`hasDraft()` 可检测未提交的单元格输入。外部同ID更新遇到草稿时显示冲突选择；切换不同文档建议使用按文档ID的 keyed 实例。

可选 `onDraftChange(dirty)` 通知宿主输入缓冲或IME组合是否尚未提交，用于及时显示“未保存”；不能仅靠 `onChange` 判断正在输入时的保存状态。

组件使用同一个DOM原位富文本输入，聚焦不替换输入框、不显示Markdown标记、不插入新的工具栏行。支持真实粗体/斜体/行内代码/链接与移除链接、Shift矩形选择、行列选择、右键/键盘菜单、复制/剪切/清空、行列插删移动与复制、表头、拖动/键盘/数值列宽、合并拆分、结构化剪贴板及撤销/重做。只读模式使用 `readonly`，保留相同盒模型和工具区占位。样式通过 `--table-accent`、`--table-border`、`--table-surface`、`--table-selected` 等变量定制，默认不修改宿主根主题。

Enter到下一行，Shift+Enter在格内换行，Tab到下一格（末格可新增行），首格Shift+Tab可离开表格。Escape或Ctrl/⌘+Enter提交并回到网格选择；文字选区保留原生复制/剪切，矩形选区复制表格。输入法组合期间的外部更新不会覆盖本地输入，需用户明确选择版本；等待剪贴板期间如果数据或选区变化则拒绝写入旧目标。

## 数据和操作合同

- 表格保存稳定的表格/行/列/单元格ID、列宽、表头、每格Markdown内容及跨度；被合并覆盖的位置是 `null`。`validateTable` 拒绝重叠、孤立覆盖位、重复ID及越界数据。
- 修改函数返回新表格，失败抛错且原表不变。`getCellAt` 返回脱离原表的副本；版本兼容的JSON扩展字段保留且深拷贝。
- 合并按行序汇总非空内容，包括仅有空白的内容；拆分保留锚点汇总内容，其余格为空。**撤销合并**才恢复原来每格的分布。
- 原矩阵API `pasteCells` 的终点可自动扩容；触及合并格、非法尺寸或超过上限时整次拒绝。合并格内部的插删与含合并格的行列移动仍明确拒绝，提示先拆分。
- 新增 `clearCells`、`duplicateRow`、`duplicateColumn`、`copyTableSelection`、`pasteTableSelection`。结构化粘贴允许完整覆盖已有合并格，部分覆盖仍拒绝；原矩阵API `pasteCells` 保留更保守的拒绝规则。复制行/列保留轴内跨度，跨复制轴的合并明确拒绝。
- `createHistory` 默认保留最多100次撤销及16MiB序列化估算预算；至少保留当前状态。该预算不是精确JS堆内存统计。
- `parseTsv` 保留空单元格、空行、引号内换行/Tab及前后文本空白；`toTsv` 导出的是每格**Markdown源码**，覆盖格输出空字段，不宣称为无损合并结构导出。结构保真使用JSON文档快照。
- 上限：500行、100列、20,000个网格位置、单格100,000字符、总内容1,000,000字符；列宽64–1200px。当前没有虚拟滚动或最大规模性能承诺。

文档外壳 `format=desk-tidy-renderer, version=1` 包含Markdown区块与结构化表格；未知区块原样保存，只读渲染提示暂不支持。`parseDocument` 拒绝未来版本、坏JSON与超过8MiB的文件，不自动修复或覆盖。这个外壳供库与示例使用，**没有迁移桌面应用的 notes.json**。

## 文档组件与纯结构操作

`DocumentEditor`接收`value: RendererDocument`、同步`onChange(next)`、`onDraftChange(dirty)`和`readonly`，暴露`flush(): boolean`、`hasDraft(): boolean`及异步`focus()`（进入首区块）。接入时按`document.id`设key，导航/切换阅读前flush；false/throw时保留草稿。该组件组合文字和表格，不持有数据库、路由或网络。

纯核心导出`insertDocumentBlock`、`replaceDocumentBlock`、`moveDocumentBlock`、`removeDocumentBlock`；全量校验并返回独立JSON快照，未知字段保留。组件支持上移/下移、添加、移除和最近一次移除的恢复，不宣称完整文档撤销栈。`MarkdownEditor`仍是源码编辑/预览，IME与宿主拒绝均保草稿；手动保存宿主可传`cancelable`保留取消/Escape，正式Web自动保存宿主不展示会误导为回退已保存内容的取消入口。

[正式Web宿主](../../apps/web/README.md)使用这套组件；demo的文字组件只作转发，避免第二套保存语义。

文档组件采用直接写作模式：空区可直接输入，非空正文点击/Enter编辑，离焦提交后预览；`/`仅在空文字区打开菜单，原位插入表格并保留空块ID/扩展。侧边菜单可选上下方插入与结构操作；Ctrl/⌘+Enter继续下一文字区，普通Enter仍是源码换行。`MarkdownEditor`的`seamless`选项开启此模式，`onInsert(anchor)`和`onContinue()`交给父级编排；原默认编辑模式保留。`TableEditor.focus()`聚焦首格，宿主先flush再导航。

## 保存由宿主负责

```js
import { createDocumentSession } from '@desk-tidy/renderer';
const session = createDocumentSession(document, {
  saved: false,
  save: async snapshot => { /* 写入宿主自己的存储；失败抛错或返回false */ },
});
session.update(nextDocument);
const ok = await session.save();
// ok=false时内容与dirty状态仍在；保存期间产生的新编辑不会被标记为已保存。
```

会话提供single-flight保存、明确拒绝/错误、脏状态和有修改时的载入保护，不内置网络或存储。Web示例使用独立localStorage key并提供JSON导入/导出，生产宿主应接入自己的持久化与资源解析。

## 当前边界

- 单元格已提供原位富文本编辑；完整文档跨块选择/拖拽、文档级统一事务历史仍未完成。内部内容继续序列化为原Markdown字段，不迁移数据格式。
- 表格HTML粘贴支持单张、非嵌套、跨度合法的表格，非法跨度/部分覆盖目标合并区原子拒绝；外部表格保留文字与基础格式，图片转替代文字。库自身复制额外带结构快照，以保留单元格扩展与合并信息；原目标行列设置不被粘贴随意覆盖。
- 单元格内的普通HTML片段经白名单序列化再插入，可保留允许的文字样式、链接和图片；普通文本按字面插入，不将其星号等误当成Markdown指令。不导入脚本或事件属性。
- 库不上传附件，不解析本机文件路径，不提供Go服务；原图像URL仍由宿主决定可达性。
- 已进行Web与纯核心验证，未据此宣称已完成桌面原生验证或正式发布。

仓库根目录入口：`pnpm renderer:dev`、`pnpm renderer:test`、`pnpm renderer:check`、`pnpm renderer:test:browser`、`pnpm renderer:test:inline`、`pnpm renderer:test:safety`、`pnpm renderer:build`。三组浏览器入口分别覆盖Web宿主、原位富文本、异步/IME/拒绝提交反例，复用现有Playwright/Chrome，不自动安装依赖。示例构建缓存和产物写入系统临时目录。
