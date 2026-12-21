# W1 目录选择与信任——预注册（2026-12-21，atlasweb-main 测试实施；04 工单 v1.3 W1 卡，F4 派单开工授权；review 预审批准 2026-12-21 + 四裁示折入）

## review 预审裁示（2026-12-21，全数折入）

1. **包装 shim 三件**：(a) 拦截面 = `permissions trust` 命令形**精确前缀匹配**（非子串，防误拦真引擎其他 permissions 子命令）；(b) 固定样本应答按 A 卡冻结契约文本预注册（腿文件头注 sample-contract 形）；(c) W5 正式包重录照旧。
2. **TTL 5 分钟**：自宿主暂存起算（非对话框打开起算）；过期应答 = 明确「选择已过期，请重选」+ 对话框回选择步，禁静默失败。
3. **/api/projects action 扩展三件**：(a) 全 action 过既有宿主认证 + 本机同源 + 目标授权检查；(b) **页面永不传路径**——cwd 一律宿主从暂存引用解析（落成断言）；(c) wire 形 + 错误码（expired/conflict/unavailable）预注册入档（本文档 §host 面）。
4. **conflict 重读恰一轮**：再冲突 = 上浮用户决（重试/放弃/仅打开），禁无限循环禁静默覆盖；自动重读仅限 revision 解析，不改写意图本体。

**结构性条件（sample-form）**：trust 腿 = **sample-contract 形**（引擎 0.1.156 无 trust 命令面）——腿头显式标注；**升级触发 = A 卡（0.1.157）落地 → 对照真引擎重录转 real-form**；**F4 gate 判据裁定（2026-12-21 会签）= real-form 必需**：开发期 sample-form 合法作中间证据，0.1.38 gate 面必须在 Code 0.1.157 正式件上 real-form 重录（信任写入 = 核心交付，样本验收不顶真验收；重录窗口在 gate 前）。

**243 豁免绑死**：豁免必须绑 token redeem 流（一次性 token 消费 = 授权本体）；bare ?session= 永远只是预选不自动开——豁免不得成为「URL 绕选择」后门。257 改形 + L3 前置照此落。

**双脸注记（T06-F fixture 复用关系）**：wtrust1 env 的 UI trust 显示走 **shim**（cliPath 包装）；引擎 Auto 门走**真 `.atlas.json` 种子**（T06-F fixture）——两张脸不混用不合并。

## 精确 --list 推导（预注册纪律；实施修正案 2026-12-21）

**实施修正案（e2e 可驱性勘定）**：原生 pick（OS 文件夹选择器）e2e 不可驱——T01 原生入口 = 工单三平台双端验收的**手动场景**（原生入口截图为证），不入 e2e；T03-b realpath 身份重核 = host 层 bun 已测（w1TrustSelection 身份腿），e2e 不重复。**腿族入口改 = 最近列表 switch 两步**（可驱，同一对话框本体）。

新文件 `e2e/wtrust1.pw.ts` **7 腿**（personal launcher env + trustCliShim 包装 cliPath + registry 种子）：
1. T01-a switch→取消零变化（零跳转零记最近零写信任——shim 状态账断言）
2. T01-b switch→仅打开（launcher 重开 + shim status direct=false 信任未写入 + 审批对话 PONG 正常）
3. T02-a 信任并打开（grant revision+1 + status direct=true 回读一致 + 打开成功分列反馈）
4. T02-b 撤销（revoke + status direct=false 回读 + 最近记录不变）
5. T02-c conflict 升浮（shim 预置高 revision → confirm → revision_conflict escalated 显文 + 改选仅打开可用；operationId 幂等 = host 层 bun 判据映射注记）
6. T03-a 父级继承展示（TRUST_SHIM_INHERITED_FROM 种子 → inherited_from 祖先显文 + 直接+继承并存形）
7. DEG-a 旧引擎降级（无 shim env——真 0.1.156 无 trust 命令 → trustAvailable=false 版本显文 + 仅打开可用 + 零伪造写入面）

243 族 = 既有腿改形（first-wave:257 转绿 + wweb1 L3 豁免保持），零新增。**canon 116@16 → 123@17**（wtrust1 7 腿；--list 实测核随实施）。

## 勘察基线（实施前置事实，全数在案）

- **A 契约候选形**（roadmap :142）：`permissions trust status|grant|revoke --json --version-contract 1`（cwd 宿主指定）；写绑 `workspace_id, expected_revision, operation_id`；成功返回 `v, workspace_id, revision, direct, inherited, effective, allowed_actions`；业务失败 = JSON error（参数错 exit 2 / 内部异常 exit 1，stdout 零诊断混杂）；幂等（重复 operation 不产生第二次变更）+ 冲突重读。键 = canonical git root 归并键（与 TUI 同源，A 卡 W0 实证）。
- **病灶**（projectActions.ts）：`pick` → pickFolder → `switchProject` 直切（launcher process.send 重开）；`switch` 同形。两步拆分落点 = 此处。
- **CLI 透传模式**：upstream.ts:686 `permissionCapabilities = queryPermissionCapabilities(cli, cwd)`——trust 命令同形透传（cwd = workspaceDir）。
- **243 面**：WorkspaceListPanel（纯投影，选择 ≠ 授权）+ index mount ?session= 处理；实证（T0-pw 诊断在案）：`?session=<存在会话>` 零工作区选择即直开 = fail-closed 前提破。
- **L3 面**（wweb1:103）：`/?token=…&session=…` 深链直开会话——243 改动的豁免面（personal/只读深链，F4 派单点名）。

## 实施面（三包）

### ① web-host：选择引用暂存 + trust 透传 + 幂等

1. **选择引用**：`pick` 改发候选暂存——宿主存 {候选目录 realpath, 来源(pick/switch/最近), 签发者(actor), 单次标记, 短 TTL}，回页面 `{selectionRef, candidate}`；**不切换不记最近**。`confirm`（决策 openOnly | trustAndOpen + operationId）单次消费引用：重核真实目录（realpath 恒等 + available）+ 引用有效期，过期/变化 → `selection_expired`（重选）；确认成功 → switchProject（开）+ 信任写结果**分列反馈**（`{trust?: {…}, open: {url}}`）。
2. **trust 透传**：host 新 trust 面（status/grant/revoke），cwd = 引用候选目录（宿主指定，禁页面传路径/配置根——A 卡红线照抄）；grant 入参 = 引用内 workspace 归并键 + expected_revision（宿主先 status 取）+ operationId（客户端每对话框确认一份，重试复用）；`revision_conflict` → 宿主重读再决（一次自动重读，仍冲突 → 显文重选）；幂等 = CLI 侧 operation_id（重复确认/重试零二次写）。
3. **撤销**：revoke 仅当前目录直接授权（CLI 语义）→ 成功后 status 回读；撤销与移出最近（registry.remove）分列动作。
4. **脱敏红线**：inherited_from 与绝对路径禁入宿主日志/诊断（host 日志面 audit：trust 相关日志仅记决策形 + operationId + revision 数字，零路径）。
5. **旧引擎降级**：trust CLI 非零退/未知子命令（0.1.156）→ trust 面 = 不可用（结构化 `trustAvailable: false + 实际版本`），页面仅打开 + 缺失能力显文；**零伪造写入**（降级路径零 grant 调用）。

### ② web-code：两步交互 + 三选对话框 + 展示与脱敏

1. ProjectMenu pick/switch → 选后**不开**：请求引用 → 三选对话框（「仅打开」「信任并打开」「取消」）展示：规范化路径、来源（直接/继承 + inherited_from 祖先链，status 回读）、对子目录影响、撤销入口；**默认不授予**（仅打开为默认焦点）；取消 = 零跳转零记最近零写信任 + 焦点归位 + 草稿保留。
2. 信任成功与打开成功**分别反馈**（「信任已写入」/「工作区已打开」两行；信任失败 → 显文 + 可改选仅打开，不自动切换）；执行进程真实配置根回读（打开后 status 复核入反馈）。
3. inherited_from 与绝对路径仅本机 UI 呈现；禁入分享/导出/日志（前端无导出面 = 红线在 host 日志 + 未来诊断包）。
4. 最近项目/命令行直开/Auto 不可用原因旁复用同一管理入口（对话框入口统一）。
5. 旧引擎降级面：trustAvailable=false → 对话框仅「仅打开/取消」+「当前 AtlasCode（x.y.z）不支持目录信任管理」显文。

### ③ 243 同码面（first-wave:257 转绿）

- `?session=` 意图预选：mount **不自动开**（binding 保持空 + 发现列表在场）→ 暂存意图（session id）→ 工作区选择确认后消费（选定工作区 attach 后开暂存会话）；零 hint 零选择 fail-closed 形不变。
- **豁免**：token 深链（wweb1 L3 redeem 流）与 personal 单工作区直开保持现状直开；L3 腿前置调整（豁免面显文）。

### ④ 样本 shim（只放测试，W5 重录删）

**cliPath 包装 shim**（开面点 1）：`e2e/fixtures/trustCliShim.mjs` + 薄 wrapper——`permissions trust *` 三命令按 A 契约固定样本应答（状态文件：revision 起始 0 / grants 表 {workspaceKey → {revision, operationId}}；grant：expected_revision 不符 → revision_conflict JSON error；同 operationId 重放 → 幂等返回首写结果零二次变更；成功 → revision+1 + direct:true），**其余 argv 原样 exec 真 atlas**（co-install bin——turn runner/capabilities 零扰）。env 用宿主 `--cli-path` 指 wrapper；旧引擎降级腿 = 不指 wrapper（真 0.1.156 无 trust 子命令）。

## e2e 腿（预注册账：canon 116@16 → +N 候预审定）

- **T01 族**：pick-取消零变化（零跳转零记最近零写）；仅打开 = 打开成功 + 引擎回读信任未写入（status 复核 direct=false）+ Auto 不可用原因与入口在场 + 审批对话正常。
- **T02 族**：信任并打开 → status direct=true + 打开后回读一致；撤销 → 仅直接授权移除（父级继承形 effective 保持）+ 最近记录不变；重复确认/重试（同 operationId 双发）→ 零二次写（shim grants 表断言）。
- **T03 族**：父级继承展示（inherited_from 祖先链）+ 同名目录/别名（realpath 重核拒绝变化引用）+ 仅目标直接记录变更（其他项目零串）。
- **243 族**：257 腿改形（mount 不开 + 意图暂存 + 选择确认后消费转绿）+ L3 豁免保持直开（前置调整）。
- **旧引擎降级族**：trustAvailable=false 显文 + 仅打开可用 + 零伪造写入（shim/真引擎 grants 零变更）。

## 开面点（预审裁示）

1. **包装 shim 形**（④）：cliPath 包装（其余 argv exec 真 atlas）vs host 侧独立 trustCliPath 测试缝——草案取包装形（产品面单一，样本只放测试）。
2. 选择引用 TTL（草案 5 分钟）与单次语义边界（同引用二次 confirm = selection_expired，幂等靠 operationId 非 ref 重放）。
3. trust 面的 HTTP 形状：扩 /api/projects action（trustStatus/confirm/revoke）vs 独立端点——草案取扩展（同鉴权 fence 同 origin 校验面）。
4. revision_conflict 宿主自动重读次数（草案 1 次）。
