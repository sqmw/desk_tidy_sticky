# @desk-tidy/renderer

Desk Tidy 自研的 Markdown 渲染器与结构化表格组件。纯 JavaScript 核心不依赖 DOM、Tauri、应用别名或第三方编辑器；Svelte 5 表格组件是可选入口。本仓库版本为 `0.1.0` 开发首版，尚未发布到 npm。

## 入口

| 入口 | 内容 | 运行条件 |
| --- | --- | --- |
| `@desk-tidy/renderer` | Markdown、表格、文档快照、保存会话 | 支持ES模块的现代Node/浏览器 |
| `@desk-tidy/renderer/markdown` | 原自研Markdown API与编辑辅助函数 | 无框架/DOM依赖 |
| `@desk-tidy/renderer/table` | 表格模型、不可变操作、TSV、历史 | 无框架/DOM依赖 |
| `@desk-tidy/renderer/svelte` | `TableEditor` | 宿主使用Svelte 5与相应编译器 |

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

组件提供逐格Markdown输入和富文本渲染、格式插入按钮、Shift矩形选择、Tab导航、行列插删移动、表头、列宽数值调整、合并拆分、TSV/HTML表格粘贴与撤销/重做。只读模式使用 `readonly`。样式通过 `--table-accent`、`--table-border`、`--table-surface`、`--table-selected` 等变量定制，默认不修改宿主根主题。

## 数据和操作合同

- 表格保存稳定的表格/行/列/单元格ID、列宽、表头、每格Markdown内容及跨度；被合并覆盖的位置是 `null`。`validateTable` 拒绝重叠、孤立覆盖位、重复ID及越界数据。
- 修改函数返回新表格，失败抛错且原表不变。`getCellAt` 返回脱离原表的副本；版本兼容的JSON扩展字段保留且深拷贝。
- 合并按行序汇总非空内容，包括仅有空白的内容；拆分保留锚点汇总内容，其余格为空。**撤销合并**才恢复原来每格的分布。
- 粘贴终点可自动扩容；触及合并格、非法尺寸或超过上限时整次拒绝。合并格内部的插删与含合并格的行列移动首版明确拒绝，提示先拆分。
- `createHistory` 默认保留最多100次撤销及16MiB序列化估算预算；至少保留当前状态。该预算不是精确JS堆内存统计。
- `parseTsv` 保留空单元格、空行、引号内换行/Tab及前后文本空白；`toTsv` 导出的是每格**Markdown源码**，覆盖格输出空字段，不宣称为无损合并结构导出。结构保真使用JSON文档快照。
- 上限：500行、100列、20,000个网格位置、单格100,000字符、总内容1,000,000字符；列宽64–1200px。当前没有虚拟滚动或最大规模性能承诺。

文档外壳 `format=desk-tidy-renderer, version=1` 包含Markdown区块与结构化表格；未知区块原样保存，只读渲染提示暂不支持。`parseDocument` 拒绝未来版本、坏JSON与超过8MiB的文件，不自动修复或覆盖。这个外壳供库与示例使用，**没有迁移桌面应用的 notes.json**。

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

## 首版边界

- 单元格仍以Markdown源码编辑，尚非完整所见即所得富文本选区；没有完整跨块选择/拖拽、文档级统一事务历史。
- HTML粘贴只处理一张未合并、未嵌套表格；保留文字与基础格式，图片转替代文字，其他样式显式说明降级；不导入脚本或事件属性。
- 库不上传附件，不解析本机文件路径，不提供Go服务；原图像URL仍由宿主决定可达性。
- 已进行Web与纯核心验证，未据此宣称已完成桌面原生验证或正式发布。

仓库根目录入口：`pnpm renderer:dev`、`pnpm renderer:test`、`pnpm renderer:check`、`pnpm renderer:test:browser`、`pnpm renderer:build`。浏览器测试复用现有Playwright/Chrome，环境变量沿用项目测试说明；不自动安装依赖。示例构建缓存和产物写入系统临时目录。
