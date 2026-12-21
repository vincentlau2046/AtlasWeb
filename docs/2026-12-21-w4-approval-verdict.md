# W4 审批详情与 Always 判定单（S1 触发原因/硬拒绝分列 + S2 Always 收尾 @0.1.38 波内）

- 成文：2026-12-21（S2 收口）；回票对象：Atlasweb-F4（复核 + 词表 §3 呈请会签）+ Atlasweb-review（复验）
- 工单：docs/2026-12-20-w0138-web-w1-w5-ticket.md §W4；wire 实锚 = 0.1.157 发布件直取样（F4 勘正令兑现——A+B 合并发布件 reason/approval_denied 在役）
- 波链（本卡）：ad7e2f3（S1 host 面）→ e493b2d（S1 客户端面）→ f96721d + 1530404（d1-fix 修形 A——插卡裁定执行）→ 21b883b（S2 Always 收尾）
- 候选件：`@atlaswork/atlasweb` 0.1.37 树构建（/tmp/w2-t7/cand，d1-fix 后 sha 1617979a…；W4 终账候选随 S2 重建另记）

## 1. S1 审批详情 B 卡面（reason 四值 + 硬拒绝独立分列）

- **wire 实锚（0.1.157 发布件）**：① approval_request 携 `"reason"` 四值（直取样 Bash ask 形 = `"unknown"`）；② approval_denied = `system/subtype` 形 `{v:1, workspace_id, session_id, tool_name, reason, source}`（dist 取证 mapDenyEvent 发射面）。
- **reason 通道（kernel 事件 schema 严封零触）**：streamJsonApprovalRequest += reason（enum-gated：enum 外/缺席 → undefined = **0.1.156 降级未报告面**，禁杜撰）→ runTurn handleApprovalRequest → readApprovalPreview(reason) → livePreviews → GET /execution/approval-preview 回执 → 卡面渲染。条目生命周期 = 待批窗（决策即 clear——生产语义不动）。
- **approval_denied 分列**：runner 解析（runTurn + fork 同源旁记）→ 组合根注册表（per [ws,session] 帽 64——**展示面非证据面**，§5 证据七字段零涉）→ upstream.approvalDenials 读 + routes 授权对表 + GET /execution/approval-denials → Composer ApprovalDenials 块（ApprovalDenialEntries：工具 + 原因类 + 来源 + 时间；**零批准/拒绝钮 = 不可批准面**；与执行结果分列）。
- **卡面**：ApprovalReasonLine 恒在行（SSR 缺省 = 「触发原因：未报告」——preview 到达前零杜撰高权限语义）+ approvalReasonFace 四值文案（ordinary_ask=普通审批 / explicit_ask=规则要求确认 / safety_check=安全检查拦截 / 其余=未报告）+ explicit/safety「即使 Bypass 也需确认」强制徽标（data-exec-approval-forced）。
- 判据：host 四腿 + client 五腿 RED→GREEN（四值解析/防御解析/preview 随行 pending 窗取样/注册面载荷/缺省行+四值文案+徽标+分列条目+零钮面）。

## 2. S2 Always 三选收尾（工单 §W4-4/§W4-5 余项）

- **revoke 四态分列**：revokeResultMessage（revoked=已撤销 / not_found=规则不存在或已被撤销 / stale=列表已变化撤销未执行 / unavailable+缺席=撤销未完成明示——禁静默假阳）。**撤销前重核** = 服务端 not_found/stale 新鲜对表既有执法面；**撤销后回读** = reload 既有面（判定单记档，零新码）。
- **保存失败与执行状态分列**（§W4-4）：saveRuleFailureMessage = 失败前因文案 + 「本次执行状态：X」恒随行（approved/denied/expired/voidedByCancel → 人读；**未知 = 明示未知**，禁推断模式失效）；Composer saveRule 失败/catch 双路接线（settledApprovals 结算态随行）。
- **Always 三选既有面复认**（零新码记档）：仅本次/本会话始终允许/此工作区始终允许仅在可验证 offer（readRuleOffer v1 形校验）时展示；工作区规则二次确认（匹配内容与撤销位置显文）；scopes 只取引擎给的范围。
- **0.1.156 陷阱守**：default 模式 spawn 零 `--permission-mode`（普通审批匹配已存规则依赖 CLI 不显式传——勿擅改钉，runner 负控腿）。
- **敏感内容负控记档**（§W4-5）：分享/导出 = 客户端会话模型（conversationToMarkdown/sessionSnapshot）——审批预览命令内容宿主侧 livePreviews 零涉导出面。

## 3. d1-fix 插卡（修形 A → 实证纠正 → 复归，Shape 11 候裁）

- **修形 A 落地→复归全记**：fork 首轮审批卡缺失 = 宿主接收面（tee shim 实证引擎已发 approval_request；upstream.ts:575 auto-deny 占位）。修形 A（kernel turn + `--session-id <预派>` ∧ `--resume --fork-session`）落地后 d1 腿 RED→GREEN，**但全量 pw wdlv1 L1 新红复盘 + engine dist 取证：0.1.157 该组合 honors 强制 id 却弃父转录继承**（restore.ts sessionIdOverride 仅 !forkSession 分支生效）——派生丢上下文重于审批卡缺失 → **复归** @499ec94（routes fork 分支回专用 runner；L1/creator 契约三腿复归绿；d1 腿回 RED 披露面恢复；startSession forkFrom 形参 + forkTurns 机制保留为桥接案载体）。
- **证据课**：旗标实证须双向（honoring ∧ 副作用）——单侧实证不完整即落码 = L1 gate 兜住。
- **Shape 11 桥接案候 F4 裁**（kernel turn 绑 engine 派 id + live-fork 桥 waiter——requestApproval 全链 kernel 权威；引擎原生 fork 语义不动）：①全做（d1 判据保绿，upstream.ts 流循环抽出共用 ~150-200 行）/ ②复归现状 + d1 披露（gate 判据重裁，候引擎 0.1.158）/ ③桥接只接 approval 通道。
- wperm2 S3 升级满 R7 断言形保留（d1 修复落地即满断言；现状 = S3 于派生卡缺席形下以 store 断言 + hydrate 回真承载——S4 非派生形承载行为本体）。bun 全仓 1077 = 1072/4/1（恒红集）。

## 4. 门面账（W4 收口账终版，候选 sha256 326f4390…）

- bun 全仓：1077 = 1074/3/1（**恒红 = 格J×3**——forkFrom L5 bun 腿自 T5 清账恒绿；W4 净增 8 腿全绿。review 亲验口径归正）。
- 词表 §3 程序：dist-exemptions += `/execution/approval-denials`——**review 已批准**（双实体核过：ApprovalCard.tsx 展示面 + httpHost.ts 路由面；W-WEB-1 先例同程序）。
- **pw 全量（三 env）收口账：`--list` = 128@19（d1 腿已于 W2 终账计入——初版 §4 重复计数，review 实测 --list + 净跑双证归正）；实跑 = 125 pass / 3 fail（10.6m）——三红全归属**：
  1. d1-derive-approval = **裁定 ④ 预期红**（修形 A 复归后披露面恢复；0.1.158 引擎 rider + 宿主 A 形复用后转绿——gate 判据钉不变）；
  2. wdlv1 L5 = 冻结既知红（reap rider rig 账）；**wdlv1 L1 复绿 ✓**（继承完整恢复——修形 A 复归验证面）；
  3. wperm2 S3 = **腿先行于产品**（卡断言按 ④ 时序——0.1.158 在役 + A 形复用后满断言成立；现状以 store 断言形披露）。
  **零未归属红**；wperm1 8/8 + wperm2 S1/S2/S4 + 全部 W4 无关族绿。
- **W4 卡判定：GO（review 全项复验通过，账面更正后）**——工单 §W4 五项兑现（四复验面全过：offer 门既有面复认 / 撤销四态实体核 / 陷阱守负控腿 / S1 三件产品实体）；0.1.156 降级形（未报告）与 0.1.157 真形（四值）双层判据在案。
- **gate 张力（review 提级 F4）**：review 钉判据 = d1 预期红 gate 前转绿；裁定 ④ 路径 = d1 红至 0.1.158 在役 + A 形复用——两案须 F4 二选一收束：桥接案 gate 前落地（判据保绿），或判据改裁「0.1.158 配对内转绿」（0.1.158 入配对波则等价）。已转 F4。

## 5. 实施偏差

1. **reason 走 preview 通道而非 kernel 事件**：kernel WebExecutionEvent schema 严封（payload 仅 approvalId——engine 包所有）→ reason 经宿主自有 livePreviews→GET approval-preview 通道（语义同位：卡详情面）。零 kernel 契约触。
2. **approval_denied = 展示面注册表而非证据面**：§5 证据七字段合同零扩（denial 非用户决策）；帽 64 展示窗 + 独立 GET 读面。
3. **d1-fix 插卡**：F4 裁定插入（W4-S1 后、余段前）——修形 A 详见 §3。
