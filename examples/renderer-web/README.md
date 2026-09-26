# 自研渲染器 Web 示例

从仓库根目录运行 `pnpm renderer:dev`，打开命令输出的loopback地址（默认端口5193，被占用时Vite另选）。页面直接消费 `packages/renderer`，不加载Tauri、不依赖Go Server。

可以在单元格原位富文本输入、Shift选择/行列选择、右键复制剪切清空、复制行列、拖调列宽、合并拆分和撤销；TSV/HTML/内部结构化粘贴均有边界校验。Enter下一行、Shift+Enter格内换行、Tab下一格。聚焦不切换为源码输入框，阅读/编辑共用盒模型。localStorage key 为 `desk-tidy-renderer:web-demo:v1`；未保存时切文档会提示，坏文件不会替换内容。浏览器存储不是可靠长期备份，提供JSON导入/导出。

本示例是组件使用样例，不是完整Web产品；Markdown区块采用简单的源码编辑/预览宿主。实际桌面 `notes.json`、插件和窗口均不参与。

`pnpm renderer:build` 输出到运行时推导的系统临时目录，不在同步仓库写入缓存/构建数据。`pnpm renderer:test:browser` 使用独立浏览器上下文和临时loopback服务，结束后关闭测试自己的浏览器/服务，截图留在输出的临时目录。
