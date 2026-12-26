# Desk Tidy Sticky · 项目级 Agent 入口

## 适用范围

1. 本文件记录 `desk_tidy_sticky` 长期有效的项目边界、外部渲染引擎依赖、常用命令与文档入口。
2. 全局规则以 `$CODEX_HOME/AGENTS.md` 与 `$CODEX_HOME/docs/` 为准；机器路径与远端连接真相见 `$CODEX_HOME/docs/environment/current-truth.md`。

## 渲染引擎边界（Folio）

1. 本项目的 Markdown、块级文档、结构化表格、多媒体、递归折叠块与双轴主题渲染/编辑能力统一由独立私有组件库 **Folio（`@sqmw/folio`）** 提供，上游仓库为：`https://github.com/sqmw/folio`。
2. 本仓库不保存渲染器源码副本或旧 `examples/renderer-web/`；通过 `package.json` 锁定 `@sqmw/folio` 的私有 Git 标签消费（`pnpm-workspace.yaml` 已放行 `allowBuilds["@sqmw/folio"]` 以在安装期自动构建 `dist/`）。
3. 消费边界：
   - 桌面端（Tauri + SvelteKit）：经 `src/lib/markdown/*` 薄转发层调用 `@sqmw/folio/markdown`，保持桌面笔记存储与既有路径兼容。
   - Web 客户端（`apps/web/`）：直接消费 `@sqmw/folio` 与 `@sqmw/folio/svelte`，文档管理与 IndexedDB 持久化由宿主负责。
4. 任何渲染器核心、编辑器交互、表格/多媒体/折叠块/主题引擎改造，一律前往独立仓库 `https://github.com/sqmw/folio` 开发、本地验证并发布新标签后再回本仓升级依赖，严禁在本仓复制或魔改渲染器源码。详见 [Folio 集成说明](docs/architecture/folio-integration.md)。

## 首读顺序

1. 先读本文件，确认桌面/Web/Folio 三方边界。
2. 再读 [README.md](README.md) 与 [docs/README.md](docs/README.md) 定位专题文档。
3. 查当前交付线与风险：[docs/agent-context/current.md](docs/agent-context/current.md)，任务与决策分别查 [docs/TODO.md](docs/TODO.md) 与 [docs/DECISIONS.md](docs/DECISIONS.md)。

## 常用命令

- 安装依赖：`pnpm install`（`make install`）
- 桌面前端/Rust 检查：`make check`（前端单查：`pnpm check`）
- 桌面前端单测与转发一致性：`pnpm test:frontend`（完整测试：`make test`）
- Web 客户端开发 / 检查 / 测试 / 构建：`pnpm web:dev`、`pnpm web:check`、`pnpm web:test`、`pnpm web:test:media`、`pnpm web:build`
- 桌面构建：`pnpm build` / `make build`

## 工作区路径说明

- 双端根目录映射以 `$CODEX_HOME/docs/environment/current-truth.md` 为准（当前联想 Windows 项目根为 `D:\language\rust\code\desk_tidy_sticky`，旧 `F:\language\...` 仅作历史回溯）。
