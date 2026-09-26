# Block 决策历史：共用核心之前

D-BLOCK-001 于2026-09-26被 [D-BLOCK-004](../DECISIONS.md#d-block-004)整体承接和替代，原因是用户将桌面专用重构扩为Web/桌面共用核心。下方原始决策正文作为历史证据保留，仅调整移动文件后的相对链接；原日期/status字段不代表现行效力，原始字节可在aa3291a取回。

## D-BLOCK-001 · 内容渲染器 Block 化与表格重做范围

<a id="d-block-001"></a>

- 日期：2026-09-22；状态：accepted；来源：用户要求“重构内容渲染器（实现块的功能，具体可以参考AppFlowy【可以直接把代码下载下来】，直接借鉴，当前AppFlowy仅仅表格功能不够好）”。
- 结论：桌面端内容渲染器改为 Block 数据模型与渲染架构，设计上参考 AppFlowy / AppFlowy-Editor，可下载其源码研究借鉴；表格是本次重点重做对象，需要自行设计更完善的表格 Block，而不是照搬 AppFlowy 现状的表格能力。
- 范围：Block Schema（含版本号）、渲染分发框架、基础 Block 类型、表格 Block、旧数据迁移、最小 Transaction/undo-redo；参见 [规划](../plans/2026-09-22-block-editor-and-web-server.md) 第 4 节 Task 拆分。
- 否决：把“参考 AppFlowy”理解为直接照抄其当前表格实现；在没有明确表格能力清单前假设范围已经确定。
- 尚未裁决：具体表格能力清单（合并单元格/公式/排序筛选/粘贴导入等，优先级由用户后续给出）；Block Schema 版本化与旧数据迁移的具体设计；是否需要与 Web 端（见 [D-BLOCK-003](../DECISIONS.md#d-block-003)）共享同一套数据格式，这一点直接影响 Schema 设计，见 [规划](../plans/2026-09-22-block-editor-and-web-server.md) 第 3 节。
- 关联提交：本条所在提交。

当前执行入口：[T-BLOCK-EDITOR@v2](../TODO.md#t-block-editor)。
