# Folio 任务清单（TODO）

本文件作为 Folio（`@sqmw/folio`）独立任务入口，任务字段以 `tracking-task` JSON 块为唯一真相。

## 活跃与待办任务

### T-FOLIO-001 · 抽离独立私有 GitHub 仓库并打首版基线标签 <a id="t-folio-001"></a>

```tracking-task
{
  "id": "T-FOLIO-001",
  "name": "抽离独立私有 GitHub 仓库并打首版基线标签",
  "version": "v1",
  "mode": "lightweight",
  "status": "pending",
  "unplanned_reason": "拆仓时机由用户自行决定，当前处于独立仓准备就绪状态，暂不强建 Milestone",
  "goal": "按 docs/dev/local-verification-and-repo-split.md 使用 git filter-repo 将当前包抽离至独立私有仓库 folio 并推送 v0.1.0 基线标签。",
  "scope": "隔离克隆抽离历史、新仓本地 pnpm verify:all 复验、推送私有远端与首版 tag，以及验证宿主通过私有 Git 标签或 tarball 消费。",
  "acceptance": "独立仓库内 pnpm verify:all 全绿、私有远端存在 main 与 v0.1.0 标签，且外部宿主可通过公开入口稳定安装并构建。",
  "execution_ref": "",
  "acceptance_evidence": []
}
```

### T-FOLIO-002 · 表格编辑能力渐进完善（Stage 2+） <a id="t-folio-002"></a>

```tracking-task
{
  "id": "T-FOLIO-002",
  "name": "表格编辑能力渐进完善",
  "version": "v1",
  "mode": "lightweight",
  "status": "pending",
  "unplanned_reason": "表格按用户要求渐进演进，待后续排期决定优先级，暂不强建 Milestone",
  "goal": "在已完成的矩形拖选、合并拆分与行列手柄交互基础上，按需演进单元格对齐、底色、表头样式与更流畅的键盘编辑体验。",
  "scope": "纯表格模型增量扩展（向后兼容 table@1）与 Svelte 5 TableEditor 交互控件，附带对应单测与 Playwright E2E。",
  "acceptance": "新增能力保持 table@1 向后兼容，pnpm verify:all 全部通过且无多实例/移动端回归。",
  "execution_ref": "",
  "acceptance_evidence": []
}
```
