# Folio 当前公共上下文（P1）

本页只保留跨任务生效的公共约束、冻结契约与导航入口；具体模块细节见 P2 专题文档，不在此复述正文或堆叠过程日志。

## 当前定位与基线状态

- **包身份**：`@sqmw/folio`（`0.1.0`，`"private": true`），计划以独立私有 GitHub 仓库 `folio` 长期维护。
- **验证策略**：不配置 GitHub Actions；所有发布前与日常改动均以本地 `pnpm verify` 与 `pnpm verify:all` 作为放行门。
- **目录现状**：源码在 `src/`，单元测试与独立封装 E2E 在 `tests/`，独立浏览器演示在 `demo/`，构建产物输出至 `dist/`（`.gitignore` 忽略）。

## 冻结基线（变更前须提案并记录 Decision）

1. **文档与主题格式**：`folio-document@1`、`folio-theme@1`，以及针对历史持久化数据的只读兼容别名（详见 [data-and-formats.md](../contracts/data-and-formats.md)）。
2. **公开子路径 Exports**：`.`、`./document`、`./block-document`、`./markdown`、`./table`、`./media`、`./theme`、`./svelte`、`./styles.css`、`./package.json`（均经 `publint --strict` 校验）。
3. **无宿主污染边界**：`src/` 零 DOM/框架耦合于纯核心层，零 Tauri / 业务宿主依赖，多实例安全、可嵌套于 CSS `transform` 容器与 Tailwind Preflight 环境。

## 快速导航

- 找模块路径与测试归属：[code-map.md](../architecture/code-map.md)
- 按关键词定位专题：[p2-capability-index.md](p2-capability-index.md)
- 查看架构决策：[DECISIONS.md](../DECISIONS.md)
- 查看待办与拆仓计划：[TODO.md](../TODO.md)
- 拆出独立私有仓库操作：[local-verification-and-repo-split.md](../dev/local-verification-and-repo-split.md)
