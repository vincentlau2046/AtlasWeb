# W-USE-2 工单：0.1.7「能用」基线波（对标 DeepSeek Web P0）

出稿 = Atlasweb-F4（2026-12-03）。轻量车道（产品规划 v1 §5）：单文档工单、gate 照跑、Atlas-reveiw 一次并行审计（Critical 折入 gate 前）。
授权面：规划带全版授权（用户 2026-12-03 亲键「你规划的版本发布，我现在就全部授权，请尽快实施」）；**授权非跳门维持**。

## §0 活码重核 @27cee5e（事实面，file:line 实证）

1. **流式渲染 = 真缺（本波大头）**：host 侧 `upstream.ts:185` `deps.emitDelta(text)` 已把 stream-json assistant 文本增量发出；client 侧 `executionController.ts:392-410` `case 'turn.delta'` **显式零消费**（注记「文本流归会话视图（本切片零消费）」）。SSE 事件流（`httpHost.ts:567` follow）与帧协议（baseline/delta/expired，`executionController.ts:324`）均已通。消息面 = replay/follow 投影（projection.ts），ConversationView 虚拟化 + tail-pin 已有（`ConversationView.tsx:132-150`）。
2. **Markdown/代码高亮/块复制 = 已存在（修正我此前误判）**：`ConversationView.tsx:10,71` 已消费 `@atlasweb/web-primitives` 的 `MarkdownText`（labels 含 code Copy/Copied）；primitives 有 `markdown/MarkdownText.tsx`（不可信链接 allowlist 消毒）+ `code-highlighting.ts`（CODE_HIGHLIGHT_EXTENSIONS + useCodeHighlighter）。此前 grep 只扫 web-code/package.json 系仪器盲区（跨包模块名未扫）。→ **本波=质检项**（会话流内高亮是否生效、长文性能），非新建。
3. **停止生成 = 链路已通（修正）**：`index.tsx:373` `onCancel={turnId => execution.cancel(turnId)}` → POST 命令 → `turn.cancelled` 事件（controller:362 消费）→ QueueList onCancel（Composer.tsx:18,28）。→ **本波=live 复核项**（running turn 时取消钮可见可用；UX 不显则补显性停止钮）。
4. **会话删除/重命名 = 真缺**：路由面仅 GET /sessions、/sessions/search、/sessions/:id/replay、/sessions/:id/follow（httpHost.ts:495-567）；零 DELETE/PATCH。
5. **消息复制 = wire-up 缺**：MessageBody（ConversationView.tsx:42-67）无复制面；primitives `clipboard.ts`/`use-clipboard-copy.ts` 现成。
6. **三修形 + NewSessionPanel Enter**：F4 live 演示实测（2026-12-02，box 坐标证据）：①新建会话输入区 y=877-926 视口折下且被 status strip 压线（侧栏列表满高后置）②设置按钮悬浮遮侧栏内容 ③NewSessionPanel 首条消息 Enter 不提交（Composer 的 form submit 已通，仅此面板缺）。

## §1 规格设计（用户故事级验收）

| # | 能力 | 规格 | 验收判据 |
|---|---|---|---|
| S1 | 流式上屏 | 回合运行中，assistant 文本随 turn.delta 逐段上屏 + 流式光标；completed 后以权威消息面替换 | pw：发回合后 ≤500ms 内首段文本可见（非整段等待）；完成后文本恰一次、无重复无丢段 |
| S2 | 会话删除 | 列表行 hover 菜单「删除」→ 确认框 → 列表/搜索即时消失 | pw：删除后 /sessions 与 /sessions/search 均不含；直接 replay 该 id 仍可达（数据未毁） |
| S3 | 会话重命名 | 列表行 hover 菜单「重命名」→ 行内编辑 → 列表即时更新（titles override sidecar） | pw：重命名后 /sessions 返回新标题；重启 host 后仍在；**transcript JSONL 字节零变断言** |
| S4 | 消息复制 | 每条消息 hover/focus 显复制钮（含 aria-label）→ 点按复制原文 → Copied 反馈 2s | pw：clipboard 内容 ≡ 消息原文 |
| S5 | 新建会话 Enter 提交 | 首条消息框 Enter 提交；IME composition 期间不误发 | pw：Enter 建会话；composition 事件模拟不触发 |
| S6 | 三修形 | ①侧栏 flex 钉底（列表滚动、输入区常驻 status strip 之上）②设置钮入侧栏 header 行不遮内容 ③status strip 独立全宽行 | pw 视觉断言：输入区 boundingBox 全程在视口内且不与 strip 相交 |
| S7 | Markdown 质检 | 会话流内代码块语法高亮生效；Copy 钮可用 | pw：含 ``` 围栏回复渲染高亮 span > 0 |
| S8 | 停止生成复核 | running turn 时取消入口可见可用 | pw：长回合中途点取消 → turn.cancelled 事件 → 队列清空 |

## §2 UI 设计规格（专业技能产出；实施按此落码，偏差须工单回票）

**设计令牌**（CSS custom properties，web-code 侧集中定义；0.1.9 深色模式只换值不加名）：
- 间距：4px 网格——`--space-1..6` = 4/8/12/16/24/32
- 字阶：`--text-meta 13px` / `--text-body 15px`（正文）/ `--text-base 16px` / `--text-subhead 18px` / `--text-title 20px`；正文 line-height 1.6；代码 `13px mono`
- 阅读列：会话主列 `max-width 760px` 居中（长文可读性，DeepSeek 同形）
- 语义色：`--surface / --surface-raised / --text-primary / --text-secondary / --accent / --danger / --border / --code-bg`；正文对比 ≥4.5:1（WCAG AA），secondary 文本不得低于 4.5:1 于其底色
- 圆角：卡片/代码块 8px、气泡 10px、Pill 999px
- 焦点：2px accent ring + 2px offset，**永不移除**（focus-visible 全 interactive 面）
- 动效：micro 150ms / surface 250ms ease-out；`prefers-reduced-motion` 下关 transform 动画与光标闪烁
- 代码块：header 行（语言标签 + Copy 钮）+ `--code-bg` 底 + 13px mono + overflow-x auto；Copy 钮 pointer target ≥24×24px
- 消息复制钮：hover/focus-visible 显现（纯键盘 focus-visible 也必须显现），28×28 图标钮 + aria-label + Tooltip

**布局钉**：侧栏 = flex column——header 行（设置钮内联）/ 搜索框 / 会话列表 `flex-1 overflow-y auto` / NewSessionPanel 常驻底 / status strip 为 app 级独立 grid 行全宽，**与侧栏零重叠**。

**a11y 清单**：icon-only 钮全带 aria-label；错误就近呈现 + role=alert；删除为破坏性动作 = 确认框（role=dialog + aria-modal + Esc 关闭 + 焦点入框）；流式追加**不**逐字进 aria-live（防读屏噪音），turn.completed 经 status 区一次性播报。

## §3 方案（自决，理由在 §5）

1. **流式 = 消费既有 turn.delta，零新协议**：controller 增 `streamText` 快照域（按 turnId 键）；ConversationView 渲染 in-flight assistant 行（缓冲 + 光标）。**关键策略：delta 是展示加速，权威面仍是 follow/replay 消息流**——turn.completed 后弃缓冲、以投影权威行替换，防双写/乱序/重放撕裂。
2. **删除 = tombstone 非真删**：scope 目录 `.atlasweb/deleted.json`（host 写），列表+搜索过滤；**引擎转录零触碰**（引擎数据主权 + `--resume` 兼容；只读红线延伸到「不毁」）。直接 replay 已删 id 仍可达（数据在，仅列表隐）。产品文案如实：「从列表移除」。
3. **重命名 = host 自有 override sidecar `.atlasweb/titles.json`**（审计必改 1 折入，v1.1）：list/search 投影时覆盖显示标题；**转录 JSONL 零触碰**——custom-title 系引擎 transcript 元数据行（replayScan.ts:195 不入链 + loop.ts 元数据重钉自证），host 直写违 W-USE-1 红线，且并发 append 丢行 / 64KB 尾窗出窗静默回退 / 引擎无 rename CLI 入口三重脆弱，sidecar 形全消融。
4. **消息复制 = primitives clipboard hook 挂 MessageBody**，纯 UI wire-up。
5. **NewSessionPanel = form submit 形**（对齐 Composer 既有形）+ `keyboard-composition` IME 防误发（primitives 现成）。
6. **三修形 = 布局结构改**（§2 布局钉），非像素补丁。
7. **Markdown/cancel = 质检腿**（S7/S8），缺则最小补。

## §4 实施计划（TDD，atlasweb-main 落码）

- **T1 流式（S1）**：先红——controller 测：delta 事件→streamText 增量、completed→清缓冲；**撕裂三腿（审计必改 2）**：①新回合（turn.started/首 delta）缓冲重置 ②follow 重连 baseline/expired 帧缓冲重置（SSE 断线重连真实路径）③completed 后迟到 delta turnId 不匹配丢弃守卫；ConversationView 测：in-flight 行渲染+光标、completed 后权威替换恰一次。文件：`executionController.ts`（:392 case 展开）、`ConversationView.tsx`（in-flight 行）、`views.css`（光标）、`projection.ts`（如需桥接）。接口：`ExecutionStatusModel` 增 `stream: { turnId: string | null; text: string }`。
- **T2 删除/重命名（S2/S3）**：先红——host 测：DELETE/PATCH 路由 + tombstone 过滤（list/search）+ **titles override sidecar 覆盖显示**；**sidecar 工程钉（审计建议 1）**：同目录 tmp+rename 原子写、半写/损坏 fail-open（视为空 + stderr 显文，不崩 list/search）、**引擎转录文件集合字节零变 hash 腿**；pw 测：列表菜单全链。文件：`httpHost.ts`（路由 if 链增两支）、`sessionHost.ts`（tombstone/titles 读写+过滤包裹层，readonly 适配器零触）、`NavigationColumnView.tsx`（hover 菜单+行内编辑+确认框：role=dialog + aria-modal + Esc 关闭 + 焦点入框）。
- **T3 消息复制（S4）**：pw 红腿先行；`MessageBody` + clipboard hook + Tooltip。
- **T4 三修形 + Enter（S5/S6）**：pw 视觉断言红先行（boundingBox 断言）；`index.tsx`/`views.css` 布局重构 + `NewSessionPanel.tsx` form submit + composition 守卫。
- **T5 质检腿（S7/S8）**：pw 高亮断言 + 长回合取消链路腿；缺则最小补（高亮接线/显性停止钮）。
- **T6 收口**：全套件 + tsc + pw 全量（最小剖面）+ installed runner + bump 0.1.7 → 候选件 → gate 判定单（回票 F4 复核）→ anchor 固化 → 发布双 org → live :8940 升级 → F4 七面验证。

## §5 审视记录（逐点自决）

| 点 | 自决 | 理由 |
|---|---|---|
| 1 | delta 权威面策略 = 缓冲加速 + 权威替换 | 防双写/乱序/重放撕裂；follow 投影零改动 |
| 2 | 删除 = tombstone | 引擎数据主权 + --resume 兼容；真删作 P2 呈报项 |
| 3 | 重命名 = titles override sidecar（v1.1 审计勘正，原 custom-title 直写案否决） | custom-title 系 transcript 元数据行，host 直写违 W-USE-1 红线（并发丢行/64KB 尾窗/无 CLI 入口三重脆弱）；sidecar 系 host 命名空间新格式——诚实显文非引擎契约 |
| 4 | Markdown/cancel 两格由「缺」改「质检/复核」 | §0 活码重核实证；我此前单包 grep 系仪器盲区，如实入账 |
| 5 | NewSessionPanel Enter 带 IME 守卫 | 中文输入法 compositionend 前不提交（用户群中文为主） |
| 6 | 报裁项 | 无——用户 2026-12-03 授权「中间以你的建议为准」+ 规划带全授权 |
| 7 | 审计折入 v1.1（Atlas-reveiw 总评方向 PASS） | 必改 1 rename 换形 + 必改 2 撕裂三腿 + 建议 1 sidecar 工程钉 + 建议 2 a11y 确认框形，全收 |

## §6 变更记录

- 2026-12-03 v1 出稿（F4）→ 双信号：atlasweb-main 落码开工 + Atlas-reveiw 并行审计（Critical 折入 gate 前）。
- 2026-12-03 v1.1：Atlas-reveiw 审计折入——必改 1（rename 机制换形 titles sidecar，红线性）+ 必改 2（流式撕裂三腿）+ 建议 1（sidecar 工程钉）+ 建议 2（确认框 dialog 形）。
