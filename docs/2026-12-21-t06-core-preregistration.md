# T06 核心形腿预注册草案（2026-12-21，atlasweb-main 测试实施；F4 前批核准 + Atlasweb-review 预审过 + F4 会签放行）

## T06-B 修复卡（F4 派单 2026-12-21——0.1.38 正式阻塞缺陷，优先于 W1）

**裁定**：分支 B 转正 = 0.1.38 正式阻塞（权限显示谎报 = 本波权限闭环核心面最危缺陷类，未修不得发布）。**范围限定（F4 补充 + review 背书）**：引擎侧 persisted bypass 非缺陷（W2 状态机「模式按已确认的生命周期恢复」合），缺陷纯在 UI 不消费引擎态——**修面 = 显示单源化，引擎授权语义零动**。复验 GREEN 判据（review 对齐）：显示 re-derive == 引擎生效 + 第四轮全真序列（显示 bypass → 直过 → 回执）。

**最小改面**（全客户端，engine/host 零涉）：
1. `packages/web-code/src/index.tsx`（组件级）：+`permissionEchoPending` bind 轴态——会话绑定/切换/刷新（sessionId/fileApiWsId 变）→ pending=true（未确认窗，显示按低权限呈现：select 渲染 default + 常驻条隐）；组件级 `usePermissionMode(ws, sessionId, undefined, false)` 单查回显 → `effective` 为 string 即 hydrate `sessionPermission` 一次 + pending=false；pending 窗内用户交互（select/confirm/exit）即 pending=false（交互态接管，引擎态下一 turn.submit 提交——W3 正交语义/C 腿「模型类失败零复位」不变）。两 Composer 挂载点改传 `displayPermission`（pending 时 = {default,false}）+ `permissionUnconfirmed`。
2. `packages/web-code/src/views/Composer.tsx`：+`permissionUnconfirmed?: boolean` 透传（Composer/ComposerInput）→ 控制区渲染 `data-exec-permission-unconfirmed` status 面「权限未确认 · 按审批呈现」。
3. `packages/web-code/src/views/NewSessionPanel.tsx`：`permissionUnconfirmed` 透传一线。

**回退办法**：单 commit revert（上述三文件一簇；T06 腿留置为回归门，Branch A 断言随 revert 回 RED = 回退自证）。引擎/宿主零涉 → 回退零授权态迁移。

**TDD 序**：T06 腿即失败测试（RED 双跑在案）→ 修 → T06 全序列 GREEN + wperm1 全族 + first-wave-execution 全文件回归 + bun gate → commit → Atlasweb-review 复验。

**实施记录（2026-12-21，三迭代收绿）**：
1. 初版块插位 TDZ（bind-echo 块引用后置 `fileApiWsId` → 组件渲染抛错整面不渲染，enableBypass selectOption RED 前移暴露）→ 块迁移至 memo 后（handler 闭包引用后置 setter = 事件期已初始化，零 TDZ）。
2. hydrate 竞态定型：bind 发生在回合进行中（会话创建即首回合启动），会话态回显 settle 前不可作显示据 → **轮询至 hydrate（pending 期间 1s poll）+ 回合进行中不 hydrate（settle 门，`runningTurnId` 非 null 跳过）**。
3. 腿侧计时洞取证（页面现场 + mock 计数账四维诊断）：textarea 仅 POST 往返期 readOnly → 腿在轮 1 未 settle 时即提交轮 2 → settle 门正确阻塞 hydrate → payload 落 default（fail-closed 正向）→ 审批卡。**修 = 腿补轮间 settle 门**（`data-exec-queue` count 0 + `data-exec-permission-unconfirmed` count 0 = 回合终态 + hydrate 就绪）——「连续三轮」= 逐轮完成序，非 run 内并发序。产品侧 settle 窗内提交落低权限 = fail-closed 语义自洽（显示未确认/按审批呈现 ≡ payload default）。

**终验**：T06 全序列 GREEN 44.2s（候选件 c822289c：三轮直过 + reload + 分支 A 显示 re-derive == 引擎生效 + 第四轮直过 + 退出回归审批卡复现 + marker-5 零落盘）；回归 wperm1 全族 + first-wave-execution 全文件 **18 passed / 1 failed**（唯红 = first-wave:257「243 discovery fail-closed」W1 rider 在案账，零附带伤）；bun gate 记录见 commit。

**F4 收讫 + settle 窗裁定（2026-12-21）**：修复收讫 gate 过。**settle 窗 payload = 过渡采认**——现形（窗内落 default + 「未确认按审批呈现」明示）= 0.1.38 内 fail-closed 过渡形（有明示非静默降级，合规）；**目标语义钉 W2**：窗内用户已显式 Bypass 确认的，payload 应随宿主**草稿引用绑定 + 授权版本校验**（建会话单次转移，手册 W2「还没有 session 的首轮用宿主绑定的草稿引用」路径），授权不可核（无引用/版本不符）才 fail-closed default——W2 开工时一并落，本卡不扩面。三面孔链之「确认了又变审批」轻微复发向 = W2 落地消除。

**三面孔链记档（F4 点名）**：用户原始故障报告至此三张已解释面孔 = 环境错配 / 正交缺失 / 显示谎报——同一权限显示族，本卡修第三面孔。



## 实施落账 + 分支判定（2026-12-21 实施讫——分支 B 命中）

- **实施**：`e2e/wperm1-bypass.pw.ts` +1 腿（canon 113@16 → **114@16**，`--list` 实测核）+ mock 两件（规则 5 marker-N 逐轮命名扩展——wperm1 族 prompt 名 = markerPath 文件名，重建路径逐字同 `$MOCK_MARKER` 零波及；规则 3 续点判据补——末条 = 新 user prompt（多轮族新回合首发）不入终局规则，修「规则 3 遮蔽规则 5」rig 缺陷：单会话多轮下轮 2+ 历史含前回合 tool 结果 → 终局 'done' 遮蔽工具重发。首跑 RED @轮 2 marker poll，页面现场 + mock 计数账（n:3 final_after_tool）定性 rig 侧，非产品）。
- **回归面**：wperm1 全族 5 既有腿 + first-wave-execution 全文件（mock 最宽面）17 passed——规则 3 判据变更对既有腿零行为差（calc 链规则 2 先键；proof/文本族 toolResults=0 或末条=tool 均不变）。
- **分支判定 = 分支 B（授权显示反向谎报）**：二跑腿推进至刷新探针段（三轮直过全绿 + reload + composer 回归）——**生效面断言绿**（「实际生效 · Bypass」刷新后在场 = React 全新挂载下引擎 permission-mode 回显 bypass，引擎侧会话权限确persisted）+ **显示面 select 30s 内 63 次解析恒 "default"**（`toHaveValue('bypassPermissions')` RED）。显示真相不变量破：显示「审批」而引擎实直过。按预注册分支协议 + review 预审裁示：**腿留 RED 作证，升 F4 按授权显示谎报类缺陷办，不静默不适配**。腿级 timeout 放宽 180s 已注记（裁示③）。
- 产品机制面（F4 裁量素材）：W3 会话级显示态 = 装配面 `sessionPermission` React state（index.tsx:761 `permissionValue`），刷新即失不复derive；引擎侧会话权限 persisted（生效面 = usePermissionMode 引擎回显，index.tsx:530-535）。两源未接 = 分支 B 本体。

## 腿定义

- **落点**：`e2e/wperm1-bypass.pw.ts` +1 腿（canon 113@16 → **114@16**；预注册即披露，实施随预审过）。
- **手册验收行**（roadmap @d88b1d8 :212）：`审批对照 → 同一操作 Bypass 连续三轮 → 刷新 → 切回会话 → 退出再发`；判据 = `每轮回执正确，普通操作在 Bypass 无普通审批且各执行一次，退出后再待批。审批和 Auto 各连续三轮保持`。
- **本腿范围（核心形切片）**：Bypass 连续三轮 + 刷新续接 + 退出回归待批。「审批和 Auto 各连续三轮保持」= T06 扩展形（候核心形落地后另腿，不在本草案）。

## 形（判据序）

1. **Bypass 开启**：确认对话框（data-exec-bypass-dialog → confirm）→ 激活条在场（W3 既有面）。
2. **同一操作连续三轮直过**：`请用 Bash 工具创建标记文件 marker-t06-N`（N = 1/2/3，mock 确定性 Bash 形）——每轮断言：**零审批卡**（data-exec-approval count 0）+ **marker-N 落盘**（fs 证据，「各执行一次」本体）+ 回执「实际生效 · Bypass」（回执正确面）。
3. **刷新续接**：`page.reload()` → （会话重绑 short-… 流程后）断言 **Bypass 态续接**：select[本轮权限] 值 = bypassPermissions 或激活条在场（续接显示面，二选一以实测为准——见「开面机制问题」）→ **第四轮直过**（marker-4 落盘 + 零审批卡 = 续接非仅显示）。
4. **退出回归待批**：data-exec-bypass-exit → 同形第五轮 → **审批卡复现**（退出语义 = 待批回归本体）+ marker-5 零落盘（未批准不执行）。

## 判别力

对 0.1.37 锚件（W3 前）：Bypass 确认勾单轮复位 + 模型失败清勾 → 三轮持久断言 RED（wperm1 C 腿同族判别力）；对现候选件：W3 会话级态跨回合常驻 + 退出回归 = 新交互判别面。

## ⚠️ 开面机制问题（预审裁示 2026-12-21 review + F4 待会签，实施前置）

**刷新后续接源**：W3 会话级权限态 = 装配面 React state（刷新即失）；续接依赖 **引擎侧会话权限模式**（0.1.37 permission modes：会话权限引擎侧存储 + UI permission-mode 查询回显）。两分支（review 预审批准 + 锐化）：

- **分支 A（引擎态回显在）**：刷新 → 会话重绑 → permission-mode 查询回显 bypassPermissions → **腿断言同时钉显示面与引擎实际生效值**（显示真相不变量：刷新后「会话权限（所选）」显示值 == 引擎生效值——三态分区诚实面是 W3 交付核心，刷新后不破）→ 第四轮直过 → 判据成立，腿照形落。
- **分支 B（回显缺位）**：刷新后 UI 显 default 而引擎仍 bypass = **授权显示反向谎报**（比 02 原缺陷更危的向——显示已禁用实启用）→ **升 F4 按授权显示谎报类缺陷办，腿留 RED 作证**，不静默不适配。
- 注：W2 状态机表原意 = 刷新恢复走**宿主 revision**（未实施）——现产品引擎回显是唯一候补源，探针实测定分支，两分支皆不静默。

## 请示点裁示（review 预审 2026-12-21）

1. **分支协议批准 + 锐化**（如上——A 钉显示真相不变量 / B 授权谎报升裁）。
2. **marker fs 家规形确认**：marker-N 逐轮编号（marker-1/2/3/4）为主判据（A/B 腿家规一致、确定性、防篡改、逐轮归属正合「各执行一次」）；SSE 计数仅辅助证据不入主判据（流管道易碎）。
3. **单腿顺序形确认**：第四轮并入同腿——T06 被测本体 = 序列连续性（3 轮 + 刷新 + 第 4 轮 + 退出回归待批），拆腿即拆被测物；退出回归尾（审批卡复现 + marker 零落盘）留同腿尾段；**腿级 timeout 相应放宽并在实施注记写明**（5 轮 + reload 预算 ~120s 形）。

## 环境形

同 wperm1 家族（launchInstalledBinExecution + mock 种子 007db08c+；引擎钉 0.1.156 co-extract；workers=1）。

## 预审请示点

1. 分支 A/B 的处置预案是否认可（A 照落 / B 升裁不静默）。
2. 「每轮各执行一次」的 marker 计数形（逐轮落盘断言）vs SSE 回执计数——marker 形为 fs 内核证据口径（first-wave 家规），采否。
3. 第四轮（刷新后直过）是否并入本腿 or 另腿（并入 = 单腿 5 轮 + reload，时长 ~25s 可接受）。
