# T06 扩展形腿预注册草案（2026-12-21，atlasweb-main 测试实施；F4 收讫 gate 后启 + 候 review 预审 / F4 会签）

## 腿定义

- **落点**：`e2e/wperm1-bypass.pw.ts` +2 腿（canon 114@16 → **116@16**）。手册验收行后半（roadmap @d88b1d8 :212）：「审批和 Auto 各连续三轮保持」——T06 核心形（Bypass 序列）已闭卡 @64ef818（review PASS），本草案 = 其姊妹形。
- **环境**：同 wperm1 家族（w0138 harness + mock 六规则 + 引擎钉 0.1.156 co-extract + workers=1）。腿级 timeout 180s（T06 裁示③同款注记）。轮间 settle 门（T06-B 教训折入：queue 清 + 未确认面清零，逐轮完成序）。

## 形（判据序）

### 腿 E-审批：审批模式连续三轮保持（默认 env，零新种子）

1. 新会话提交（默认审批态）→ 审批卡在场 → **「仅允许本次」批准** → 卡隐 + marker-a1 落盘（fs 主判据）+ 回执「实际生效 · 审批」。
2. settle 门 → 第 2/3 轮同形（card → approve → marker-aN + 回执审批）。
3. **保持断言**：三轮后 select[本轮权限] 值 = `default`（零漂移）+ `data-exec-bypass-active` count 0 + 三轮各有卡（审批门未失守 = 无静默升级）。

### 腿 F-Auto：Auto 模式连续三轮保持（信任种子 env）

1. **env 扩展（harness 两键，实证在案）**：`startW0138Env` +`trustSeed?: boolean` → 写 `<cfgDir>/.atlas.json` = `{projects: {<workspacePath(realpath)>: {hasTrustDialogAccepted: true}}}`（引擎 computeTrustDialogAccepted 父路径上溯读取，dist 反编译实证）；`autoCapable?: boolean` → settings 模型条目 +`supportsAutoMode: true`（引擎 zod schema 字段）。两键齐 → capabilities `auto.available = true`（探针实证：`workspace_untrusted` → 信任种子 → `model_unsupported` → supportsAutoMode → **available**）。
2. 新会话 → select 选「自动」→ 三轮文本回合（mock 规则 6 PONG 形，2500ms 时延）——每轮断言：回执「实际生效 · 自动」+ 零审批卡 + **select 值 = `auto` 保持**（T06-B hydrate 轴复用：bind 窗未确认 → 回显 auto → 显示 auto）。
3. 保持断言：三轮后 select 值恒 `auto` + 零漂移零复位。

## 判别力

对 0.1.37 锚件：auto option disabled（信任/模型双门）+ W3 交互不存在 → 双腿 RED 正形；对现候选件：双腿 GREEN = 手册验收行「各连续三轮保持」闭合。

## 开面问题（预审裁示点）

1. **F 腿用文本回合**（选态保持 + 回执为本体）vs **工具回合**（auto 分类真过卡路径）——后者需确定性分类器 mock（引擎 auto 对 Bash 的分类调用走模型 → mock 应答不可控 = 分类结果不定），rig 面扩大。本草案取文本回合形；若裁需工具回合，另立 rig 卡。
2. 回执「实际生效 · 自动」的 label 面（permissionLabels.auto = '自动'）实证在案（index.tsx:534 + 修后 T06 回执序列同族）。
3. 腿 E 的「仅允许本次」按钮名（审批卡实文实证：「仅允许本次执行。拒绝仅允许本次」——按钮 = 仅允许本次 / 拒绝）。

## 候裁点

1. 两腿形与判据（marker/回执/选态恒值）是否认可。
2. F 腿文本回合形 vs 工具回合形（开面问题 1）。
3. env 两键种子（trustSeed/autoCapable）是否认可入 harness。
