# Block 编辑器重构与 Go Server / Web 版规划 @v1

入口：[M-BLOCK-01 与所属任务](../TODO.md#m-block-01) · [D-BLOCK-001](../DECISIONS.md#d-block-001) · [D-BLOCK-002](../DECISIONS.md#d-block-002) · [D-BLOCK-003](../DECISIONS.md#d-block-003)。任务状态只由主 TODO 维护。

## 1. 已决定的目标

用户提出两条并行的里程碑方向：

1. 重构桌面端内容渲染器为 Block 架构，参考 [AppFlowy-IO/AppFlowy](https://github.com/AppFlowy-IO/AppFlowy)（及其可独立复用的 [AppFlowy-Editor](https://github.com/AppFlowy-IO/AppFlowy-Editor)）的设计，可直接下载源码研究、借鉴；用户明确当前 AppFlowy 的表格能力不够好，这是本次重做的重点对象，不是简单照搬。
2. 新增一个 Go 编写的后端 Server：
   - Server 主要服务于新的 Web 版；桌面端默认不依赖 Server，若用户在桌面端配置了 Server 连接信息，则桌面与 Server 之间进行同步。
   - Web 版功能范围不等于桌面版：桌面独有的贴纸置顶、桌面层级交互等能力不搬到 Web。
   - Web 版首期只考虑单用户使用（就是用户自己），不做多人协作，不需要处理"别人同时修改"的并发场景。
   - 用户明确会把 Web 版部署到公网。
   - Web 前端直接采用 AppFlowy 现有客户端代码，裁剪定制，而不是另起一套前端框架重新实现编辑器。

## 2. 当前基础与缺口

桌面端现状（见 `README.md` 技术栈说明）：Tauri 2 + SvelteKit / Svelte 5 + Rust，内容以本地 JSON 存储；块编辑相关的既有工作见 `TODO.md` 的 *Sticky Window & Block Editor Overhaul*、*Single Active Block Editor* 等历史条目，说明项目里已经有"块"概念的编辑器雏形，但本次要做的是更彻底的 Block 数据模型重构，不是在旧结构上继续打补丁。

项目目前没有任何后端 Server、没有账号体系、没有公网部署经验（`docs/` 下未发现相关记录）。同步能力目前仅有 `docs/sync/syncthing.md` 描述的 Syncthing 文件级同步，不是应用层的数据同步协议，不能直接当作 Server 同步方案的既有基础。

AppFlowy 侧的事实边界（未在本项目实测，需在实施前验证）：AppFlowy 主客户端基于 Flutter；AppFlowy-Editor 是可独立复用的 Block 编辑器组件；AppFlowy 另有 AppFlowy-Cloud（Rust + Postgres + Yrs/CRDT）用于多端同步与协作。用户要求"直接把 AppFlowy 代码搬过来"做 Web 版，具体是否可行、搬多少（仅 Editor 组件？整个客户端编译到 Web？是否连带引入 AppFlowy-Cloud 的协作层）、以及能否与桌面端的 Block Schema 对齐，都还没有验证结论，不能当作已经成立的前提。

## 3. 关键待裁决架构问题

这是本轮最需要提前对齐的问题，直接影响 Task 拆分和实现顺序：

**数据格式是否统一？** 桌面端重构渲染器是"参考 AppFlowy 的设计"，在现有 Tauri + Svelte 技术栈里自建 Block Schema；Web 版是"直接搬 AppFlowy 代码"，天然带着 AppFlowy 自己的文档/Block 数据格式（很可能基于它的 Collab/Yrs 结构）。如果这两套 Schema 不一致，"桌面配置 Server 后同步"就不是简单的数据镜像，而需要一层格式转换，转换损耗（比如 AppFlowy 有而桌面自建 Schema 没有的字段，或反过来）会直接影响同步是否可靠。

需要用户明确二选一（或第三种方案）：

- 方案 A：桌面新 Block Schema 直接对齐/复用 AppFlowy 的文档模型，Web 端搬运 AppFlowy 代码后，两端天然共享同一套数据结构，Server 只需要存储和转发这份统一格式。
- 方案 B：桌面保留自己独立设计的 Block Schema（只是设计理念参考 AppFlowy），Web 端用 AppFlowy 原生格式，Server 承担双向格式转换职责，接受转换可能有信息损耗或功能不对等（比如桌面自建的某个 Block 类型在 AppFlowy 格式里没有对应物）。
- 方案 C：桌面和 Web 首期不追求内容互通，Server 同步范围先限定在一个双方都支持的最小公共子集（比如纯文本/基础富文本），复杂 Block（如表格）暂不同步，等格式问题理清楚再扩展。

本文档不预设结论；`T-BLOCK-EDITOR` 与 `T-SYNC-SERVER` 的具体接口设计在该问题解决前不展开，避免返工。

## 4. 候选任务拆分

| Task | 职责 | 明确不含 |
| --- | --- | --- |
| T-BLOCK-EDITOR | 桌面端 Block Schema 设计、渲染分发框架、基础 Block（段落/标题/列表/图片/分割线）、表格 Block 重做、旧数据迁移、最小 Transaction/undo-redo | Web 端实现；协作/CRDT；与 Server 的同步协议 |
| T-SYNC-SERVER | Go Server 骨架、鉴权、内容存储 API、桌面"配置后同步"的触发与基本冲突处理 | 多用户协作协议；Web 前端本身 |
| T-WEB-CLIENT | 基于 AppFlowy 代码定制的 Web 前端，剔除桌面专属能力，对接 T-SYNC-SERVER | 桌面渲染器实现；Server 本身 |
| T-WEB-PUBLIC-DEPLOY | 公网部署所需的 HTTPS、域名、鉴权凭据管理、基础防护、备份策略 | 多用户权限体系 |

具体字段定义见 [TODO.md#m-block-01](../TODO.md#m-block-01) 下各 Task 的 `tracking-task` 块；本文件只保存方案与导航，不重复维护状态。

## 5. 表格 Block 重做方向（待用户补充清单）

用户明确 AppFlowy 当前表格"功能不够好"，是本次的重点改造对象，但具体缺口尚未列出。常见的表格能力候选（供讨论，不是已确认范围）：合并单元格、列宽/行高调整、单元格内富文本或嵌套 Block、排序与筛选、简单公式/汇总、粘贴 Excel/CSV 导入、跨表引用。实施前需要用户从中选定优先级，避免自行假设范围。

## 6. 同步与冲突处理（待用户确认细节）

"桌面配置了 Server 就同步"已经明确，但以下细节仍需要在动手实现 `T-SYNC-SERVER` 前确认：

- 同步方向：桌面 → Server 单向，还是双向（Web 编辑后桌面也要能拉取更新）？
- 触发时机：实时同步、手动触发、还是定时轮询？
- 冲突场景：虽然是"一个人用"，但同一个人可能在桌面离线编辑的同时，也在网页编辑了同一份内容（比如出差用网页，回家用桌面），仍然存在离线冲突，需要一个明确但足够简单的策略（例如"以最后保存的时间戳为准，旧版本另存为冲突副本"），而不是假设"单用户=不可能冲突"。

## 7. 实施顺序建议

1. 先解决第 3 节的数据格式问题（用户决策），否则 T-BLOCK-EDITOR 和 T-SYNC-SERVER 的接口设计都可能返工。
2. `T-SYNC-SERVER` 的鉴权与公网部署基线（`T-WEB-PUBLIC-DEPLOY` 的一部分）可以先行验证，风险和返工成本较低，不强依赖数据格式结论。
3. `T-BLOCK-EDITOR` 的表格能力清单需要用户先给出优先级，再进入详细设计。
4. `T-WEB-CLIENT` 需要先用一个小实验验证 AppFlowy 代码搬运到 Web 场景的可行性（编译产物大小、加载体验、能否方便地裁剪桌面专属功能），再决定是"整体搬运裁剪"还是"只搬 Editor 组件、外壳自己写"。

## 8. 决策缺口与证据来源

已明确：Server 面向 Web、桌面按需接入同步；不做多人协作；部署到公网；Web 前端复用 AppFlowy 代码。

尚未明确：桌面/Web 数据格式对齐方案（第 3 节三选一）；表格能力优先级清单；同步方向与冲突策略细节；AppFlowy 代码搬运到 Web 的具体可行性（未实测）；Go Server 的具体框架/存储选型；鉴权方案（账号密码/Token 等）；部署环境（云主机/自建）。

以上均需用户后续明确后再细化对应 Task 的 v1 → v2 或新增 Task，不在本轮里程碑文档中提前假设结论。
