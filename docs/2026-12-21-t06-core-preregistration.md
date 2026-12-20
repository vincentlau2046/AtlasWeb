# T06 核心形腿预注册草案（2026-12-21，atlasweb-main 测试实施；F4 前批核准 + 候 Atlasweb-review 预审）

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

## ⚠️ 开面机制问题（预审须先勘，实施前置）

**刷新后续接源**：W3 会话级权限态 = 装配面 React state（刷新即失）；续接依赖 **引擎侧会话权限模式**（0.1.37 permission modes：会话权限引擎侧存储 + UI permission-mode 查询回显）。两分支：

- **分支 A（引擎态回显在）**：刷新 → 会话重绑 → permission-mode 查询回显 bypassPermissions → select/激活条续接 → 判据成立，腿照形落。
- **分支 B（回显缺位）**：刷新后 UI 回显 default 而引擎仍 bypass = **绑定不符面**（W2「绑定不符不得显示已启用」邻接——显示已禁用实启用，反向谎报）→ 本腿 pre-registration 即暴露产品接缝问题，**升 F4 裁**（修 UI 回显 or 判据降形披露），不静默适配。

实施时以探针实测分支归属，A 照落 / B 呈裁——**两分支皆不入静默**。

## 环境形

同 wperm1 家族（launchInstalledBinExecution + mock 种子 007db08c+；引擎钉 0.1.156 co-extract；workers=1）。

## 预审请示点

1. 分支 A/B 的处置预案是否认可（A 照落 / B 升裁不静默）。
2. 「每轮各执行一次」的 marker 计数形（逐轮落盘断言）vs SSE 回执计数——marker 形为 fs 内核证据口径（first-wave 家规），采否。
3. 第四轮（刷新后直过）是否并入本腿 or 另腿（并入 = 单腿 5 轮 + reload，时长 ~25s 可接受）。
