# 共用核心v2执行历史

原记录由D-BLOCK-005调整为自研Web优先；E-001字段不改写，未开始阶段按用户新指令标记跳过并映射到v3，不冒充实施。下方链接仅按迁移位置调整。

### T-BLOCK-EDITOR · 内容渲染器 Block 化重构 @v2

<a id="t-block-editor"></a>

所有者 `/root`；single-writer；[Task](../TODO.md#t-block-editor) · [上下文](../agent-context/tasks/T-BLOCK-EDITOR.md)。当前用户授权先推进共用核心；Go Server不属于本执行。

```tracking-step
{"id":"T-BLOCK-EDITOR/S1","name":"竞品差距与共用核心边界","task_id":"T-BLOCK-EDITOR","task_version":"v2","number":1,"status":"已完成","evidence":["research/2026-09-26-block-editor-comparison.md：当前源码/Notion官方/固定AppFlowy源码矩阵，明确普通表格与数据库边界","plans/2026-09-26-shared-block-editor.md：共同核心、TB01–09、来源候选与双宿主验证门；具体路线和实施范围为建议，不冒充已运行","只读分工回归14/14通过；方案review修正空白保留及保真导出/Markdown降级歧义"]}
```

```tracking-step
{"id":"T-BLOCK-EDITOR/S2","name":"同一编辑核心的双宿主验证","task_id":"T-BLOCK-EDITOR","task_version":"v2","number":2,"status":"已跳过","evidence":["bafed50保存原未开始计划；本条仅记录获批路线替换，无运行通过主张"],"skip_authorization":"用户2026-09-26 D-BLOCK-005明确自研库与Web优先；旧v2阶段未执行，S2→v3/S5，S3→v3/S5+S6，S4→v3/S7，功能目标保留而非取消"}
```

```tracking-step
{"id":"T-BLOCK-EDITOR/S3","name":"块交互与增强表格实施","task_id":"T-BLOCK-EDITOR","task_version":"v2","number":3,"status":"已跳过","evidence":["bafed50保存原未开始计划；本条仅记录获批路线替换，无运行通过主张"],"skip_authorization":"用户2026-09-26 D-BLOCK-005明确自研库与Web优先；旧v2阶段未执行，S2→v3/S5，S3→v3/S5+S6，S4→v3/S7，功能目标保留而非取消"}
```

```tracking-step
{"id":"T-BLOCK-EDITOR/S4","name":"桌面接入、迁移及完整回归","task_id":"T-BLOCK-EDITOR","task_version":"v2","number":4,"status":"已跳过","evidence":["bafed50保存原未开始计划；本条仅记录获批路线替换，无运行通过主张"],"skip_authorization":"用户2026-09-26 D-BLOCK-005明确自研库与Web优先；旧v2阶段未执行，S2→v3/S5，S3→v3/S5+S6，S4→v3/S7，功能目标保留而非取消"}
```

```tracking-execution
{"id":"T-BLOCK-EDITOR/E-001","name":"收敛共用核心边界并推进首个验证闭环","task_id":"T-BLOCK-EDITOR","task_version":"v2","status":"succeeded","authorization":"用户2026-09-26明确先推进Web/桌面共用渲染器，后补充由AI调研对比Notion差距并增强表格；本次先完成S1取证和可审阅方案，不自行冻结尚未证实的复用或迁移路线","scope":"现有功能与官方竞品比较、增强表格候选清单、共用编辑核心和平台适配边界；保留原代码/数据，Go Server不实施","steps":["T-BLOCK-EDITOR/S1"],"evidence":["S1源码/官方文档/建议方案核对闭环完成，不含双宿主运行","AppFlowy主Web@10e79e3与独立组件@cf32992分别核实；Notion合并及多格粘贴边界有官方来源","14项既有前端底线通过；追踪/本地链接/历史保留与diff检查通过；首轮链接检查发现旧决策迁移后相对路径失效，调整链接后复检通过","文档-only提交；未修改业务源码/依赖/真实数据，S2–S4尚未实施"],"stop_reason":""}
```

现行执行入口：[T-BLOCK-EDITOR@v3](../TODO.md#t-block-editor)。
