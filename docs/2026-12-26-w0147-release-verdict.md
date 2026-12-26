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
