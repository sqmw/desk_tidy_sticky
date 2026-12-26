# Project STEPS

主 STEPS：承载正在推进的 Task 的宏观步骤序列与执行位置。任务级状态只在 [Project TODO](TODO.md) 维护，本文件只维护步骤状态。

活跃步骤块数量：**6**

步骤状态取值：`未开始` / `进行中` / `受阻` / `已完成` / `已跳过`

---

## 活跃步骤块

### T-BLOCK-EDITOR · 内容渲染器 Block 化重构 @v3

<a id="t-block-editor"></a>

Parent `/root`；[Task](TODO.md#t-block-editor) · [Folio 集成说明](architecture/folio-integration.md)（渲染器独立仓库 `https://github.com/sqmw/folio`） · [原 v2 记录](archive/2026-09-26-block-editor-v2-execution.md)。

```tracking-step
{"id":"T-BLOCK-EDITOR/S5","name":"自研渲染器独立库与Web表格首版","task_id":"T-BLOCK-EDITOR","task_version":"v3","number":1,"status":"已完成","evidence":["packages/renderer独立自研核心、14旧入口转发、结构化表格/Svelte组件、Web示例与文档保存边界完成","91项单测（45库+46原前端）、8组浏览器交互；库/示例/原应用check均0错误0警告；双前端构建通过","离线pack解包后按公共包名导入root/table/markdown并JSON往返通过；未发布npm/公网，未进行真实桌面迁移","reviews/2026-09-26-renderer-library.md记录review修复、反例、截图与剩余范围"]}
```

```tracking-step
{"id":"T-BLOCK-EDITOR/S6","name":"完整块交互与富文本编辑完善","task_id":"T-BLOCK-EDITOR","task_version":"v3","number":2,"status":"进行中","evidence":["E-003完成表格同DOM原位富文本、固定工具栏、选区/行列/剪贴板/列宽操作；聚焦位移与尺寸变化0px；文档级跨块部分仍未完成","E-005完成文档级统一事务历史：文字/表格/结构编辑共用一条撤销栈，表格撤销委托文档层，宿主拒绝不动光标，外部载入开新栈；跨块选择/拖拽仍未完成","E-006完成跨块选择与拖拽排序：纯核心范围/多块移动/删除/复制，拖动手柄排序、Shift范围多选、批量删除复制、Alt+方向键移动，均为单条历史事务；触摸拖拽未做","E-007编辑器架构转向：旧单活动块Markdown源码编辑判定失败弃用，按Notion块模型重做BlockEditor（每行一块、WYSIWYG、Enter拆分/Backspace合并、快捷语法、斜杠菜单、Turn into、拖拽多选、格式条），DocumentEditor已切换","E-008编辑态最小粒度：仅活动块contenteditable、其余静态渲染，占位符/手柄/历史条/表格工具栏与行列轴按需显现不跳版","E-009修复renderer-web demo入口仍用旧MarkdownEditor（编辑文字按钮+源码textarea）：改用DocumentEditor，删除MarkdownSection"]}
```

```tracking-step
{"id":"T-BLOCK-EDITOR/S7","name":"数据迁移、消费者适配与桌面接入","task_id":"T-BLOCK-EDITOR","task_version":"v3","number":3,"status":"未开始","evidence":[]}
```

```tracking-execution
{"id":"T-BLOCK-EDITOR/E-002","name":"自研核心独立化与 Web 表格首版","task_id":"T-BLOCK-EDITOR","task_version":"v3","status":"succeeded","authorization":"用户2026-09-26批准继续并明确继续自研、不用第三方编辑器、作为独立组件/库、先Web验证；桌面原生验证不作为本轮前置","scope":"现有自研Markdown核心独立化、纯表格操作及Svelte组件、Web示例/保存重开、单测与浏览器回归、本地打包检查；不发布npm/公网、不改真实笔记格式","steps":["T-BLOCK-EDITOR/S5"],"evidence":["自研解析/渲染器独立化及增强表格Web首版完成，原Markdown输出兼容；未来版本/未知JSON字段处理有反例","make test-frontend 91/91；renderer:test:browser 8组通过；pnpm check/renderer:check均0错误0警告；pnpm build与renderer:build通过","本地pack约37kB/34文件；临时node_modules按包名导入3个纯核心入口成功；未发布","只读代码review两P2已修复并定向复核；Svelte命名、代理快照、false拒绝、HTML字面量修复后复验","初次浏览器缺配套执行文件，复用已存在系统Chrome通过；旧v2未开始阶段按新授权跳过并映射S5/S6/S7，E-001字段不改","任务/链接/历史/既有改动保护及diff检查通过；详情reviews/2026-09-26-renderer-library.md；S6/S7未完成"],"stop_reason":""}
```

```tracking-execution
{"id":"T-BLOCK-EDITOR/E-003","name":"表格原位编辑与单元格操作完善","task_id":"T-BLOCK-EDITOR","task_version":"v3","status":"succeeded","authorization":"用户2026-09-26反馈编辑/查看切换改变表格尺寸，并要求完善单元格操作；授权本轮直接修正Web表格交互，保持自研库和原存储边界","scope":"同DOM原位富文本输入、几何稳定、格式工具及选择/复制剪切清空/行列复制/拖调列宽、合并剪贴板与浏览器回归；不实施文档跨块重构或桌面/Server","steps":["T-BLOCK-EDITOR/S6"],"evidence":["旧版聚焦table top+52.5px/height+56px；修复后普通/格式/空格同DOM且table/cell几何差0px，阅读模式几何也通过","108/108单测（62库+46原前端）；browser12组+inline13组+safety4组，共29组浏览器通过","pnpm check与renderer:check均0错误0警告，Web构建通过；离线包解开后新选区API按公共入口运行通过","工程review四项已修正并复验：异步粘贴目标漂移、合并格格式禁用、IME外部覆盖、拒绝后跨格草稿串写；反例保留在常驻测试","链接/追踪/diff及既有未提交改动保护检查通过；详见reviews/2026-09-26-table-in-place-editing.md；S6文档级功能和S7仍未关闭"],"stop_reason":""}
```

```tracking-execution
{"id":"T-BLOCK-EDITOR/E-004","name":"Demo 阶段定位与分层边界确认","task_id":"T-BLOCK-EDITOR","task_version":"v3","status":"succeeded","authorization":"用户2026-09-26澄清当前操作机械属于UI体验，要求开发解耦并按demo阶段定位；本轮仅同步开发约束","scope":"补充分层职责与独立验收、demo成熟度、当前上下文；不实施新的交互改造","steps":["T-BLOCK-EDITOR/S6"],"evidence":["D-BLOCK-006确认demo成熟度与功能/交互/视图/宿主分层，renderer-library.md给出职责与成对验收","文档review、100项本地链接/锚点检查、project-tracking-check和git diff --check通过","本轮仅修改开发文档与执行记录，未修改业务代码或重跑无关功能测试"],"stop_reason":""}
```

### T-WEB-CLIENT · 自研共用核心的 Web 客户端 @v4

<a id="t-web-client"></a>

Parent `/root`；single-writer；2026-09-26。见[Task](TODO.md#t-web-client)、[上下文](agent-context/tasks/T-WEB-CLIENT.md)。v3/S1准备证据保留；v4顺序为S2本地前端与共用组件→S4创建与内容插入交互→S3 Go登录/内容接口；S4由本轮可用性反馈插入，S2原验收证据保留。原Task依赖保留为最终验收条件，不阻断独立前端准备。

```tracking-step
{"id":"T-WEB-CLIENT/S1","name":"共用文档编辑组件与宿主接口","task_id":"T-WEB-CLIENT","task_version":"v3","number":1,"status":"已跳过","evidence":["v3仅完成现状核对，用户确认自建Svelte外壳后迁移v4/S2；未覆盖旧版本准备证据"],"skip_authorization":"用户2026-09-26确认自建Svelte外壳，Task升级v4，原v3准备阶段由v4/S2承接"}
```

```tracking-execution
{"id":"T-WEB-CLIENT/E-001","name":"正式 Web 客户端首版","task_id":"T-WEB-CLIENT","task_version":"v3","status":"canceled","authorization":"用户2026-09-26要求开发正式Web端，并保留自研渲染核心与分层边界","scope":"先实施独立于外壳和Server的文档编辑组件接入；外壳选型与Server实施范围待用户确认后继续","steps":["T-WEB-CLIENT/S1"],"evidence":["已核对库/任务/应用现状并建立记录；尚未修改业务代码，用户确认自建Svelte外壳，转v4/E-002"],"stop_reason":"外壳方向获新授权，Task v3迁移v4，保留准备证据"}
```

```tracking-execution
{"id":"T-WEB-CLIENT/E-002","name":"Svelte Web 客户端首版","task_id":"T-WEB-CLIENT","task_version":"v4","status":"succeeded","authorization":"用户2026-09-26要求开发正式Web并确认自建Svelte外壳、共用自研渲染器","scope":"自建Svelte Web本地前端、共用文档编辑组件、文档管理/IndexedDB保存与冲突保护、测试文档；Go接入保持后续验收","steps":["T-WEB-CLIENT/S2"],"evidence":["用户确认自建Svelte外壳，D-BLOCK-007与Task v4已留痕；正式Web前端与存储/渲染分层落地","6Web流程+110库/原前端测试通过；正式Web12组与demo12组浏览器通过；web/renderer/原应用check0/0；双Web构建通过","review修复多区块flush旧快照、保存飞行中导航、IME/回调拒绝、移动焦点及异常存储记录保护；代码地图与运行说明已同步","本轮为本地前端首版；Go登录/云端读写S3未实施，Task整体保持in_progress；既有原生/课表改动未纳入本批"],"stop_reason":""}
```

```tracking-step
{"id":"T-WEB-CLIENT/S2","name":"正式Web本地前端与共用编辑器接入","task_id":"T-WEB-CLIENT","task_version":"v4","number":1,"status":"已完成","evidence":["apps/web独立Svelte客户端与共用文档组件完成；IndexedDB文档管理/自动保存/修订冲突拒绝与另存副本闭环","116项Node测试、正式Web12组+demo12组浏览器回归、四工作区静态检查0错误0警告、两个Web构建通过","普通工程review及1440/390px目检完成，详见reviews/2026-09-26-web-client.md；Go/完整富文本未以本地证据替代"]}
```

```tracking-step
{"id":"T-WEB-CLIENT/S3","name":"Go登录与内容接口集成验收","task_id":"T-WEB-CLIENT","task_version":"v4","number":3,"status":"未开始","evidence":[]}
```

```tracking-step
{"id":"T-WEB-CLIENT/S4","name":"文档创建与内容插入交互改进","task_id":"T-WEB-CLIENT","task_version":"v4","number":2,"status":"已完成","evidence":["新建聚焦标题/Enter进入正文，文字直接输入与自动高度，空区斜杠/当前位置菜单、空块复用、表格首格焦点、区块管理收拢完成","112库/原前端+6Web单测；写作6组+Web12组+demo12组浏览器回归；库/demo/Web检查0错误0警告，正式Web构建通过","1440/390px隔离截图目检及普通工程review完成，修复重复flush误判和宽度改变后的文本裁切；见ui/2026-09-26-web-writing-flow.md"]}
```

```tracking-execution
{"id":"T-WEB-CLIENT/E-003","name":"文档创建与内容插入交互改进","task_id":"T-WEB-CLIENT","task_version":"v4","status":"succeeded","authorization":"用户2026-09-26反馈新建文档、新增文字/表格不人性化并附截图，授权修正创建/输入/插入体验，保留自研和解耦方向","scope":"新建标题焦点、无表单式文字输入、当前位置插入菜单/斜杠、插入后焦点与空块复用、精简区块控件、回归及文档；不引入第三方编辑器或改变存储格式","steps":["T-WEB-CLIENT/S4"],"evidence":["已完成S4创建/插入交互改进，保留自研核心与无存储依赖组件边界，不迁移或删除既有文档","118项Node测试；30组浏览器流程通过；三工作区静态检查0/0，正式Web构建通过","新建/菜单取消/IME/空块复用/插入焦点/前后邻居保留/宿主拒绝重试/宽度改变与重开有实际浏览器证据；原demo回归通过","代码review、截图与交互合同同步；Go、完整WYSIWYG及桌面原生未扩入，既有原生/课表未提交改动保留"],"stop_reason":""}
```

### T-PLUGIN-HOST · 第三方插件宿主 @v1

<a id="t-plugin-host"></a>

所有者Codex /root；single-writer；2026-09-11。回链：[Task](TODO.md#t-plugin-host)。目的：在主程序实现受限首包安装链路；授权与边界见D-EXT-004及[基线](plugins/timetable-v01.md)。

```tracking-step
{"id":"T-PLUGIN-HOST/S1","name":"官方课表包与原生安装边界","task_id":"T-PLUGIN-HOST","task_version":"v1","number":1,"status":"已完成","evidence":["主程序已实现完整包摘要预检/权限确认/原子独立状态；篡改包与坏状态拒绝测试通过；iOS产品内实际导入官方包、确认权限并安装启用"]}
```

```tracking-step
{"id":"T-PLUGIN-HOST/S2","name":"插件运行入口与课表使用界面","task_id":"T-PLUGIN-HOST","task_version":"v1","number":2,"status":"已完成","evidence":["插件页和Worker运行已接入；iOS安装后出现课表入口；修正独立滚动，完整课表保存/提醒验收待继续","iOS文件选择器noWindowsAvailable，Window激活重试无效；Android Emulator不被CUA识别；已请求最小用户操作/ADB授权","2026-09-11 D-EXT-006恢复：先在Mac实现管理/使用分离；旧移动工具阻塞保留为历史证据，不阻塞当前阶段。","D-EXT-006 Mac本批：管理/课表分离、工作台动态入口、完整导入预览/确认保存、进程重开课程保留、停用入口隐藏与提醒队列清空均有原生实测；浏览器反向交互通过，见mac-product-flow.md。移动及完整提醒门仍未验收。"]}
```

```tracking-step
{"id":"T-PLUGIN-HOST/S4","name":"插件主窗口接入方案","task_id":"T-PLUGIN-HOST","task_version":"v1","number":3,"status":"已完成","evidence":["主窗口接入方案v1含三产品官方来源、页面/草稿合同、源码路由、实施顺序、反例验收与恢复边界；文档review及链接/追踪校验通过，不代表代码实施"]}
```

主窗口方案先明确页面、草稿与验收边界；本轮只整理文档。后续实施须取得开始代码工作的指令，不把本执行作为代码实施证据。

```tracking-step
{"id":"T-PLUGIN-HOST/S5","name":"Mac主窗口接入与交互验收","task_id":"T-PLUGIN-HOST","task_version":"v1","number":4,"status":"已完成","evidence":["Mac主窗口插件/课表切换、原生安装/JSON导入/保存/停用/重启保留通过；真实组件回归覆盖笔记草稿、保存失败阻止导航、导入离开确认、日期保持和单Worker回收；40前端/check0错误0警告/编辑器六场景/前端构建通过，见workspace-integration-implementation.md；完整第三方/移动/提醒门仍未完成"]}
```

获准实施后按[方案第6节](plugins/workspace-integration-plan.md#6-拟实施顺序与验收)先保护草稿，再接入页面并复跑Mac闭环；不以前轮独立窗口证据替代。本阶段期间不推进移动适配。

```tracking-step
{"id":"T-PLUGIN-HOST/S3","name":"产品移动构建与生命周期回归","task_id":"T-PLUGIN-HOST","task_version":"v1","number":5,"status":"未开始","evidence":[]}
```

```tracking-execution
{"id":"T-PLUGIN-HOST/E-001","name":"课表插件产品接入基线与最小安装链路","task_id":"T-PLUGIN-HOST","task_version":"v1","status":"succeeded","authorization":"2026-09-11 用户要求主程序可安装课表v0.1及双模拟器闭环；任意第三方开放前保留安全门；2026-09-11 用户批准D-EXT-006：先在Mac落实插件入口、安装及独立课表导入使用","scope":"受限首包安装、权限确认、打开/停用/卸载、错误显示；产品按模块重做，不整包复制Probe","steps":["T-PLUGIN-HOST/S1","T-PLUGIN-HOST/S2","T-PLUGIN-HOST/S3"],"evidence":["a30f4ed已实现主程序受限包安装/权限/生命周期、Worker和课表页；60 Rust/34Node/check0错误/双端产品构建通过","iOS产品内实际预检、权限确认、安装启用和重开安装状态保留通过；最新课表导入与完整提醒矩阵因工具点击阻塞未完成，见产品检查点","用户反馈文件选择完成并选择手动Android；iOS复核安装仍有效、错误包输入被拒绝，native revision1/data=null/notificationIds空；恢复CUA仍noWindowsAvailable，未宣称保存或通知通过","2026-09-11 D-EXT-006恢复后完成Mac S2产品流程；原生安装/文件导入/预览/保存/进程重开/侧栏直达/停用入口同步及数据保留通过。37前端、check0/0、五组DOM/真实Worker通过。S3移动与整个Task安全/提醒验收未宣称完成；旧原生改动保留未混入本批前端提交。"],"stop_reason":null}
```


阶段顺序补充（D-EXT-006）：S2当前验收管理与课表入口、导入预览/保存/重开；不推进S3移动构建，也不扩大通知适配。Task整体安全与生命周期验收不减少。

阶段顺序补充（D-EXT-007）：用户批准主窗口方向的方案整理；S1→S2的旧证据保留，插入S4方案和S5主窗口接入，再回到原S3移动阶段。原S3 ID不变，仅顺序号3→5；不重启已终态E-001。目标/范围仍归Task@v1，变更的是当前承载方式和阶段顺序。

```tracking-execution
{"id":"T-PLUGIN-HOST/E-002","name":"插件主窗口接入方案整理","task_id":"T-PLUGIN-HOST","task_version":"v1","status":"succeeded","authorization":"2026-09-11 用户：就按照你的调研结果整理方案文档；仅文档、计划和决策记录，不改代码/应用/用户数据","scope":"记录同主窗口产品设计、草稿保护、复用导航、实施顺序与验收；同步索引和任务记录，保留独立窗口旧证据","steps":["T-PLUGIN-HOST/S4"],"evidence":["已交付docs/plugins/workspace-integration-plan.md@v1并登记D-EXT-007；索引/TODO/STEPS对齐，旧独立窗口合同与实测保留；本轮仅文档，代码/应用/用户数据未改","已review方案与源码路由；本地链接检查、tracking_check及git diff --check通过。S5代码接入未开始，须后续启动实施。"],"stop_reason":null}
```


```tracking-execution
{"id":"T-PLUGIN-HOST/E-003","name":"Mac主窗口插件接入与交互回归","task_id":"T-PLUGIN-HOST","task_version":"v1","status":"succeeded","authorization":"2026-09-11 用户：按照方案开始落地；覆盖workspace-integration-plan.md的Mac主窗口接入、草稿保护、验证及文档提交；不扩移动适配或插件权限","scope":"先导航保护，再嵌入管理/课表与窗内确认，最后Mac隔离数据和自动回归；保留现有原生未提交改动及用户数据","steps":["T-PLUGIN-HOST/S5"],"evidence":["按D-EXT-007复用业务组件进入工作台内容区，不再默认调用新建窗口；保留笔记状态、等待现有保存并两次检查导航；窗内对话框含Tab/Shift+Tab圈定","40项前端、check0/0、编辑器六项DOM、插件原五组及同窗口组装回归通过；Mac隔离测试包安装/导入/保存/停用/进程重开/深色目检通过，最终revision5课程保留且提醒队列空；实际通知弹出不在本次已测范围","review补齐目标查询期间保存竞态和对话框焦点循环；源码/用户数据无迁移，原生既有未提交改动及旧兼容路由保留，见实施记录"],"stop_reason":null}
```

### T-MOBILE-BASE · Android 与 iOS 基础客户端 @v2

<a id="t-mobile-base"></a>

所有者Codex /root；single-writer；2026-09-11。回链：[Task](TODO.md#t-mobile-base)。按D-EXT-004实现主程序薄移动启动和插件页，不复制实验壳、不实现完整手机版；宿主包合同先确定后交错实现，依赖任务未完成不等于整体验收放行。

```tracking-step
{"id":"T-MOBILE-BASE/S1","name":"产品移动入口与构建","task_id":"T-MOBILE-BASE","task_version":"v2","number":1,"status":"已完成","evidence":["主产品薄移动启动与平台依赖分离完成；Android APK/iOS模拟器app构建成功，iOS已启动产品页；完整功能验收仍在宿主/集成Task"]}
```

```tracking-execution
{"id":"T-MOBILE-BASE/E-001","name":"产品移动入口与构建","task_id":"T-MOBILE-BASE","task_version":"v2","status":"succeeded","authorization":"2026-09-11 用户明确要求课表v0.1产品接入与双模拟器闭环；D-EXT-004","scope":"按D-EXT-004实现主程序薄移动启动和插件页，不复制实验壳、不实现完整手机版","steps":["T-MOBILE-BASE/S1"],"evidence":["a30f4ed产品启动分离与双端工程生成/构建完成；不复制Probe壳；未宣称完整手机版或Android界面闭环已验收"],"stop_reason":null}
```

### T-TIMETABLE-PLUGIN · 课表插件与 JSON 规范 @v1

<a id="t-timetable-plugin"></a>

所有者Codex /root；single-writer；2026-09-11。回链：[Task](TODO.md#t-timetable-plugin)。按固定包合同实现学期/节次/周次/课程/提前提醒及每日视图；高级例外仍未完成；宿主包合同先确定后交错实现，依赖任务未完成不等于整体验收放行。

```tracking-step
{"id":"T-TIMETABLE-PLUGIN/S1","name":"课表 v0.1 包与规则","task_id":"T-TIMETABLE-PLUGIN","task_version":"v1","number":1,"status":"已完成","evidence":["官方JS包实现版本化学期/节次/显式周次/课程/提前提醒/每日数据；3条新增Node规则回归通过；产品交互与高级例外未据此宣告完成"]}
```

```tracking-execution
{"id":"T-TIMETABLE-PLUGIN/E-001","name":"课表 v0.1 包与规则","task_id":"T-TIMETABLE-PLUGIN","task_version":"v1","status":"succeeded","authorization":"2026-09-11 用户明确要求课表v0.1产品接入与双模拟器闭环；D-EXT-004","scope":"按固定包合同实现学期/节次/周次/课程/提前提醒及每日视图；高级例外仍未完成","steps":["T-TIMETABLE-PLUGIN/S1"],"evidence":["a30f4ed课表v0.1包及构建摘要、JSON样例和规则测试完成；保留32条计划/两时区限制，主程序使用闭环待宿主验收"],"stop_reason":null}
```

课表视觉阶段：用户针对每日大卡片截图要求重新设计；先实现周视图展示映射，再替换页面层级并回归导入/切页安全。仅调整共享课表UI，不改插件包规则和原生接口。

```tracking-step
{"id":"T-TIMETABLE-PLUGIN/S2","name":"课表周视图与视觉重设计","task_id":"T-TIMETABLE-PLUGIN","task_version":"v1","number":2,"status":"已完成","evidence":["周次导航、七天网格、跨节/重叠课程、今天突出、课程详情及按需设置完成；43前端测试、Svelte0/0、生产构建和真实组件/Worker回归通过；密集/稀疏/亮暗/窄窗口目检及深色标题对比度断言通过，见ui/2026-09-11-timetable-week-view.md"]}
```

```tracking-execution
{"id":"T-TIMETABLE-PLUGIN/E-002","name":"课表周视图与视觉重设计","task_id":"T-TIMETABLE-PLUGIN","task_version":"v1","status":"succeeded","authorization":"2026-09-11 用户提供课表页截图并明确重新设计一下这里；承接周课表主视图、紧凑导航、课程色块与次要设置的讨论","scope":"课表周视图、详情/提醒按需展开、主题/密度、日期周次展示及前端回归；不改包白名单、存储合同、提醒调度或移动适配","steps":["T-TIMETABLE-PLUGIN/S2"],"evidence":["按用户截图重做共享课表UI，默认周网格、紧凑导航、稳定柔和彩色课程块、今天突出；去除每日/提醒巨型卡片，详情和权限说明按需打开","43前端/check0错误0警告/生产前端构建/真实组件与实际Worker浏览器回归通过；补周次边界、跨年、单双周来源、冲突排列、课程详情、10课程8节亮暗与窄窗口、色块多色及深色标题对比度>=4.5断言","已review样式优先级、日历日期运算、规则来源和历史保护；插件包/摘要/Rust/数据协议未改，用户数据及现有应用未替换。丰富样例仅在测试替身中，不冒充新原生安装/提醒验收。"],"stop_reason":null}
```

```tracking-step
{"id":"T-TIMETABLE-PLUGIN/S3","name":"真实课表demo与schema v2","task_id":"T-TIMETABLE-PLUGIN","task_version":"v1","number":3,"status":"已完成","evidence":["真实demo替换虚构课程：15门/15班/82时段/87教师记录，参考时间与未知教师原样保留；schema v2文件/语义校验/实际Worker及页面兼容完成，demo不保存预览与空提醒计划已测","46前端/check0错误0警告/构建/浏览器回归、独立Ajv draft2020及Rust新旧包固定摘要/篡改拒绝验证通过；见plugins/timetable-schema-v2.md"]}
```

```tracking-execution
{"id":"T-TIMETABLE-PLUGIN/E-003","name":"真实课表demo与schema v2","task_id":"T-TIMETABLE-PLUGIN","task_version":"v1","status":"succeeded","authorization":"2026-09-12 用户要求真实完整课表作为demo，不使用虚构课程，并设计好schema","scope":"源数据转换、课程/班级/授课schema v2、兼容v1的插件解析与真实demo预览回归；不发布、不覆盖用户已存数据、不调度demo提醒","steps":["T-TIMETABLE-PLUGIN/S3"],"evidence":["交付真实example.json与schema-v2.json，15课程/班级、82日期时段、87教师原文；null教师及参考节次保留，学校周次未确认用显示周","0.2.0插件支持v1/v2，保留0.1.0包与固定摘要；UI真实demo入口仅内存预览，导入预览显示授课详情，demo禁提醒；不改Host API/权限或其他原生适配","46前端测试、Svelte0/0、生产构建、独立Ajv schema验证、实际Worker浏览器回归和Rust包准入测试通过；原生安装现场未扩测，不更新安装版/用户数据/对外发布，review及恢复见schema文档"],"stop_reason":null}
```

### <a id="steps-t-stk-p0-data-safety"></a>T-STK-P0-DATA-SAFETY · 贴纸数据安全 P0 修复 · 定义版本 v1

- 回链 TODO 条目：[T-STK-P0-DATA-SAFETY](TODO.md#todo-t-stk-p0-data-safety)
- 块所有者：Claude Code 会话 `97c43058`
- 写入模式：`single-writer`
- 执行授权：`implicit` — 来源：用户 2026-08-10 指令“开始修复”，紧接在上一轮“P0 四条要不要本轮落地”的提问之后；范围：扫描文档 P0 批次 A1/A2/A3/A4 加同函数的 A5/C1。四项均为可逆代码修复，不触及冻结基线与架构取舍，故不升级为 `explicit`。
- 最近更新：2026-08-10

**目的意图**：把 `docs/issues/2026-08-10-sticky-full-scan.md` 判定为 P0 的四条数据安全缺陷从"有台账"推进到"已修复且有自动化回归"，消除贴纸尺寸单调膨胀、隐藏贴纸丢失可见锚点、隐藏态切层级后贴纸永久失踪、块编辑器静默丢内容这四类用户不可逆损失。顺带并入 A5、C1 两条与 P0 同文件同函数、独立提交反而增加噪音的修复。明确不含 B1 混合 DPI 坐标空间口径、B2 macOS 窗口生命周期取舍、F4 devtools 发布策略，这三条需要先与用户定方向。

**宏观步骤**

| # | 步骤 | 状态 | 完成判据 | 实测结果 |
| --- | --- | --- | --- | --- |
| 1 | A2 + A3：后端隐藏态守卫与坐标回收 | 已完成 | `hide_note_to_edge_unlocked` 对 hidden 幂等；`clear_auto_hide_runtime` 在 hidden 时回收 `x/y`；三条仍保留活窗口的命令先唤回再改层级；新增 Rust 测试覆盖幂等与坐标回收 | 新增 `is_already_hidden` 守卫与 `reveal_hidden_note_before_state_change`；Rust 测试 19 → 24 全绿 |
| 2 | A1：控制态预留量归口前端 | 已完成 | 新增预留量运行态与上报命令；`persist_note_window_size` 扣除预留后再写盘；前端在扩窗/收窗两处上报；新增 Rust 测试覆盖扣减与缺省回落 | 新增 `StickyWindowReserveState` + `set_note_window_reserve` + `note_body_extent`；前端改为单一 `getAppliedControlsReserve()` 算式并由 `$effect` 上报；Rust 测试 24 → 31 全绿。已知残留：收起动画期间约 1ms 的上报/缩窗非原子窗口，记入扫描文档第 8 节 |
| 3 | A4 + A5 + C1：块编辑器写入路径 | 已完成 | 分块/追加/合并三处检查保存返回值并回滚草稿；`activeBlockInitialDraft` 三处补清；图片粘贴改走 `setEditorDraft`；新增前端测试覆盖保存失败回滚 | 抽出 `block-structural-commit.js` 纯函数（`block-note-editor-controller.js` 依赖 `$lib` 别名，`node --test` 无法加载，故另立模块）；前端测试 15 → 18 全绿 |
| 4 | 自动化验证与文档回写 | 已完成 | `make check`、Rust 测试、前端测试、`git diff --check` 全绿；扫描文档六条标记状态 | svelte-check 0 error / 0 warning；`cargo check` 无警告；31 项 Rust + 18 项前端测试通过；扫描文档新增第 8 节修复记录 |
| 5 | 实机冒烟验收 | 未开始 | 扫描文档第 8 节列出的 5 项冒烟全部通过；通过后 TODO 条目转 `done` 并按归档规则移出本块 | — |

**步骤变更记录**

- 2026-08-10 建块，绑定定义版本 v1。
- 2026-08-10 步骤 1-4 完成。追加步骤 5：自动化门禁不覆盖窗口几何、层级切换与存储恢复态这三类真实运行行为，任务在实机冒烟前不转 `done`。定义版本不变（未改变任务边界与完成定义，只把原本隐含的验收拆成显式步骤）。

---

## 挂起步骤块

### T-PROJECT-REVIEW-FIX · 全量审查缺陷整改 @v1

<a id="t-project-review-fix"></a>

回链：[Task](TODO.md#t-project-review-fix)。所有者 Codex /root；single-writer；2026-09-10。

目的意图：先形成可执行整改方案，再按批次修复 R01–R12；保留现有数据与架构，原审查证据不覆盖。与 Task@v1 对账：不含未确认登录现场根因及跨进程隔离迁移。授权：用户本轮要求编写方案并按文档开始处理，覆盖实现、测试与提交。

Step 1：继续全量审查缺陷整改，编辑保存与冲突安全。先按[方案](plans/2026-09-10-review-remediation.md)核对本批合同，再实现并验证对应反例；本批完成后才推进下一批。产出、验收、边界与风险见方案同序行，代码改动须回归并审查。

```tracking-step
{"id":"T-PROJECT-REVIEW-FIX/S1","name":"编辑保存与冲突安全","task_id":"T-PROJECT-REVIEW-FIX","task_version":"v1","number":1,"status":"已完成","evidence":["R01/R02/R03/R06 已实现；24 前端+32 Rust 测试通过，Svelte 0/0；review 校验关闭不删数据、锁内 expectedText 和来源事件；真实 DOM 双窗交互留 S5 验收"]}
```

Step 2：继续全量审查缺陷整改，偏好与笔记存储完整性。先按[方案](plans/2026-09-10-review-remediation.md)核对本批合同，再实现并验证对应反例；本批完成后才推进下一批。产出、验收、边界与风险见方案同序行，代码改动须回归并审查。

```tracking-step
{"id":"T-PROJECT-REVIEW-FIX/S2","name":"偏好与笔记存储完整性","task_id":"T-PROJECT-REVIEW-FIX","task_version":"v1","number":2,"status":"已完成","evidence":["R04/R05/R07 实现；24 前端/36 Rust 回归通过；review 确认三个偏好写入口共用锁内 patch，坏文件不覆盖；原子替换抽为 runtime 独立模块"]}
```

Step 3：继续全量审查缺陷整改，Markdown 往返与刷新渲染。先按[方案](plans/2026-09-10-review-remediation.md)核对本批合同，再实现并验证对应反例；本批完成后才推进下一批。产出、验收、边界与风险见方案同序行，代码改动须回归并审查。

```tracking-step
{"id":"T-PROJECT-REVIEW-FIX/S3","name":"Markdown 往返与刷新渲染","task_id":"T-PROJECT-REVIEW-FIX","task_version":"v1","number":3,"status":"已完成","evidence":["R08/R09/R12 实现；28 前端/38 Rust 通过、Svelte 0/0；review 对照旧导出兼容、成功提交后事件及URL只转义一次"]}
```

Step 4：继续全量审查缺陷整改，自启门禁与混合 DPI。先按[方案](plans/2026-09-10-review-remediation.md)核对本批合同，再实现并验证对应反例；本批完成后才推进下一批。产出、验收、边界与风险见方案同序行，代码改动须回归并审查。

```tracking-step
{"id":"T-PROJECT-REVIEW-FIX/S4","name":"自启门禁与混合 DPI","task_id":"T-PROJECT-REVIEW-FIX","task_version":"v1","number":4,"status":"已完成","evidence":["R10/R11 实现；30 前端/41 Rust 通过、Svelte 0/0；review 基于 Tao macOS 源码保留其逐屏反转换，仅 Windows 统一 scale；平台实机验收留 S5"]}
```

Step 5：继续全量审查缺陷整改，综合验证与收口。先按[方案](plans/2026-09-10-review-remediation.md)核对本批合同，再实现并验证对应反例；本批完成后才推进下一批。产出、验收、边界与风险见方案同序行，代码改动须回归并审查。

```tracking-step
{"id":"T-PROJECT-REVIEW-FIX/S5","name":"综合验证与收口","task_id":"T-PROJECT-REVIEW-FIX","task_version":"v1","number":5,"status":"受阻","evidence":["R01–R12 源码与自动回归完成；31 前端、41 macOS Rust、43 Windows 原生测试通过；Windows 59 Rust/配置文件 SHA256 对齐","Svelte 0/0、前端生产构建、macOS release cargo check 通过；六条真实浏览器组件 DOM 场景通过","review 修正失焦/关闭并发、失败可重试及冲突旧文档操作边界；仍待正式登录托盘唤醒、Windows 实机多屏隐藏/拖动验收，步骤保留进行中","E-002：1.2.6 原生构建/签名/安装完成，真实 LaunchAgent 重载后 running；原生新建编辑关闭通过；26 条原笔记业务内容保持","现场门：托盘点击工具无法定位系统区域，已询问结果；Windows仅1块活动物理屏；真正重启未执行"]}
```

```tracking-execution
{"id":"T-PROJECT-REVIEW-FIX/E-001","name":"整改方案落地与分批修复","task_id":"T-PROJECT-REVIEW-FIX","task_version":"v1","status":"succeeded","authorization":"2026-09-10 用户：整理好方案文档，然后按照文档开始处理review发现的问题","scope":"R01–R12 实现、验证、文档与分批提交；不操作真实用户数据/进程/登录项","steps":["T-PROJECT-REVIEW-FIX/S1","T-PROJECT-REVIEW-FIX/S2","T-PROJECT-REVIEW-FIX/S3","T-PROJECT-REVIEW-FIX/S4","T-PROJECT-REVIEW-FIX/S5"],"evidence":["方案先行提交 1952bc7；S1 4bcbbd3、S2 9138ce6、S3 db9ce89、S4 1451b90；S5 组合修复及验证见本执行收口提交","本轮实现和可执行验证完成；31 前端/41 macOS Rust/43 Windows Rust、六条 DOM、release check；Task 因平台实机验收未转 done"],"stop_reason":null}
```

E-002 目的意图：把已验证源码推进到实际安装和自启使用；用户追加授权覆盖 E-001 曾排除的本机生命周期/登录项操作。Task 目标与验收不变，仍推进 S5；按“盘点备份 → 构建安装 → 自启/窗口与屏幕验证”执行，保留旧工件，不自动覆盖用户笔记。

```tracking-execution
{"id":"T-PROJECT-REVIEW-FIX/E-002","name":"正式构建安装与平台验收","task_id":"T-PROJECT-REVIEW-FIX","task_version":"v1","status":"paused","authorization":"2026-09-10 用户：你直接继续推进，给你所有权限；覆盖本任务正式构建、本机备份安装、相关应用退出启动、自启登记和平台验收；不对外发布","scope":"继续 S5，部署本机正式构建并验证真实启动链；保留备份和用户数据；Windows 实际屏幕能力先取证","steps":["T-PROJECT-REVIEW-FIX/S5"],"evidence":["源码 e4c254a，正式1.2.6安装版签名核验通过，二进制SHA d107715c69397a05364093f74d33acb591e953ecfd2ff3bb707fddf6035a9d11","原生新建→编辑→关闭样例成功并归档，26条原笔记正文/业务状态及原偏好保持；备份完整","现有LaunchAgent正确路径未变；首次OS_REASON_CODESIGNING后bootout/bootstrap重新登记，PID5687稳定running","Windows WMI仅1活动物理显示器；系统托盘UI不可定位，已请求一次用户点击结果；详情见 releases/2026-09-10-local-1.2.6-acceptance.md"],"stop_reason":"恢复条件：取得托盘直接点击结果与真实登录验收窗口，并具备Windows混合DPI双屏；无需重复授权本任务已获批操作"}
```


## 关闭步骤块

- [当前项目全量审查执行证据](archive/2026-09-10-project-review-execution.md#t-project-review)

已关闭步骤块归档至 `docs/archive/steps-closed.md`（首次归档时创建）。
