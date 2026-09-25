# M-BLOCK-01 规划审核（2026-09-25）

结论：**needs_changes：规划需修订后才能作为实施基线。** 确认 6 项 P1、2 项 P2；它们是架构前提、迁移边界和验收合同问题，不是已实现的新功能发生了 8 个运行时 Bug。

审核任务：[T-BLOCK-MILESTONE-REVIEW](../TODO.md#t-block-milestone-review)。发现的后续处置归属主 TODO 中原有实施 Task；本报告不维护第二套任务状态，也不变更已接受的产品方向。

## 审核对象与证据范围

- 本地基线：`6cfca129e89894b20763fd4c6f10d7952795061d` 加审核开始时已有未提交的规划 @v1、M-BLOCK-01/四个 Task 和 D-BLOCK-001/002/003。原件与 SHA-256 见[输入快照](evidence/2026-09-25-block-milestone-input.json)。下文 TODO 行号均以快照原文为准，避免本次记录插入造成漂移；定位 Task 时优先使用锚点。
- 外部固定源码：`AppFlowy-IO/AppFlowy-Web@10e79e3cb8b697d6a1939fca7cec5eef336a3d6d`。只在项目外浅克隆、稀疏读取 README、依赖、编辑器入口、文档类型和服务/同步边界；未引入本项目、安装依赖、编译或部署。
- 方法：Parent 汇总三个并行只读工程分工，复核关键源码和任务合同；这不是按独立审核协议签发的发布批准。
- 分类：P1 会影响架构可行性、造成明显返工或允许数据损失，相关接口/迁移定版前应处理；P2 是必须在相应任务关闭或复制发布前补齐的合同，不阻塞其他只读调查。
- 保留边界：Go 后端、桌面未配置时离线、单用户 Web、公网部署、复用 AppFlowy 前端和表格重做均仍是用户已决定方向。未代选表格能力、同步方向或部署供应商。

审查按四层定位：桌面正文与既有消费者 → 两端文档表示与附件 → Go 存储/同步接口 → Web 登录编辑与公网运行。问题集中在这些层之间的合同，不能只验收编辑器画面。

## R01 · P1 · Web 复用的候选对象遗漏官方 Web 客户端

- 位置：[规划](../plans/2026-09-22-block-editor-and-web-server.md)第 23、67 行；[D-BLOCK-003](../DECISIONS.md#d-block-003)第 12 行。
- 证据：官方已有独立 [AppFlowy-Web README](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/README.md#L62-L75)，[依赖清单](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/package.json#L142)和 [CollaborativeEditor](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/CollaborativeEditor.tsx#L1-L12)显示 React/TypeScript、Slate/Yjs 路线。现规划却主要把可行性实验限定在 Flutter 主客户端搬到 Web 或仅使用 Dart Editor。
- 后果：若按当前候选集投入，会把时间用于不必要的跨平台搬运，并遗漏更直接满足“复用现有 Web 前端”的验证对象。第 67 行“只搬 Editor、外壳自己写”还与 D-BLOCK-003 第 10 行不独立造壳的决定冲突，不能作为自动获批的回退路径。
- 修订与验收：在 `T-WEB-CLIENT` 前置取证时先以固定版本官方 Web 应用为候选，明确裁剪入口和保留能力；验收登录、加载、编辑、保存、重新打开全过程，再评价包体和加载体验。如果实际需要改成自行写壳，应提交明确的 Decision 变更，不能静默替换产品路线。
- 边界：源码存在与技术组成已经核实；本项目裁剪后能否达到要求尚未运行验证。

## R02 · P1 · Schema 对齐被误当成协议兼容，且前置证据被排在后面

- 位置：规划第 33、64–67 行；快照 TODO 第 56、66 行（`T-SYNC-SERVER`、`T-WEB-CLIENT`）。
- 证据：方案 A 声称统一模型后 Server 仅需存储转发；但原生 Web [Editor 接口](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/editor/Editor.tsx#L3-L11)要求 `YDoc`，[同步代码](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/application/services/js-services/sync-protocol.ts#L108-L116)交换 Yjs 状态向量和更新，[HTTP 批同步](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/application/services/js-services/http/collab-api.ts#L185-L261)和 [WebSocket](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/components/ws/useAppflowyWebSocket.ts#L520-L553)包含二进制/Protobuf 协议；[登录路径](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/src/application/services/js-services/http/gotrue.ts#L150-L169)还有访问和刷新令牌合同。
- 后果：普通 JSON CRUD 即使字段一致也不能直接接通这些接口。单用户不自动移除既有前端的数据和通信依赖。任务图虽无环，却把决定模型/API 的 Web 实验放在依赖 Server 完成的 Task 内，并要求先选 Schema，容易等 Server 写完才发现协议不适配。
- 修订与验收：在 Schema/API 定版前设置 Web 与 Go 的最小契约验证，分别确认内容模型、存储编码、同步协议和会话边界；选择保留兼容层或替换 Web 的服务/同步适配层后再估算 Server 工作量。通过判据是选定版本前端能经候选 Go 接口保存真实样本、刷新重开并保留修改，而不只是展示静态页面。鉴权骨架可以独立先行。
- 边界：不据此断言 Go 不适合，亦不要求引入整个 AppFlowy-Cloud；具体适配方案和成本仍待原型证明。

## R03 · P1 · 候选同步范围与“不丢数据”验收不一致

- 位置：规划第 34–35、58 行；快照 TODO 第 17、56 行；D-BLOCK-002 第 23 行。
- 证据：B 明确接受转换损耗，C 排除表格等复杂块；里程碑和 Server 验收却无条件承诺不丢数据。Server 验收提前写了上行/下行，而 Decision 仍将单向/双向列为待裁决。
- 后果：选择 B/C 后，一份简单段落同步成功可能被当作通过；混合文档中的增强表格、未知块及字段被删除、遗漏还是保留，无法按当前合同裁定。问题是候选与验收冲突，不能仅以“尚待选择”解释过去。
- 修订与验收：裁决后同步升级受影响 Task 定义，建立块/字段支持矩阵及明确方向；不支持内容应有保留、只读或拒绝策略。用含支持和不支持部分的同一文档跑约定方向往返，核对正文、结构与未知字段；禁止静默删减后仍报告成功。若确需有损范围，应先取得明确授权并收窄验收承诺。

## R04 · P1 · 持久化迁移缺少恢复、旧写入者与正文消费者的完整验收

- 位置：快照 TODO 第 46 行（`T-BLOCK-EDITOR`）；规划第 43 行。
- 本地证据：[Note](../../src-tauri/src/notes/model.rs)第 14–18 行以 `text: String` 为正文；[repository](../../src-tauri/src/notes/repository.rs)第 39–49、81–85 行读取固定结构并重新序列化，没有新格式准入。现有[存储安全合同](../architecture/2026-07-15-notes-storage-safety-and-governance.md)明确没有引入 Schema 迁移，不能用现成原子写入证明本次升级安全。
- 条件式反例：如果在旧文件追加 `blocks/schemaVersion` 并保留 `text`，旧版仍可能成功读取，修改标签后全量重写时丢掉它不认识的新字段；直接替换正文类型虽然能拒绝旧版读取，也仍需处理中断和恢复。当前“无损迁移、正常渲染”未要求重复迁移、失败恢复和旧版误写验证。
- 另一同源缺口：现有[保存基线比较](../../src-tauri/src/notes/service.rs)第 453–474 行、[搜索](../../src/lib/workspace/note/workspace-note-selectors.js)第 77 行、[Todo](../../src/lib/markdown/task-list.js)第 43 行和 [Markdown 导出](../../src-tauri/src/markdown_storage/export.rs)第 78 行都消费文本；新树能编辑不代表这些入口已迁移。若保留陈旧 `text` 投影，搜索和导出可读旧内容，Todo 可写另一份表示。
- 修订与验收：在迁移启动前明确权威正文、消费者适配和 Markdown 互操作合同，并设计不可覆盖的迁移前副本、幂等迁移及旧客户端写入准入。验收覆盖中断/重试、旧客户端尝试写入、恢复旧副本，以及编辑→重启→搜索/Todo→导出；保存失败和外部更新必须继续保留草稿。典型失败是渲染测试全绿，却丢字段、导出旧正文或关闭后丢草稿。
- 边界：这是条件式迁移风险，不是对当前 Markdown-first 设计的 Bug 判定，也不要求旧版支持新表格。

## R05 · P1 · 正文同步未覆盖外置图片文件及跨端引用

- 位置：快照 TODO 第 56、66 行；规划第 29–35、44–45 行。
- 本地证据：[图片存储](../../src-tauri/src/notes/assets.rs)第 72–85 行把图片写入本机应用数据目录；[粘贴处理](../../src/lib/note/note-clipboard-image.js)第 25–32 行将 `convertFileSrc(savedPath)` 放进正文。现有[可移植导出](../../src-tauri/src/markdown_storage/attachments.rs)第 96、189 行已需要专门复制附件和改写引用。
- 后果：只同步 JSON/Block 后，独立浏览器没有桌面本机文件，图片无法读取；相同 Schema 和正文字符串一致也不能证明内容完整。
- 修订与验收：内容同步定版前明确附件传输、稳定引用、鉴权访问与桌面离线缓存的责任。按最终获批方向验收：桌面上行时，用本机粘贴图的旧笔记检查桌面→Server→独立浏览器；若同时批准下行，再检查 Web 新图→桌面离线查看。中断上传不能生成被视作完成的坏引用。如果首期排除图片，必须明确可见降级和同步范围。

## R06 · P1 · 一次正常同步不能验收已承诺的冲突处理

- 位置：快照 TODO 第 56 行；规划第 60 行。
- 证据：scope 已含基本冲突处理，验收只要求一次上/下行成功和断网可编辑，未要求冲突反例。规划已正确识别单用户也有离线冲突，缺的是把它写进可关闭标准。
- 反例：桌面离线基于旧版写 A，网页已保存 B；重连时整份覆盖 B 的实现仍可能通过当前正常路径验收。提交成功但响应丢失后的重试、删除后旧设备重新上传也可能分别导致重复或复活。
- 修订与验收：在同步任务关闭前覆盖旧基准写入、响应丢失重试、删除传播、旧 Schema 客户端和服务恢复等案例；验收无静默覆盖、无重复创建、无意外复活，冲突版本可定位。无需在审核阶段预选 CRDT、时间戳或具体网络协议；这些案例用于验证最终选定策略。

## R07 · P2 · 公网防护与备份恢复可仅凭说明文档验收

- 位置：快照 TODO 第 76 行（`T-WEB-PUBLIC-DEPLOY`）；规划第 46 行。
- 证据：scope 包含限速/暴力破解防护和备份，acceptance 只要求 HTTPS、拒绝未认证请求与轮换/恢复流程说明。最终部署 Task 仅依赖 Server，也未显式要求实际 Web 产物完成联合验收。
- 反例：普通未认证请求被拒绝，但登录入口可无限尝试；或有备份文件和步骤，空环境仍无法恢复正文与附件。两者都可能满足当前文字验收。
- 修订与验收：正式公网发布前，按选定鉴权方式实测失败尝试的限制、失效/轮换凭据被拒绝及正文/附件受保护；在隔离空环境完成备份恢复并打开真实 Web 产物。预期是已承诺能力有实证，不能把配置存在等同防护生效；无需现在替用户选择供应商或认证框架。

## R08 · P2 · 直接搬代码尚缺具体来源与许可边界

- 位置：规划第 8、15、23 行；D-BLOCK-003 第 8 行。
- 已核事实：本项目 [package.json](../../package.json)第 19 行及 [Cargo.toml](../../src-tauri/Cargo.toml)第 6 行声明 MIT；目标 [AppFlowy-Web LICENSE](https://github.com/AppFlowy-IO/AppFlowy-Web/blob/10e79e3cb8b697d6a1939fca7cec5eef336a3d6d/LICENSE#L1-L2)为 AGPLv3。Flutter [AppFlowy Editor 的声明](https://github.com/AppFlowy-IO/appflowy-editor#license)则是 AGPLv3/MPL 2.0 双许可，不能混用这些不同项目的许可判断。
- 后果：若以“都开源”为由直接把目标应用代码当本项目自有 MIT 文件，后续来源声明、分发和公网提供方式就没有可审查边界。
- 修订与验收：实际复制或发布前，固定复用仓库、commit、文件及其许可证，记录所需 notices/源码提供方式与产品边界。通过判据是每项复用都能追溯到对应来源和适用许可处理；不把另一个 Editor 的许可套用到整个 Web 应用。
- 边界：这里只记录源码和许可清单缺口，不推断 Go 后端必然受相同条款约束，也不构成具体法律适用结论；不阻塞只读源码调研。

## 处置归属与建议顺序

处置由[主 TODO 的 M-BLOCK-01](../TODO.md#m-block-01)及其原 Task 负责。建议在获准修订规划时先处理 R01/R02：固定官方 Web 复用对象，验证其最小 Go 读写合同，以降低 Schema/API 返工风险；通过真实样本文档保存重开后再定版数据模型。表格能力清单与 R03 的支持矩阵共同确定可承诺的无损范围；迁移、附件、冲突和公网案例分别纳入原 Task 验收后，才有可逐项关闭的实施基线。

以下不是新增阻断发现：表格清单明确待用户选择；Go 框架和部署主机未选属合理待决。“大文档无明显卡顿”在实施前仍需绑定代表性文档/表格规模、测量环境和可接受延迟，当前不能报告性能已通过。`docs/sync/syncthing.md` 实际只说明源码/配置同步，不是已有笔记数据同步能力，规划背景宜澄清。现有旧编辑器与插件里程碑的未完成任务保留原状态，本报告不替它们验收。

## 验证与限制

- `make test-frontend`：46/46 通过，0 失败、0 跳过。包含现有保存失败、草稿保护、图片 URL、导入刷新及导航回归；详细[测试输出](evidence/2026-09-25-block-milestone-frontend-tests.txt)。子分工另跑编辑/导航的 10 项全部通过，为重叠子集，不重复计数。
- 项目 Task/Step/Execution 校验与文档链接/输入哈希校验：见[执行证据](../archive/2026-09-25-block-milestone-review-execution.md)。
- 未改业务代码，未启动或部署 Server/Web，未读写真实笔记或附件，未运行 Rust 构建、迁移演练、跨端同步、故障注入或公网测试。源码依赖和合同矛盾已核实；具体运行风险是有触发条件的推断，相关验收尚未执行。
- 原规划、Decision 与已有实施 Task 定义保持原件，审核仅补充发现和处置入口。报告完成不代表 M-BLOCK-01 完成，也不把未来原型的预期收益写成实测结果。
