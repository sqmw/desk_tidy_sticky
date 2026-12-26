# 自研共用核心的 Web 客户端：上下文 r6

- 绑定 T-WEB-CLIENT@v4 / E-003 / S4；权威状态见[TODO](../../TODO.md#t-web-client)和[STEPS](../../STEPS.md#t-web-client)。
- Parent `/root`，single-writer；基线 ce07645；用户要求开始正式Web，渲染为核心。已有原生/课表未提交改动不属本轮。
- 先实现无存储依赖的文档编辑装配，复用自研库；不复制表格规则。自建Svelte外壳已确认，见D-BLOCK-007；本轮按前端先行假设交付独立IndexedDB适配，Go登录/读写仍留S3，不伪称云端完成。
- 依赖未完成不代表无法做独立前端准备，也不降低原任务最终Server读写验收。当前示例保持独立，不改名冒充正式产品。
- 导航：[Folio 集成说明](../../architecture/folio-integration.md)（上游 `https://github.com/sqmw/folio`）；验证入口 `pnpm web:check`、`pnpm web:test`、`pnpm web:test:media`、`pnpm web:build`。

- 当前代码地图：[Web客户端](../../architecture/web-client.md)。验证入口web:check/web:test/web:test:browser/web:build；旧demo及桌面前端另作回归。

- E-002已收口，实测与限制回指主STEPS及[review](../../reviews/2026-09-26-web-client.md)。恢复Go接入需新Execution并核对T-SYNC-SERVER实际合同；不要复启E-002，也不要把当前IndexedDB视为已接云端。

- E-003输入：用户截图显示逐块表单、大空白、“开始书写/完成编辑”和末尾按钮阻断写作。实施新建标题→正文、紧凑直接输入、当前位置/斜杠插入、焦点衔接与空块复用。纯文档命令与UI编排分离，保留旧数据/IME/保存拒绝保护。

- E-003已收口，当前[写作交互合同](../../ui/2026-09-26-web-writing-flow.md)覆盖新建/插入；恢复时按主STEPS开启新执行，不复用E-003。运行中的5194预览由既有服务热更新，本轮不另启服务或刷新用户页面。
