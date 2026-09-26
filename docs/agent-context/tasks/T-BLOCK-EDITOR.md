# 内容渲染器 Block 化重构：上下文 r5

- 绑定T-BLOCK-EDITOR@v3 / E-002 / S5；[TODO](../../TODO.md#t-block-editor)与[STEPS](../../STEPS.md#t-block-editor)为权威状态。
- Parent `/root`，main基线 `bafed50`；用户明确自研、可独立库、Web先验收，见[D-BLOCK-005](../../DECISIONS.md#d-block-005)。旧通知/平台/Android等未提交改动保留。
- 接口/模块：[renderer-library](../../architecture/renderer-library.md)；自研Markdown实现迁入packages/renderer，原路径转发，表格纯函数与可选Svelte组件分离。
- 并行机制：三个不同Git worktree、无共享写入。`table_core_v3`只写table纯模块/测试；`renderer_extract_v3`只写markdown包/兼容转发/测试；`table_ui_v3`只写svelte表格组件/helper。路径由分派载荷保存，各基线bafed50；子Agent不改公共文档/暂存提交。
- Parent写包公共入口、宿主示例、集成回归与文档；按返回产物核对后顺序集成，不直接合入未review的工作树。
- 当前实现范围：Web库与表格首版，完整WYSIWYG/跨块交互后续；现有桌面调用仅验证同实现兼容转发，真实笔记不迁移。运行缓存/截图/pack位于系统临时目录，示例存储用独立浏览器key。
- 恢复：先回收三个分工并核对API合同，再整体验证。E-001已终态，不重启或把旧来源选型结论冒充本轮代码证据。

- r5收口：三个实现分工及只读代码review均已返回/停止写入；S5/E-002证据已入主STEPS，Task继续保留S6/S7。当前包与示例是产品代码，不是Probe；预览由pnpm renderer:dev提供。恢复时针对下一明确切片创建新Execution，不重启E-002。
