# W45-E · CE2 指定任务执行的宿主消费 SDD

> 本文保留为能力与验收参考。文中的计划版本和卡序属于历史背景，当前工作见[实施入口](implementation-index.md)。既有任务执行协议和验收判据继续参考本文，发布配对按现行正式件核对。

[返回总表](2026-12-23-01x-index.md) · Web **0.1.45 / W45g** 子卡。主责为 AtlasWeb 实施组，前置为 W44 验收发布。Code **0.1.170** 已发布 `task_execution_version=1`，本卡只实施宿主消费，不重开协议设计，不修改 W43 的 Plan 范围。

权威契约为 Code 的 [CE2 契约卡](https://github.com/vincentlau2046/AtlasCode/blob/master/docs/2026-12-23-ce2-task-execution-binding.md) 和 [schema v1](https://github.com/vincentlau2046/AtlasCode/blob/master/docs/2026-12-23-ce2-task-execution-schema-v1.md)。旧版 CE0–CE4 文档保留提案演进记录，字段冲突时以已发布 CE2 和正式包实测为准。

## 开工闸门与明确边界

1. 回报 Web/Code 主线 SHA、实际 CLI 路径、`@atlaswork/atlascode` 正式包版本和 SRI。最低 Code 为 0.1.170，版本低于此值或能力查询失败时隐藏「执行此任务」，普通对话继续可用。
2. 从 `@atlaswork` 清洁安装正式包，用隔离 HOME、配置根和临时 Git 项目取得五类启动拒绝、两类事件及 get/list 查询样本。先核对接口文档与真实 stdout、stderr、退出码，再写生产映射。
3. 查询消费判据已由 Code 0.1.172 勘误锁定（D6 退出码纪律）：退出码 0 仅代表传输层成功，必须校验 `v===1` 且无 `error` 字段；`error` 在场即业务失败（闭集：invalid_request、scope_denied、unavailable、not_found、corrupt_record）。退出码 2 为 argv 语法错误，1 为非预期内部错误。禁止把“进程退出 0”单独解释为查询成功或执行成功。
4. CE2 一次启动只绑定一个项目任务。宿主生成 `execution_id` 和 `turn_id`，引擎认领的 owner 为 `execution_id`。任务、会话、回合、审批操作和文件分别保留自己的 ID。
5. CE2 不提供主动规划、Plan 修订、增强 Plan 版本、通用 Run 控制、子 Agent 管理、进程附着、通用停止、文件恢复或测试验收。上述能力不得在 W45g 用提示词、PID、私有文件或推断补齐。

**停止条件**　需要改变五旗标、事件字段、owner、sequence、任务认领或查询语义时，停止并交协调 session。不得由 Web 单侧修改 CE2 v1。

## 已发布接口与宿主责任

### 启动

指定任务启动沿用现有 per-turn CLI runner 和工作区授权，不创建第二套执行调度器。宿主在 argv 数组中同时追加以下五项，并保持 `--output-format stream-json`。

```text
--task-execution-version 1
--task-execution-id <宿主生成的 UUID>
--task-execution-task-id <用户选择的项目任务 ID>
--task-execution-expected-revision <发送前读取的项目任务 revision>
--task-execution-turn-id <宿主生成的回合 UUID>
```

五项同现同缺。宿主从已授权工作区解析 realpath 并作为 spawn cwd，禁止浏览器传 cwd、环境变量、任意参数或额外任务。正文不能以任务标题或提示词代替任务绑定。

启动拒绝在推理前发生，reason 闭集为 `revision_conflict / already_claimed / already_resolved / blocked / task_not_found`。宿主显示可恢复原因并重新读取任务，不自动改 revision、换 execution_id 或转为普通发送。

### 事件和终态

| 来源 | 必须核验 | 宿主动作 |
|---|---|---|
| `task_execution` | `v=1`、execution_id、turn_id、单调 sequence、`running/completed/failed` | 按 execution_id + sequence 去重，绑定到发起时保存的项目任务和会话。身份不符即拒绝投影并报警 |
| `task_execution_result` | `v=1`、execution_id、task_id、`final_status=completed/failed`、revision_after | 只结算对应执行。revision_after 是观测值，不据此改写项目任务 |
| 现有审批、提问、输出和 result | 原 session/turn 绑定与原 operationId | 复用现有卡片和处理入口，不新建第二个审批通道 |

执行 completed 仅表示该执行正常结束，不自动把项目任务置为 completed，不证明测试通过、文件可交付或用户已验收。defer 挂起或进程失联没有终态时保留最后可信状态并查询，不伪造完成。

### 查询

宿主通过 CLI 代调，不读取 `$CONFIG/tasks`，不自行推导项目列键。

```text
atlas tasks executions get <execution_id> --json --version-contract 1 [--cwd <dir>]
atlas tasks executions list --json --version-contract 1 [--cwd <dir>]
```

查询返回执行记录时才更新执行视图。`scope_denied / not_found / corrupt_record / unavailable / invalid_request` 等失败必须按正式件真实载体区分，不能当成空列表、成功或自动重试依据。查询结果仍须核对 execution_id、task_id、turn_id 和项目归属。

## 分步实施

### W45-E0 · 固定现有映射与失败测试

1. 在 `packages/web-host/src/execution/{upstream,executionRoutes}.ts` 标出 argv 组装、turnId 生成、stream-json 解析、审批转发和终态位置。在 `packages/web-code/src/execution/executionController.ts` 标出回合投影和重连位置。
2. 保存普通发送、项目任务写入、同名会话任务、重复点击和断线的现状样本。确认普通发送不带任何 CE2 旗标。
3. 先写五旗标缺一项、身份不符、重复 sequence、启动前拒绝、旧引擎和结果未知断言。此时不新增生产动作。

**退出证据**　旧行为基线、真实 CE2 样本和失败测试清单。只有 fixture 不能进入下一步。

### W45-E1 · 宿主启动适配

1. 在路由和连接类型中增加单一任务启动的白名单字段，只接受 workspace、session、task_id、expected_revision 和用户正文等业务字段。服务端重新读取任务并核对工作区、会话和权限。
2. 用 `node:crypto` 的 `randomUUID()` 生成 execution_id 和 turn_id，在发起前持久保存本次关联。一次结果核实期间沿用同一 ID，双击只返回同一状态。
3. 扩展现有 runner 的可选启动绑定，由宿主组装 argv 数组。不得使用 shell 字符串拼接，不得让模型或浏览器生成执行身份。
4. 启动失败按已启动和未启动分开记账。已发出后断线进入结果未知，先 get/list 查询，不自动重发。

### W45-E2 · 事件投影与查询

1. 解析器只增加已发布 subtype，未知 subtype 保留诊断但不猜语义。每个事件逐字核对 execution_id、task_id、turn_id 及当前项目。
2. 控制器以 workspace + execution_id 建索引，保存下一 sequence 游标。重复和迟到事件不重复结算，也不覆盖另一回合。
3. 新增专用查询适配器，只允许 get/list 两个动词和冻结参数。路由沿用同源、工作区授权和配置根绑定，响应迟到不覆盖新项目。
4. 页面显示已接受、运行中、等待用户、完成、失败、失联和结果未知。CE2 本身没有 cancelled、waiting_user 或通用进度百分比，这些只能由已有宿主事实单独表达。

### W45-E3 · 工作台交互

1. 在 W42 任务详情增加「执行此任务」。确认页显示任务、项目、目标会话、实际权限和正文。若用户需要受控 Plan，仍走 W43 已有人工审阅入口，CE2 不代替 Plan 决定。
2. 任务、主对话和右侧运行区引用同一执行投影。审批和提问定位原卡片，文件与测试只显示有明确关联的证据。
3. 项目任务状态继续由 W42 显式操作修改。执行结束后提供回到任务和验证区域的入口，不自动验收或交付。
4. 停止本轮只作用于当前 turn。无通用执行停止接口时不显示“停止任务执行”或“恢复进程”。

### W45-E4 · 降级、回退与正式验收

1. 新 Web + 旧 Code 隐藏指定任务执行并说明最低版本。旧 Web + 新 Code 保持旧事件兼容，不能要求旧端理解新 subtype。
2. 回退只移除新启动参数、投影和入口，不删除执行记录、项目任务、会话或用户文件。
3. 用同一正式配对跑 WE-01～08，保存真实 argv 形、脱敏事件、查询、进程退出码、调用计数和双端证据。
4. 按现行发布流程核对 Web 0.1.45、实际 Code 版本、SRI 和 `@atlaswork` 清洁安装。文档或源码通过不等于宿主能力通过。

## 联调验收

| ID | 操作 | 通过标准 |
|---|---|---|
| WE-01 | 从任务 #3 启动，产生读取、审批、回答和终态 | 五旗标同现，execution_id/task_id/turn_id 全链一致，owner=execution_id，其他任务无意外变化 |
| WE-02 | 双击、刷新、重复及迟到事件、断线后查询同请求 | 至多一次执行，sequence 去重，结果未知不显示成功，不自动换 ID 或重发 |
| WE-03 | 分别触发缺前置、revision 过期、已认领、已完成、任务消失和未授权目录 | 启动在推理和工具前失败，原因可见，保留任务详情与恢复路径 |
| WE-04 | default、Auto、Bypass 下启动，存在待审 Plan 或普通无 Plan 执行 | 沿用既有实际权限和 W43 Plan 消费边界，不把 CE2 当人工 Plan 批准，不伪造批准状态 |
| WE-05 | 项目任务与会话任务同名、同名项目、两会话和派生会话 | 不串写、不串事件、不按名字合并，宿主不读私有执行文件 |
| WE-06 | 工具拒绝、执行失败、进程失联、defer 挂起和查询失败 | 执行、审批、任务和文件状态分别正确，缺失终态保持未知，取消不宣称回滚 |
| WE-07 | Agent 成功但测试失败，执行成功无测试，文件由用户另改 | 不自动完成项目任务或验收，revision_after 不触发任务写入，文件证据不覆盖工作区事实 |
| WE-08 | 新 Web + 旧 Code、旧 Web + 新 Code、能力或查询契约核对失败 | 新动作安全关闭，普通对话可用，不静默退化为普通提示词执行 |

## 销项回执

在总表模板外附执行关联图、五旗标启动样本、启动失败闭集、task_execution 与 result 样本、get/list 成功及失败样本、真实退出码、事件去重计数、未支持能力清单和正式包 SRI。B1–B7 与 WE-01～08 全部通过后才能销 W45，只完成按钮或布局不算完成。
