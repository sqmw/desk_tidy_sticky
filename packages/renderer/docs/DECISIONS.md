# Folio 架构与契约决策记录

本文件只保留当前生效（`accepted`）的长期决策，字段以 `tracking-decision` JSON 块为唯一真相。被替代或失效决策按规则归档至 `docs/archive/` 并在此保留稳定锚点。

## D-FOLIO-001 · 采用 Folio (`@sqmw/folio`) 独立私有包身份与纯本地验收门禁 <a id="d-folio-001"></a>

```tracking-decision
{
  "id": "D-FOLIO-001",
  "date": "2026-12-26",
  "status": "accepted",
  "conclusion": "独立渲染器组件库定名为 Folio（npm 包名 @sqmw/folio，标记 private: true，目标私有仓库 folio），对外与文档彻底去除早期宿主品牌；私有阶段不配置 GitHub Actions，全部验证通过本地 pnpm verify 与 pnpm verify:all 门禁完成。",
  "trigger": "组件库封装加固完成并准备长期作为独立私有 GitHub 仓库维护，原名称绑定单一宿主且私有仓库无需付费云端 CI。",
  "context": "用户明确选定 Folio 名称、私有定位、去宿主品牌化以及纯本地验证策略。",
  "affects": [
    "package.json",
    "AGENTS.md",
    "README.md",
    "docs/",
    "demo/"
  ],
  "alternatives": [
    "继续沿用旧宿主命名空间并在私有仓库配置 GitHub Actions 流水线（已否决：品牌耦合重且引入不必要的 CI 成本）",
    "立即公开发布至 npm registry（已否决：当前定位为私有自用组件库）"
  ],
  "commit": "本条所在提交",
  "supersedes": []
}
```

## D-FOLIO-002 · 纯核心零 DOM 分层、多实例隔离与公开子路径导出 <a id="d-folio-002"></a>

```tracking-decision
{
  "id": "D-FOLIO-002",
  "date": "2026-12-26",
  "status": "accepted",
  "conclusion": "纯核心（document/block-document/markdown/table/media/theme）严格零 DOM 与框架依赖，Svelte 5 组件与静态 CSS 作为可选子路径导出（经 @sveltejs/package 构建并通过 publint --strict 校验）；浮层统一经 Body Portal 渲染并提供 --renderer-z-* token、$props.id()、引用计数高亮与聚焦级监听以保证多实例与 Tailwind/transform 宿主兼容。",
  "trigger": "双干净上下文独立封装审计识别出全局状态泄漏、多实例 ID 冲突、被动加载脏写、祖先样式串色与缺少类型产物等 P0 阻塞项。",
  "context": "为保证任意外部宿主仅凭公开 exports 即可稳定嵌入多个独立编辑器实例。",
  "affects": [
    "src/",
    "svelte.config.js",
    "tsconfig.json",
    "tests/e2e/encapsulation-multi-instance.mjs"
  ],
  "alternatives": [
    "暴露原始 src/*.svelte 源码给宿主自行编译（已否决：跨宿主类型与路径解析脆弱，无法通过 publint --strict 与严格 TypeScript 消费校验）"
  ],
  "commit": "900e630",
  "supersedes": []
}
```

## D-FOLIO-003 · 规范化 Wire Format 命名并保留解析层只读兼容窗口 <a id="d-folio-003"></a>

```tracking-decision
{
  "id": "D-FOLIO-003",
  "date": "2026-12-26",
  "status": "accepted",
  "conclusion": "新建与序列化统一输出 folio-document、folio-theme、application/x-folio-table+json、data-folio-table 及静态类 .folio-*；仅在解析入口保留早期格式（desk-tidy-renderer、desk-tidy-renderer-theme、application/x-desk-tidy-table+json、data-desk-tidy-table）的只读兼容别名，避免既有持久化文档与主题打不开。",
  "trigger": "更名为 Folio 后需彻底去除默认输出中的历史宿主品牌，同时不能破坏存量浏览器本地文档与主题。",
  "context": "在满足品牌洁净与存量数据无损读取之间取最小兼容面，并登记明确退出条件。",
  "affects": [
    "src/document.js",
    "src/theme.js",
    "src/document-renderer.js",
    "src/styles.css",
    "src/svelte/table-clipboard.js",
    "docs/contracts/data-and-formats.md"
  ],
  "alternatives": [
    "硬切割旧格式不保留读取兼容（已否决：会直接导致存量宿主已保存文档与主题加载报错）",
    "继续在默认输出中使用旧格式字符串（已否决：与独立品牌定位冲突）"
  ],
  "commit": "ff19fb3",
  "supersedes": []
}
```
