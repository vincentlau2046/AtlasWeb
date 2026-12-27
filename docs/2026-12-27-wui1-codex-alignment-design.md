# W-UI1 AtlasWeb 工作台 Codex 风格对齐设计规范 v1.0（双签定稿）

- 沿革：v0.9 → Atlasweb-review 三核放行（技能出处 ✓/红线 ✓/契约锚必改一件+待证一件）→ 行 7 订正折入 + 行 8 待证树证伪（roles.ts:52 锚）→ **v1.0 双签**（2026-12-27）

- 日期：2026-12-27；起草：F4（设计/规划轴，**全程 UX/UI PRO MAX 技能驱动**——用户指令守住要求）
- 参考物：Codex 桌面端界面截图（用户提供，2026-12-27）
- 实施腿：atlasweb-main（起草实施工单后按流）；review：Atlasweb-review

## §0 需求定界

1. **UI↔功能对应关系优化**：每个 UI 区域必须可追溯到其背后功能/契约（禁装饰性无功能区域、禁功能无 UI 入口）。
2. **对齐 Codex 界面风格**：参考图提取的形制语言（见 §2），非逐像素复刻。
3. **体验保证**：§4 UX 规则清单为验收底线（技能 Quick Reference §1–§3 CRITICAL/HIGH 全采纳）。

## §1 设计令牌（技能出处钉定）

- **出处**：`ui-ux-pro-max --design-system`（style=**AI-Native UI**：minimal chrome/streaming text/agentic——与产品形完全匹配；typography=**Inter** 300–700）+ `--domain color` 检索 **Result 1 "Monochrome + blue accent"**（与参考图同族，技能出处即调色板权威）。
- **语义色板（light 为主，dark 成对设计——dark-mode-pairing 规则；成对值由实施 lane 按 desaturated 原则派生并过 4.5:1 对比验证）**：

| Token | 值 | 语义 |
|---|---|---|
| --color-primary / interactive | #2563EB | 交互蓝（链接/激活/主 CTA） |
| --color-fg | #09090B | 主文本 |
| --color-fg-muted | #475569 | 次文本 |
| --color-bg | #FAFAFA | 应用底 |
| --color-surface | #FFFFFF | 卡/面板/侧栏面 |
| --color-muted | #E8ECF0 | 激活 pill/悬停底 |
| --color-border | #E4E4E7 | hairline 边框 |
| --color-destructive | #DC2626 | 危险/拒绝 |
| --color-success | #16A34A | 完成/通过 |
| --color-ring | #2563EB | 焦点环（2px，focus-visible） |

- **反模式（技能 Anti-patterns + 参考图一致性）**：禁 emoji 图标（统一线性图标库 Lucide 或 Phosphor，笔画 1.5px 一致）；禁组件内 raw hex（全走 token）；禁混用填充/线性图标于同层级；阴影极轻（elevation 两级：0=平面 hairline、1=浮层轻影）。
- **字阶**：12（辅助/meta）/ 14（侧栏项/正文次）/ 16（正文基准）/ 18（会话标题）；行高 1.5–1.6 正文；tabular-nums 用于计数器/revision/时长。

## §2 版式几何（Codex 参考图提取）

| 区域 | 几何 | 说明 |
|---|---|---|
| 侧栏 | 宽 ~300px，surface 白底，右边 hairline | 顶部=产品名+工作区切换 chevron+过滤/搜索图标；导航项=图标 20px+label 14px，高 36px，激活态=muted pill 底；分区头（「项目」）=12px muted 大写或常规；项目=可折叠分组，会话项=截断单行 14px+外链图标，hover 显完整名 tooltip |
| 主 pane | bg #FAFAFA，会话列 max-width ~760px 居中 | 会话头=标题 18px+chevron；消息流：用户消息=浅色圆角气泡（蓝系淡底或 muted 底），助手内容=无框平铺；meta 行（用时/披露）=12px muted 可展开 |
| Composer | 底部停靠，大圆角（~16px）surface 卡 + hairline | 占位文=「与 Atlas 协作」形；左下=「+」附件 + **访问模式 chip**（文字按钮形，interactive 蓝）；右下=**模型选择器**（模型名+effort 级）+ 圆形发送钮（primary 蓝底白图标，禁用态灰） |
| 消息操作行 | 图标行 16px muted，hover 显色 | copy/反馈/朗读/more；按 overflow-menu 规则 >4 收拢 |

## §3 UI↔功能对应关系表（核心交付——每区域必答三问：呈现什么功能/背后什么契约/改造方向）

| # | UI 区域（Codex 参考位） | AtlasWeb 对应面 | 背后功能契约（锚） | 改造方向 |
|---|---|---|---|---|
| 1 | 侧栏导航（新聊天/审查/插件…） | 现有导航壳（web-shell） | 产品面注册表（slots/modules） | 项语义重排：新对话/任务/审批/设置分类对齐功能注册面；nav-state-active 强制；nav-label-icon 规则（图标+文本并存） |
| 2 | 项目-会话分组列表 | 会话列表（sessionList 消费面） | sessions 契约 | 分组=按项目/workspace 键；深度链接（deep-linking 规则——每会话 URL 可达）；state-preservation（回退恢复滚动/过滤） |
| 3 | 会话头 | ConversationView 头 | session 元数据 | 标题+chevron（转开会话操作）；内联重挂 polish 项并入本卡 |
| 4 | 消息流 | 对话渲染（web-renderer） | 回合/流式事件 | 助手平铺/用户气泡二分；流式文本按 AI-Native 形（streaming 语义已在你 lane）；用时/步骤=可披露 meta 行 |
| 5 | **审批卡（plan/工具审批）** | approvals 呈现 | **W43 三模式计划审批 + approval_request 契约（红线域）** | 样式重绘**零契约语义变更**：deny-receipt 驱动显文、拒绝≠已退回、计划全文呈现红线、bypass/通道形——全部既有判定单语义保真；视觉=卡+主次按钮层级（primary=批准次级=拒绝形按现语义） |
| 6 | **任务卡+关联区（执行历史）** | task list+执行记录区 | **CE2 契约（task_execution/owner≡execution_id/revision）** | 状态行 tabular-nums（revision 计数器）；执行历史行=执行 id 短显+终态+时间；terminal state≠task status 观测投影语义显文保真 |
| 7 | **Composer 访问模式 chip** | 权限模式入口 | **权限模式契约（default/auto/bypass——capabilities modes 面，AtlasCode print.ts:1911-1922 effectiveMode 形；acceptEdits=TUI 局部名非契约面、plan=计划审批流非权限模式——review 必改订正）** | chip 文字=当前模式名（点击切换=现功能重排为 Codex 位形）；bypass 等高危模式显文红线保真 |
| 8 | **Composer 模型选择器** | 模型/角色选择 | **三角色模型池（premium/fast/small——AtlasCode src/modelprovider/roles.ts:52 `ModelRole` 硬锚，review 待证项树证伪收档）+ settings schema** | 选择器=模型名+effort 级（对齐 settings schema 消费形；W45 卡 1 settings view 对表同源） |
| 9 | 设置面（provider/permissions） | settings 域 | **W44 settings view schema + W-PSREAD-1 后形** | 表单重绘按 §1 令牌；error-clarity（错误信息=原因+修复路径）；read-only 与 disabled 视觉语义分立 |
| 10 | MCP/插件面 | MCP 面板 | **MCP inventory/probe 契约** | 服务器卡列表形；状态=图标+文本双通道（color-not-only） |

**对应关系纪律**：表中任一行实施时若发现「UI 区域无契约背书」或「契约无 UI 入口」，**即报 F4 裁定**（禁私加区域/禁私删功能）——此为「UI↔功能对应关系优化」的执行语义。

## §4 UX 规则采纳清单（验收底线——技能 Quick Reference）

- **CRITICAL**：对比 4.5:1（次文本 #475569 on #FAFAFA/#FFFFFF 过验）；焦点环可见（focus-visible 2px ring）；键盘全导航（侧栏/消息操作/composer Tab 序=视觉序）；图标语义 aria（装饰 aria-hidden、图标钮 accessible name、激活/展开态可宣告）。
- **HIGH**：触达 ≥24×24 CSS px（web-target-size）；加载反馈（>1s 用 skeleton，禁长挡 spinner）；空态=说明+行动（empty-states）；深链接全覆盖；导航层级分离（主导航 vs 设置）；consistent-help 顺序恒定。
- **MEDIUM**：动画=transform/opacity only + reduced-motion 全遵守 + motion tokens 统一（150–250ms 一族）；inline-validation on blur；确认对话框=破坏性动作前置；toast aria-live polite。
- **双主题**：light/dark 成对交付，双主题分别过对比与状态区分验证（禁单主题推断）。

## §5 实施红线（与既有判定单链的相容性）

1. **零 wire 契约变更**——本卡纯呈现层；W43/W44/CE2/MCP 各契约消费语义逐字保真（fail-visible、deny-receipt、禁伪空表、观测投影语义等红线全部延续）。
2. 三模式计划审批、bypass 显文、settings view schema 对表——样式自由度仅限视觉层。
3. a11y 底线=§4 CRITICAL 全过（pw 判据纳入）；canon 全绿维持。
4. 段 L 形：纯前端 UI 卡——随下自然版（0.1.48 双卡形已裁，本卡并入与否候 atlasweb-main 排程裁量；若并入则与卡 1/W47 首卡同 gate）。

## §6 流序

实施工单由 atlasweb-main 起草（含逐面现状盘点列——apps/atlasweb+packages/web-* 组件树对照 §3 表填「现状」列）→ Atlasweb-review 审 → F4 双签 → 实施（TDD+pw canon+§4 验收）→ gate。设计令牌落地位置=packages/web-theme（token 单源，禁组件散写）。
