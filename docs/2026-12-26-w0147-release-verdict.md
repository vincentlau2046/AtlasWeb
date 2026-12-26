# W-0147 判定单（gate report）——W46 卡 0 0.1.47

- 成文：2026-12-26；回票对象：Atlasweb-F4（段 L 单 org 发布序托管——预授权在档）
- 判定：**GO**——候选件齐备，验证面全绿（bun 全仓 **1330 pass / 1 skip / 0 fail**（133 文件）+ 格I 三腿双向闭环 + 0.1.181 活码重核 PASS + W-PSREAD-1 特征独立复验 PASS），提请发布序执行。
- 工单：F4 排期修订令（2026-12-26——0.1.47 改携 pin bump：W-PSREAD-1 引擎修复随版，live provider 面解砖）+ 卡 0 开工令随发（Code 0.1.181 发布回票在档）。

## 1. 候选件

- 包：`@atlaswork/atlasweb` **0.1.47**（单 org——2026-12-23 用户令）
- tarball：`/home/vince/.claude/jobs/8006879d/tmp/w0147-tag/t5-release/atlaswork-atlasweb-0.1.47.tgz`（**自 tagged 树构建**——tag v0.1.47 @582de7a）
- sha256：`22c1d123c22532d5f66bf8b5326dfdfe3d9a77f2dd50d3d111cc4fbe88b60a17`
- SRI（sha512-base64）：`sha512-UlI2w18crMou01xCIwIq0JhQNFnwnTwe8YxzNVkBFuaAIu6ttwIYNVnF4+iXOHitsbd1z3z1RQhZ5WSQ5VushA==`
- manifest carrier 块 `{0.1.181, 31cfde3085fbff170fc8bb897fd705d0064cb0ae1c548a74601a67a9e952a49b}`——runtimeSha256 **三波同值沿袭零 diff**（0.1.170/0.1.180/0.1.181 web-session-runtime 字节恒等；W-PSREAD-1 不涉该文件）
- 复现性：pre-tag build（@a17606d 树）≡ tagged build sha256 **逐位恒等** ✓
- commit：tag v0.1.47 = **582de7a**（波链 = 119a0f7 bump 0.1.47 + carrier pin 0.1.180→0.1.181 七文件 → a17606d 双锁（npmjs）→ 582de7a 格I 重签 + pairing doc；a1a87d0 merge origin 卡 1 工单链——tag 树含工单 docs 零包面涉）
- version contract：root = apps/atlasweb = capture-golden = sessionSnapshot EXPORT_VERSION = **0.1.47**（bump 形 + 双锁随行）

## 2. 卡 0 实施面（pin bump 一步收敛——零应用码 delta）

- **前置腿（实勘禁跳）**：0.1.181 正式包 registry npmjs 直取（tgz sha256 `29755e23…60ad3be` ≡ F4 段 L 回票值 + integrity `9xHWdHrl…` ≡ packument 恰合）→ eng181 隔离 npm install 布局 → 载体锚 `dist/cli.js` = **c06773f6299f27f2…** → **活码重核 PASS**（probe-te-181 重跑全绿：五旗标正腿 + 反腿两员 revision_conflict/already_claimed + result 四字段 + owner≡execution_id——CE2 形零漂移）→ **W-PSREAD-1 特征独立复验 PASS**：特征字面 `represented losslessly` ×1 在 / `has duplicate model id` ×0（B 形裁除直证）；重复 id 格 rc0——`view.providers[].models` 去重形 / raw `providers.models` 保真形恰两次（卡 1 对表注意项实锚）。
- **格I 三腿双向闭环**（@582de7a 重签）：①upgrade 载体 `c06773f6…` ≡ eng181/leg1 逐字节；②downgrade 载体 `8c593242…`（前波 upgrade 锚复现——**十波零断链**：…→0.1.170/15b65309→0.1.180/8c593242→0.1.181/c06773f6）；③回升恒等 + carrier 块沿袭零 diff。
- **重签件**：docs/attestations/gezi-i.json（upgrade 0.1.181/c06773f6299f27f2 ↔ downgrade 0.1.180/8c5932422650b375 + reportCommit a17606d + suites 实账）+ gateTruthTable EXPECTED 四锚 + test pin 钉 0.1.181 + **pairing doc** docs/2026-12-26-gezi-i-0181-pairing.md。

## 3. 账目与复核

- **bun 全仓**：1330 pass / 1 skip / 0 fail（133 文件；merge 后复跑恒等）。
- **格J 判读**：包目录 cwd 单文件 5/5 绿（G2 干净树自解形）。
- **pw canon**：未随卡 0 重跑——零应用码 delta（diff 面 = 版本字段 + gate EXPECTED 常量 + docs；引擎行为面等价由活码重核直证）。候 F4 酌（④活体含真回合覆盖）。
- **仪器课（本波新增一笔如实披露）**：波前缀勘正课——初落 commit 误沿 w0146（版本对齐形应 w0147 = 0.1.47 波），3 commit 未推重做；reset 间已推卡 1 工单 2 commit（845cb7d/f630df1）落 untracked——**磁盘件 ≡ origin f630df1 逐字节核后删本地、merge origin 对齐复原**（a1a87d0），零内容损。教训：reset 前核 origin 分叉面；未推重做须先列已推邻接 commit。
- 沿袭恒置：scratch clone 恒置仓外（本波腿目录全置 job tmp）；bun.lock/npm 锁更新恒 npmjs registry 覆盖；格J 判读以包目录 cwd 形为准。

## 4. 发布序提请（F4 段 L 托管——预授权在档）

1. publish 单 org **@atlaswork** 0.1.47（现建门 → npm publish → registry 层核验；**SRI 双列预注**：本候选构建 integrity = `UlI2w18c…` 形——registry 重打包层 integrity 候段 L 报值，内容树全等为准）
2. 直验三层——我 lane
3. live 升级配对（0.1.45/0.1.46 先例全拷）：cfg 备份 → stop → **引擎全局 0.1.180→0.1.181（全局 cli.js ≡ 实勘锚 c06773f6 逐字节核）** → web pkg 0.1.46→0.1.47（直验件）→ start（secret-file 持久 cookie 形不破）——我 lane
4. 浏览器级活体——我 lane，**本波新增抽验形**：**provider 设置面解砖直证**（live cfg 重复 id 格下 settings-read rc0 + provider 面恢复读 = W-PSREAD-1 消费面价值活体首验）+ 读面轮询（任务行 + 执行钮 + 关联区）+ 真回合快验
5. 发布后链回执 → W46 卡 0 收口 → CR/CD 消费卡（卡 1 settings view 双卡形采认在档——候双签随本版 or 随后）

## 5. 发布后链回执（②③④——段 L 后 2026-12-26，W46 卡 0 全链收口）

**段 L ①（F4 lane）**：现建门双哈希恰合（22c1d123/UlI2w18c 逐位）→ publish @atlaswork@0.1.47 latest → registry integrity `sha512-20M3FB6gscLOMYlzkJG9gm9f59H9+FVRwiF618emMlk3k2RV+H2ZwwKH/SRX7a8NmVHf73nQC0WVoEa7wXVtew==`（npm 重打包消费面形——双列预注照 0.1.46 仪器课）+ REGISTRY-EQ-CANDIDATE（diff -r 全等；staging 目录假 delta 仪器注记 = pack-integrity.json 构建侧输出从未入 tarball——diff 对照物恒为 tarball 解包）。

- **SRI 双列入册**：构建形 UlI2w18c…（构建复现锚）/ 消费面 20M3FB6g…（消费面锚）；两形内容树全等（我 lane 独立复验 ✓）。
- **② 直验三层**（我 lane）：①npmjs packument integrity ≡ 直下件 SRI 恰合（20M3FB6g 形）✓；②registry 件 vs 候选件 tarball 解包 `diff -r` 零 delta（CONTENT-TREE-IDENTICAL）✓；③隔离 npm install 实跑：version 0.1.47 + server 束 taskExecutionLaunchFailed ×1 + UI chunk `index-C9kILFI4.js` 三 data 锚 + manifest carrier {0.1.181, 31cfde30…a49b} ✓。
- **③ live 升级配对**（先例全拷）：cfg 备份 `bak-w0147-20261226` → stop（pid 1909660）→ 引擎全局 0.1.180→**0.1.181**（全局 `dist/cli.js` ≡ 实勘锚 `c06773f6299f27f2…` 逐字节 ✓）→ web pkg 0.1.46→**0.1.47**（直验 registry 件）→ start pid 2127902（secret-file 原件未触——cookie 形不破）。
- **④ 浏览器级活体**（:8940 live 真件 0.1.47 × 引擎 0.1.181）：
  - **provider 设置面解砖直证 = W-PSREAD-1 活体首验 全绿**：live cfg（重复 id 用户资产在场）settings-read = **rc0**（前态 exit 1 砖）；raw `iff.models` glm-5.3 **恰两次诚实呈现**（F4 期望形直证）+ view 投影去重形 + default_model iff/glm-5.3-flash (user) 恢复；**UI 面**「模型与供应商」面板复活——iff/qianfan 供应商列 + 服务地址/协议/模型 ID 表单 + 三角色生效行（当前生效 iff/glm-5.3-flash · user）+ 选 iff 后模型 ID 列表 **glm-5.3 ×2 保真呈现**。本缺陷（0.1.180 勘定 → W-PSREAD-1 引擎修复 → 0.1.181 随版发布 → live 消费面恢复）全弧闭合。
  - **读面轮询全绿**：任务行（#13 在屏）+ rev 计数器 + 零「暂不可用」+ 任务 12 关联区历史执行记录回读（执行 bcafe5a8 已完成行）。
  - **真回合全链 ✓**：任务 13 执行钮 → 真引擎回合（glm 上游）→ 关联区「执行 03c56920 · 执行完成 · 列计数器 18 · turn eba96803」→ CLI 独立复核 **owner≡execution_id**（03c56920-d71d-412b-903c-232e856cef32）+ result 四字段（final_status completed + revision_after 18）✓。CLI get 短码形 `not_found` rc0 业务形顺带直证（get 需全 id——list 形为消费面正形）。
- pw canon 按 F4 裁量不补跑（零应用码 delta + ④真回合活体覆盖；条件「④出红即补跑」未触发——④全绿）。
