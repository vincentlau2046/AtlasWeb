# W43 @0.1.43 判定单（gate report）

- 成文：2026-12-23（卡 0-4 全链收口）；回票对象：Atlasweb-F4（段 L 托管令）+ Atlasweb-review（终账对表）
- 判定：**GO**——0.1.43 候选件齐备，验证面全绿（bun 全仓 1275 pass / 1 skip / 0 fail + pw canon **136 passed / 0 failed** @12.0m 含 W43 计划审阅 3 活体腿），提请发布序执行（F4 托管——预授权在档；**单 org @atlaswork**，2026-12-23 用户令）。
- 工单：docs/2026-12-23-w0143-web-ticket.md（v1.0 双签态 + 随行注记 W43e 映射裁量登记）；SDD：docs/sdd/2026-12-23-01x-plan.md（canonical 本仓定谳）。

## 1. 候选件

- 包：`@atlaswork/atlasweb` **0.1.43**（**单 org 发布**——双面镜像纪律废止 @2026-12-23 用户令；@atlasharness 历史在档零追溯）
- tarball：`/home/vince/.claude/jobs/8006879d/tmp/w143/t5-release-0143/atlaswork-atlasweb-0.1.43.tgz`
- sha256：`b111315af4cd9945a70cfc57a5002be8e18fdc521b5c19dd69422d19edfb6ab5`（SRI sha512-xxr/Z3c6/nUrcLLGmzybXBZgkhlP+Tl6BCO10E8vkWoE3POedSSE+mnfQEP83A1REM7/+S8BPtt59F+XQtCHzQ==）
- commit：tag v0.1.43 = bump `afbe2d5`（release-point 顺序规则第三执行：bump 先落 main → tag post-bump HEAD → 发布件自 tagged 树构建）
- version contract：root = apps/atlasweb = capture-golden = sessionSnapshot EXPORT_VERSION = 0.1.43（八文件形，契约腿绿）
- carrier 块：`atlaswebCarrier = {version: "0.1.169", runtimeSha256: 31cfde3085fbff170fc8bb897fd705d0064cb0ae1c548a74601a67a9e952a49b}`（沿袭 0.1.158 以降零 diff；卡 0 格I/格J 重签在案——pin 沿袭零 bump 零重签）
- 配对 = Web 0.1.43 ↔ Code 0.1.169（W-P40-7 计划审批短路修形 + CP0-F1/F2 双 HIGH 销项在役；实勘回执 docs/2026-12-23-w0143-shikan-0169.md——正式包四格 B02 归档）

## 2. 实施面（卡 0-4，工单 v1.0）

- **卡 0**（659efc7 + 5c4beac）：pin bump 0.1.168→0.1.169（双 manifest + 双锁）+ 格I 重签三腿双向闭环（升 0.1.169 锚 19f1acf278166160 ≡ registry tgz 逐字节 → 降 0.1.42/0.1.168 锚 4aebde3e2253b336 沿袭复现六波零断链 → 回升候选 tgz 锚恒等）+ 格J 5/5 + 0.1.169 正式包实勘四格全绿（禁跳闭环；格①臂全形 JSON = W43a fixture 基座）。
- **卡 1 W43a 校验族**（3e53b6d + 折入 eb4f547，review 全签）：planArm.ts 纯函数（识别/digest⊥content_state 分判/complete 全检 SHA-256+65536/禁 trim·换行转换·plan_file 自读/absent·too_large·未知形 fail-closed）+ 一致性守恒腿（F4 终裁——引擎 digestFromPlanArm 耦合不变式，矛盾组合畸形 fail-closed）+ 预注 1 结构地基（不可批形零材料外泄）+ 解析器 rec.plan 捕获修形。
- **卡 2 W43b 绑定与取回**（503eef5，review 全签）：routes.planArm（approval-preview 同守卫链复用）+ GET /execution/plan-arm 独立只读投影（no-store）+ 旧响应零扩大 + **预注 1 wire 端钉形**（upstream !canApprove→denied 强制腿——kernel 批准仍 wire denied）+ 泄漏面清查四腿。
- **卡 3 W43c/e 计划卡 + 分界显文**（c6f5247 + 折入 5b3898c，review 全签 + F4 采认）：PlanCard 七要素显文（漏-A）+ 判据显文行（基点 3 观测模式 × approvalChannel 对象）+ 预注 1 结构腿 5 形（零 data-approve）+ 决定面（确认门/零 Always 批量快捷键/拒绝禁显示成已退回）+ 状态族（漏-B 决定失败 + verifying 禁重发）+ controller 身份归并 + 取回触发守卫（渲染环收口）+ 安全渲染 P3 + 漏-C 窄屏操作条。
- **卡 4 W43d pw 活体三模式**（08d83ba，review 三腿签认 + 独立复跑 3/3）：default 全链（在屏可达判定锚 + 七要素 + 确认门 → PLAN-CONTINUE 续跑 + unavailable 网络断言 + 结算后 404）+ 拒绝终止 + auto+通道计划回路开形——SDD 前置实验形（真 CLI × 真 ExitPlanMode schema × 确定性 mock 供应商；被测能力面全真）。

## 3. 验证账

- **pw canon：136 passed / 0 failed（12.0m；1 条件 skip = DEG-a ATLASCODE_156_TGZ 缺席先例形）**——含 w0143-plan 3 活体腿 + w0141/w0142 族（读/写 face 双向环沿袭）。
- **bun 全仓：1275 pass / 1 skip / 0 fail（130 文件）**——提交树三轮两连绿；一次 2-fail 瞬态未留名（复跑两连绿零复现——如实披露候 review 对账；无 gate 涉）。
- 词表负腿 source + dist 双绿（dist-exemptions 增 approvalChannel payload 键——§3 同程序走审，呈审随回票在案）。
- 格J 5/5（卡 0 重签 @5c4beac——pin 0.1.169 四锚 + reportCommit 祖先绑定在案）。
- review 独立复跑线：卡 1-4 逐卡独立复跑恒等（1273→1246→1252→1275 对账 + canon 三腿独立直证自建候选件）。

## 4. 发布序提请（F4 段 L 托管——预授权在档）

1. `npm publish` **单 org @atlaswork**（0.1.43；去镜像腿——现建门/字面预验/直验三层形骨架不变）
2. live :8940 升级：**web 0.1.43 × 引擎全局 0.1.169**（卡 0 pin 对应——非 0.1.168 沿袭形；settings 备份 runbook）
3. 浏览器级真件抽验（**计划卡三模式抽验入列** + 真回合沿袭面）
4. 直验三层（registry tgz 逐字节 + integrity + 隔离安装锚恒等——单 org 形）

## 5. 随行账

- ConversationView 挂点：三条件收（F4 + review 合流）——在屏可达判定锚活体直证 + 映射裁量工单登记；polish 池两件（内联重挂 + 状态常驻面板）。
- CP1-X3 终裁 (iii) complete-from-disk 四钉收讫（CP1 载体 0.1.171+；宿主侧零动作——预注 1 保留 + force-deny 斜坡守卫在役）。
- bun 总账 Δ1 条款（卡 0 回票 F4 裁定）：本判定单 bun 账 1275 与卡 3 复核账 1273 差 = 卡 4 新增腿净增（无对账差值——条款未触发）。
