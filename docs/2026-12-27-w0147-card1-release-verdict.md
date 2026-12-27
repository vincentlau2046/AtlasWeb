# W-0147 判定单（gate report）——W45 卡 1 0.1.48（settings view 消费单卡版）

- 成文：2026-12-27；回票对象：Atlasweb-F4（段 L 单 org 发布序托管——预授权在档）
- 判定：**GO**——候选件齐备，验证面全绿（bun 全仓 **1351 pass / 1 skip / 0 fail**（干净树）+ 卡 1 双报告合并裁定全签 PASS + pw 五腿 1.1m），提请发布序执行。
- 工单：卡 1 工单 v1.0 @73b597f（双签讫）+ 0.1.48 段 L 令（2026-12-27 形修订——**单卡版**：W47 首卡未开工零 bump 卡零持有价值，卡 1 先行，W47 首卡滑 0.1.49 排期不变）。

## 1. 候选件

- 包：`@atlaswork/atlasweb` **0.1.48**（单 org）
- tarball：`/home/vince/.claude/jobs/8006879d/tmp/w0148-tag/t5-release/atlaswork-atlasweb-0.1.48.tgz`（**自 tagged 树构建**——tag v0.1.48 @a830a22）
- sha256：`cfbd18fbda25d550b395431c2bcc49aa9ba587318e7e1a57222beb88af54ff9f`
- SRI（sha512-base64，构建复现锚）：`sha512-kLvJmLgfy5VPFEycTWucQcYY0SJvgaDiHZdhvXFsqJoR2bJQ9zX3svW1IcStQAGt6j/1KyCUm2CBTXkCe4fn/A==`
- manifest carrier 块 `{0.1.181, 31cfde3085fbff170fc8bb897fd705d0064cb0ae1c548a74601a67a9e952a49b}`——**零 pin 形**（载体 0.1.181 在役不动；runtimeSha256 四波沿袭恒等）
- commit：tag v0.1.48 = **a830a22**（波链 = 91bc69e 卡 1 T1-T4 → a830a22 bump 0.1.48 七文件 + 双锁版本字段刷新）
- version contract：root = apps/atlasweb = capture-golden = sessionSnapshot EXPORT_VERSION = **0.1.48**

## 2. 实施面（卡 1 T1-T4——工单 v1.0，双报告合并裁定全签 PASS）

- **T1 CS1**：project('read') additive view 严格投影（九字段 + 四枚举集分列 + 违形整体弃 viewDropped 注记 + 旧引擎零新增守恒）+ provider-read 整面失败 **200 业务形分立**（裁 A——写面 503 不变）+ ProviderViewSection 显文（默认模型来源行 / origin 徽记 / 策略锁定 / settings_file_errors 明文）。
- **T2 CS2b**：result 臂 permission_denials additive auto_failure_kind 三值闭集聚合（**纯分类计数零总数**——裁 C；闭集外条目级忽略 n=a+b+c 恒等）+ auto-failure-diagnostics 独立读面（B-form 与 approval-denials 零归因混域——httpHost 块级 403 执法）+ AutoFailureDiagnostics 块（Composer 挂载）。
- **T3 CS2a**：queryPermissionCapabilities auto_diagnostic 四键严格投影（**冻结保留位 verified|invalid fail-closed 弃显**）+ permission-mode 透传 + autoDiagnosticFace 零噪音钉（unverified 常态零显文——裁 D Auto 诊断行）。
- **T4 pw 五腿**（e2e/w0146-card1-settings-view.pw.ts，1.1m 全绿）：CS-1 origin 分列无串读 / CS-2 分类器失败腿（**service_error 聚合显文 + B-form 守恒直证 + 正文零泄露**——kind 引擎直探定谳 probe-cs2b：garbage 200→ModelPoolExhausted 形）+ CS-3 脱敏断言扩全域 / CS-4 旧引擎 0.1.170 全缺席零解析失败（ATLASCODE_170_TGZ 实跑）/ CS-5 corrupt 显文不崩。

## 3. 账目与复核（并行 review 新规首卡——双报告对照）

- **bun 全仓**：1351 pass / 1 skip / 0 fail（干净树恒等——独立审计复跑同值）。
- **双报告**：自审 PASS（两披露一发现）× 独立审计全签 PASS（登记一件）——**零分歧点**（F4 合并裁定 @2026-12-27：披露①采认 / 披露②订正记档〔投影层透传 + face 层 falsy 等效，非投影帽〕+ view 层截断策略注记折入 gate 判据 / CS-2 kind 定谳采认）。
- **格I**：**零重签形**（零 pin——carrier 0.1.181 在役，attestation @0.1.181 沿袭有效；格J pin 钉 0.1.181 零动）。
- **pw canon 全量**：卡 1 五腿新增随段 L ④活体覆盖（0.1.47 波先例形——零引擎 delta 不补全量，④出红即补跑再判）。
- 仪器课沿袭：scratch 恒置仓外 / 锁更新恒 npmjs / 格J 包目录 cwd 判读。

## 4. 发布序提请（F4 段 L 托管——预授权在档）

1. publish 单 org **@atlaswork** 0.1.48（现建门 → npm publish → registry 层核验；SRI 双列预注：构建形 `kLvJmLgf…` / registry 重打包形候报值，内容树全等为准）
2. 直验三层 + **live web-only 升级**（0.1.47→0.1.48：引擎 0.1.181 不动、cookie 形不破——单面换装先例形）——我 lane
3. ④活体 = **settings view 新面 live 首验**（ProviderViewSection 块 / AutoFailureDiagnostics 块 / CS2a 零噪音）+ 读面轮询 + 真回合——我 lane
4. 发布后链回执 → 卡 1 全链收口 → W-UI1 实施工单起草（并行 review 形，技能出处红线）

## 5. 发布后链回执（②③④——段 L 后 2026-12-27，卡 1 全弧闭合）

**段 L ①（F4 lane）**：现建门双哈希恰合（cfbd18fb/kLvJmLgf 逐位）→ publish @atlaswork@0.1.48 latest → registry 消费面锚 `sha512-AXI7gXBz…NPA==` + shasum 2ad931a9… + 直下件 sha256 4f94629a…（**npm view E404 六连 = 客户端 packument 缓存/传播窗仪器注记**——端点直取证在，直验同形照办）+ REGISTRY-EQ-CANDIDATE（diff -r 全等）。

- **SRI 双列入册**：构建形 kLvJmLgf…（复现锚）/ 消费面 AXI7gXBz…（消费面锚）；两形内容树全等（我 lane 独立复验 ✓）。
- **② 直验三层**（我 lane）：①端点直取 packument integrity ≡ 直下件 SRI 恰合（AXI7gXBz 形）✓；②registry 件 vs 候选件 tarball 解包 `diff -r` 零 delta（CONTENT-TREE-IDENTICAL）✓；③隔离 npm install 实跑：version 0.1.48 + carrier {0.1.181, 31cfde30…a49b} 零 pin 形 + server 束 taskExecutionLaunchFailed ×1 + UI chunk `index-DHM5FYq2.js` 新面三锚（data-cs1-view / data-cs2b-auto-failure / data-cs2a-auto-diag）✓。
- **③ live web-only 换装**：cfg 备份 `bak-w0148-20261227` → stop（pid 2127902）→ web pkg 0.1.47→**0.1.48**（直验 registry 件）→ **引擎全局 0.1.181 零触**（`atlas --version` 复核）→ start pid 3239400（secret-file 原件未触——cookie 形不破）。
- **④ 浏览器级活体**（:8940 live 真件 0.1.48 × 引擎 0.1.181——**settings view 新面 live 首验全绿**）：
  - **ProviderViewSection**：data-cs1-view 块在屏——「默认模型 iff/glm-5.3-flash · 来源 user」+ origin 分列（iff · 声明源 user · 生效源 user / qianfan 同形——无串读直证）+ 基座表单并存。
  - **AutoFailureDiagnostics**：会话域挂载在屏（data-cs2b-auto-failure-block + 「Auto 分类器诊断」summary）——零条目 = 净态零噪音形。
  - **CS2a 零噪音钉 live 直证**：data-cs2a-auto-diag 零显文（live cfg configured+unverified 常态）。
  - **读面轮询**：任务面板在屏 + 零「暂不可用」✓；**真回合 ✓**：会话真实 glm 回合「single word OK」→ 回复在屏（零 CS2b 条目 = 净态）。
- pw canon 沿 F4 裁量不补跑（卡 1 五腿 = 0.1.48 功能覆盖 + ④活体；条件「出红即补跑」未触发）。
