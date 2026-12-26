# 内容渲染器 Block 化重构：上下文 r11

- 当前绑定T-BLOCK-EDITOR@v3 / E-004 / S6；[TODO](../../TODO.md#t-block-editor)、[STEPS](../../STEPS.md#t-block-editor)为权威状态；E-002已终态不可重启。
- Parent `/root`；基线 `da9412e`；用户反馈原位编辑尺寸变化与单元格功能不足，已授权直接修正，见[本轮合同](../../plans/2026-09-26-table-in-place-editing.md)。
- 写入隔离：inline_cell_e003只在独立worktree实现RichTableCell/inline-dom；table_ops_e003只在另一worktree实现selection-operations/index/测试；Parent写主目录TableEditor/Toolbar/菜单/clipboard、集成与状态。各起点da9412e，具体目录在分派载荷中；子Agent不暂存提交。
- 共享接口r6在本轮合同；任何变动先向Parent报告，正式复制产物前停写交接。初始未提交课表/原生/Android改动保持原样，差异保存在系统临时取证目录。
- 实施与验证：先复现实测几何跳动，再改为同一富文本DOM/稳定工具区，补常用操作；浏览器使用独立上下文和合成clipboard事件，不读写用户剪贴板或真实笔记。Web预览仍为原开发服务，测试另建loopback实例。
- 完成边界：本执行只处理S6中的表格部分，整个文档跨块交互、迁移与桌面仍保留后续阶段。恢复时先核对主STEPS与Agent反馈，不复制历史状态。

- r7整合：增加第三个独立worktree的table_toolbar_e003（仅TableToolbar），三个分工均已停写交接；Parent加入clip适配与上下文菜单。输入拒绝/IME/history回调和宿主onDraftChange已同步合同，普通工程review四项已修正并复验。执行与剩余范围继续只在主STEPS/TODO维护。

- E-003收口：本轮表格问题与操作完善已完成，证据见主STEPS和[验证记录](../../reviews/2026-09-26-table-in-place-editing.md)。原位DOM/clipboard/IME保护均已整合；恢复推进S6剩余文档级范围时创建新执行，不重启E-003。临时分工工作树与截图保留，原预览服务继续可试用。

- r8校准：用户将当前定位为demo，操作机械属于UI/交互体验；按[D-BLOCK-006](../../DECISIONS.md#d-block-006)及代码地图分层推进。E-004仅记录边界，不修改代码；后续任务不以demo页面或按钮形态反向定义核心功能。

- E-004已完成约束入档；未增加新的功能实施或UI重构。恢复S6实际工作时另开执行，功能核心、交互和demo成熟度继续分别验收。

- E-005（2026-12-12，Muse接续）：文档级统一事务历史落地。纯核心`packages/renderer/src/document-history.js`（createDocumentHistory，带事务标签、相同内容不入栈、非法整次拒绝、100次/16MiB预算、undoTarget/redoTarget先征宿主接受）；DocumentEditor持有唯一栈并暴露undo/redo/historyState，工具栏与Ctrl/⌘+Z共用路径，表格经onHistoryTravel委托文档层；外部载入开新栈。验证：镜像环境renderer单测68/68（含新增6项）、DocumentEditor/TableEditor Svelte编译0警告、document-history类型检查通过；本机`pnpm renderer:test`/`renderer:check`与浏览器回归待在Mac终端复跑，不以镜像证据替代。S6剩余：跨块选择/拖拽；S7迁移与桌面接入未开始。

- E-006（2026-12-12，Muse接续）：跨块选择与拖拽排序落地。纯核心`document-operations.js`新增`blockSelectionRange`/`moveDocumentBlocks`/`removeDocumentBlocks`/`duplicateDocumentBlocks`（复制表格换新行列单元格身份，非法选区整次拒绝）；DocumentEditor拖动手柄排序带落点线、Shift范围多选、Ctrl/⌘逐个增减、全选/Esc/Delete批量删除/Ctrl+D批量复制/Alt+方向键移动，均为统一历史单条事务；菜单新增复制区块。验证：镜像renderer单测74/74（含新增6项）、Svelte编译0警告、类型检查通过；本机`pnpm renderer:test`/`renderer:check`、浏览器拖拽回归与触摸拖拽待Mac复跑/后续，不以镜像证据替代。S6剩余：块转换菜单、列表嵌套等富文本完善；S7迁移与桌面接入未开始。

- E-007（2026-12-12，用户纠正：编辑器对标Notion，旧实现基本失败、不得照搬）：架构转向。旧单活动块Markdown源码编辑（MarkdownEditor seamless）弃用；新增纯核心`src/block-document.js`（parse/serialize/split/merge/convert/indent/shortcut，raw块保真）与`BlockEditor.svelte`（每行一块、contenteditable WYSIWYG、Enter拆分、空项退出列表、Backspace降级/合并、Tab缩进、跨块方向键、Markdown快捷转换、斜杠菜单、Turn into、拖拽/Shift多选、浮动格式条、多行粘贴拆块、块内撤销走统一历史）；DocumentEditor的Markdown区已切换，斜杠可插入结构化表格。保留的旧资产仅E-005统一历史与表格inline DOM序列化。验证：镜像单测82/82（含块核心8项）、Svelte编译0警告；本机测试与浏览器真实手感（IME/光标/粘贴/拖拽）待Mac复跑。剩余差距：文字块与表格块统一列表、Toggle/图片/分栏等块类型、触摸拖拽；S7迁移与桌面接入未开始。
