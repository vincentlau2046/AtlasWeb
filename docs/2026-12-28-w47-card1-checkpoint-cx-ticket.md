# W47 首卡工单 v1.0 · checkpoint/CX 消费（Web 0.1.51 槽）

- **v1.0 双签（2026-12-28）**：Atlasweb-review 预审放行（五重点①冻结面双轨钉源级恒等②摘要零遗漏③裁定项四件全采认④T1 执法面齐⑤技能出处波级锚齐-必改一件）× F4 预裁四件零分歧 → 必改折入（44px 误域订正）+ **登记三件折入**：①工单 SDD 摘录逐条补节号锚（对表可回查刚性化）②T1 补 rc2 显文分立形腿（D6 三分 Web 对映三态）③扫描器常置形入册（波级扫描复用 @82c45a0 ui1OverrideScan 420 规则形——审 lane 自纠「无第三处」窄扫课同录）——**T1-T5 开工**。
- v0.1（2026-12-28 起草）：F4 起草令（W-UI1 收官后下一开工令）；起草前置活码重核讫（§0）。
- 地位：web-01x 五卡 SDD 群的 Web 消费卡——**CD（审查恢复交付）+ CX（项目上下文扩展）两 SDD 冻结面承接**；SDD = AtlasCode docs/2026-12-23-web-01x-review-delivery.md（CD0-CD3）+ docs/2026-12-23-web-01x-project-extensions.md（CX0-CX1）+ 线规格 docs/2026-12-23-web-01x-code-wire-v1.md（共享事实源，冲突先停登记禁单侧改写）。
- 版本面：Web **0.1.51**（两件 hue 残项 @4bdcdb8/@dbddd94 同车——波后残项唯一随版形）；**carrier 零 pin 形**（现 pin 0.1.181 ≥ 0.1.178 = CX/CD 全家族含全部加固 rider 已在役——§0 活码核，W-UI1 零 pin 先例形）。
- 流序：本工单 → Atlasweb-review 预审（并行形）→ F4 终审双签 → 实施 → gate → 段 L → SOP 锁配对行 → 联合验收。

## §0 活码重核（2026-12-28 勘讫——repo-first，任一偏差回卡报裁）

①Code 侧在役链：0.1.176（CX 只读命令族五卡末卡，SRI docs/sri/v0.1.176.md release 81b60951）→ **0.1.177（三轮加固 rider，0.1.176 deprecate）** → 0.1.178（五/六轮加固 rider）→ 0.1.179（存储键卡 1 单射化 30 天过渡窗）→ **0.1.181 在役**（Web 现 pin）——CX/CD 消费面零 pin bump 直达。②checkpoint CLI 三命令在役形 = `atlas files checkpoints list|preview|restore`（CD1b 冻结表）+ `atlas changes list`（CD2）；CX 八域 = `atlas goal|context|usage|memory|plugins|skills|hooks`（+mcp 沿用 0.1.151 不重开）。③线规格全族约束在役核：D6 rc 表 / stdin ≤256KiB（checkpoint restore ≤64KiB）5s EOF / `--json --version-contract 1` 必带 / 脱敏面 / source·scope 封闭枚举 / partial_errors。④Web 现役 legacy 面：upstream.ts 正则/transcript 猜文件变化（SDD 已实勘节——CD0 臂消费后 legacy 路径退役候选，本卡 additive 不删）；审批卡现形无 file_preview 臂显文；零 checkpoint/changes/CX 面板。⑤host CLI passthrough 先例 = mcp-inventory/probe routes（W-MCPPANEL-1 形 spawn+D6）+ tasks executions routes——T1 同形扩族。⑥五轮加固行为增量在役确认：project memory get/list **trust-gate 设门**（scope_denied rc0 error——§13 重裁采认形，Web 面按设门显文非静默空）。

## §技能出处节（红线①——波级锚，各卡出处自查随折）

- **checkpoint 恢复面板**（T3）：`confirmation-dialogs`（restore=破坏性恢复，显式 confirmed 双确认）+ `destructive-emphasis`（remove_created 删除语义语义 danger 分立）+ `escape-routes`（取消零写显文）+ `error-clarity`（conflict/failed/skipped 逐文件原因）+ `progressive-disclosure`（list→preview→restore 三步）。
- **changes 面板**（T4a）：`data-table` + `color-not-only`（tool_checkpoint|git_worktree 双源 icon+text 双通道）+ `empty-data-state`。
- **CX 上下文面板**（T4b）：`progressive-disclosure`（八域分区）+ `field-grouping` + `read-only-distinction`（只读投影面）+ `empty-states`（null+unavailable 不伪造零值——CX-06 诚实显文）。
- **审批卡 file_preview 臂**（T2）：`error-clarity`（content_state 四态分列如实——sensitive/unavailable 明文不伪造）+ `inline-validation`（决策期重哈希 denied 显文）。
- **memory CAS 面板**（T5）：`inline-validation`（expected_revision 冲突就近显文）+ `confirmation-dialogs`（delete 确认）+ `read-only-distinction`（trust-gate scope_denied 分立显文）。
- 通用：触点 ≥24×24 CSS px（web-target-size——桌面 web 域锚，W-UI1 三核判例；~~≥44px~~ App 域值误域，Atlasweb-review 预审必改订正）/焦点环 2px+2px 永不移除/reduced-motion 随既有 sheet/词表纪律（新 UI 文案禁表述性提法）。

## §1 冻结面承接（SDD 逐字——零重开；本节=字段约束摘录，全形以两 SDD 样本为准，禁以摘录为全形装配）

**CD0 消费（T2）**：approval_request `file_preview` additive 臂——`{operation: write|edit, path_display, pre_sha256(64hex|'absent'), post_sha256, content_state: complete|too_large|sensitive|unavailable, diff?(≤128KiB), binary}`；Web 显文分列（path/operation/state/diff 可展开面）；`approval_response` 键不变（Web 不发 target_sha256——绑定引擎侧）；NotebookEdit 不产生臂 v1 fail-closed。CD1a：`file_changed_since_approval` 结构化工具错误显文（D4）。
**CD1b 消费（T3）**：三命令 host 透传——list `{items:[{checkpoint_id,created_at,file_count,attribution:'tool_only',complete}]}`；preview `--checkpoint-id` 逐文件 `{path_rel, action:'overwrite'|'restore_missing', current_sha256, expected_current_sha256, state:'clean'|'conflict'|'absent'}`；restore stdin `{expected_current_sha256:{path:hex}, confirmed:true, remove_created:false}`（≤64KiB 5s）→ 逐文件 `restored|conflict|failed|skipped` 封闭枚举。**永不 git reset/clean；恢复规则引擎侧执法，Web 零旁路**。
**CD2 消费（T4a）**：`atlas changes list` → items `source:'tool_checkpoint'|'git_worktree'` 双源分列；非 Git → `not_git_repo` rc0 error 显文。
**CX0 消费（T4b/T5）**：八域查询（goal `state:none|armed|cleared`+condition≤4KiB / context 未知全 null+`estimation:'unavailable'` 禁 0 禁推测 / usage session_costs+estimated:true 查询失败 null 非零 / memory list/get/create|update|delete+`expected_revision:'sha256:'+字节哈希`（create 仅 null）+confirmed / plugins+skills+hooks 只读投影三行表）；trust-gate 设门显文（project 域 §13 形）；unsupported 闭集（插件安装/市场/goal 变更/compaction/Hook 开关）= 稳定 unsupported 零可点击入口。
**线规格全族（T1 host 执法）**：D6 rc 表（0=校验 v===1 无 error / 2=调用代码错误 / 1=失败可重试）；stdin 封闭键集合未知键拒绝；`--version-contract 1` 必带；脱敏面（禁 apiKey 派生/完整配置路径/env 值/raw 诊断/私有推理）；partial_errors 不整体失败。

## §2 实施卡序（T1-T5——各卡出处自查随折 + §3 报裁纪律活线）

- **T1 host 命令通道**：execution routes 扩族（spawn `atlas <domain>` D6 形——checkpoint 三命令+changes+CX 八域+memory 变更 stdin 透传）——D6/stdin 限时/版本协商/超时/脱敏 host-side 执法 + 单元腿（rc 三分/stdin 拒未知键/副作用计数全零/脱敏断言）。
- **T2 审批卡 file_preview 臂 + CAS 错误显文**：ApprovalCard 臂显文（CD0 消费）+ file_changed_since_approval 结构化错误面（CD1a）——pw 禁返面活体（path 逃逸负控/敏感类实样）。
- **T3 checkpoint 恢复面板**：list→preview→restore 三步 UI（confirmed 双确认/remove_created 显式确认形/conflict 逐文件回执/取消零写显文）。
- **T4 changes 面板 + CX 上下文面板**：双源分列表 + 八域分区（goal/context/usage 只读 + 三投影表 + unsupported 稳定面零入口）。
- **T5 memory CAS 面板 + pw 场景腿**：list/get/编辑（expected_revision 冲突显文/trust-gate 分立）+ pw 场景腿（CD-01~08/X1-8 Web 侧映射 ≤8 腿——副作用计数/决策绑定/恢复取消/旧端无感知）。
- 判据：每域 RED→GREEN + 副作用计数全零（host 层静断言）+ 脱敏 + 词表 + bundle 账（裁 C）+ **pw 活体（W-UI1 新判据形——computed/found-in-screen 为准，禁源串满足）**。

## §3 纪律与停止条件

- 报裁纪律（§3 活线）：契约无 UI 入口 → 报 F4 禁私加；SDD 冲突先停登记。
- 停止条件（两 SDD 逐字并集）：approval_response 增键 / 第二套编辑逻辑 / git reset·checkout·clean 模拟恢复 / 检查点越界写入 / Agent 文本当测试证据 / import 第三方 bundle / 执行 Skill·Hook / 启动 MCP 子进程 / 发起网络 / 写用户配置 / 伪造 usage·context 数值 / 以一次性进程改 goal——出现即停。
- 每卡：完成即推即报（逐 T 即推纪律）+ 讫即双发回票（自审节 + Atlasweb-review 独立审计并行）。

## §4 不做范围（两 SDD 逐字并集）

插件安装与市场写操作 / 跨进程 goal 变更 / compaction 触发 / Hook 开关 / MCP 重开（沿用 0.1.151）/ context transcript 估算面（裁定③）/ MultiEdit 预览（v1 保持不可预览）/ settings 工作台（另卡域）。

## §5 起草裁定项（候双签确认或改裁）

① **legacy 猜文件变化路径处置**：CD0 臂消费后 upstream.ts 正则/transcript 扫描路径 additive 保留（本卡零删——退役候下卡）or 本卡内退役（CD-08 旧端无感知判据覆盖）。起草倾向 = additive 保留（波幅收敛）。② **八域 UI 归属**：CX 面板 = 会话内新分区 or 设置面新 tab（mcp tab 同族）——起草倾向 = 设置面新 tab「项目上下文」（mcp tab 同族先例，会话域零侵）。③ **checkpoint 恢复入口归属**：会话内（审批卡后续动作位）or 交付物卡族——起草倾向 = 会话域独立 summary 块（AutoFailureDiagnostics 同族挂载形）。④ **memory 变更 UI 幅度**：v1 = list/get+冲突显文只读优先，变更 UI（create/update/delete 表单）全量 or 缓——起草倾向 = v1 全量（SDD CX0d 变更族已冻结，UI 形随 confirmation 纪律）。
