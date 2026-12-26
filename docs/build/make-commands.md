# Make 命令入口

## 背景

本项目是 Tauri 2 + SvelteKit 桌面应用，日常开发同时覆盖 macOS 和 Windows。
为降低跨端启动、检查、构建和打包命令的记忆成本，项目根目录提供统一 `Makefile`。

## 当前命令

| 命令 | macOS | Windows | 说明 |
|---|---|---|---|
| `make install` | 支持 | 支持 | 执行 `pnpm install` |
| `make dev` / `make start` | 支持 | 支持 | 执行 `pnpm tauri dev`，启动桌面开发模式 |
| `make frontend-dev` | 支持 | 支持 | 执行 `pnpm dev`，只启动前端服务 |
| `make check` | 支持 | 支持 | 先执行 `pnpm check`，再执行 `cargo check --manifest-path src-tauri/Cargo.toml` |
| `make check-frontend` | 支持 | 支持 | 只执行前端检查 |
| `make check-rust` | 支持 | 支持 | 只执行 Rust 检查 |
| `make test` | 支持 | 支持 | 依次执行前端交互测试和 Rust 单元测试 |
| `make test-frontend` | 支持 | 支持 | 只执行前端交互测试 |
| `make test-rust` | 支持 | 支持 | 只执行 Rust 单元测试 |
| `make build` | 支持 | 支持 | 执行 `pnpm tauri build --no-bundle`，生成 release 可执行文件 |
| `make build-frontend` | 支持 | 支持 | 执行 `pnpm build`，只构建前端产物 |
| `make package` | 支持 | 支持 | 执行 `pnpm tauri build`，生成当前平台 bundle |
| `make package-portable` | 不支持 | 支持 | 生成 Windows portable zip，不主动结束正在运行的程序 |
| `make package-portable-stop` | 不支持 | 支持 | 生成 Windows portable zip，并先结束 `desk_tidy_sticky.exe` |
| `make clean` | 支持 | 支持 | 删除本地构建产物 |

## 脚本边界

- `Makefile` 只保留统一入口和平台路由。
- macOS / POSIX 逻辑在 `scripts/make/task.sh`。
- Windows 逻辑在 `scripts/make/task.ps1`。
- Windows portable zip 的实际组装继续由 `scripts/windows/build-portable-zip.ps1` 负责。

## 工具版本

### 正式 Web 客户端

复用 package scripts：`pnpm web:dev` 启动独立应用（默认 5194，端口冲突时报错）；`pnpm web:check`、`pnpm web:test`、`pnpm web:test:browser`、`pnpm web:test:writing`、`pnpm web:test:media`、`pnpm web:build` 分别运行静态检查、流程单测、隔离浏览器回归、写作交互、媒体持久化与静态构建。浏览器运行时发现与下面相同，不自动安装依赖。

正式 Web 使用独立 IndexedDB 并消费外部渲染组件库 **Folio（`@sqmw/folio`，`https://github.com/sqmw/folio`）**；构建/缓存/测试截图写入系统临时目录，命令输出给出实际位置。生产构建使用相对资源路径，Hash 导航不要求服务端页面路由回退。默认自动保存延迟 800ms；`VITE_WEB_AUTOSAVE_MS` 支持 50–10000ms，测试可设 100，非法值回退 800。配置模板见 `apps/web/.env.example`。详见 [Web 代码地图](../architecture/web-client.md)、[Folio 集成说明](../architecture/folio-integration.md) 和 [应用 README](../../apps/web/README.md)。

### 渲染引擎依赖（Folio）

文档与富文本渲染器已独立至私有仓库 `https://github.com/sqmw/folio`（`@sqmw/folio`），本仓库通过 `package.json` 锁定 Git 标签消费，并在 `pnpm-workspace.yaml` 放行 `allowBuilds["@sqmw/folio"]` 以在 `pnpm install` 期间自动运行上游 `prepare` 构建 `dist/`。渲染器自身单测、封装 E2E 与独立演示请在上游 `folio` 仓库运行 `pnpm verify:all` / `pnpm demo:dev`。本仓库 `pnpm test:frontend` 包含桌面端 `src/lib/markdown/*` 对 `@sqmw/folio/markdown` 的转发一致性回归。

### 可选浏览器编辑回归

`pnpm test:browser` 执行 `scripts/tests/review-editor-dom.mjs`：在系统临时目录建立夹具，复用实际 Svelte 编辑器组件，以模拟存储验证失焦/关闭、保存失败/重试、外部冲突、Enter 分块成功与回滚。只监听 loopback 随机端口；关闭自己创建的浏览器和服务，保留截图/夹具路径便于诊断，不读写应用数据。

需要已有 Playwright：默认从项目依赖解析，或通过 `BROWSER_TEST_NODE_MODULES` 指向现有工具运行时的 node_modules。浏览器默认用 Playwright Chromium；`PLAYWRIGHT_CHROMIUM_EXECUTABLE` 可指向现有 Chromium/Chrome。该入口不自动安装依赖，不属于默认 `make test`；运行环境依赖通过运行时发现提供，不在项目写入机器路径。该 DOM 回归不能证明 Tauri IPC、登录启动或真实多屏行为。

插件产品页面回归：`pnpm test:plugins:browser`，复用上述浏览器环境变量。真实组件与外部 JS Worker覆盖安装、导入预览/取消/保存/重开、失败重试、启停卸载；原生调用使用测试替身，不调度系统通知，不读取用户数据。运行数据与截图位于系统临时目录。

- Node 依赖管理器固定为 `pnpm@10.28.2`，声明在 `package.json` 的 `packageManager` 字段。
- `pnpm-workspace.yaml` 通过 `allowBuilds.esbuild: true` 与 `allowBuilds["@sqmw/folio"]: true` 允许安装期运行 `esbuild` 与 Folio 的 `prepare` 构建脚本，用于避免非交互终端中被 pnpm 的 build 审批阻塞。

## Windows 使用约定

在 Windows 的项目根目录执行：

```powershell
make dev
make check
make test
make package
make package-portable
```

如果构建时确认为本轮临时运行产物占用了 exe，再使用：

```powershell
make package-portable-stop
```

该目标会调用 `scripts/windows/build-portable-zip.ps1 -StopRunning`，会结束正在运行的 `desk_tidy_sticky.exe`。

## 验证建议

最低验证：

```bash
make help
make check
make test
```

打包验证：

- macOS：执行 `make package` 后检查 `src-tauri/target/release/bundle/`。
- Windows：执行 `make package` 或 `make package-portable` 后检查 `src-tauri\target\release\bundle\`。
