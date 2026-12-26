# @desk-tidy/renderer

Desk Tidy 自研的 Markdown 渲染器与结构化表格组件。纯 JavaScript 核心不依赖 DOM、Tauri、应用别名或第三方编辑器；Svelte 5 表格组件是可选入口。本仓库版本为 `0.1.0` 开发首版，尚未发布到 npm。

## 入口

| 入口 | 内容 | 运行条件 |
| --- | --- | --- |
| `@desk-tidy/renderer` | 根汇总入口（文档、表格、Markdown、多媒体、主题、块模型） | 支持 ES 模块的现代 Node / 浏览器 |
| `@desk-tidy/renderer/document` | 文档外壳、纯结构操作、文档历史、保存会话与静态渲染 | 无框架 / DOM 依赖 |
| `@desk-tidy/renderer/block-document` | Notion 式行级块解析/序列化与多块原子操作 | 无框架 / DOM 依赖 |
| `@desk-tidy/renderer/markdown` | 纯核心 Markdown 解析/渲染（`renderMarkdown`）、安全 URL 校验与隔离命令扩展器 | 无框架 / DOM 依赖 |
| `@desk-tidy/renderer/table` | 结构化表格模型、不可变操作、TSV 与历史 | 无框架 / DOM 依赖 |
| `@desk-tidy/renderer/media` | 媒体模型、上传安全嗅探校验、`MediaStore` 契约与 URL 引用缓存 | 无框架 / DOM 依赖 |
| `@desk-tidy/renderer/theme` | 双轴配色与排版渲染风格引擎、WCAG 对比度与 JSON 导入导出 | 无框架 / DOM 依赖 |
| `@desk-tidy/renderer/svelte` | `DocumentEditor`、`TableEditor`、`BlockEditor`、`ThemePicker`、`MediaBlock`、`MediaInsertDialog`、`ToggleBlock` | 宿主使用 Svelte 5 与相应编译器 |
| `@desk-tidy/renderer/styles.css` | 静态/SSR `renderDocument()` HTML 输出配套样式与行内色板 | 纯 CSS，可选导入 |

包通过 `@sveltejs/package` 构建输出 `dist/`（含完整 `.d.ts`/`.svelte.d.ts` 类型声明与标准 Svelte 5 组件源码）并通过 `publint --strict` 校验，可脱离原仓库独立安装与构建。当前没有另行承诺预编译 UMD/Web Component 产物。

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

`renderDocument()` 内部使用确定性的 `renderMarkdown()`（不执行桌面便签的 `@time`/`@table` 宏展开，URL 校验默认拦截 `file://`、`asset://` 与 `data:image/svg+xml`）；`renderNoteMarkdown` 与 `createCommandExpander()` 保留桌面兼容语义。结构化表格额外使用 `renderTableInline` 支持反斜线字面量转义，`escapeTableLiteral` 把剪贴板中的普通文字转成不会误触发 Markdown 格式的单元格内容。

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

组件使用同一个DOM原位富文本输入，聚焦不替换输入框、不显示Markdown标记、不插入新的工具栏行。支持真实粗体/斜体/下划线/删除线/行内代码/链接与移除链接（含 `Ctrl/⌘+B/I/U/E/K` 与 `Ctrl/⌘+Shift+X`）、鼠标跨格矩形拖选（双门控保留格内文字选区）、`Shift + 点击` / `Shift + 方向键`（单步跨过合并格）、行列胶囊手柄拖动与 `Shift` 锚定扩选、右下角扩展圆点（含触屏与窄屏自动横向滚动）、融合选区外框与就近合并胶囊条（`TableSelectionBar`）、右键/键盘菜单（激活时将“合并选区”/“拆分单元格”置顶）、复制/剪切/清空、行列插删移动与复制、表头、按非合并行分段的拖动/键盘/数值列宽、合并拆分、结构化剪贴板及撤销/重做。只读模式使用 `readonly`，保留相同盒模型和工具区占位。样式通过 `--table-accent`、`--table-border`、`--table-surface`、`--table-selected` 等变量定制，默认不修改宿主根主题。

表格渐进路线（当前已交付 Stage 1，未变更 `Table` v1 schema）：Stage 2 规划单元格对齐/垂直对齐、单元格背景色、表尾合计与行列拖拽重排；Stage 3 规划公式/轻量排序筛选、表头冻结与大表虚拟滚动。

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

文档外壳 `format=desk-tidy-renderer, version=1` 包含 Markdown 区块、结构化表格、多媒体区块（`type: 'media', version: 1`）与递归折叠块（`type: 'toggle', version: 1`）；未知区块原样保存，只读渲染提示暂不支持。`parseDocument` 拒绝未来版本、坏 JSON、超限（总块数 500、嵌套深度 6 层）与超过 8MiB 的文件，不自动修复或覆盖。这个外壳供库与示例使用，**没有迁移桌面应用的 notes.json**。

## 文档组件与纯结构操作

`DocumentEditor`接收`value: RendererDocument`、同步`onChange(next)`、`onDraftChange(dirty)`和`readonly`，暴露`flush(): boolean`、`hasDraft(): boolean`及异步`focus()`（进入首区块）。接入时按`document.id`设key，导航/切换阅读前flush；false/throw时保留草稿。该组件组合文字和表格，不持有数据库、路由或网络。

纯核心导出`insertDocumentBlock`、`replaceDocumentBlock`、`moveDocumentBlock`、`removeDocumentBlock`；全量校验并返回独立JSON快照，未知字段保留。组件支持上移/下移、添加、移除和最近一次移除的恢复。

文档级统一事务历史由`createDocumentHistory`提供：文字编辑、表格编辑与区块插入/移动/移除按接受顺序进入同一条撤销栈，一次撤销跨区块种类回退；相同内容重复提交不入栈，非法文档整次拒绝且不破坏已有撤销/重做，默认保留100次事务与16MiB序列化预算。`DocumentEditor`持有该历史，暴露`undo()`、`redo()`与`historyState()`，键盘Ctrl/⌘+Z、Ctrl/⌘+Shift+Z（或Ctrl+Y）与表格工具栏共用同一路径，不再在正文顶部插入撤销/重做按钮条；表格的撤销委托给文档层，不再各记一份。宿主以`onChange`返回`false`或抛错拒绝时，历史光标不动；外部载入/更新开启新栈，撤销不跨越其他写入者的版本。纯核心宿主可先读`undoTarget`/`redoTarget`征得接受，再调用`undo()`/`redo()`。`MarkdownEditor`仍是源码编辑/预览，IME与宿主拒绝均保草稿；手动保存宿主可传`cancelable`保留取消/Escape，正式Web自动保存宿主不展示会误导为回退已保存内容的取消入口。

任意 Svelte 5 宿主均可通过工作区或 npm 依赖直接消费上述公共入口；组件内部通过 `$props.id()`、引用计数高亮、聚焦级表格选区监听、Body Portal 浮层（支持 `--renderer-z-toolbar`/`--renderer-z-menu`/`--renderer-z-popover`/`--renderer-z-drawer`/`--renderer-z-context` 覆写）以及根节点自声明 `data-render-*` 属性实现多实例同页隔离与宿主 CSS 免疫；`DocumentEditor` 仅对正文区块做指纹对比，宿主外部修改 `doc.title` 不会重置正文撤销栈。

文档组件采用直接写作模式：空区可直接输入，非空正文点击/Enter编辑，离焦提交后预览；`/`仅在空文字区打开菜单，原位插入表格并保留空块ID/扩展。侧边菜单可选上下方插入与结构操作；Ctrl/⌘+Enter继续下一文字区，普通Enter仍是源码换行。`MarkdownEditor`的`seamless`选项开启此模式，`onInsert(anchor)`和`onContinue()`交给父级编排；原默认编辑模式保留。`TableEditor.focus()`聚焦首格，宿主先flush再导航。

跨块选择与拖拽：拖动手柄排序（落点线指示插入位置），Shift+点击手柄按范围多选，Ctrl/⌘+点击逐个增减，Ctrl/⌘+A全选，Esc取消；选中后Delete批量删除、Ctrl/⌘+D批量复制、Alt+↑/↓整体移动，每次操作都是统一历史里的一条事务。纯核心对应`blockSelectionRange`、`moveDocumentBlocks`、`removeDocumentBlocks`、`duplicateDocumentBlocks`；复制表格时行/列/单元格身份全部换新。点击进入区块内容会清除选区，外部载入同样清除。

## BlockEditor（Notion式块编辑，E-007）

旧的单活动块Markdown源码编辑（`MarkdownEditor` seamless）已判定失败并弃用：一个Markdown区就是一整段源码，不可能有Notion手感。`BlockEditor`按Notion块模型重做：每行一个块（段落/标题/无序/有序/待办/引用/提示框/代码/分割线），contenteditable所见即所得，Enter拆块、空列表项Enter退出列表、行首Backspace先降级再合并、Tab/Shift+Tab缩进、上下键跨块移动、Markdown快捷语法（`# `、`- `、`1. `、`- [ ] `、`> `、`---`、```` ``` ````）即时转换、`/`斜杠菜单（可过滤）、手柄菜单Turn into/删除、拖拽排序与跨块多选、多行粘贴自动拆块、块内Ctrl/⌘+Z走文档级统一历史。

- **多行/跨块拖选与外层跨行大六点手柄**：无论起点是编辑态还是静态块，块内水平拖选保留原生文字选区，越出当前行边界即自动提升为连续块选区（不丢编辑草稿）；也支持 `Shift+点击`、两段式 `Ctrl/⌘+A`、`Shift+↑/↓` 边界扩展，以及单行手柄双击或菜单项「选中连续同类（共 N 项）」一键选中整组同类型连续块。多选态隐藏逐行小手柄，在左侧留白沿选中块全高渲染外层大六点胶囊手柄（`.group-handle`/`.group-grip`）与计数徽章，支持整组原子拖拽排序（落回选区自身为安全空操作）、点击打开批量菜单（批量完成待办、增减缩进、上下移动、批量转换类型、复制为 Markdown、创建副本、批量删除）及单步 `Ctrl/⌘+Z` 撤销。
- **富文本浮动格式条与中文斜体修复**：`TextSelectionToolbar` 覆盖静态/编辑态拖选、双击、三击与键盘选区，提供区块类型切换、粗体（`B`）/斜体（`I`）/下划线（`U`，安全无属性 `<u>`）/删除线（`S`，`~~...~~`）/行内代码（`</>`）、一键高亮（`🖍`）、文字颜色与高亮双区面板（`A ▾`，基于 `src/inline-palette.js` 的 6 组明暗双态 WCAG AA 语义色板 `rt-c-*` / `rt-bg-*`，随亮/暗主题自动切换）、内联链接编辑与清除格式（快捷键 `Ctrl/⌘+B/I/U/E/K`、`Ctrl/⌘+Shift+X/H`、`Ctrl/⌘+\`）。组件内部显式声明 `font-synthesis: weight style`，修复宿主 `:root { font-synthesis: none }` 导致中文字体斜体无效的问题。
- **纯核心模块**：`src/block-document.js` 提供 `parseBlocks`/`serializeBlocks`（显式空段落无损往返且兼容普通单空行/POSIX 末尾换行）、`splitBlock`/`mergeBlockBackward`（保护 `code`/`raw` 块不被退格误删）/`mergeMarkdownSectionsBackward`（相邻 Markdown 区块跨区退格合并）/`convertBlock`/`indentBlock`/`markdownShortcut` 与多块原子操作 `moveBlocks`/`shiftBlocks`/`convertBlocks`/`indentBlocks`/`setTodosChecked`/`findContiguousSameTypeRun`；`src/inline-palette.js` 提供冻结的语义行内色板定义。存储仍为 Markdown（以行内 HTML 标记开头的段落正确解析为 `paragraph` 而非 `raw`），Markdown 表格与块级 HTML 以 `raw` 块原样保留。`DocumentEditor` 的 Markdown 区已接入 `BlockEditor`，支持跨相邻文字区块无缝退格合并、空行一步撤销、`table`/`media` 下方空行安全删除（连按防误删）与跨区上下键导航，斜杠菜单支持插入结构化表格与多媒体。

与Notion的剩余差距（未做）：文字块与表格块尚未统一成同一列表（跨区拖拽/多选仍分层）、分栏/子页面等块类型、块评论与提及、触摸拖拽、浏览器真实手感回归（IME/光标/粘贴）待本机验证。

编辑态粒度原则（E-008，用户体验第一）：只有正在编辑的最小块进入编辑状态，其余内容保持静态渲染。BlockEditor默认所有块为静态HTML，点击（非拖选）才把单个块切为contenteditable并把光标落在点击处，失焦/Esc立即恢复静态；占位符只出现在活动空块，手柄只出现在悬停/活动行，代码块未激活时为静态pre。DocumentEditor不再给Markdown区叠加外层手柄，也不在正文顶部渲染撤销/重做按钮（撤销/重做走Ctrl/⌘+Z快捷键与组件API，仅跨块多选时出现选区操作条）。TableEditor去掉外部Excel式行列标条，改为与文档正文同轴满宽（超出容器时自动横向滚动）、列分割线全高直拖改宽，仅对悬停/活动/选中的行列在表内边缘呈现极简胶囊手柄；聚焦工具栏紧凑浮于表格上方留白内（不遮挡相邻段落、不跳版），提示信息以自动消隐轻状态条显示，未聚焦时就是一张与标题和正文严格对齐的干净表格。

## 可定制主题与排版风格系统（`@desk-tidy/renderer/theme`）

渲染器提供独立的纯核心双轴主题模块（`src/theme.js`，零 DOM / Svelte 依赖），把**纸面配色（Palette）**与**排版渲染风格（RenderStyle）**严格解耦，通过根节点作用域 CSS 变量（`--renderer-*`）与 `data-render-*` 属性驱动全部编辑组件，不修改 `:root`，多个编辑器实例可在同一页面使用不同配色与排版风格。

- **轴 1｜4 套内置排版渲染风格（`RENDER_STYLE_PRESETS`）**：`clean`（清简·现代克制默认）、`editorial`（书卷·衬线章题/大引号/三点星标/学术三线表）、`magazine`（专栏·左色条标题/柔和引用卡/圆点徽章/终端顶栏代码块/荧光底纹粗体）、`docs`（研报·底线标题/极细书线/顶栏代码块/斑马纹表格/细框行内代码）。支持对 12 类块级与行内元素（标题/引用/无序/有序/待办/提示框/代码块/分割线/表格/行内代码/链接/粗体）及版面密度逐项覆写，所有装饰隔离在 `contenteditable` 外部的 `aria-hidden` 兄弟槽位中，确保视图态与编辑态零跳动且不污染 Markdown 原文。
- **轴 2｜5 套内置纸面配色（`RENDERER_THEMES`，全部通过 WCAG 2.1 AA 对比度单测校验）**：`sage`（静林·浅色默认）、`paper`（素笺·温润米纸）、`ink`（墨白·高对比冷灰）、`pine`（深林·深色松绿）、`midnight`（夜墨·深色石墨）。配色与排版风格完全正交，任意 5×4 组合自动和谐且切换配色零版面抖动。
- **核心接口**：`RENDERER_THEMES`、`RENDER_STYLE_PRESETS`、`THEME_ELEMENT_SPECS`、`getRendererTheme(id)`、`getRenderStyle(id)`、`createRendererTheme({ base, style?, name?, tokens?, elements? })`（严格校验并冻结）、`resolveRendererTheme(input)`（容错解析）、`themeToCssVars(theme)`、`themeToStyleString(theme)`、`themeToDataAttrs(theme)`、`serializeRendererThemeJson(theme)`、`parseRendererThemeJson(json)`、`contrastRatio(fg, bg)`。所有 token 与元素枚举均经白名单校验，拒绝 CSS 注入与原型污染；旧版 `--table-*` 宿主覆盖与既有 v1 主题 JSON 均向后兼容。
- **组件与宿主接线**：`DocumentEditor` 通过 Svelte 5 响应式 getter context 将活动主题透传至 `BlockEditor`、`TableEditor`、`RichTableCell` 与 `MarkdownEditor`（也支持独立传 `theme` prop）；可选 `ThemePicker` 组件（`@desk-tidy/renderer/svelte`）提供「一级轻弹层（2×2 排版风格实时预览卡 + 5 配色球）→ 二级右侧非模态主题与排版工坊抽屉（可边编辑左侧文档边逐项定制每个元素造型、色彩与版本化 JSON 导入导出）」交互。主题属于表现层偏好，由宿主单独持久化，不写入 `desk-tidy-renderer@1` 文档数据。

## 无后端多媒体支持（`@desk-tidy/renderer/media`）

渲染器提供独立的纯核心多媒体模块（`src/media/`，`model.js`、`validation.js`、`store.js`），在不引入后端、不破坏 `desk-tidy-renderer@1` 文档格式的前提下支持 **图片（`image`）、视频（`video`）、音频（`audio`）与附件（`file`）** 四类媒体：

- **分离存储与纯 JSON 文档**：`type: 'media', version: 1` 区块仅保存轻量元数据（`kind`、`source: 'asset' | 'url'`、`assetId` 或 `https://` `url`、`name`、`mimeType`、`size`、`caption`、`alt`、`widthPct`、`align` 与可选原始宽高/时长），禁止把大体积 base64 塞进文档 JSON，确保 8 MiB 上限与 16 MiB 撤销栈健康；复制区块共享不可变 `assetId`，删除区块不立即回收二进制，保障单步 `Ctrl/⌘+Z` 撤销无损恢复。
- **可插拔 `MediaStore` 与引用计数缓存**：默认内置纯内存回退，宿主可传入任意实现 `put`/`get`/`has`/`resolveUrl` 的适配器（未来接后端只需替换适配器）。`DocumentEditor` 内部维护 `createMediaUrlCache(store)`，并发去重并引用计数释放 `objectURL`，改说明或排序零闪烁、销毁时全量回收。
- **安全与宿主接线**：外部链接仅接受 `https://`；内联图片硬拦截 `image/svg+xml` 与伪装扩展名的 `<svg`/`<script`/`<html` 文件头字节；通用附件下载强制以 `application/octet-stream` 触发临时下载，防止同源执行。`examples/renderer-web` 使用独立 IndexedDB（`desk-tidy-renderer-demo-media-v1`），`apps/web` 将 `desk-tidy-web-v1` 无损升级至 v2（保留既有 `documents`，新增 `media` store，资料库搜索索引媒体文件名与说明）。
- **编辑交互**：支持 `+` 菜单分类插入、`/` 斜杠菜单（`/图片`/`/视频`/`/音频`/`/附件` **原位拆块**）、桌面文件拖放、截屏粘贴（避开表格 HTML 冲突）、双标签插入/替换弹窗（`MediaInsertDialog`）、自定义暗色安全播放器（`MediaAudioPlayer`）、四类媒体统一宽度缩放（`−/+` 步进器与左右可见手柄 25%–100% 磁吸）/图片对齐与全屏灯箱，以及跨设备打开纯 JSON 时的缺失资源恢复卡（一键「重新选择文件」或「改为网络链接」）。

## 递归折叠块（`type: 'toggle', version: 1`，E-026）

渲染器在既有 `desk-tidy-renderer@1` 文档契约下原生支持可递归嵌套的折叠容器块（支持“套娃”包裹文字、表格、多媒体及更深层折叠块）：

- **数据与不变量**：`ToggleBlock = { id, type: 'toggle', version: 1, title: string, collapsed: boolean, blocks: DocumentBlock[] }`，沿用 `DOCUMENT_VERSION = 1` 向后兼容未知扩展字段；`validateDocument` 全局校验整棵块树的 ID 唯一性、全局总块数上限（`MAX_DOCUMENT_BLOCKS = 500`）与最大递归深度（`MAX_TOGGLE_DEPTH = 6`），单行标题经 `sanitizeToggleTitle` 过滤换行与控制字符且上限 500 字符；`duplicateDocumentBlocks` 递归换新所有嵌套块与表格 ID 并共享不可变 `media.assetId`；`collectMediaAssetIds` 与 `apps/web` 资料库搜索均递归遍历折叠树；`renderToggle` 导出语义化且防 XSS 的原生 `<details>/<summary>` HTML。
- **单根多级 DAG 架构**：`DocumentEditor` 作为薄根壳统一持有全树唯一单例（单一 `DocumentHistory` 撤销栈、单一 `<svelte:window>` 快捷键监听、单一 `MediaInsertDialog`/`MediaStore`/`MediaUrlCache`、`ThemeContext` 与通过 `document-context.js` 下发的跨层级选区/菜单/拖拽/拖放互斥协调器）；`DocumentBlockList` 负责自递归渲染各层块列表（同步维护 `localBlocks` 镜像防同 tick 连续 flush 丢稿），`ToggleBlock` 通过 Svelte 5 `{@render children?.()}` snippet 插槽承载子列表，零循环依赖。
- **视觉与交互契约**：采用去卡片化透明大纲造型（零嵌套边框套娃），收起态严格将 `[▸]` 图标与标题排在第一行首部并隐藏内容区，展开态通过与三角中心对齐的垂直引导线串联子树并在深层逐级收紧缩进（桌面 `26→20→16px`、移动 `18→10px`），同时保持 `overflow: visible` 以免裁切子表格工具栏或斜杠菜单；收起前先 `flush()` 子草稿；空标题退格分层防误删（空块删除、收起非空先展开、展开非空解包并保留全部子块）；达到 6 层时在 `/折叠` 菜单置灰提示；只读模式整行标题可本地切换展开/收起且零 `onChange` 写入。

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

- 单元格已提供原位富文本编辑，文档级统一事务历史与跨块选择/拖拽已落地（触摸拖拽未做，菜单与Alt+方向键可替代）。内部内容继续序列化为原Markdown字段，不迁移数据格式。
- 表格HTML粘贴支持单张、非嵌套、跨度合法的表格，非法跨度/部分覆盖目标合并区原子拒绝；外部表格保留文字与基础格式，图片转替代文字。库自身复制额外带结构快照，以保留单元格扩展与合并信息；原目标行列设置不被粘贴随意覆盖。
- 单元格内的普通HTML片段经白名单序列化再插入，可保留允许的文字样式、链接和图片；普通文本按字面插入，不将其星号等误当成Markdown指令。不导入脚本或事件属性。
- 库不上传附件，不解析本机文件路径，不提供Go服务；原图像URL仍由宿主决定可达性。
- 已进行Web与纯核心验证，未据此宣称已完成桌面原生验证或正式发布。

独立包内脚本（位于 `packages/renderer/`）：`pnpm build`（`@sveltejs/package` 输出 `dist/` + `.d.ts`）、`pnpm check`、`pnpm typecheck`、`pnpm lint:pkg`（`publint --strict`）、`pnpm test`、`pnpm test:e2e:encapsulation`（多实例/Portal/CSS 隔离/独立组件 E2E）。

仓库根目录快捷入口：`pnpm renderer:dev`、`pnpm renderer:pkg:build`、`pnpm renderer:pkg:lint`、`pnpm renderer:test`、`pnpm renderer:check`、`pnpm renderer:build`，以及浏览器回归脚本 `renderer:test:encapsulation`、`renderer:test:inline`、`renderer:test:safety`、`renderer:test:theme`、`renderer:test:toolbar`、`renderer:test:media`、`renderer:test:table-select`、`renderer:test:backspace`、`renderer:test:toggle`。全部复用现有 Playwright/Chrome，不自动安装依赖。
