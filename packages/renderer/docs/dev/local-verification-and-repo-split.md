# 本地验证、独立演示与私有仓库拆出指南

Folio 当前定位为私有组件库（`@sqmw/folio`，`"private": true`），**不配置 GitHub Actions**；所有构建、类型、测试、打包与浏览器封装验证均在本机完成。

## 1. 本地验证门禁

在包根目录执行：

```bash
# 快速核心门禁（每次提交前必跑）
pnpm verify
# 等价于：
# 1. pnpm check      -> svelte-check（0 errors / 0 warnings）
# 2. pnpm typecheck  -> tsc -p ./tsconfig.json --noEmit（strict + checkJs）
# 3. pnpm test       -> node --test tests/*.test.js（123 项纯核心与契约测试）
# 4. pnpm build      -> svelte-package -i src -o dist（生成 dist/ 与 .d.ts）
# 5. pnpm lint:pkg   -> publint --strict（校验 exports / types / package.json）

# 完整本地验收（发版或较大改动前跑）
pnpm verify:all
# 依次执行 pnpm verify + 多实例封装 Playwright E2E + 独立 Demo 构建
```

> 若系统未在 `packages/renderer/node_modules` 安装 Playwright，可通过环境变量 `BROWSER_TEST_NODE_MODULES=<含 playwright 的 node_modules 路径>` 运行 `pnpm test:e2e:encapsulation`（`tests/e2e/harness.mjs` 原生支持，不写死任何机器绝对路径）。

## 2. 独立浏览器演示（`demo/`）

`demo/` 是 Folio 自带的零外部依赖演示应用，直接通过 `@sqmw/folio*` 别名消费 `dist/`，用于脱离业务宿主独立验证编辑器交互、主题工坊、表格、多媒体与递归折叠块：

```bash
# 先构建 dist，再启动独立演示服务（默认 http://127.0.0.1:5195）
pnpm build && pnpm demo:dev

# 验证独立演示生产构建（产物写入系统临时目录，不污染仓库）
pnpm demo:build
```

## 3. 从单体仓库拆出为独立私有仓库 `folio`

当准备将当前目录拆分为独立私有 GitHub 仓库 `folio` 时，推荐使用 `git filter-repo` 保留完整提交历史（先在临时克隆中操作，不直接改动原工作区）：

```bash
# 1. 克隆一份隔离副本用于抽离历史
git clone --no-local <主仓库相对路径> ../folio-extract
cd ../folio-extract

# 2. 仅保留原 packages/renderer 子目录并提升为仓库根
git filter-repo --path packages/renderer --path-rename packages/renderer/:

# 3. 在新仓库根目录安装依赖并跑通完整本地验收
pnpm install
pnpm verify:all

# 4. 关联私有 GitHub 仓库并推送首版基线标签
git remote add origin git@github.com:<your-user>/folio.git
git branch -M main
git tag -a v0.1.0 -m "Folio 0.1.0 initial standalone baseline"
git push -u origin main --tags
```

## 4. 业务项目消费私有 `@sqmw/folio` 的方式

拆分后，私有业务仓库可按需二选一，无需公开发布 npm 或配置 CI：

1. **Git SSH 标签依赖（推荐，可锁定版本）**：
   在宿主 `package.json` 中使用 `git+ssh://git@github.com/<your-user>/folio.git#v0.1.0`（或配合 `pnpm prepare` 构建 `dist/`，或将发版分支/tag 包含预构建产物）。
2. **本地 `pnpm pack` 归档包（零网络依赖）**：
   在 `folio` 仓库运行 `pnpm verify && pnpm pack --pack-destination ../vendor`，在宿主以 `file:../vendor/sqmw-folio-0.1.0.tgz` 安装，或在本机多仓开发时使用 `pnpm link` / pnpm workspace 联调。
