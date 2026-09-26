# Desk Tidy Web

独立 Svelte 文档工作台，共用 `packages/renderer`。这是正式客户端的本地前端首版；Go 登录/云端保存尚未接入，不代表公网产品已验收。原 `examples/renderer-web` 保持组件验证用途。

仓库根目录安装既有依赖后运行：

```sh
pnpm web:dev
```

默认 `http://127.0.0.1:5194/`，严格占用该端口，不自动漂移。demo 仍使用 5193。Hash URL 定位当前文档，可刷新重开；文档数据只属于此浏览器及当前 origin，链接不是分享功能。

```sh
pnpm web:check
pnpm web:test
pnpm web:test:browser
pnpm web:test:writing
pnpm web:build
```

浏览器测试运行时发现约定见[命令文档](../../docs/build/make-commands.md)。构建输出在终端显示的系统临时目录，缓存及浏览器证据也位于临时目录；静态资源使用相对 base，支持静态子目录托管。没有自动发布操作。

自动保存默认等待800ms；通过`VITE_WEB_AUTOSAVE_MS`显式设置50–10000ms（测试可用100，模板见`.env.example`）。默认测试不改变生产值。

交互：新建后直接输入标题，Enter进入正文；空文字区输入`/`或点侧边`＋`插入文字/表格，光标随新内容进入；Ctrl/⌘+Enter继续下一文字区。正文自动长高，移动/移除位于`⋮`菜单。

功能：多文档、新建/改名、全文搜索（含表格）、收藏、可恢复回收站、JSON/Markdown/文本导入、完整 JSON 导出、自动保存与失败恢复；编辑页复用自研文字/表格组件及纯区块操作。普通文字仍使用 Markdown 源码编辑，表格原位富文本编辑；不宣称完整文档富文本编辑器。

存储：IndexedDB `desk-tidy-web-v1` / `documents`，独立于 demo 的 localStorage 和桌面 notes.json；不会自动读取或迁移这些数据。重要内容用导出保存副本。清理浏览器站点数据会删除本地资料库，未配置云端备份。

导航：[Web代码地图与验收](../../docs/architecture/web-client.md)、[主任务](../../docs/TODO.md#t-web-client)。本目录属于现有Git仓库，不独立初始化或重复维护任务状态。
