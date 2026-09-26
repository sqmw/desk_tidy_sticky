# 自研共用核心的 Web 客户端：上下文 r4

- 绑定 T-WEB-CLIENT@v4 / E-002 / S2；权威状态见[TODO](../../TODO.md#t-web-client)和[STEPS](../../STEPS.md#t-web-client)。
- Parent `/root`，single-writer；基线 d56579c；用户要求开始正式Web，渲染为核心。已有原生/课表未提交改动不属本轮。
- 先实现无存储依赖的文档编辑装配，复用自研库；不复制表格规则。自建Svelte外壳已确认，见D-BLOCK-007；本轮按前端先行假设交付独立IndexedDB适配，Go登录/读写仍留S3，不伪称云端完成。
- 依赖未完成不代表无法做独立前端准备，也不降低原任务最终Server读写验收。当前示例保持独立，不改名冒充正式产品。
- 导航：[渲染库](../../architecture/renderer-library.md)；验证入口 packages/renderer/tests、renderer:check、独立浏览器上下文。

- 当前代码地图：[Web客户端](../../architecture/web-client.md)。验证入口web:check/web:test/web:test:browser/web:build；旧demo及桌面前端另作回归。

- E-002已收口，实测与限制回指主STEPS及[review](../../reviews/2026-09-26-web-client.md)。恢复Go接入需新Execution并核对T-SYNC-SERVER实际合同；不要复启E-002，也不要把当前IndexedDB视为已接云端。
