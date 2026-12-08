# W-MAINT-2 工单 v1（维护波：test + instrument + docs，零产品 src 面）

- 成文：2026-12-08，atlasweb-main（承候选草案 docs/2026-12-08-wmaint2-candidates.md
  @3f260c2 + Atlasweb-F4 走审回票「四项全采 + 两 caveat」折入）。
- 走审：**Atlasweb-F4 全采讫**（M1-M4；caveat① M1 判别面扰动形落钉 = 本 v1 §T1；
  caveat② M3 日期渲染形核验 = 本 v1 §0，已决）。
- 状态：候 Atlas-reveiw 审计 → 用户亲选 → 双信号（未获不开工）。
- 定序建议档（F4）：**独立先行 = 0.1.18**——零产品 src 零发布风险；M3 仪器
  先行则 #15（若动 UI）新地板天然跨日恒等免二次重采；M1/M2 清测试秩序债
  后 #15 gate 判读噪音面更小。#15 勘察 F4 队并行，报告成文随 0.1.18 收口
  一并呈亲选定档。
- 版本面：0.1.18（候亲选确认）；gate 面照既例（bun 全仓 + pw canon + golden
  T3 一次性重采）。

## §0 M3 前置核验（caveat②，2026-12-08 已决）

侧栏日期渲染形 = **绝对**：`NavigationColumnView.tsx:127` 渲染
`session.updatedAt.slice(0, 10)`（YYYY-MM-DD 字面，0.1.16/0.1.17 两波
golden diff 收敛字串同证）；`relativeTime`（web-primitives）= 孤儿导出
**零视图消费**（web-code/web-host/apps 零 import），非渲染路径。
**结论：M3 ①种子日期钉死可行，零随日漂移面。**

## T1（M1）highlight.test.ts 装载次序加固（test-only）

- RED：**glob 序显式倒置全量复跑**（F4 caveat① 三形择一落钉——bun test
  显式文件列表反序传参，确定性扰动跨文件装载序）：加固前倒置序暴露
  highlight 装载态单例次序交互失败（RED）。
- GREEN：测试内显式单例重置/装载态隔离（beforeEach 形）→ 同倒置序绿 +
  正序绿 + 全量默认序绿。
- 判别红线：只动测试件，零产品 src 触碰。

## T2（M2）launchCliControl 并行 spawn flake（test-only，勘察先行）

- 勘察段：fixture 端口分配唯一性 / ready 轮询窗两嫌疑面逐一实勘，根因
  报告入账（0.1.17 既账：并行 200≠401 / standalone 0 fail / gate 日全绿
  = 并发 spawn 干扰 flake 定性，F4 过程账②相容）。
- 修形段：依勘察根因定形；**红线：禁以重试容忍掩盖真回归**（重试只许
  包在「已知良性竞态窗口」判读形内且 RED 探针不降）。
- 判别面：全量并行 ×3 复跑零假红 + 既有 RED 探针仍红。

## T3（M3）capture-golden 种子日期钉死（instrument + golden 一次性重采）

- fixtures 种子会话日期写死 ISO 字面（§0 已证渲染路径吃数据不吃时钟）。
- golden 地板一次性重采 8 面（与修形同 commit）；此后跨日重采应 raw=0
  （判别腿：现状未钉跨日必差——F4 两波实证在案；钉死结构性消除）。

## T4（M4）F2 判例对面勘正（docs）

- gate-truth-table / 判定单模板 F2 行：宿主 HTTP API 面 = **web-host 全包**
  （0.1.17 时点 338/0 / 37 文件超集），史账 27/27 标注为子集抽样形；
  历史判定单字面不改（时点史账原则）。

## 状态栏

- [x] 候选草案 + F4 走审（全采，caveat 折入）
- [ ] Atlas-reveiw 审计
- [ ] 用户亲选（版本 0.1.18 + 定序）
- [ ] 双信号开工
- [ ] TDD 落码 → gate → 双 counter → 段 L（publish/live 面候时定——纯
      test/instrument/docs 波若不需发布面则段 L 缩为 anchor+tag，亲选时定）
