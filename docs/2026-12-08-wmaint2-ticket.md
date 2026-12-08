# W-MAINT-2 工单 v1.1（维护波：test + instrument + docs，零产品 src 面）

- 成文：2026-12-08，atlasweb-main（承候选草案 docs/2026-12-08-wmaint2-candidates.md
  @3f260c2 + Atlasweb-F4 走审回票「四项全采 + 两 caveat」折入 v1）。
- **v1.1（Atlas-reveiw 审计折入）**：审计总判**方向 PASS**（全一手源核 + 实验）
  ——必改 3（T3 漂移真源勘正 / T2 fail-open 排除前置 / T4 落点指实）+
  建议 2（T1 query-specifier GREEN 形 / T2 失败证据自动落盘）全数折入本版；
  注记 4 中 T1 RED 双向判别实证 + §0 双锚核实采认在案。
- 走审：**Atlasweb-F4 全采讫**（M1-M4；caveat① M1 判别面扰动形落钉 = 本 §T1；
  caveat② M3 日期渲染形核验 = 本 §0，已决）。
- 状态：候 Atlas-reveiw 折入核对 → 用户亲选 → 双信号（未获不开工）。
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

- RED：**glob 序显式倒置全量复跑**（bun test 显式文件列表反序传参）——
  Atlas-reveiw 注记 1 双向判别实证：反序传参真反装载序（探针 a b →
  LOAD-A,B；b a → LOAD-B,A）+ math-fence.test.ts:53 `ensureHighlighterLoaded
  ('typescript')` = 现成上游装载者 → 倒置序下 highlight.test.ts:33
  `toBeUndefined()` 断言确定性 RED。方案可判别非空转。
- GREEN（审计建议 1 采）：highlight.ts 模块态无 reset 导出（let core/
  corePromise/loadCount :127-129），**query-specifier 每腿新实例** =
  合规形——`await import('../src/markdown/highlight.ts?hl-<leg>')`（bun
  query-specifier 实证独立模块实例，?one/?two 状态互异）→ 倒置序绿 +
  正序绿 + 全量默认序绿。**零产品 src reset 导出**（红线）。

## T2（M2）launchCliControl 并行 spawn flake（test-only，勘察先行）

- **勘察首条 = fail-open 二分类裁决（审计必改 2，安全敏感前置）**：flake
  签名 = 唯一 401 负腿（错值 mint → 401，launchCliControl.test.ts:132-137）
  并行下 200——兼容 fixture 干扰 ∥ **宿主 token 比较 fail-open**（后者 =
  产品缺陷非测试债）。须 standalone 错值 mint 负腿重跑 + 宿主 launch-token
  比较路径源审，**未裁决不得按「并发 flake 定性」收口**。
- 嫌疑面缩圈（审计注记采）：fixture 已 `--port 0`（:32 内核 ephemeral）——
  固定端口冲突假说**结构性排除**；勘察重心 = token/ready 窗。
- 修形段：依勘察根因定形；**红线：禁以重试容忍掩盖真回归**（重试只许
  包在「已知良性竞态窗口」判读形内且 RED 探针不降）。
- 失败证据自动落盘（审计建议 2 采）：负腿失败时自动捕获 stderrTail +
  请求 URL + control.json 路径三件（stop() 已持 stderrTail 缝），flake
  现场一次留存。
- 判别面：全量并行 ×3 复跑零假红 + 既有 RED 探针仍红。

## T3（M3）种子 mtime 钉死（instrument + golden 一次性重采；审计必改 1 勘正）

- **漂移真源勘正**：侧栏 updatedAt 数据源 = 转录**文件 stat.mtime**——
  AtlasCode `sessionStoreAdapter.ts:447` `updatedAt: st.mtime.toISOString()`
  （st = 种子 jsonl 的 stat :442）；fixture 现写现落 → mtime = 采集日 =
  跨日必差结构根因。**消息 ISO 字面已固定**（e2e/fixtures/installedApp.ts
  :164/:238/:452 '2026-11-20T10:00:00.000Z' 等三处）——按原 v1 字面
  「写死 ISO」实施 = 空修形，判别腿必红空转一波。
- 修形：种子 transcript 写盘后 **`utimesSync` 钉 mtime**（e2e/fixtures
  层，instrument 面，零产品 src 红线不破）；消息 ISO 字面保持不动。
- golden 地板一次性重采 8 面（与修形同 commit）；判别腿不变：钉后跨日
  重采 raw=0（现状未钉跨日必差——F4 两波实证在案）。

## T4（M4）F2 判例对面勘正（docs；审计必改 3 落点指实）

- 落点 = **新建 `docs/gate-faces.md`**（canonical 判定单 F 面定义表）：
  ① gate 验证面 F2 = **web-host 全包**（0.1.17 时点 338/0 / 37 文件超
  集；史账 27/27 = 子集抽样形注记）；② live 升级七面核 ①-⑦ canonical
  化（现散见 SDD ledger + SRI——同一文件一并收编，token 卫生计数形硬
  规矩随文）。
- 落点排除记录：`docs/gate-truth-table.md` = G1/G2 门快照（repo-created
  行族 + gateTruthTable.ts 复评命令，Atlas-reveiw 实测**无 F2 行**）——
  schema 不合不落；仓内**无判定单模板文件**（实测）；27/27 字面仅存
  docs/sri/v0.1.13.md、v0.1.17.md（历史不改 ✓）与本波工单链。
- web-host 37 文件计数 Atlas-reveiw 实测相符；338/0 未独立复跑（纯账面
  勘正不阻塞；若需实跑另行委派）。

## 状态栏

- [x] 候选草案 + F4 走审（全采，caveat 折入）
- [x] Atlas-reveiw 审计（方向 PASS + 必改 3 + 建议 2 → v1.1 折入讫）
- [ ] Atlas-reveiw 折入核对（本 v1.1）
- [ ] 用户亲选（版本 0.1.18 + 定序）
- [ ] 双信号开工
- [ ] TDD 落码 → gate → 双 counter → 段 L（审计注记 3：定序 0.1.18 独立
      先行 + 段 L 缩 anchor+tag 候亲选——纯 test/instrument/docs 波无发布
      面，publish/live 零涉）
