# T06 核心形腿预注册草案（2026-12-21，atlasweb-main 测试实施；F4 前批核准 + Atlasweb-review 预审过 + F4 会签放行）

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
