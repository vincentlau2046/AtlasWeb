# W-UI-1 工单：0.1.10 视觉系统专项「酷炫 UI」（用户 2026-12-03 直键专项，不计代价）

出稿 = Atlasweb-F4（2026-12-03）。**用户原话**：「一定要从用户视角通过专业技能对 web UI 做一个专业的改造，我需要一个酷炫的 UI 哈。不计代价，可以抓一个专项的优化需求落地。」
**亲键凭据（v1.1 补，Atlas-reveiw 建议 3 采讫闭凭）**：session 889f2409，transcript `~/.claude/projects/-home-vince-projects-AtlasCode/889f2409-….jsonl` **line 32205**（`type=queue-operation/operation=enqueue`，2026-12-03T06:03:49.643Z——用户忙时键入走队列投递路，故 type==user 直查不命中，instrument-traps ⑬ 新面）＋ line 32209 remove 投递；verbatim 与上文引用逐字一致。
排期（F4 裁定）：0.1.9 = 思考面板点亮小快波（缝位后链）→ **0.1.10 = 本专项主波**；原 0.1.9 的置顶/分组/搜索强化挪 0.1.11+。
授权面：规划带全版授权（未来 10 版发布带 2026-12-02T07:43:21.742Z verbatim 在案，0.1.7–0.1.16 发布步带内）+ 本专项用户直键（凭据如上）；**授权非跳门维持**。

## §0 活码重核 @526b7fc（0.1.8 候选树）

1. **设计令牌基建在场（W-USE-2 交付）**：`packages/web-code/src/views/views.css` 语义 token 族（--surface/--text-*/--accent/--space-1..6/--text-* 字阶）+ 760px 阅读列 + focus ring 2px 永不移除 + motion 150/250ms + prefers-reduced-motion 分支——**单主题浅色硬编码值**，无主题切换面。
   **v1.1 勘正（Atlas-reveiw 必改 1，§0-1 事实面）**：「单主题浅色硬编码值，无主题切换面」**仅 views.css 局部为真，平台层不成立**——web-theme 包（dsh@dsh-v0.2.2-rc.2 移植，T6-A Task 4，全链在役）已建：`design-platform.css` 264 枚 `--dsw-alias-*` × 双主题（:root 亮块 + `body[data-ds-dark-theme]` 暗块三段 :90/:328/:483，core palette `--dsw-static-*`→semantic alias 两层已在）；`boot-theme.ts` 零 FOUC 已建（预着色 head CSS 三态 + body 脚本 toggle，`color-scheme` 双态已处理）；`ThemePresenter` 已挂载（web-layout/client/index.ts:225）；`ThemeSettingsStore` 持久层在（web-brand/storage.ts）；shiki = css-variables 主题 + 亮暗双 sheet 已完成（highlight.ts:139/:189/:241）。**真缺口** = views.css 暗臂 0 规则 + 66 处 `var(--dsw-alias-*, #hex)` 直引 fallback 卫生债 + 切换控制 UI 缺（机制全在、控制面缺）。§0-1 漏扫跨包 web-theme 之账如实入账（§0-2 单包 grep 盲区教训重演）。
2. **组件面**：MarkdownText（shiki 4.6.0 双主题 bundle 已在库——`code-highlighting.ts` 主题参数面待核）/ DisclosureRow / FoldToggle / TextShimmer / Tooltip / clipboard；消息行 = 扁平文本列；输入区 = 固定底栏；侧栏 = 会话列表。
3. **视觉缺口（用户视角旅程扫描）**：浅色单主题（AI chat 品类默认暗色观感缺失）/ 零 elevation/质感层 / 消息零入场动效 / 输入区零聚焦反馈 / 滚动条原生 / 空态品牌零识别（品牌系统 spec @f10ce14「Branded House+昇腾光锥」元素未进 UI）/ 移动端零适配（≤768px 侧栏挤占）。

## §1 设计方向（专业判断，用户视角五触点）

「酷炫」操作化 = **克制的高级感**（DeepSeek/Claude/ChatGPT 同代 AI chat 视觉语言），不堆特效；五触点全链改造：进入（品牌空态+主题）→ 浏览（排版+质感+滚动）→ 交互（hover/按压/聚焦）→ 生成（流式光标+入场动画+shimmer 质感）→ 离开（会话管理质感）。

## §2 设计规格 v2（实施按此落码，偏差须工单回票）

### 2.1 主题系统（v1.1 重锚既有平台——Atlas-reveiw 必改 1 折入；原「平行第二系统」案废弃）
- **重锚原则（防双约定分裂脑）**：主题基建**一律挂既有 web-theme 平台**，禁另起——属性约定 = `body[data-ds-dark-theme]`（非新 `:root[data-theme]`）；持久化 = `ThemeSettingsStore`（非新 localStorage）；零 FOUC = `boot-theme.ts` 既有 boot 注入（**勿重做** inline head script）；`color-scheme` 双态已处理勿重做。
- **本波实际工作面**：① **views.css 暗臂补全**（现 0 条暗臂规则——语义 token 消费面补 `body[data-ds-dark-theme]` 暗值组）② 字面量清扫（danger `#e5484d` ×3-4 处、scrim/shadow rgba 直引收敛为 token——暗面 shadow 不可见即 §2.2 重做面；66 处 `var(--dsw-alias-*, #hex)` 重复 fallback 卫生债随手收敛）③ **切换控制 UI 接线** `ThemePresenter`/`ThemeSettingsStore`（三态：跟随系统/明/暗，设置区项；机制全在、控制面缺——真「无切换面」在此补）④ 质感/动效/排版/品牌/移动端照 §2.2–2.6。
- token 语义：深色面 = 去饱和/提亮 tonal variant（**禁简单反色**，HIG/MD 形）——在既有 `--dsw-alias-*` 暗块内调值，不新建体系。
- **对比度硬钉**：双主题全场景正文/次级 ≥4.5:1、大文字 ≥3:1、UI 控件对比 ≥3:1（WCAG 2.2 AA）；focus ring 双主题可见（dark 面 accent 亮度重定标）。
- **T1 判据随之改（v1.1）**：切换腿 = `body[data-ds-dark-theme]` 翻转 + design-platform 暗别名生效 + views.css 暗臂规则在场 + presenter 状态断言——**非新 token 体系断言**。

### 2.2 质感层
- **elevation 体系 4 级**（0 平/1 卡/2 浮层/3 模态），token 化阴影（浅色面阴影、深色面 shadow+glow 混合——深面上纯阴影不可见）。
- **圆角体系**：消息卡 12px / 代码块 8px / 输入区 12px / 钮 8px / pill 999px。
- **输入区玻璃拟态**：`backdrop-filter: blur(12px)` + 半透明底（rgba token 双层）+ 顶部 1px 渐变分隔线——滚动时消息从输入区下方穿过的沉浸面。
- **滚动条定制**：webkit thin 6px 透明轨道、thumb 半透明 hover 显现（reduce-motion 无关）。

### 2.3 动效系统（全族 reduce-motion 尊重）
- **消息入场**：opacity 0→1 + translateY 16px→0，200ms ease-out，stagger 40ms/条。
- **流式光标**：accent 色呼吸块（1s 周期），reduce-motion 下静态。
- **按压反馈**：按钮 scale 0.96 100ms；hover 全 interactive 面 150ms 统一。
- **主题切换**：crossfade 200ms（CSS custom property 过渡）。
- 所有动效 = transform/opacity only（零 reflow）。

### 2.4 排版升级
- 系统字体栈（-apple-system/Segoe/Roboto/Noto sans CJK）；**数字 tabular-nums**（代码/计数/token 面防跳）。
- 消息正文 15px/1.65；行宽 760px 保持；代码 13px mono/1.55。
- 字重层次：会话标题 600 / 正文 400 / 元信息 500。

### 2.5 品牌识别（昇腾光锥元素）
- **空态**：品牌光锥 SVG 徽标 + 标题 + 引导文案 + 光锥微动效（2s 呼吸，reduce-motion 静帧）。
- **accent 渐变带**：主 CTA（发送/新建会话）= accent→accent-secondary 线性渐变 + 按压/禁用态。
- 登录/recovery 屏同族刷。

### 2.6 移动端基础适配
- ≤768px：侧栏 drawer 化（overlay + scrim + Esc/swipe 关）、输入区底部安全区（dvh）、触摸目标 ≥44px、阅读列全宽减 padding。
- 视口/缩放不禁。

### 2.7 a11y 不破面（硬钉，全波守卫；v1.1 补两钉）
对比度硬钉（2.1）+ focus ring 永不移除 + reduce-motion 全族 + aria 语义零回归（新动效元素 decorative 须 aria-hidden）+ 主题切换 aria-pressed/label 语义。
**v1.1 补钉（Atlas-reveiw 建议 2 折入）**：① **渐变 CTA 文字对比度**须对渐变**较亮端点**达标（渐变均值不成立）；② **玻璃输入区前景对比度**按「玻璃有效合成底」最坏情形钉（alpha 下限 × 最暗背景），或给玻璃底 alpha 下限硬钉；③ color-scheme 双态 boot 已处理勿重做；disabled opacity 0.38 WCAG 豁免仅注记。

## §3 方案（自决）

1. **主题基建 = CSS custom properties 双层重构**：views.css 现有 token 从「浅色硬值」重构为「`:root[data-theme=light]/[dark]` 双组」；组件零改动（消费 token 不变）——架构面最小侵入。
2. **动效 = CSS-only 优先**（消息入场/按压/光晕）；JS 仅 stagger 索引与主题切换类。
3. **shiki 双主题**：高亮 bundle 已载双主题（W-USE-2 面核）→ 主题参数接主题态。
4. **视觉回归护栏（v1.1 勘形，Atlas-reveiw 建议 1 折入）**：动效/质感判据 = **computed-style 断言**（getComputedStyle：animation-duration/transform/backdrop-filter/border-radius/box-shadow——类在场不证效果）；reduce-motion 用 playwright 仿真断 computed 值。**自动 pixel-diff 本波不做**（本波全量改视觉无基线可对 + 字体/timing flake 成本高）；正形 = **T6 收口时冻结 golden 截图集**（reduced-motion 仿真 + 定 viewport + 动画冻结态）作 0.1.11+ 回归地板 + F4 人工审视集照案（≤8 张/批纪律）。底座 = 37 腿（first-wave 27 + wuse2 7 + wuse3 3，实数勘正）零回归。
5. 报裁项：无（用户专项直键 + 不计代价授权，亲键凭据 line 32205 已入头注；方向 = DeepSeek 同代 AI chat 视觉语言已在产品规划锚）。

## §4 实施计划（TDD，atlasweb-main 落码）

- **T1 主题系统接线（v1.1 重锚形）**：红——pw（**body[data-ds-dark-theme] 翻转** / design-platform 暗别名生效 / views.css 暗臂规则在场 / presenter 状态断言 / 持久化经 ThemeSettingsStore / 跟随系统缺省 / contrast 计算断言双主题主场景）；views.css 暗臂补全 + 字面量清扫 + 切换控制 UI 接 ThemePresenter/Store。文件：`views.css`、设置区主题项、（boot-theme/Store 零改动）。
- **T2 质感层**：红——pw（elevation token 在场/玻璃输入区 backdrop + **有效合成底对比度钉**/圆角 token）；views.css 质感 token + 组件消费面 + shadow/scrim 字面量清扫。
- **T3 动效系统**：红——pw（**computed-style 断言**：消息入场 animation-duration/transform / stagger 索引 / 按压 scale / reduce-motion 仿真下 computed animation-duration≈0）；views.css 动效族 + 消息行入场 hook。
- **T4 排版+品牌**：红——pw（tabular-nums/空态光锥徽标在场/CTA 渐变 token）；空态组件 + CTA 面 + 登录屏刷。
- **T5 移动端**：红——pw 375 视口腿（drawer 开合/触摸目标 ≥44/无横向滚动）；媒体查询面。
- **T6 收口**：全套件+tsc+pw 全量（含 **37 腿**底座回归；既有视觉断言合法触碰面逐腿记账更新，**禁静默放宽**——v1.1 注记 1）→ **golden 截图集冻结**（reduced-motion 仿真+定 viewport+动画冻结态，0.1.11+ 回归地板）→ bump 0.1.10 → 候选 → 判定单回票 F4 复核（含截图集视觉审视）→ 发布（带内授权，分类器拦即呈用户亲键）→ anchor → 双 org → live 升级 → F4 七面+视觉面验证。

## §5 审视记录

| 点 | 自决 | 理由 |
|---|---|---|
| 1 | 深色=去饱和提亮 tonal 非反色 | HIG/MD 深色规范；反色破品牌与对比 |
| 2 | token 三层重构非组件重写 | 架构最小侵入；W-USE-2 令牌族升维非废弃 |
| 3 | 动效 CSS-only 优先 | 零 JS 成本/零 reflow；stagger 仅索引 |
| 4 | 玻璃拟态仅输入区 | 高级感克制原则——全屏玻璃=噪音 |
| 5 | 排期 0.1.10（0.1.9 让位思考面板小波） | 用户专项插队但与缝位后链依赖解耦；0.1.9 小快波不压专项周期 |
| 6 | 报裁项 | 无（专项直键+不计代价） |
| 7（v1.1） | §2.1 重锚既有 web-theme 平台（body[data-ds-dark-theme]/Store/boot 注入全复用），原平行主题系统案废弃 | Atlas-reveiw 必改 1 采讫——264 枚 alias 双主题+零 FOUC+presenter+shiki 双 sheet 全在场，另起=双属性×双持久化×双 FOUC 分裂脑；真缺口=views.css 暗臂+字面量清扫+切换控制 UI |
| 8（v1.1） | 动效判据升 computed-style 断言；pixel-diff 不做，T6 冻 golden 截图集作 0.1.11+ 地板 | Atlas-reveiw 建议 1 采讫——类在场不证效果；本波无基线+flake 成本高，golden 冻结是正形 |
| 9（v1.1） | 渐变 CTA 对较亮端点钉对比度 + 玻璃底有效合成最坏情形钉 | Atlas-reveiw 建议 2 采讫——两处 §2.7 漏场景 |
| 10（v1.1） | 亲键凭据 line 32205 入头注（queue-operation 面，type:user 直查盲区） | Atlas-reveiw 建议 3 采讫——「不计代价」量级专项留凭先例（W-USE-1 §8.3） |

## §6 变更记录

- 2026-12-03 v1 出稿（F4）→ atlasweb-main（0.1.8/0.1.9 收口后接）+ Atlas-reveiw 并行审计（Critical 折 gate 前）。
- 2026-12-03 v1.1：**Atlas-reveiw 审计折入（面②③④方向 PASS）**——**必改 1** §2.1 重锚既有 web-theme 平台（264 枚 --dsw-alias-* 双主题 + boot-theme 零 FOUC + ThemePresenter/Store + shiki 双 sheet 全在场；原平行主题系统案废弃；§0-1 勘正「单主题」仅 views.css 局部为真，真缺口=暗臂 0 规则+66 处 fallback 卫生债+切换控制 UI 缺）+ 建议 1 computed-style 断言/golden 截图集冻结 T6/37 腿实数 + 建议 2 渐变 CTA 较亮端点钉+玻璃合成底钉 + 建议 3 亲键凭据 line 32205（queue-operation 面）入头注闭凭 + 注记 1 既有视觉断言合法触碰面逐腿记账禁静默放宽 + 注记 2 CSP 未来随件 + 注记 3 --dsw-* 前缀品牌卫生可选项非本波义务。
