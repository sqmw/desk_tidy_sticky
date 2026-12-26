# Folio 文档入口

本目录面向 AI / Agent 与开发者共同消费，采用 `P0 / P1 / P2 / P3` 低上下文分层。不要一次通读全部文档，先按任务关键词路由，再打开 1–2 个目标专题。

## 首读顺序

1. `P0` 硬约束与命令：[AGENTS.md](../AGENTS.md)
2. `P0` 对外说明与快速开始：[README.md](../README.md)
3. `P1` 当前公共约束与导航：[agent-context/current.md](agent-context/current.md)
4. `P2` 按任务关键词查路由：[agent-context/p2-capability-index.md](agent-context/p2-capability-index.md)

## 文档索引

| 路径 | 层级 | 用途 |
| --- | --- | --- |
| [agent-context/current.md](agent-context/current.md) | P1 | 冻结基线、当前边界与工作入口 |
| [agent-context/p2-capability-index.md](agent-context/p2-capability-index.md) | P2 | 任务关键词 → 文档 / 源码 / 测试路由表 |
| [architecture/code-map.md](architecture/code-map.md) | P2 | 核心模块职责、入口文件、上下游边界与测试归属 |
| [contracts/data-and-formats.md](contracts/data-and-formats.md) | P2 | `folio-document@1`、`folio-theme@1`、表格/媒体/折叠块、安全边界与旧称兼容映射 |
| [contracts/svelte-components.md](contracts/svelte-components.md) | P2 | Svelte 5 组件 API、独立/嵌套用法、多实例隔离、Portal 与 CSS Token |
| [dev/local-verification-and-repo-split.md](dev/local-verification-and-repo-split.md) | P2 | 本地门禁（无 GitHub Actions）、独立 `demo/` 运行与拆出私有仓库 `folio` 步骤 |
| [DECISIONS.md](DECISIONS.md) | 追踪 | 长期有效的架构与契约决策（`tracking-decision`） |
| [TODO.md](TODO.md) | 追踪 | 待推进任务与验收目标（`tracking-task`） |
| [releases.md](releases.md) | 追踪 | 版本号、提交映射与变更摘要 |

## 低成本定位命令

```bash
# 按关键词检索专题文档
rg "<关键词>" docs/

# 列出源码与测试清单
rg --files src/ tests/

# 运行完整本地门禁
pnpm verify
```
