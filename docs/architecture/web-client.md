# Svelte Web 文档工作台：边界、代码地图与验收

归属 [T-WEB-CLIENT@v4](../TODO.md#t-web-client)；方向 [D-BLOCK-007](../DECISIONS.md#d-block-007)。独立 Svelte Web 外壳，渲染与编辑能力由独立组件库 **Folio（`@sqmw/folio`，`https://github.com/sqmw/folio`）** 提供。正式客户端开发已启动，当前交付本地前端首版；Go Server 和公网验收保持后续阶段，不以本地存储替代最终目标。

## 职责与数据表示

| 层 | 路径 | 职责与边界 |
| --- | --- | --- |
| 渲染与编辑核心（外部依赖） | `@sqmw/folio`（`https://github.com/sqmw/folio`） | 文档校验、纯结构操作、Markdown/表格/多媒体/递归折叠块/双轴主题渲染与保存快照；不含宿主导航、数据库或登录依赖 |
| Svelte 5 编辑组件（外部依赖） | `@sqmw/folio/svelte`（`DocumentEditor`、`ThemePicker` 等） | 块级输入、原位富文本表格、媒体/折叠块交互、草稿与结构回调；不读写宿主存储 |
| 应用流程 | `apps/web/src/workspace.js` | 文档会话、加载/切换/保存/元信息/冲突副本；只依赖异步 repository |
| 应用数据 | `apps/web/src/data/records.js`、`indexeddb.js` | 记录校验、修订比较、搜索派生与 IndexedDB 事务；不复制表格或 Markdown 语义 |
| Web 视图 | `apps/web/src/App.svelte`、`components/Library.svelte`、`styles.css` | 工作台、路由、自动保存触发、文件操作入口、响应式导航和状态展示 |
| 文件边界 | `apps/web/src/files.js` | 文件大小/类型检查、导入新身份、完整 JSON 导出；不覆写原文档 |
| 独立入口 | `apps/web/vite.config.js`、`src/main.js` | 复用既有 Svelte/Vite 依赖，不依赖 Tauri 或 SvelteKit 桌面路由 |

文档新建与序列化默认使用 `folio-document@1`（同时经 `@sqmw/folio` 无损只读兼容历史 `desk-tidy-renderer@1` 文档）。应用记录为 `{id, document, revision, createdAt, updatedAt, starred, trashed}`，`id===document.id`。文档扩展字段与未知区块原样保留；未知区块显示只读提示，不能伪称已实现编辑能力。回收站为可逆状态，不提供永久删除入口。

## 保存与一致性合同

Repository API：`list()`、`get(id)`、`create(document)`、`save(document, expectedRevision, metadata?)`；异步结果是已验证的存储记录。`metadata` 仅接受布尔 `starred/trashed`；revision由存储适配器确认，前端不伪造保存成功。

当前适配器为IndexedDB，创建用 `add` 拒绝重复身份，更新在同一readwrite事务内比较revision并写入；两个标签页过期写入只有一个成功。失败不覆盖存储、不清除草稿；冲突时可导出或另存新文档。另存副本不要求冲突原文档先保存成功。

普通输入停止800ms后尝试保存；手动保存及Ctrl/⌘+S复用同一流程。标题、文字和表格的IME合成尚未结束时拒绝flush，结束后再保存。一次保存只确认捕获的快照；保存期间产生的新修改继续保持dirty，导航等待原保存后再次保存新内容。存储失败阻止文档切换，beforeunload提示未保存状态。浏览器强制退出、进程崩溃或站点数据被清理不在该提示的保证范围内。

文档组件的多区块flush逐次更新已接受快照，避免Svelte属性尚未传播时后一个区块覆盖前一个区块。宿主必须同步接受/拒绝 `onChange`，切换文档使用按document.id的key重建组件，离开或切换文档前先flush；宿主不再提供显式“编辑/阅读”模式切换，仅在回收站或忙碌态下向组件传 `readonly`。正文区在自动保存后仍保持编辑状态，保存不是退出编辑命令。

IndexedDB 数据库名 `desk-tidy-web-v1`（v2），保留原 `documents` 对象存储并新增 `media` 对象存储（本地图片/视频/音频/附件二进制与文档 JSON 分离存储，文档使用 `folio-document@1` 并只读兼容历史 `desk-tidy-renderer@1`），不触及桌面数据。读到非法/未来数据会拒绝载入，不修复或覆盖；跨设备导出 JSON 时提示本地媒体留在当前浏览器，导入时若有缺失资源给出提示并在卡片提供一键重新选择。列表刷新发生在返回资料库，已打开文档不会被其他页面静默替换。

未来Go适配器必须保持版本比较/冲突拒绝/失败保草稿语义，再实现鉴权、错误映射与真实读写集成测试；此处不是已经冻结的HTTP协议。切换Server需要显式导入/迁移本地文档，不能悄悄把两者当作同步副本。此轮没有实现登录、离线云同步、附件上传或公网发布。

## 创建与插入交互

当前按[文档写作流程](../ui/2026-09-26-web-writing-flow.md)验收：新建聚焦空标题、Enter进入正文；文字直接输入并自适应高度；空区`/`或侧边`＋`在当前位置插入，新增表格聚焦首格；区块移动/删除收进`⋮`。空末尾区复用，已有空块不自动删除。普通文字仍为Markdown输入，离焦回到渲染预览；保留原保存/冲突合同。

## 产品验收与限制

- 做对了：新建文档→文字/表格编辑→自动或手动保存→刷新深链恢复；搜索能找到表格文字；回收站可恢复完整文档；导入总是新文档，未来格式失败后原资料库不变。
- 典型失败：只有示例切换；保存文案称已上云；新标签页覆盖旧版本；结构操作后重新打开丢失某个草稿；退出IME候选时同时切换文档。
- 窄屏：390px导航抽屉、Escape关闭与焦点恢复；关闭抽屉时不允许Tab进入屏幕外按钮，打开时背景inert；表格内部滚动，不撑宽整个页面。
- 普通文字仍是Markdown源码编辑/渲染预览，表格为原位富文本；块移动和最近一次移除可撤销，但不是跨文字/表格的统一文档撤销栈。完整富文本、跨块选择、嵌套仍归T-BLOCK-EDITOR后续范围。
- JSON导出保留全部结构/扩展。Markdown导入保持源文本，不自动猜测为增强表格；未提供有损Markdown导出。没有文件夹/数据库视图/多人协作功能。
- 当前列表全量读取并搜索；大规模资料库的分页和索引需要单独性能证据，不能把首版小资料库测试外推到海量文档。

## 验证与恢复

[运行入口](../../apps/web/README.md)、[Folio 集成说明](folio-integration.md)、[命令约定](../build/make-commands.md)。纯流程测试 `apps/web/tests/workspace.test.js`；真实浏览器测试 `scripts/tests/web-client-dom.mjs`、`scripts/tests/web-writing-dom.mjs` 与 `scripts/tests/web-media-dom.mjs`（独立 profile、临时 loopback 服务、IndexedDB 真实事务、写入失败注入）。渲染器核心测试与独立 Demo 均归上游仓库 `https://github.com/sqmw/folio`。

验证结论和review见[本轮记录](../reviews/2026-09-26-web-client.md)。恢复可按提交撤回Web接入，不需要重写桌面存储；撤回源码不会删除浏览器资料库，未来版本重开前应保持schema兼容，重要内容先导出。未发布npm/公网，也未进行桌面原生验证。
