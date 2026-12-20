# AtlasWeb 0.1.36 审批与 Task

基线 9fcdb19。仅改 Code。按商用工作台裁决，不建设第二产品。正式包依赖待满足，以下实验不代替 Web 验收。

## 实测

macOS 使用 @atlasharness/atlascode，vince-pc Ubuntu 隔离安装 @atlaswork/atlascode，二者 0.1.152。隔离 HOME、ATLAS_CONFIG_DIR 和本地脚本化 OpenAI 兼容端点，PTY 运行 TUI，CLI 使用 -p、stream-json、verbose 与 stream-json 审批。模型响应受控，工具和文件操作由真实 CLI 执行。两端结果一致。

- TUI 默认四工具可用。创建 1 至 4，2、3 依赖 1，4 依赖 2、3，完成 1。内联显示 1 完成 3 未完成。打开 /tasklist 触发 Box 嵌套 Text 错误。
- 默认非交互只见 TodoWrite 及 TaskOutput/TaskStop。显式 ATLAS_ENABLE_TASKS=1 后四工具出现，TaskList 与 --resume 后读取结果一致，4 仍等待 2、3。assistant tool_use 不能证明写入已成功。
- 启动两个后台 sleep 作业并批准，得到两个 ID，下一次 TaskStop 按第一个 ID 返回 No task found。未证明跨进程存活或可控。长命令审批只收到前 200 字符，未带完整标志。拒绝回传 permission denied。
- 上游[任务提案 #45](https://github.com/vincentlau2046/AtlasCode/pull/45)与[审批提案 #46](https://github.com/vincentlau2046/AtlasCode/pull/46)均为待审契约，尚无正式实现。

## 分步实施

1. 先保护现有待批链路。旧 CLI 只保留有明确工作区相对路径的已知文件工具单次授权，路径触及截断上限、控制字符、越界或操作未知时不允许批准。仅路径可见时说明未提供内容预览。命令和其余无法核验的请求保留拒绝，明确说明原因。服务端同时拦截旧客户端的批准，保持原审批绑定和证据。排队消息与工作项分开命名。
2. #46 正式包落地后按能力协商，待批时展示可信命令、目录、目的及策略原因，过期清除。固定权限选择须区分请求与实际生效，Bypass 限本轮并二次确认。Always 等精确规则、版本、跨轮存续和撤销齐备后启用。禁止 Web 自行模拟规则。
3. #45 先实现只读工作项展示与投影测试。按已授权会话接收版本化快照，显示真实编号、进度、负责人和未解依赖，缺失或不一致不显示完成。正式接口就绪后连接查询与事件，切换清空旧状态，刷新重新读取。不能直接开启环境开关共享列表。运行作业和手工改写另验。
4. macOS 与 Ubuntu 正式候选包验首轮、续聊、派生、刷新、过期、重复决定、长命令、跨目录及 Hook 拒绝。检查真实文件、子进程与清单。旧包降级测试不能代替正式预览和 Task 验收。全部通过再升版、提交 main、打标签和发布双包。

## 首轮实施记录，待上游

### AtlasCode 实施交接

#### 0.1.155 发布件核验

从两个 npm scope 下载 0.1.155，校验 npm integrity，`dist/cli.js` 逐字节一致，SHA-256 为 `47cba95585537c95e93195b841a2a6f0f2ee539db4175dd0ccd9050765847ae8`。AtlasCode master 为 `6e2c9c25`，上游发布记录要求 Web 配套改用 0.1.155。AtlasWeb 远端与 vince-pc 已到 `0ec1022`，本机工作树从 `9fcdb19` 起有未提交改动。上游新增提交仅修改 MCP 工单，和本地在改文件无重叠。整合应从最新 main 开始。

- 两包均在隔离配置目录和本机确定性模拟模型上执行真实 CLI。使用 `--approval-channel stream-json` 和 `--task-snapshot-version 1` 同轮收到 `permission_mode`、`task_snapshot` 和审批事件，长于 200 字符的无害命令保留末尾。实验通过拒绝决策结束工具请求。
- 实际发布件拒绝变更日志中的 `--approval-preview-version 1`。审批 v2 直接由现有通道返回，事件使用 `operation_id`、`kind`、可选 `purpose` 以及 `input_digest.state/fields`。权限回执按实际事件字段解析。待批投影和日志、结果、历史须分别验证。
- 不存在的会话实测返回 `schemaVersion:1` 和 `error.code=scope_denied`，`error` 为对象。验收覆盖成功、空快照和结构化失败。上游写者文档允许读取到 Hook 回滚前的短命任务，界面以最新快照覆盖旧状态。

此结果放行 Web 接口开发。Web 桌面双端集成验收和 npm 发布待完成。

AtlasCode master `f507beef` 已记录四项审计通过及实施顺序。0.1.153 计划修复 /tasklist 和后台作业控制。0.1.154 计划交付审批预览、权限模式回执和 Task 快照。当时两个 npm 组织的正式版本均为 0.1.152。联调依据见上面的 0.1.155 发布件核验。

- Task 查询先判 `error`。按上游 D6，业务错误以退出码 0 返回，参数或版本错误以退出码 2 返回且 stdout 为空。保留空快照与读取失败的区别。快照 revision 只比较相等性，更新先后按会话绑定及事件顺序处理。验证续聊延续、派生从空表开始、终局快照及 TUI 外部更新后刷新。
- 审批接入以实际工具身份和已协商预览为准。待批详情仅在有效连接的待审批状态展示，终态、过期、取消和断线清除。文件写入须具备可核验内容。现有旧版路径审批原型不可作为新协议的兼容回退。权限模式按两个正式包的实际支持值和回执接入。
- Always 由上游另行交付规则契约。记录为后续依赖，当前只读 Task 与可核验的单次批准可独立验收。原方案中的 Always 接入步骤留作后续工作。

见 [AtlasCode 实施工单](https://github.com/vincentlau2046/AtlasCode/blob/f507beef/docs/2026-12-19-watlasweb036-waves-ticket.md)、[审批 SDD](https://github.com/vincentlau2046/AtlasCode/blob/f507beef/docs/2026-12-19-atlasweb-approval-sdd.md)与 [Task SDD](https://github.com/vincentlau2046/AtlasCode/blob/f507beef/docs/2026-12-19-atlasweb-tasks-sdd.md)。

已实现旧协议审批卡的单次允许与缺失说明、命令等信息不足时禁止批准、宿主对待批事件的二次检查、文件摘要截断与隐藏字符防护、消息队列措辞。当前仅显示受限文件路径，不能核验写入正文。TaskListPanel 为 #45 提案的未挂载组件，按样例验证展示与跨会话拒绝，尚未接通数据源。

两个平台均通过生产前端构建和下列 5 个文件共 100 项测试。Ubuntu 在隔离源码副本按 bun.lock 冻结安装。路由测试的虚拟工作区没有实际目录，原先意外调用开发者本机的模型查询产生 8 个 503，现显式注入固定模型结果。该测试不证明真实模型解析。全仓 TypeScript 5.9.3 检查仍有 32 条诊断，按文件、错误码与消息对照 9fcdb19 无新增。未完成桌面端到端验收，未发布。

```sh
bun test ./packages/web-host/test/executionRoutes.test.ts ./packages/web-host/test/executionUpstream.test.ts ./packages/web-code/test/executionViews.test.tsx ./packages/web-code/test/executionController.test.ts ./packages/web-code/test/taskListPanel.test.tsx
bun run build
```

### Web 接入安排

从 AtlasWeb main `52a748b` 接入。AtlasCode 的下载与验收使用 @atlaswork。保留已确认的 AtlasWeb 双包发布条件。任务快照经已授权会话查询，运行中使用最新权威快照，终态与刷新重新核对。审批命令只通过待批详情接口提供，执行事件和回放仅携不透明引用。先验证正式 CLI、授权绑定和脱敏，再开展桌面验收。

### 0.1.36 候选件验收

AtlasWeb 配套锁定 @atlaswork/atlascode 0.1.155。审批详情由待批接口返回，重放及审批记录仅含引用和状态。当前支持完整命令的单次批准，信息不足及需要内容预览的写操作保留拒绝。权限面显示引擎回执，模式切换与 Always 留待后续。任务清单消费已授权会话的私有快照，运行中轮询，终态与页面刷新重新查询。正式件的 mode 值是 private。

macOS 与 vince-pc Ubuntu 分别由候选包启动 Chromium，使用 @atlaswork 的正式 CLI 及本地模拟模型。两端确认长命令末尾完整、批准后出现指定标记文件、拒绝后无文件、刷新恢复 Task 清单以及已结算审批隐藏。两端各通过同一组 101 项定向测试和前端构建。全仓类型检查 32 条既有诊断。
