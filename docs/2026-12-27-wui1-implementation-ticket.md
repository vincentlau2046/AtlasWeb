# W-UI1 实施工单 v1.0——工作台 Codex 风格对齐（设计规范 v1.0 基准）

- 成文：2026-12-27；起草：atlasweb-main；流序：本件起草（自审节并行）→ Atlasweb-review 独立审计（并行）→ F4 双签 → 实施（TDD + pw + §4 验收）→ gate
- **v1.0 双签（2026-12-27）**：双报告对照零分歧（自审 PASS × 独立审计放行——新查询锚独立复现逐字恒等=红线①可复现性实战验证）；登记微注两件已折（波号 0.1.48 统一/PermissionRules 实位 views/ 勘正 @070f5d3）+ 轨迹真数三次三阶段折入 @607220e；裁定项 A~D 合并终裁=全采认（A 独立自然版 0.1.49 槽/B views.css 按 face 逐面退役禁 big-bang/C Phosphor 逐图标 import 禁整库入 gate 账/D polish 池折 T3-T5 随 gate 收口）——**T1-T5 开工**。
- 基准：**设计规范 v1.0 @ddc2ca1**（docs/2026-12-27-wui1-codex-alignment-design.md——冻结面唯一事实源）。本工单**零设计决策偏离**：实施中欲偏离 v1.0 任一决策 = 先重查技能（新查询新锚）再折工单修订，**禁 freehand**（用户亲键红线）。
- 纪律常置：§3 对应关系纪律（任一行发现「UI 区域无契约背书」或「契约无 UI 入口」即报 F4 裁定，禁私加区域/禁私删功能）+ §5 零 wire 契约变更 + 失败可见族红线全延续。

## §技能出处（红线①——设计决策逐条引用技能查询锚）

| 决策域 | 技能查询锚 | 采认形 |
|---|---|---|
| 风格/字排基座 | 规范 v1.0 §1（`ui-ux-pro-max --design-system`：style=**AI-Native UI**——minimal chrome/streaming text/agentic + typography=**Inter** 300–700） | 逐字采认（规范即基准件——出处齐备） |
| 语义色板 | 规范 v1.0 §1（`--domain color` **Result 1 "Monochrome + blue accent"**——技能出处即调色板权威；十 token 值表冻结） | 逐字采认；dark 成对值 = 实施 lane 按 desaturated 原则派生 + 4.5:1 双主题分别验证（规范 §1 dark-mode-pairing 规则） |
| 图标库裁决（规范留实施钉项） | **本工单新查询**：`--domain icons`（query "arrow settings gear navigation"）→ **Result 1 gear / Library: Phosphor / `import { Gear } from '@phosphor-icons/react'` / weight regular / size 20**——icons.csv 库源即 Phosphor；技能正文规则「默认图标库使用 Phosphor（@phosphor-icons/react）；无合选时优先 Phosphor 全集，Heroicons 为备选（风格一致前提）」 | **钉 Phosphor**（技能默认 + 库源同族）；备选 Heroicons 须逐例记档 |
| 图标纪律 | 技能正文 Icons & Visual Elements 表（icon-size tokens / stroke 一致 1.5px / filled-outline 同层级禁混 / contextual semantics：decorative aria-hidden、icon 钮 accessible name、3:1 非文本对比） | 全采纳入 T2 验收 |
| 版式几何/UX 底线 | 规范 v1.0 §2（Codex 参考图提取）+ §4（技能 Quick Reference §1–§3 CRITICAL/HIGH 全采纳清单） | 逐字采认 |
| 反模式 | 规范 v1.0 §1（禁 emoji 图标 / 禁组件 raw hex / 禁混填充线性 / 阴影极轻两级）| 全采纳 |

**出处完备性义务**：实施期每张设计决策（含 T1 派生 dark 对值、T3 间距取值）须可回溯本表或规范锚；gate 增**技能出处完备性抽验腿**（抽 N 个决策回查技能数据——红线③）；自审节含出处完备性自查项（红线④）。

## §现状盘点（§3 表十行——组件树对照「现状」列）

| # | 区域 | 现状（组件/文件 + 关键形） | 改造落点 |
|---|---|---|---|
| 1 | 侧栏导航 | `web-code/src/views/NavigationColumnView.tsx` + `SidebarColumnView.tsx`（web-shell slots 挂载）；顶=产品名+Code 模式+设置钮；**字形图标**（★✎✕ 事件钮） | nav 项语义重排对齐功能注册面 + Phosphor 替换 + 36px 项高/muted pill 激活态 |
| 2 | 会话列表 | SidebarColumnView 会话列表（搜索框+分组行+置顶/重命名/移除/移出 glyph 钮） | 300px surface 几何 + 分组折叠 + deep-link 全覆盖 + state-preservation（回退恢复滚动/过滤——§4 HIGH） |
| 3 | 会话头 | `ConversationView.tsx` 头部（标题+分享菜单 ShareMenu） | 标题 18px + chevron 转会话操作 + 内联重挂 polish 并入（W43 卡 3 终裁池项收口） |
| 4 | 消息流 | ConversationView + `PatchView.tsx`/`DeliverablesCard.tsx`（web-renderer 消费） | 用户气泡/助手平铺二分 + meta 行 12px 可展开 + streaming AI-Native 形（流式语义现役零 wire 变） |
| 5 | 审批卡 | `ApprovalCard.tsx`（plan 臂+preview+rule_offer+deny 显文——W43/W-0140 契约域） | **样式重绘零契约语义变更**（红线域：deny-receipt/拒绝≠退回/计划全文/bypass 显文逐字保真）；主次按钮层级 |
| 6 | 任务卡+关联区 | `TaskListPanel.tsx`（CE2 三元组+执行钮+关联区+0.1.48 新增 ProviderViewSection 邻接） | tabular-nums 计数器 + 执行历史行（id 短显+终态+时间）+ 观测投影语义显文保真 |
| 7 | Composer 权限入口 | `Composer.tsx`（会话权限 select：审批/自动/Bypass + bypass 确认对话框 + permissionUnconfirmed 显文） | chip 文字=当前模式名（点击切换现功能重排 Codex 位形）；**bypass 高危显文红线保真**；acceptEdits/plan 非权限模式（review 必改订正在案） |
| 8 | Composer 模型选择器 | 首轮模型 combobox（NewSessionPanel 同族）+ effort 级 | 模型名+effort 选择器形（settings schema 消费对表——W45 卡 1 view 同源） |
| 9 | 设置面 | `settings/settingsPanel.tsx`+`ProviderSettingsPanel.tsx`（0.1.48 新面三块在役）+ `views/PermissionRules.tsx`（审前路径勘正——实位 views/ 域） | 表单重绘 §1 令牌 + error-clarity（原因+修复路径）+ read-only 与 disabled 视觉语义分立 |
| 10 | MCP 面 | `settings/McpPanel.tsx`（inventory/probe 契约消费） | 服务器卡列表形 + 状态=图标+文本双通道（color-not-only） |

## §实施卡序（TDD 三层 + token 单源先行）

- **T1 token 单源**（`packages/web-theme`——design-tokens 模块新增；禁组件散写）：§1 十语义色 **light/dark 成对**（dark 值按 desaturated 派生 + 4.5:1 双主题验证记录）+ 字阶（12/14/16/18 + Inter 栈 + tabular-nums 工具类）+ spacing 4/8 阶 + radius（composer 16px 等）+ elevation 两级（0=hairline/1=轻影）+ motion tokens（150–250ms 一族 + reduced-motion 全遵守）+ icon 尺寸 token（sm/md=20/lg）。消费形 = CSS variables 注入（boot-theme 同族）；web-code views.css 渐进迁移（本卡迁 §3 触达面，存量零触面随后续波——迁移面清单入实施记录）。
- **T2 图标系统**：`@phosphor-icons/react` 依赖（web-code）+ 替换字形图标（★✎✕＋↩⧉⟳ 族——Sidebar/ConversationView/Composer/TaskListPanel 触达面）+ aria 纪律（decorative aria-hidden / icon 钮 accessible name / 激活展开态可宣告）+ 尺寸/weight 规范（regular 1.5px 线性、20px nav/16px 行内）。
- **T3 侧栏+会话列表**（行 1-2）：nav 重排 + 几何（300px/pill 激活/36px）+ 分组折叠 + **deep-link 全覆盖 + state-preservation** + 空态=说明+行动（empty-states）。
- **T4 会话头+消息流+Composer**（行 3-4/7-8）：760px 列 + 气泡二分 + meta 行 + composer 16px 圆角卡（占位文「与 Atlas 协作」形 + 访问模式 chip + 模型选择器 + 圆形发送钮）+ 消息操作行（>4 收拢 overflow）。
- **T5 卡片面**（行 5-6/9-10）：审批卡/任务卡/设置面/MCP 面重绘——**红线域逐字保真**（§5），样式自由度仅限视觉层。
- 每卡完成定义 = §4 对应底线腿 + 现有 canon 回归全绿（wui1SettingsPanel/243/216 既有腿形零红）+ 出处完备性自查记录。

## §验收（pw 判据——§4 底线入腿）

- a11y CRITICAL pw 腿：对比 4.5:1（双主题抽验）/focus-visible 环/键盘 Tab 序=视觉序/图标钮 accessible name（data 锚形）。
- 双主题腿：light/dark 分别断言（禁单主题推断）；reduced-motion 遵守腿。
- 现状回归：canon 全量维持（UI 重排触达面既有腿零红——wui1 族/243/216/w0144/w0146 族）。
- 技能出处完备性抽验腿（红线③）。

## §自审节（并行 review 新规——本工单起草即含）

- **出处完备性自查**：§技能出处表逐行核——风格/色板/几何/UX = 规范 v1.0 基准锚（齐）；图标库 = 本工单新查询锚（gear/Phosphor，CLI **实跑三次**：①语义词「linear stroke navigation settings icons react」零命中 → ②库名词「phosphor lucide icon library」零命中 → ③语义名词「arrow settings gear navigation」命中 Result 1——三阶段查询轨迹如实记档，F4 文案级订正折入统一真数）；T1 dark 派生值 = 实施期产出（候审时未定——派生 + 验证记录随实施折入，出处 = 规范 §1 dark-mode-pairing 规则锚）。
- **契约背书自查**：§3 十行逐行过——行 5/6/7/8/9/10 契约锚均现役判定单在案；行 1 nav 重排「功能注册面」= web-slots/modules 注册表现役形（实施期逐项对照，发现无背书区域即报裁——纪律入实施节）。
- **自审结论**：本工单零设计偏离（全采认规范）+ 零契约变更面 + 两处实施期产出候审（dark 派生值 / nav 重排逐项对照表）——如实标。

## §裁定项（候审/F4）

- **A**：段 L 形——规范 §5-4「随下自然版；并入与否候排程裁量」。倾向：**独立自然版 0.1.49**（纯前端 UI 卡，与 W47 首卡同版 gate 或先后——候 F4 排程裁）。
- **B**：views.css 存量迁移界——本卡迁 §3 触达面（十行域），存量零触面（comic/office 域样式）留后续波——界线候审认。
- **C**：Phosphor 依赖入 web-code（bundle 面 +~树）——零 wire 红线不涉；体积影响候审计入 gate 账。
- **D**：行 3「内联重挂 polish 并入」= W43 卡 3 终裁 polish 池项——本卡收口时点（T4 内）候审认。

## §段 L 形

纯前端 UI 卡（零 wire/零宿主契约面）——随下自然版；gate 形 = 现行 + 技能出处抽验腿；live 验收 = ④活体扩（双主题/键盘序抽验）。
