# Folio 项目级 Agent 入口

## 适用范围

1. 本文件记录 Folio（`@sqmw/folio`）长期有效的协作边界、首读顺序、常用命令与文档路由。
2. 全局规则仍以 `$CODEX_HOME/AGENTS.md` 和 `$CODEX_HOME/docs/` 为准；本文件只补充本项目事实，不复制全局正文。

## 项目事实

1. 项目名称：`Folio`（npm 包名 `@sqmw/folio`，私有包 `"private": true`，目标私有仓库 `folio`）。
2. 主语言 / 技术栈：ESM JavaScript（JSDoc 严格类型检查）+ 可选 Svelte 5 组件；`@sveltejs/package` 输出 `dist/` 与 `.d.ts`。
3. 项目根目录：所有源码、配置与文档均使用仓库相对路径，不写入依赖个人机器的绝对路径。
4. 跨机器同步 / CI 策略：私有仓库阶段**不配置 GitHub Actions**；全部门禁在本机通过 `pnpm verify` 与 `pnpm verify:all` 完成。
5. 大型数据集 / 远端大文件：无（测试夹具均为仓库内小型纯文本/合成样例）。
6. 冻结基线入口：文档格式 `folio-document@1`、主题格式 `folio-theme@1` 与公开子路径 exports 契约，详见 `docs/contracts/data-and-formats.md` 与 `docs/DECISIONS.md`。

## 本机开发边界

1. 本机主工作区与 Git 是唯一权威源码入口；修改源码、公共接口、主题/文档契约或模块目录后，同轮在本机完成验证并同步受影响的 `docs/` 文档。
2. 纯核心模块（`src/markdown/`、`src/table/`、`src/media/`、`src/document*.js`、`src/theme.js`、`src/block-document.js`）严禁引入 DOM、Svelte、Tauri 或宿主私有路径。
3. 禁止在对外名称、文档、默认 wire format 或新样式中重新引入历史宿主品牌；仅在解析入口维护已登记的只读兼容别名。

## 首读顺序

1. 先读本文件，确认边界、冻结契约与命令入口。
2. 再读 `README.md`，确认公开入口、快速接入与最小验证方式。
3. 读 `docs/agent-context/current.md`（P1 公共约束与导航）并核对 `docs/TODO.md` / `docs/DECISIONS.md`。
4. 按任务关键词查 `docs/README.md`、`docs/agent-context/p2-capability-index.md` 或 `docs/architecture/code-map.md`，再定向打开 1–2 个 P2 专题文档。

## AI 上下文分层

1. `P0` 硬约束：本文件（保持精简，不堆过程历史）。
2. `P1` 公共入口：`docs/agent-context/current.md`（公共约束、冻结对象与任务导航）。
3. `P2` 专题与契约：`docs/architecture/code-map.md`、`docs/agent-context/p2-capability-index.md`、`docs/contracts/*.md`、`docs/dev/*.md`。
4. `P3` 归档历史：`docs/archive/`（按需建立，存放已退役阶段与被替代决策，默认不读取）。
5. 定位源码优先走索引 → `rg --files` → 目标符号检索 → 定向读取，避免无依据整目录扫描。

## 常用命令

1. 安装依赖：`pnpm install`
2. 静态检查与类型校验：`pnpm check && pnpm typecheck`
3. 单元测试：`pnpm test`
4. 构建公开包与导出校验：`pnpm build && pnpm lint:pkg`
5. 一键本地核心门禁：`pnpm verify`
6. 完整本地验收（含封装多实例 E2E 与独立 Demo 构建）：`pnpm verify:all`
7. 运行独立浏览器演示：`pnpm demo:dev`（构建：`pnpm demo:build`）

## 文档边界

1. `README.md` 与 `docs/README.md` 只作入口与路由，不堆叠长阶段日志。
2. 新增/移动模块或改变导出接口、数据契约、组件边界与测试归属时，必须同轮更新 `docs/architecture/code-map.md` 与 `docs/agent-context/p2-capability-index.md`。
3. 重大架构取舍与版本记录分别写入 `docs/DECISIONS.md` 与 `docs/releases.md`。
