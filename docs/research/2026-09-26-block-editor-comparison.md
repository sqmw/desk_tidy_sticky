# 共用编辑核心：Notion / AppFlowy 差距调研

核实日期：2026-09-26。归属 [T-BLOCK-EDITOR@v2 / S1](../STEPS.md#t-block-editor)；落地方向见[共用核心与增强表格方案](../plans/2026-09-26-shared-block-editor.md)。用户要求由 Agent 调研功能差距并提出增强清单，不要求用户先枚举功能。

## 1. 比较口径

- 本项目：`aa3291a` 下当前源码；现有通知/平台未提交改动与本调研无关。
- Notion：当日官方帮助及 API 文档，代表产品声明；未登录账户逐项操作。
- AppFlowy：特指官方 **AppFlowy-Web 主文档编辑器** `10e79e3cb8b697d6a1939fca7cec5eef336a3d6d` 的定向源码，不能外推为 Flutter 客户端或所有版本。
- 官方独立 `AppFlowy-Web-Editor` / `@appflowyinc/editor` 是另一个对象，固定源码 `cf3299203601fde9bd094644ed77820d8e5d4206`；其组件边界另列。
- BlockNote / Tiptap 仅用作增强表格的实现能力参照，不代表本轮改用它们，也不据文档命令存在宣称完整 UI 或许可已验收。
- “缺失”表示当前未提供该功能，不自动判为 Bug；“未核实”不能写成不支持。调研建议不自动成为已冻结的交付范围。

## 2. 当前项目与 Notion 的块编辑差距

当前不是完整块编辑器：正文权威仍是 `Note.text` Markdown 字符串，块是按行派生的单层视图，编辑时打开一个 textarea。来源：[模型](../../src-tauri/src/notes/model.rs)、[parser](../../src/lib/markdown/blocks/block-parser.js)、[编辑组件](../../src/lib/components/note/BlockNoteContent.svelte)。

| 比较维度 | 本项目实情 | Notion 官方能力 [N1/N2] | 本轮建议 |
| --- | --- | --- | --- |
| 基础块 | 段落、标题、Todo、列表、引用、代码、表格、图片、分割线共10类 | 同类基础块，另有折叠、Callout等 | 保住旧内容，再补折叠/Callout；无需追齐全部嵌入类型 |
| 所见即所得编辑 | 阅读HTML与Markdown textarea切换；选区不是同一模型 | 在内容内直接编辑、行内格式操作 | 共用核心优先承接，避免两端重新做选区 |
| 创建/转换 | 少量 `@` 命令与 `/todo`，同类模板追加 | `/`菜单、类型转换、复制和删除 | 建统一块菜单与键盘入口 |
| 跨块选择 | 只有阅读态原生选择和当前textarea选区 | 跨块文字/整块选择与批量操作 | 区分文字选区、块选区，保证复制和删除可撤销 |
| 重排/嵌套 | 无块拖拽；列表缩进文本不等于持久化块树 | 块拖拽、嵌套与键盘移动 | 块移动和列表嵌套进入共同语义 |
| 稳定块身份 | ID由类型、行号、内容hash派生 | 提供块链接 | 新核心需要稳定ID；渲染变化不能让引用指向别块 |
| 撤销/重做 | 无应用级事务历史；textarea行为不能覆盖跨块结构操作 | 文档编辑的撤销/重做 | 文字、分块、移动和表格操作共用历史边界 |
| 图片与宿主一致性 | 贴纸接了粘贴保存回调，工作台inspector未接；并非所有入口等价 | 本轮不比较其上传后端 | 把图片回调列为宿主合同，逐入口验收 |
| 保存失败/草稿 | 有旧正文基线、拒绝过期写入、失败保草稿与导航保护 | 不对闭源实现作内部机制推断 | 这是已有底线，替换核心必须继承 |

上述差距集中在**编辑模型和操作完整性**，不是再添加几个渲染分支。源码：[命令目录](../../src/lib/markdown/command-catalog.js)、[结构操作](../../src/lib/markdown/blocks/block-ops.js)、[保存边界](../../src/lib/note/text-commit.js)、[工作台装配](../../src/lib/components/workspace/WorkspaceNoteInspector.svelte)。

## 3. 普通文档表格的对照

| 能力 | 本项目 | Notion普通表格 [N3/N4/N5] | AppFlowy-Web `simple_table` [A1–A5] |
| --- | --- | --- | --- |
| 单元格直接编辑 | 整表Markdown源码编辑 | 支持 | 支持，单元格可含子块 |
| 行列插删/复制/清空 | 手动改pipe文本 | 有插删与重排 | 菜单已有插删、复制、清空 |
| 表头行/列 | 首行固定表头 | 两者均有 | 两者均有 |
| 列宽/适应页面 | 无可操作宽度模型 | 拖调、适应页面 | 拖调、均分、页宽，写回模型 |
| 富文本/颜色 | 可渲染行内Markdown与安全span，缺单元格工具 | rich-text及文字/背景颜色 | 富文本、颜色、对齐已有 |
| 行列重排 | 无 | 指南说明拖拽 | 底层函数存在；定向源码未确认UI入口 |
| 合并/拆分 | 无 | **当前已支持** | 当前cell渲染跨度固定为1 |
| 多格粘贴 | 无专用表格处理 | 帮助明确限制一次粘贴多个普通表格单元格 | 已有TSV/HTML邻格粘贴，但有截断/规范化边界 |
| 网格键盘操作 | Tab用于源码缩进 | 指南明确Tab换格 | 需进一步DOM验证选区、移动和边界组合 |
| 精确行高/任意嵌套内容 | 无结构化支持 | 本轮未核实 | 不作完整交互支持承诺 |

**两项不能写错的结论：** Notion的合并/拆分已不是缺失项；AppFlowy-Web并非没有多格粘贴。可做的增强重点是**操作无损、范围扩展、合并与粘贴组合、撤销及保存后的保真**。

AppFlowy-Web 的邻格粘贴源码会过滤空行，文本做trim，超出现有行列时跳过；HTML邻格路径提取纯文本。这与“把每格内容原样放到目标网格并可撤销”不同。[A2]。HTML作为新表格插入则有保留行内格式的另一条路径，[A3]；不能把两条路径混为一谈。

本项目表格解析也有可复用的边界样本：[renderer](../../src/lib/markdown/renderer.js)的 `tryRenderTable` 接受冒号对齐但输出不带对齐，直接按 `|` 分列；超出表头的字段会在展示中忽略但源码仍在；`@table 1x1` 的单列表不能被当前解析器识别。它们作为新核心兼容样本登记，本轮不顺手改旧代码。

## 4. 普通表格与数据库能力分别列账

Notion数据库把每条记录当作页面，表格只是视图之一；类型化属性、筛选排序、多视图、关系/汇总和公式属于这一层。[N6/N7/N8]

当前共用编辑核心需要的是可嵌在正文中的**增强文档表格**。数据库的计算、关系和多视图另列候选，不能因用户说“增强表格”便自动纳入完整数据库产品。普通网格的行列有视觉顺序；记录集合的排序/筛选则改变视图，合并单元格与这种视图模型有不同约束。

参考实现证明某些需求可以落到显式模型：[BlockNote表格](https://www.blocknotejs.org/docs/features/blocks/tables)支持表头、单元格颜色与合并/拆分选项，模型含列宽、跨度和行内内容；[Tiptap表格](https://tiptap.dev/docs/editor/extensions/nodes/table)提供行列、合并/拆分、表头和导航命令，其[表格UI](https://tiptap.dev/docs/ui-components/node-components/table-node)还展示移动、对齐与选区。它们仅作能力/合同参照，不推断AppFlowy可以直接调用，也未审核全部UI组件的许可和套餐。

## 5. 官方AppFlowy的两个不同复用边界

| 候选 | 已确认事实 | 尚未解决的问题 |
| --- | --- | --- |
| 主Web文档核心 | React/Slate + 本地Y.Doc；编辑层的 `withYjs.connect()` 注册本地观察者，不在该层创建网络连接；已有富文本、历史及更完整的表格 | 不提供独立组件包；Element/Context导入页面、数据库、AI、上传等接口，样式有全局作用域。要抽出依赖闭包、保存适配及资源边界 |
| 独立 `@appflowyinc/editor` | `EditorData=EditorNode[]`，通过initialValue/onChange进出全量JSON；主Web确实把它用于Quick Note；npm 0.1.13对应2025-07-01的固定源码 | 不等同主文档核心；嵌套非表格节点的data转换有丢字段路径，Markdown导入过滤空表格单元格；固定列宽/跨度，主题/CDN/链接预览有宿主与外部依赖 |

主Web源码：[主编辑入口](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/CollaborativeEditor.tsx#L259-L278)、[本地Yjs绑定](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/application/slate-yjs/plugins/withYjs.ts#L231-L266)、[宿主接口](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/EditorContext.tsx#L75-L130)、[Quick Note实际使用](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/quick-note/Note.tsx#L160-L167)。

独立包源码：[转换](https://github.com/AppFlowy-IO/AppFlowy-Web-Editor/blob/cf3299203601fde9bd094644ed77820d8e5d4206/src/lib/transform.ts#L27-L58)、[Table](https://github.com/AppFlowy-IO/AppFlowy-Web-Editor/blob/cf3299203601fde9bd094644ed77820d8e5d4206/src/components/element/Table.tsx#L15-L41)、[Markdown导入](https://github.com/AppFlowy-IO/AppFlowy-Web-Editor/blob/cf3299203601fde9bd094644ed77820d8e5d4206/src/lib/mdast.ts#L309-L329)、[npm元数据](https://registry.npmjs.org/@appflowyinc/editor/latest)。以上是静态路径证据，尚未通过本项目双宿主运行。

主Web许可证为[AGPLv3](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/LICENSE)；独立包README/package/npm声明MIT，但本轮未找到独立LICENSE正文。复用时必须逐来源处理；不得把主Web的表格复制进独立包后按MIT统一声明。这里不作衍生作品法律结论。

**建议优先验证主Web文档核心，独立包作为对照。** 依据是用户要补齐完整块操作和增强表格，主核心更接近所需语义；独立包虽然装配较小，但数据转换、表格与离线边界会带来重建成本。这个优先级是工程建议，不是正式引入或迁移批准；失败退出条件见方案。

## 6. 官方来源索引

- N1 [Notion写作与编辑](https://www.notion.com/help/writing-and-editing-basics)：块菜单、转换、选择和拖拽。
- N2 [Notion键盘操作](https://www.notion.com/help/keyboard-shortcuts)：多块/文字操作与撤销。
- N3 [Notion普通表格帮助](https://www.notion.com/help/columns-headings-and-dividers#simple-tables)：宽度、表头、合并/取消合并、多格粘贴限制。关于合并后的文字顺序/格式与撤销，不从说明推断已实测。
- N4 [Notion普通表格与数据库](https://www.notion.com/help/guides/simple-tables-vs-databases)：行列操作、Tab与用途边界。
- N5 [Notion表格行API](https://developers.notion.com/reference/block#table-rows)、[rich-text](https://developers.notion.com/reference/rich-text)：单元格富文本表示；API形状不证明全部UI细节。
- N6 [Notion数据库概念](https://www.notion.com/help/intro-to-databases)、[属性](https://www.notion.com/help/database-properties)。
- N7 [Notion视图/筛选/排序](https://www.notion.com/help/views-filters-and-sorts)。
- N8 [Notion公式](https://www.notion.com/help/formulas)、[关系与汇总](https://www.notion.com/help/relations-and-rollups)：不等同于电子表格任意A1坐标公式。
- A1 [AppFlowy cell跨度](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/components/blocks/simple-table/SimpleTableCell.tsx#L54-L55)。
- A2 [AppFlowy粘贴](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/plugins/withPasted.ts#L62-L82)：同文件177、202、216、253行为边界。
- A3 [AppFlowy新表格HTML解析](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/parsers/table-parser.ts#L95-L108)。
- A4 [AppFlowy表格菜单](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/components/blocks/simple-table/SimpleTableContextMenu.tsx#L425-L536)。
- A5 [AppFlowy重排行列底层](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/application/slate-yjs/utils/simple-table-operations.ts#L615)：另见662行；未据此宣称拖拽UI已验收。

## 7. 本轮证据边界

当前源码分工运行14项既有前端回归（保存/导航/图片URL/导入刷新）全通过；只证明已有底线可复用。未安装候选组件、未编译AppFlowy、未运行浏览器/原生双宿主、新表格或新存储迁移。后续功能完成与否必须按同一核心、同一输入和实际保存重开证据判断。

实际命令：`node --test tests/frontend/review-editor-safety.test.js tests/frontend/workspace-navigation.test.js tests/frontend/markdown-image-url.test.js tests/frontend/markdown-import-refresh.test.js`。Parent与两个只读分工复核方案，修正TB06文本空白与TB09保真导出/Markdown降级的验收歧义；保留所有尚未运行的边界。
