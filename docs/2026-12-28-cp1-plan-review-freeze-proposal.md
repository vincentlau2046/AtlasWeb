# CP1 plan-review 能力协商 · freeze 提案（W48 T3——议程位并窗）

- 地位：**提案**（W48 收官波 T3 paperwork——F4 议程终审候裁；零落码。经终审后正式冻结契约由 Code 侧单源起草〔W-APPROVALRULES-1 先例：docs/contracts/ 形〕，Web 消费按冻结件随波）
- 成文：2026-12-28（atlasweb-main lane）；依据：01x-plan.md W43c/W43d/W43e + CP0 回执（AtlasCode docs/2026-12-23-web01x-cp0-receipt.md）X3 处置路由 + F4 W48 收官令（CP1 freeze 提案议程位并窗）

## §1 CP1 范围（协商增强层——第三层能力）

CP0（0.1.169 在役）证明层二：真实 approval_request kind=plan v1 展示与状态，普通拒绝路径终止授权。CP1 = 在 CP0 证据基座上协商**计划审阅增强能力**：受控正文绑定（version = 原始字节 SHA-256 小写十六进制全摘要）、revise 反馈回路（1–4096 UTF-8 字节非空意见）、唯一输入队列结算。三层判据沿 01x-plan「先判定能交付哪一层」——CP1 缺失动作/旧进程/失效请求**不得退到普通允许**；无完整管理能力标明部分交付，不能整卡验收。

## §2 冻结面候选（wire/宿主义务——候 Code 侧冻结契约折入）

1. **协商旗标**：`--plan-review-version 1`（仅在 CP1 正式落地且版本受支持时协商；引擎不支持 → 宿主恒层二形，禁降级直写）。
2. **start 单独判定**：`--start-plan` 仅用户明确选择才附（禁自动/禁会话权限静默切换）。
3. **决策通道**：宿主新增 POST `/execution/plan-review`——本机同源 + 重新检查工作区授权与活动进程；请求形 `{workspaceId, sessionId, approvalId, operationId, version, action: approve|revise|reject, feedback?}`（approve/reject **禁带 feedback**；revise feedback 非空 1–4096 UTF-8 字节）。
4. **消息对**：`plan_review_response`（宿主 → 引擎，写入同一进程唯一输入队列）+ `plan_review_result`（同请求结算——禁跨请求结算）。
5. **状态码闭集**：202 已送出 / 400 输入无效 / 403 无权 / 409 已消费或版本变化 / 410 已过期 / 503 无能力或通道不可用。
6. **时序绑定**：先锁定待审再写，写后断线标为未知（禁重发——「正在核实」显文形沿 01x-plan 页面 5）。
7. **通道隔离（双向）**：普通审批/规则保存/问答/批量通道对增强请求的操作一律拦截；增强通道对普通请求同样隔离。
8. **版本绑定防伪造**：宿主按服务端绑定重建消息——**禁浏览器传正文、额外权限、路径与任意 CLI 参数**；version 恒取绑定值（64 位完整摘要），无可信版本只准 reject 且 version 为 null。

## §3 X3 内容锚（CP0-F3 [MED]——absent 批准语义钉形，CP1 议程首裁项）

**分叉本体**（CP0 回执 X3 二相实证）：absent 臂批准 → 工具执行 `inputPlan ?? getPlan()` 磁盘回退 → 「批准对象（absent 臂）与执行对象（磁盘正文）结构性分叉」+ 转录「Approved Plan (edited by user)」显文与实情不符。宿主非被隐瞒（absent 显文在场），但「批准空形 = 批准任一磁盘正文」语义未钉死。

**三选一（CP0 回执处置路由原文逐字，候 F4 议程终审）**：
- ① absent 即 deny / plan_review_unavailable
- ② absent = 无计划退出且转录禁宣称 Approved Plan
- ③ 臂上携磁盘正文 content_state 升 complete-from-disk

**Web 宿主既有防线（在役不随裁动）**：absent/too_large/未知形臂**结构性禁形**（F4 预注 1——禁呈现批准钮，零 `data-approve` 面结构腿在役 @W43）+ absent 臂显文如实（零宣称磁盘正文、零自行读 plan_file）。三选一裁定前宿主防线恒在役；裁定后 Web 消费随冻结件落形。

**起草倾向**（候裁非裁定）：③ 形（臂上携磁盘正文升 complete-from-disk）= 批准对象与执行对象同源收敛（CP0 建议方向），宿主侧显文负担最小；但扩大臂载荷面与「宿主正文从磁盘来」信任链——① 形 fail-closed 最强而牺牲 no-edit 合法流（CCR absent 设计内形）。倾向记录呈 F4，不预占裁定。

## §4 宿主消费边界（冻结后 Web 侧义务预描——W43c/d/e 面）

- **W43c 消费**：协商旗标 + POST /execution/plan-review（本机同源/授权/活动进程三检）。
- **W43d 消费**：唯一输入队列写入 + plan_review_result 结算 + 通道隔离双向执法 + 202/400/403/409/410/503 映射。
- **W43e 消费**：web-connection 类型/方法 + executionController 按请求身份归并 + ApprovalCard 计划卡分流 + Composer/ConversationView 接入。
- **禁形常置**：正文按需取回，禁缓存到 URL/浏览器持久存储/搜索索引/日志/分享/普通导出/诊断；检查工具结果、历史、错误面二次泄漏；无 Always/批量允许/快捷键默认批准。
- **判据**：approved 前后版本一致（version 绑定）/ revise 回执前禁重复提交 + 新版必须重新批准 / 拒绝明确不授权 / 超时「正在核实」禁重发 / 切换工作区清除旧正文。

## §5 开放候裁项（F4 议程终审清单）

① **X3 三选一**（§3——CP1 议程首裁项；起草倾向 ③ 记录在案不预占）。② **freeze 流程**：本提案终审采认 → Code 侧起草正式冻结契约（docs/contracts/ 单源，W-APPROVALRULES-1 先例形含 gate delta 义务）→ 双签 → Web 消费立波评估（W43c/d/e 幅面）。③ **版本槽**：`--plan-review-version 1` 首版（Code 侧随冻结契约钉）。④ **窗位**：CP1 冻结评审窗排程（F4 调度轴——会同步 Code 组）。

## §6 不做范围

本提案零落码（Web 消费 W43c/d/e 全部候冻结后立波）/ CP0 层面重开（0.1.169 在役证据基座沿袭）/ bypass 零审阅放行（CP0-F2——已由 0.1.169 短路覆盖销项）/ 引擎侧 ExitPlanMode 工具语义变更（Code 侧冻结契约域）。

## §7 F4 议程终审裁定（2026-12-28——Atlasweb-F4，W48 gate 合流件）

**裁定一：提案采认，§2 八面全采为冻结面候选。** 八面与 CP0 回执处置路由 / 01x-plan 三层判据 / W-P40 通道纪律同构，零红线冲突（新增协商面，opt-in 旗标门控，引擎不支持恒层二禁降级直写；Web 消费全部候冻结后立波）。逐面零必改。正式冻结契约由 Code 侧单源起草（docs/contracts/，W-APPROVALRULES-1 先例形含 gate delta 义务）→ 双签 → Web 消费立波评估（W43c/d/e 幅面）。

**裁定二：X3 三选一 = ③（臂上携磁盘正文 content_state 升 complete-from-disk），附五钉：**
1. 臂携正文必须随 version 绑定（原始字节 SHA-256 小写十六进制全摘要），宿主呈现即绑定正文，禁另行读盘拼显文；
2. 执行前引擎复核 version 与批准时一致，不一致 = 拒绝执行（§2.5 409 语义），禁静默换正文；
3. 转录显文随 ③ 收敛：用户所见即所批，Approved Plan 宣称与实情一致（CP0 显文失实销项）；
4. too_large/未知形臂维持结构性禁形（W43 预注 1 在役防线不随裁动）；该禁形锚定「无可信正文」而非「absent 容器形」——complete-from-disk 臂携可信绑定正文，不在禁形域；
5. ① 的 fail-closed 精神保留于版本不可信面：无可信 version 只准 reject 且 version=null（§2.8 沿袭）。

否①：断 no-edit 合法流（CCR absent 设计内形），牺牲真实用户价值，且「批准空形 = 批准任一磁盘正文」的结构缺陷经 ③ 的版本绑定即闭合，无须退到拒绝形。否②：approve 对象悬空（批准无具体对象），显文修正不解决批准≠执行的结构分叉本体。③ + §2.8 + 409 = 批准对象/执行对象/呈现对象三者同源收敛；「宿主正文从磁盘来」信任链由引擎侧读盘+绑定闭环（宿主正文恒自服务端绑定来，浏览器零正文传递——§2.8 承载）。臂载荷面扩大受控：载荷 = plan_file 正文（有界），too_large 形已有在役处置。

**裁定三：版本槽 = `--plan-review-version 1` 首版**（随冻结契约钉，§5③ 采认）。

**裁定四：freeze 流程与排程（§5②④ 采认）。** 冻结评审窗 + Code 侧冻结契约起草触发：**候用户解除暂停后启动**（用户 2026-12-28 指令「完成进行中的版本发布后暂停一下」——本裁定为暂停前最后实质动作，落码零启动；W43c/d/e 立波评估同候解除）。
