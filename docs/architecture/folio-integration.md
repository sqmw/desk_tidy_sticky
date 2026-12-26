# Folio 渲染与编辑引擎集成说明

Desk Tidy Sticky 的文档渲染、Markdown 解析、块级编辑、结构化表格、无后端多媒体、递归折叠块与双轴主题能力已完全独立并统一由 **Folio（`@sqmw/folio`）** 提供。

- **上游仓库（私有）**：`https://github.com/sqmw/folio`
- **包名与引入方式**：`package.json` 中通过私有 Git 标签锁定依赖（如 `"@sqmw/folio": "git+https://github.com/sqmw/folio.git#v0.1.1"`）
- **安装期构建放行**：`pnpm-workspace.yaml` 配置 `allowBuilds: { esbuild: true, "@sqmw/folio": true }`，使 `pnpm install` 自动触发上游 `prepare` 脚本构建 `dist/` 与 `.d.ts`

## 本仓库的消费边界

| 宿主模块 | 消费入口 | 职责划分 |
| --- | --- | --- |
| 桌面端（`src/`、`src-tauri/`） | `src/lib/markdown/*.js` 薄转发层 → `@sqmw/folio/markdown` | 保留桌面端既有导入路径与单一命令注册状态；桌面本地 `notes.json` 存储与贴纸窗口逻辑留在主仓 |
| Web 客户端（`apps/web/`） | `@sqmw/folio`、`@sqmw/folio/svelte` | 文档列表、搜索、收藏/回收站、IndexedDB（`desk-tidy-web-v1`）持久化与冲突保护由宿主负责，编辑与渲染全部委托 Folio |

> 渲染器核心源码、单元测试、封装多实例 E2E、独立演示（`demo/`）与完整契约文档均在 `https://github.com/sqmw/folio` 独立维护；本仓库已移除原 `packages/renderer/`、`examples/renderer-web/` 与旧渲染器专项测试脚本。

## 升级 Folio 版本流程

1. 在独立 `folio` 仓库完成改动并运行 `pnpm verify:all` 全绿后，提交并推送新标签（例如 `v0.1.2`）。
2. 在本仓库更新 `package.json` 中 `@sqmw/folio` 的标签引用并执行 `pnpm install`。
3. 运行本仓集成回归门禁：
   - `pnpm check` & `pnpm test:frontend`（包含 `tests/frontend/markdown-shim-parity.test.js` 校验桌面转发一致性）
   - `pnpm web:check` & `pnpm web:test` & `pnpm web:build`
   - `pnpm build`（桌面端静态前端构建）
   - 按需运行 `pnpm web:test:media`（验证 `apps/web` 的 IndexedDB v1→v2 升级、历史文档兼容读取与媒体持久化）
