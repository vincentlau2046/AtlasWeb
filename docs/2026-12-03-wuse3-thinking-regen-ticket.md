# W-USE-3 工单：0.1.8「对标体验 I」波（思考面板 / 重新生成·编辑 / 空态加载态）

出稿 = Atlasweb-F4（2026-12-03）。轻量车道同 W-USE-2（单文档、gate 照跑、Atlas-reveiw 并行审计 Critical 折 gate 前）。
授权面：规划带全量授权（用户 2026-12-03 亲键在案）；**授权非跳门维持**。

## §0 活码重核 @a54b054

1. **thinking 现状（v1.2 勘正——原描述不成立）**：~~thinking 块走 web-code `:87`「skipped unknown block kind」注记回退~~ → **实况更差：thinking 在 carrier 层（AtlasCode `src/atlascode/web/projection.ts` projectBlocks :68）被静默丢弃**——projectBlocks 仅映射 text/activity 两型（:73/:90，全文件零 thinking 处理），且 wire contract `BlockSchema = z.discriminatedUnion('kind',[TextBlockSchema, ActivityBlockSchema])`（AtlasCode `src/kernel/protocol/webSessionV0.ts:129`）零第三型（host 注入路被 zod strict parse 封死）；execution kernel 与 replay 共享同一 projectBlocks 源，replay 与 follow 两条路同点丢弃。**thinking 根本到不了 AtlasWeb web-code**。upstream 只提 text delta（`upstream.ts:185`）维持；web-code BlockVM 三型 + `:87` 回退维持（对 thinking 永不触发）。
2. **引擎能力未探（两针，T0 实施侧定）**：① stream-json 是否发射 thinking delta（live 直播面前提）；② 引擎 CLI 有无 fork/截断入口（真编辑重发前提）。AtlasCode 引擎 transcript 确存 thinking 块（content type 'thinking'），**网关 reasoning_content 有发射方差（W-PRT-1 定谳）——判据禁 assert thinking 在场/缺席**。
3. **既有面**：DisclosureRow/FoldToggle/TextShimmer primitives 在；ConversationView EmptyState 在（**实址 :154，v1.1 勘正——:88-94 系 W-USE-2 落码前基线，实施以 grep 实址为准**）；turn 重发命令面 = 既有 POST turn 通道（Composer onSubmit 同路）；W-USE-2 的 pw 七腿与 installed runner 全在（回归底座）。
4. **引擎 thinking 块实形（v1.1 直证钉）**：`ThinkingBlock = { type: 'thinking'; thinking: string; signature: string }`（AtlasCode `src/kernel/types/message.ts:31` 逐字）——**源字段名 `thinking` 非 `text`，且带验签 `signature`**；单型无 redacted_thinking 子型（未来引擎加子型时 unknown-kind 回退自然兜底）。

## §1 规格设计（验收判据）

| # | 能力 | 规格 | 验收判据 |
|---|---|---|---|
| S1 | 思考过程面板（replay 权威面，**必达**） | transcript `thinking` 块 → 折叠面板（DisclosureRow 形，默认收起，标签「思考过程」），内容逐字保真 | pw：含 thinking 块的会话渲染 panel 且默认收起、展开后文本 ≡ 转录原文；**无 thinking 会话零 panel**（方差容判据：禁 assert 在场）。**判据种子钉（v1.1）**：正负腿种子均 = **合成 fixture 直写转录**（b12/installedApp fixture 先例形，custom-title+parentUuid 链同机制），**禁网关实跑产出做种子**——reasoning_content 发射方差（W-PRT-1）禁经种子渗入 replay 判据 |
| S2 | 思考直播（live 面，**能力门控**） | T0 探针有 thinking delta → live 面板随流追加（同 S1 组件）；无 → 回合完成后随 follow 投影出现 | pw：T0 有则直播腿（追加单调），T0 无则记 N/A 并以 S1 完成后出现腿代 |
| S3 | 重新生成 | 最后一条 user 消息 hover 动作「重新生成」→ 同文新回合提交（不截断历史）；回合运行中禁用；**tooltip/footnote 显文「历史保留，将追加新回合」（v1.1，防「替换上次回答」误导）** | pw：点按 → 队列 running 新 turnId；在途时按钮 disabled |
| S4 | 编辑重发（近似形） | 最后一条 user 消息 hover 动作「编辑」→ 预填 Composer（≡ 原文可改）→ 提交为新回合；**真截断语义挂 T0-② 结论**（有 fork 入口 → 同波补真形；无 → 登记候选不阻塞）；**预填源钉（v1.1）= 最后一条 user 消息 text 块串联**（非 thinking/activity/annotation 块）+ 同 S3 显文「历史保留，将追加新回合」 | pw：预填文本 ≡ 原消息 text 块串联原文；修改后提交内容 = 修改稿 |
| S5 | 空态/加载态 | 切会话加载中 shimmer（TextShimmer）；EmptyState 保持 | pw：切会话过渡期 data-loading 在场 |
| S6 | 回归底座 | W-USE-2 七腿 + first-wave 33 腿全绿维持 | pw 全量零回归 |

## §2 UI 设计规格（增量，继承 W-USE-2 令牌）

- 思考面板：DisclosureRow，header 行 = 折叠箭头 + 「思考过程」13px secondary 色 + 消息时间戳对齐；展开区 = 13px/1.6 secondary 色、左 2px accent 竖线缩进、`--surface-raised` 底；**默认收起**；`aria-expanded` + region `aria-label='思考过程'`。
- 消息动作钮（重新生成/编辑）：28×28 图标钮 + aria-label + Tooltip，hover/focus-visible 显现（消息复制钮同形对齐）；运行中 disabled（reduced-opacity 0.38 + cursor 变化 + aria-disabled）。
- 加载态：TextShimmer 占位行 ×3（估高 64px 行高一致，防 CLS）。

## §3 方案（自决）

1. **S1 挂 replay 权威面优先**——转录是权威（任何会话任何时刻可得），live 直播是加速（方差容忍）。projection 增 `ThinkingBlockVM { kind:'thinking', text }`，**映射钉（v1.1）：① `VM.text = block.thinking`（源字段名 `thinking`，message.ts:31）② `signature` 不入任何渲染/复制/预填面**（引擎验签 token 非用户内容——S4 复制/预填等复用面同禁）③ thinking 空串/缺字段 → **fail-closed 走既有 annotation 回退（禁空 panel）**。`:87` unknown-kind 回退保留（覆盖面自然收窄）。
2. **S2 能力门控**：T0-① 有 → `turn.thinking` 事件镜像 turn.delta 形（controller 缓冲按 turnId 键、completed 权威替换——W-USE-2 撕裂三腿同形复制）；无 → N/A 记账。**判据全程方差容**。
3. **S3 = 重发新回合**——引擎无 fork 前唯一诚实语义；复用既有 POST turn 命令面零新协议。
4. **S4 近似形**——prefill 交付即用价值；真截断不假装（T0-② 有入口才补真形，无则登记 0.1.9+ 候选）。
5. 报裁项：无（授权在案，用户 2026-12-03「以你的建议为准」）。

## §4 实施计划（TDD）

- **T0 引擎能力双探针**：seeded 沙箱隔离跑（样本 cwd 无点前缀）——①stream-json thinking delta 有无（含 glm-5 剖面， reasoning_content 方差三跑采样）②引擎 `--help`/parse 面 fork·截断入口有无。**产出书面结论附录，①按两级定性（v1.1）：schema 级**（引擎 stream-json 事件型是否含 thinking delta——upstream parser/引擎 schema 静态可证，稳定）**∧ 剖面级**（本网关是否发射——三跑采样）；S2 门控判据按两级出（如「schema 支持 ∧ 本剖面未发射 → S2 记方差 N/A 而非永久无」）——**防另一网关接入后直播面被错误永久关闭**。S2/S4 真形据此定线。
- **T1 thinking 面板（S1）**：先红——projection 测（thinking 块→ThinkingBlockVM〔VM.text=block.thinking、signature 零外泄断言〕/ 空串·缺字段 fail-closed 回退 / 非法块仍走回退）+ pw（种子=合成 fixture 直写转录：panel 默认收起/展开逐字/无 thinking 零 panel/**展开长 thinking → 行高收敛 + tail-pin 不跳**〔ride W-USE-1 A2 可变高测量链，v1.1 注记 2〕）。文件：`projection.ts`、`ConversationView.tsx`（BlockRow 增 thinking 分支）、`views.css`。
- **T2 思考直播（S2，条件）**：upstream parser 增 thinking delta 型 + controller 缓冲 + 面板直播；撕裂三腿（新回合重置/重连重置/迟到丢弃）随形复制。
- **T3 重新生成（S3）**：hover 动作 + 在途禁用 + pw 腿。
- **T4 编辑预填（S4）**：prefill 逻辑 + pw 腿；T0-② 有入口则真截断形另评。
- **T5 加载/空态（S5）**：shimmer 占位 + pw 腿。
- **T6 收口**：全套件+tsc+pw 全量（含 W-USE-2 七腿回归）+ installed runner → bump 0.1.8 → 候选 → gate 判定单**回票 F4 复核** → 发布（用户授权本 session transcript 在案；分类器若再拦即呈用户亲键）→ anchor → 双 org → live 升级 → F4 七面验证。

## §5 审视记录

| 点 | 自决 | 理由 |
|---|---|---|
| 1 | S1 replay 面必达、S2 能力门控 | 转录权威 + reasoning_content 方差（W-PRT-1）禁 assert |
| 2 | S3 重发不截断 | 无 fork 入口前唯一诚实语义 |
| 3 | S4 prefill 近似形先行 | 即用价值；真形挂能力探针不假装 |
| 4 | unknown-kind 回退保留 | 既有容错面不收窄 |
| 5 | 报裁项 | 无（授权在案） |
| 6（v1.1） | 判据种子 = 合成 fixture 直写转录，禁网关实跑产出 | Atlas-reveiw 建议 1——reasoning_content 方差禁经种子渗入 replay 判据 |
| 7（v1.1） | signature 隔离（渲染/复制/预填全禁）+ 空串 fail-closed 回退 | Atlas-reveiw 建议 2——验签 token 非用户内容（message.ts:31 直证） |
| 8（v1.1） | T0-① 两级定性（schema ∧ 剖面） | Atlas-reveiw 建议 3——防换网关后直播面被错误永久关闭 |
| 9（v1.1） | S3/S4 显文「历史保留，追加新回合」+ 预填源钉 text 块串联 | Atlas-reveiw 建议 4——语义诚实文案 |

## §6 变更记录

- 2026-12-03 v1 出稿（F4）→ atlasweb-main 开工 + Atlas-reveiw 并行审计。
- 2026-12-03 v1.1：Atlas-reveiw 审计折入（**方向 PASS 零必改**）——建议 1 判据种子合成 fixture 钉 + 建议 2 字段映射钉（`thinking` 非 `text` + signature 隔离 + fail-closed 回退）+ 建议 3 T0 两级定性 + 建议 4 语义显文/预填源钉 + 注记 1 EmptyState 实址 :154 勘正 + 注记 2 展开态×虚拟化红腿（行高收敛 + tail-pin 不跳）。
- 2026-12-03 v1.2：**T1 缝位发现裁定（F4，证据链三点独立点核成立）**——§0.1 勘正（thinking 在 carrier 层静默丢弃，非 :87 注记回退）；**S1/S2 移出 0.1.8 判据**，随跨仓 carrier 缝位波点亮（工单 `AtlasCode docs/2026-12-03-carrier-thinking-block-wave.md`）；**0.1.8 交付 = S3/S4/S5 + S6 + web-code thinking-ready 面**（单元级 + renderToString 组件级，零行为变化；pw 验收腿随缝位波补）。裁定 = atlasweb-main 建议 (b)+(a) 双轨。

## §7 T0 探针结论（实施侧附录，atlasweb-main 2026-12-03）

探针环境：seeded 沙箱（mktemp 无点前缀 cwd + cfg 副本 settings/.credentials + 最小剖面
mcpServers={}）；引擎 = 全局 atlas 0.1.140（live 同源）；样本 cwd 无点前缀。

### T0-① stream-json thinking 能力（两级定性）

| 级 | 结论 | 证据 |
|---|---|---|
| schema 级 | **支持** | 完整回合 assistant 消息 content 实测含 `{type:'thinking', thinking:<4897 字>, signature:<11 字>}` 块（2/2 完成跑均含；字段名 `thinking` ≡ message.ts:31 钉） |
| 剖面级（发射形） | **终态整块，非逐 delta** | 72.7s 回合 → assistant + result 两行于回合末 9ms 内齐发（逐行时间戳实测）；引擎无逐字思考增量事件 |
| 发射方差（W-PRT-1 同族） | 4 跑采样 2 完成 / 2 停滞 | 停滞形 = 150s 零输出（网关停滞，环境面非 schema 面；完成跑 thinking 全在场） |

**S2 定线**：引擎无逐字思考事件流 → live 逐字追加无支撑 → 按工单「无 → 回合完成后随
follow 投影出现」；S2 判据 = S1 完成后出现腿（能力门控记账，方差容禁 assert 在场）。
**换网关防误关**：本结论钉的是剖面级发射形；schema 级支持恒在——若后续网关出逐 delta
思考事件，S2 直播面可按 §3.2 形补真（controller 缓冲已按 turnId 键预留）。

**探针工程注记**：`--approval-channel stream-json` × stdin EOF（</dev/null）= 必现零输出
悬挂（host spawn 形 stdin 管常开无恙）；间歇网关停滞同形（零行）——直接 CLI 探针须
timeout 包裹 + 逐跑 stderr 留档。

### T0-② fork/截断入口

- `--fork-session`（配合 --resume/--continue）：resume 时换新 session id——**session 级
  分叉，非历史内截断**。
- 全 help 面：--resume / --continue / --from-pr / --no-session-persistence / -n name；
  **零 truncate/rewind/compact 历史截断入口**。
- **S4 定线**：真截断语义无引擎入口 → 本波落近似形（prefill ≡ 原文 + 同文新回合，
  「历史保留，将追加新回合」显文）；真形登记 0.1.9+ 候选（§3.4 预案一致，不阻塞）。
