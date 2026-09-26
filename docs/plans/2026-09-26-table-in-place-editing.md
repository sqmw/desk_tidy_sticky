# 表格原位编辑与单元格操作：E-003 合同

归属 [T-BLOCK-EDITOR@v3 / S6](../STEPS.md#t-block-editor)。用户反馈进入编辑导致表格尺寸变化，并要求完善单元格操作；这是本轮已授权修复。纯自研、Web验证、原笔记存储不迁移。

## 范围与验收

1. 单元格始终使用同一个富文本DOM，聚焦只启用光标/焦点，不切换成textarea或暴露Markdown标记。不通过固定高度裁掉长文来掩盖跳动；只有内容真实变化、换行或用户调整尺寸才允许自然增高。
2. 格式工具区不随聚焦插入新行；阅读/编辑使用相同padding、字体、最小高度及列宽。空格、长文本、粗斜体、链接、合并单元格切换无内容变化时，table及相邻行的bounding box偏差不超过1 CSS px。
3. 支持真实行内粗体/斜体/代码/链接操作、中文输入法及保存重开。只把允许的DOM结构序列化到现有单元格Markdown，不引入第三方编辑器或新持久化格式。
4. 补齐常用操作：右键/键盘菜单、选区复制/剪切/清空、整行/整列选择、复制行列、拖调列宽、合理的Enter/Tab/方向键与撤销。选择操作与文字选择有明确边界，复制/剪切失败不删除原文。
5. 对合并区操作有明确语义：复制时须完整覆盖合并格；粘贴只覆盖完整目标区域，不支持的部分覆盖原子拒绝；每个结构动作可一次撤销，失败保草稿。

## 并行接口 r6

独立worktree分工，Parent唯一集成者。富文本单元格分工只写 `src/svelte/RichTableCell.svelte` 和 `src/svelte/inline-dom.js`（必要纯辅助文件先向Parent报告）；纯表格分工只写 `src/table/selection-operations.js`、公共table/index新增导出和对应测试。Parent负责TableEditor/Toolbar、菜单/剪贴板协调、浏览器测试与文档。

### RichTableCell

Props：`content: string`（当前展示内容）、`readonly=false`、`label: string`、`position: string`（row:column）、`tabindex=0`、`onFocus(): boolean|void`、`onInput(markdown): void`、`onKeydown(event): void`、`onPointerdown(event): void`、`onContextmenu(event): void`。同一contenteditable元素持续存在，父级不再将其替换成不同尺寸的编辑控件。

Exports：`focus(where?: 'start'|'end')`、`format(kind:'bold'|'italic'|'code'|'link', href?:string)`、`insertText(text)`、`read():string`、`hasTextSelection():boolean`、`isAtBoundary(direction:'start'|'end'):boolean`。格式操作触发onInput；焦点/回显不主动重写DOM或归一持久化文本。父级在内容未实际变化时不flush为新值；外部冲突由TableController保留并显式处理。组件采用统一盒模型，样式仅因focus增加不占布局的outline。

r7整合补充：`onInput`可返回false，子组件还原该格DOM；父级同时核对cell.id与草稿归属。`onCompositionChange`报告尚未产生最终字符串的IME状态，`onHistory`统一接管原生history输入事件。TableEditor新增可选`onDraftChange`，使宿主在未flush时也能正确显示未保存状态。异步剪贴板与拖动列宽在提交前核对原目标和内容，不写入已经变化的位置。

### 纯操作

`clearCells(table, rect)`、`duplicateRow(table,index)`、`duplicateColumn(table,index)`、`copyTableSelection(table,rect)`、`pasteTableSelection(table,row,column,source)`：全部验证后返回独立新对象，失败原表不变，扩容守现有限额，新生成位置ID不得重复。复制/粘贴完整保留合并结构、单元格内容与JSON扩展；复制行若跨行合并、复制列若跨列合并明确拒绝。粘贴仅当目标范围完整覆盖既有合并格时允许覆盖，部分碰撞拒绝。

## 测试与边界

沿用E-002保存失败、未知字段、撤销、剪贴板字面量等底线；新增几何不变、真实富文本输入与格式/选区、右键操作、剪切失败、拖调列宽及合并剪贴板的浏览器反例。不执行桌面原生、Go Server或npm发布。本轮只推进S6中的表格部分，不把整个文档跨块编辑宣称完成。
