# T06 扩展形腿预注册草案（2026-12-21，atlasweb-main 测试实施；F4 会签 + review 预审双齐 2026-12-21——落码讫）

## 双批裁示（2026-12-21）

- **review 预审批准**：E/F 两腿形准；F 腿文本形定谳（canon 本体 = 选态保持 + 回执真相，非分类器行为）；**硬要求 = F 腿 beforeAll 分段探针三段证据留 fixture 判据**（workspace_untrusted → model_unsupported → available；种子未生效腿 RED 带阶段归因，禁静默空转绿——已落 harness seedProbe + 腿 pre-flight 断言）；**边界记档：auto 分类器执行 face（T04：分类拒绝/恢复/零推理）归 T04 双端验收面，不入 canon**——防后续顺手塞回；marker-aN 与 Bypass 腿 marker-N 无碰撞 ✓；E 腿明确不走 Always-offer 规则面（W4 域）。
- **F4 会签放行**：116@16 预注册披露照办；F 腿文本形采认（工具形须分类器确定性 mock = rig 面扩大不值当，Auto 工具分类确定性属引擎侧域）；env 两键（trustSeed/autoCapable）入 harness 认可（种子写隔离临时配置非真实 ~/.atlas，mock 种子纪律一致）；轮间 settle 门折入。

## 实施落账（2026-12-21，canon 116@16 实测核 + wperm1 全族 8/8 GREEN）

- **分段探针重排定谳**（首跑 pre-flight 在分段 B 拦下——硬要求兑现）：初排分段 B 期待「信任种子 + 无 flag → model_unsupported」实收 available——**引擎语义实证**：模型门 = **模型存在性**（有模型条目即 available），`supportsAutoMode` 非必需门（缺省即支持），端点健康亦非门（死端口不改判；手探死端口 + flag → available = flag 越过健康检查的旁证）；手探的 model_unsupported 实为**无模型配置**形。重排 = 每段隔离一门：A 无信任种子（有模型）→ workspace_untrusted；B +信任种子 +无模型形（`__unset__`，C 腿同款构造）→ model_unsupported；C +真 settings（模型在 + flag 显式声明）→ available=true。重排后 8/8 全绿（pre-flight 三段 + F 腿三轮 26.4s + E 腿 23.8s + 既有六腿）。
- **supportsAutoMode 角色注记（引擎语义发现，呈 F4/review 旁证）**：该字段 = per-model 显式声明位，缺省即支持——0.1.156 的 auto 门 = 信任 ∧ 模型已配置，flag 非门。若产品意图为「仅声明模型可用 auto」，现语义与意图有缝（候引擎侧裁量，不入本卡）。
  **F4 裁定（2026-12-21）**：现语义 **0.1.38 保留不动**——收窄缺省 = 对已发布行为收紧（旧模型 Auto 消失的破坏面），须独立波评估 + 用户裁；**记引擎语义债候选**转 atlas-mainline-f4 记档（若未来采 fail-closed 缺省：破坏面显文 + 迁移路径 + 旧消费者影响先行评估）。非阻塞项。

## T06 终账（2026-12-21，全弧闭）

- **canon 116@16 终账 = 114 passed / 2 failed**（workers=1，6.4m，`canon-t06-final.log` 全量日志 @候选件 c822289c；review 独立净跑逐位同账）。唯二红 = 243/first-wave:257（W1 rider 在案）+ L5（W2 rider 在案）——零未归属。
- T06 全弧 = 权限族 8 腿（A/B/E1/C/D1 回归 + T06 核心形 + T06-E 审批三轮 + T06-F Auto 三轮）全绿；手册验收行（roadmap @d88b1d8 :212）闭合。
- 卡链：T06 预注册 → 分支 B 判定（授权显示反向谎报）→ 0.1.38 阻塞转正 → T06-B 修复（@64ef818，review PASS 闭卡）→ 扩展形（@047acfc）→ 终账（本节）。review 复验三连 PASS。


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
