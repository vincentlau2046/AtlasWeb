# W-USE-3 后链工单：0.1.9 思考面板点亮（carrier 缝位波回链）

日期：2026-12-04 · F4 出具 · 父工单：`docs/2026-12-03-wuse3-thinking-regen-ticket.md` v1.3 @9ae64cde（S1/S2/E2E-10 判据已审计折入，本单不重复其正文，只做激活与增量钉）

## §0 活码重核（2026-12-04 @8f374d0）

- **carrier 缝位波已发布双 org**：AtlasCode **0.1.141**（`projectBlocks` thinking 分支〔空值不投影守卫形〕+ `BlockSchema` 第三型 wire 无 signature + `stripContent` thinking 剥除臂 `\u0000` 占位）+ **0.1.142**（#294 tests-only，cli.js ≡ 0.1.141 逐字节）；npm latest = **0.1.142**（双 org 四值合，F4 独立抽验毕）。**本波 bump 目标 = 0.1.142（取最新）**。
- **本仓 pin 现状**：`package.json:20` `"@atlaswork/atlascode": "0.1.131"`（镜像面，本地/CI 同源）。
- **0.1.8 已发布在役**：S3/S4/S5+S6+web-code thinking-ready 面（单元级 + renderToString 组件级）在架；本波点亮其行为面（pw 验收腿父工单 §6 v1.2 预记「随缝位波补」）。
- **bump rider 事实**：e2e fixtures 注记面钉「0.1.131 × 真 mcpServers 剖面 = 回合完成后进程不退悬挂形」（`e2e/fixtures/installedApp.ts:378`、`engineProfile.ts:5` 等）；AtlasCode ⑤ 终判已单变量锁定 **0.1.140 起同剖面干净退** → bump 后 fixture 行为面差异须复核（见 §1.5）。

## §1 范围（0.1.9 全部内容）

| # | 项 | 内容与判据源 |
|---|---|---|
| 1 | **carrier pin bump** | `package.json` 0.1.131→**0.1.143**（v1.2 勘正：carrier 热修波后目标随版走；0.1.142 = thinking 缝位修形 + tests-only；0.1.143 = 审批待决窗 unref 击杀修形，跨仓工单 AtlasCode @4bf21ded）+ install；制品面 Δ 预期 = engine bundle 面新 thinking 投影/剥除臂 + 修形 + version 字符串 |
| 2 | **S1 思考面板（replay 权威必达）** | 父工单 §1 S1 + §3.1 判据全形生效：折叠面板（DisclosureRow 形，默认收起，标签「思考过程」）、逐字保真、signature 三面（渲染/复制/预填）零外泄、空串/缺字段 fail-closed 回退禁空 panel、无 thinking 会话零 panel。**映射精化（v1.1 建议 2 折入）**：操作性映射 = **VM.text ← wire `block.text` ← engine `block.thinking`**——carrier 侧映射义务 carrier 波 v1.2 已钉；AtlasWeb web-code 层按 **wire 字段 `text`** 落码（wire 块无 `thinking` 字段，按字面读恒 undefined→fail-closed→面板空转；thinking-ready 面 projection.ts:103 已按 wire text 实现，T2 保持同形） |
| 3 | **S2 能力门控记账** | T0 定线（父工单 §7）= 引擎终态整块非逐 delta → **S2 判据 = S1 完成后出现腿**；全程方差容禁 assert 在场；换网关后直播面防误关（两级定性在案） |
| 4 | **E2E-10 signature 缺席腿** | `apps/atlasweb/test/e2e/e2e-10-contract-validation.test.ts` 增 wire 级断言腿：seed 含 signature 块 → replay parse PASS → **响应字节零 `signature` 子串**（比拒收样例强；父工单 §6 v1.2 归链在案）。**双侧形（v1.1 建议 1 折入）**：补正控断言「parsed projection 含 ≥1 `kind:'thinking'` 块且 text ≡ seed 原文」——单侧腿在 thinking 块整体回归脱落时恒绿，双侧（在场 ∧ 缺席）一行成本堵之 |
| 5 | **bump rider 复核** | e2e fixtures 悬挂形注记/行为面 vs 0.1.142 干净退差异核（注释勘正或判据适配，逐处登记；不扩范围） |
| 6 | **gateTruthTable 重锚**（v1.1 必改 2） | pin bump 即红三面，T1 义务同批重锚：①`packages/web-host/test/gateTruthTable.test.ts:41-42`（`carrierVersion==='0.1.131'` 硬断言）②`packages/web-host/src/gateTruthTable.ts:92-104` EXPECTED 块（upgradeVersion='0.1.131' + upgrade/downgrade sha 前缀）③`docs/attestations/gezi-i.json`（`carrier.upgradeVersion=0.1.131/downgradeVersion=0.1.130`；truth table :126 读文件 + :161 交叉核 `carrierPin()!==upgradeVersion` → 不同步改即 `state:'gap'`）。**重锚值（v1.2 随版走）：upgrade=0.1.143 / downgrade=0.1.142；sha 前缀源 = AtlasCode `docs/sri/v0.1.143.md` + `v0.1.142.md`（0.1.143 落档后）；重锚走 SRI 对表链，禁实施中途 improvisation**（安全 pin 面，v1.1 预注册防之） |

**pw 判据种子钉（v1.1 折入，仍有效）**：S1 正负腿种子均 = **合成 fixture 直写转录**（b12/installedApp 先例形），禁网关实跑产出做种子。**S1 展开态红腿**：长 thinking 展开行高收敛 + tail-pin 不跳（ride W-USE-1 A2 可变高测量链）。

## §2 gate 形（预注册）

- **canon**：落码 lane 自跑 `bun test`（仓内套件）+ **pw 冻结件**（**e2e/ 六件全量 37 腿基线**〔first-wave 27：candidate 14+execution 11+readonly 1+deliverables 1；wuse2 7；wuse3-alignment 3；[对照] 真腿 1 枚 = first-wave-readonly:56，grep-invert 后 36；:4 系注释不计〕+ S1/S2 新腿；36=gate 面、37=全量双数入档；**文件面六件全量，禁缩至单文件**——v1.1 必改 1 勘正：v1 误归属 wuse2 单文件 37 腿）。
- **判定单落盘** `user-e2e/reports/r-YYYYMMDD-019-gate.md` + **双 counter 在案**（atlas-mainline-f4 + Atlasweb-F4）= 段 L 前置硬要求（2026-12-03 硬化条款）。
- 变更面预期：`package.json` + host/web 投影与 `ConversationView`/`views.css`（父工单 §4 T1 文件清单）+ E2E-10 测试 + fixtures rider + **gateTruthTable 三面（test/EXPECTED/attestation gezi-i.json，见 §1-6）**。

## §3 段 L 与授权面

- 0.1.9 bump + tag `v0.1.9` + push origin + **双 org publish**（@atlasharness 主面 + @atlaswork 镜像，同 tgz 同源仅 name 差）。
- **授权**：用户 2026-12-03T08:47:34Z 亲键「我直接授权到以规划的所有的版本发布，不需要等我授权」全规划版本带内，0.1.9 在带。**gate 非跳门维持**；**发布 session 权限分类器拦时请用户在该 session 亲键放行**（0.1.7/0.1.8 先例：转呈无效，peer 消息不解锁分类器）。
- live :8940 升级（anchor 冻结件纪律）→ **F4 七面验证**（version/隔离/unauth 门/标记/安装树≡锚/registry 双 org/服务束）→ 波收口 → W-UI-1 @0.1.10 随即开工。

## §4 TDD 顺序

1. **T1 pin bump + 重锚**：bump + install + rider 复核 + **gateTruthTable 三面重锚（§1-6，SRI 对表链）**（先红面：bump 后既有腿对 0.1.142 行为差异盘点，含 truth table 红转绿）。
2. **T2 S1 面板**：红——projection `ThinkingBlockVM` 判据（wire `text` 映射/fail-closed/signature 零外泄）→ pw 合成 fixture 种子腿（默认收起/展开逐字/无 thinking 零 panel/展开态虚拟化）→ 绿。
3. **T3 E2E-10 signature 双侧腿**：seed→parse PASS→字节零 signature ∧ projection 含 ≥1 thinking 块 text≡seed（红绿循环）。
4. **T4 gate**：canon + pw 冻结件全量 → 判定单 → 双 counter → 段 L。

## §5 变更记录

- 2026-12-04 v1.2：**carrier 热修波插入（F4 裁定准 0.1.143）**——T1 pin bump 后 canon 3 红，atlasweb-main 五重证据链根因钉死（AtlasCode 0.1.136 #13 dispatch.ts:218/234-236 peek 探针超时支 pause+unref，设计面「已闭 stdin」≠ host「静默 stdin × stream-json 审批通道」剖面，pending 窗事件循环零引用=静默 exit 0）；F4 独立点核成立（commit 溯源/现行代码/剖面错配三重）→ 跨仓工单 `AtlasCode docs/2026-12-04-carrier-approval-window-hotfix-wave.md` @4bf21ded（实施Main 落码 + Atlas-reveiw 审计 + atlas-mainline-f4 记账）。本单变更：§1-1 bump 目标 0.1.142→**0.1.143**、§1-6 重锚值 upgrade=0.1.143/downgrade=0.1.142（sha 源=v0.1.143.md 落档后）；**T1 HOLD 至 0.1.143 发布**，canon 复跑（3 红预期转绿）后 T2/T3/T4 续行。附证采讫：真回合 wire thinking 块在场 = S1/S2 缝位激活实证。

- 2026-12-04 v1：F4 出稿。父工单 W-USE-3 v1.3 判据正文不重抄，本单 = 激活钉（bump 目标 0.1.142、E2E-10 归位、rider、段 L 链）。
- 2026-12-04 v1.1：**Atlas-reveiw 审计折入（方向 PASS + 必改 2 + 建议 2）**——必改 1：§2 canon pw 文件面勘正（v1 误归属 wuse2 单文件 37 腿；实测 37 腿跨 e2e/ 六件 = first-wave 27+wuse2 7+wuse3-alignment 3，[对照] 1 枚 grep-invert 后 36；canon 系 gate 预注册定义，文件面含糊即缩水口子）。必改 2：新增 §1-6 gateTruthTable 重锚面（test:41-42 + src:92-104 EXPECTED + **attestation gezi-i.json**〔F4 点核补全：audit 所列两文件外第三面，:126/:161 交叉核链实证，不同步改即 state:'gap'〕；upgrade=0.1.142/downgrade=0.1.141，sha 前缀源=AtlasCode SRI v0.1.142/v0.1.141.md，走 SRI 对表链禁 improvisation）。建议 1：E2E-10 腿补正控成双侧（在场∧缺席）。建议 2：§1-2 VM.text 映射精化（VM.text←wire `block.text`←engine `block.thinking`；wire 无 thinking 字段，按 v1 字面落码恒 undefined→面板空转）。审计注记 1/2（发布前提独立证实 + 授权面/gate 形对齐）在案不折正文。
