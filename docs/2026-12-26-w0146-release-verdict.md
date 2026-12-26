# W-0146 判定单（gate report）——W45 CB 卡 0 0.1.46

- 成文：2026-12-26；回票对象：Atlasweb-F4（段 L 单 org 发布序托管——预授权在档）
- 判定：**GO**——候选件齐备，验证面全绿（bun 全仓 **1331 pass / 1 skip / 0 fail**（133 文件）+ 格I 三腿双向闭环 + 0.1.180 活码重核 PASS），提请发布序执行。
- 工单：F4 采认排程（0.1.46/W45 CB）+ 卡 0 开工令（pin bump 0.1.170→0.1.180 一步收敛——格I 重签 + 实勘禁跳 + live 升级配对随卡 0；「一次一卡/TDD 三层/授权非跳门」纪律常置在案）。

## 1. 候选件

- 包：`@atlaswork/atlasweb` **0.1.46**（单 org——2026-12-23 用户令，@atlasharness 历史在档不动）
- tarball：`/home/vince/.claude/jobs/8006879d/tmp/w0146-tag/t5-release/atlaswork-atlasweb-0.1.46.tgz`（**自 tagged 树构建**——worktree v0.1.46 @3c350af，build-npm-package.ts --name @atlaswork --out 形）
- sha256：`2a47bfd92f7174b28e7ad260daa5a5e2ea78dd29ab8a58e755cbcd745beb93f0`
- SRI（sha512-base64）：`sha512-EaAa/v5L1g300nZUpyP97x3aUoiJJI6xo1ItwMgyASLhJJGDHp++UddRlTrDu5PP6iSdwHaQt9lx7Bb/eUMebw==`
- server 束（`server/atlasweb.js`）sha256 `75d7f1cf3e9181c146faff16a848942e3a64a88fd502537b83fb0371fe0761e5`——`taskExecutionLaunchFailed` ×1 在束；UI chunk `index-DehagUvI.js`：`data-task-exec-start` ×2 + `data-task-execution-id` ×1 + `data-task-executions-trust` ×1 + `scope_denied` ×10（CE2 查询/UI 面全在候选——0.1.44 直验三锚形同款）
- manifest carrier 块 `{0.1.180, 31cfde3085fbff170fc8bb897fd705d0064cb0ae1c548a74601a67a9e952a49b}` ≡ 前波沿袭零 diff（runtimeSha256 = 引擎 `@atlaswork/atlascode/web-session-runtime` 字节——build 时 node_modules 解析面；与格I 载体锚 dist/cli.js `8c593242` 两值分立，语义已在 pairing doc 录）
- 复现性：pre-tag build（gezi-0180 worktree）≡ tagged build sha256 **逐位恒等** ✓
- commit：tag v0.1.46 = **3c350af**（波链 = 40eabbb bump 0.1.46 + carrier pin 0.1.170→0.1.180 七文件 → 8025646 双锁随 pin（bun.lock 走 npmjs——npmmirror 0.1.180 元数据窗五度记档）→ 3c350af 格I 重签 + pairing doc）
- version contract：root = apps/atlasweb = capture-golden = sessionSnapshot EXPORT_VERSION = **0.1.46**（bump 形 40eabbb 七文件 + 双锁 8025646 随行）

## 2. 卡 0 实施面（pin bump 一步收敛——零应用码 delta）

- **前置腿（实勘禁跳）**：0.1.180 正式包 registry npmjs 直取（tgz sha256 `d2461d02…` + integrity 恰合）→ eng180 隔离 npm install 布局 → 载体锚 `dist/cli.js` = **8c5932422650b375…** → **活码重核 PASS**（probe-te.ts 换 eng180 重跑全绿：五旗标正腿 + 反腿两员 revision_conflict/already_claimed + result 四字段 + owner≡execution_id——CE2 形零漂移，0.1.171~0.1.180 家族面零涉）。
- **格I 三腿双向闭环**（@3c350af 重签）：①upgrade 0.1.170→0.1.180 载体 8c593242 ≡ registry/eng180 逐字节；②downgrade 0.1.180→0.1.170 前波锚 `15b65309…` 复现（九波沿袭链零断链）；③回升候选 carrier 块沿袭零 diff + 显式回升 8c593242 恒等。
- **重签件**：docs/attestations/gezi-i.json（upgrade 0.1.180/8c5932422650b375 ↔ downgrade 0.1.170/15b6530907b5c0e2 + reportCommit 8025646 + suites 实账）+ gateTruthTable EXPECTED 四锚（upgradeVersion/downgradeVersion 双载体锚 + pairing doc 指 2026-12-25-gezi-i-0180-pairing.md）+ test pin 钉 0.1.180。
- **pairing doc**：docs/2026-12-25-gezi-i-0180-pairing.md（锚值表 tgz/integrity/载体锚九波链 + 活码重核 + 三腿记录 + attestation 重签 + 仪器课两笔）。

## 3. 账目与复核

- **bun 全仓**：1331 pass / 1 skip / 0 fail（133 文件；HEAD ≡ tag 同树，恒等）。
- **格J 判读**：包目录 cwd 单文件 5/5 绿（G2 干净树 commit 后自解——先例形）；主仓根终账 0 fail。
- **pw canon**：未随卡 0 重跑——**零应用码 delta**（git diff 面 = 版本字段 + gate EXPECTED 常量 + docs；引擎行为面等价由活码重核直证）。候 F4 若需随直验三层补跑即行。
- **仪器课三笔**（前两笔入 pairing doc，第三笔本波新增）：
  1. bun.lock 更新恒走 `NPM_CONFIG_REGISTRY=https://registry.npmjs.org`（npmmirror 0.1.180 元数据窗——五度记档）；
  2. bun test 主仓根收集异象——格J 判读以**包目录 cwd** 形为准；
  3. **仓内 scratch clone 污染全仓收集**：格I leg② clone-0180（完整仓拷贝）置于仓根时，bun test 自仓根递归双份收集（2662 tests / 266 files = 2×），旧态十腿假红（格J pin=0.1.170 三腿 / A1 publish staging 六腿 / W-SHARE-1 一腿——模块解析上溯主仓 node_modules 故多数绿、仅旧态红）；clone 迁出仓根后 1331/1skip/0 恒等复现。**scratch clone 恒置仓外**（.gitignore 已加 clone-0180/gezi-0180/eng170/eng180）。

## 4. 发布序提请（F4 段 L 托管——预授权在档）

1. publish 单 org **@atlaswork** 0.1.46（现建门 → npm publish → registry 层核验）
2. 直验三层（npmjs 上游件 sha256 ≡ `2a47bfd9…` 逐位 + integrity 恰合 + 隔离安装实跑 0.1.46 + 特征字面锚 + carrier pin 0.1.180）——我 lane
3. live 升级配对（0.1.45 波后链先例形全拷）：cfg 备份 → stop → **引擎全局 0.1.170→0.1.180（全局 cli.js ≡ 实勘锚 8c593242 逐字节核）** → web pkg 0.1.45→0.1.46（直验 tgz 件）→ start（secret-file 持久 cookie 形不破）——我 lane
4. 浏览器级活体：读面轮询（任务行 + 执行钮 + 关联区历史回读）+ 真回合快验——我 lane
5. 发布后链回执 → W45 CB 卡 0 收口 → 卡 1（settings view 消费——CS1 投影 + CS2b permission_denials 记账面对表）工单化双签后开工

## 5. 发布后链回执（②③④——段 L 后 2026-12-26，账① live 收敛于此收口）

**段 L ①（F4 lane）**：现建门双哈希恰合（2a47bfd9/EaAa 形逐位）→ publish @atlaswork@0.1.46 latest → registry packument integrity `sha512-a6jIQgoN8ch2RMYKFCXMdBRGkEVZDjP+Tnl5L6YpB9AxFOJhjb599ON5fGaqHZSi77pq1+VnLACSpxRFcA+b7w==`（≠候选 EaAa 形——npm 目录发布重打包层）+ 内容树 diff -r 全等核验闭合。**SRI 双列入册（仪器课——Web lane publish 重打包层）**：候选/现建件 integrity = EaAa 形（构建复现锚）；registry integrity = a6jIQ 形（消费面锚）；两形内容树全等（我 lane 独立复验 CONTENT-TREE-IDENTICAL ✓）。

- **② 直验三层**（我 lane）：①npmjs packument integrity ≡ 直下件 SRI 恰合（a6jIQ 形，shasum a9fcda54…）✓；②registry 件 vs 候选件解包 `diff -r` 零 delta（CONTENT-TREE-IDENTICAL）✓；③隔离 npm install 实跑：version 0.1.46 + server 束 taskExecutionLaunchFailed ×1 + UI chunk 三 data 锚 + scope_denied ×10 + manifest carrier {0.1.180, 31cfde30…a49b} ✓。
- **③ live 升级配对**（0.1.45 先例全拷）：cfg 备份 `bak-w0146-20261226` → stop（pid 1812099）→ 引擎全局 0.1.170→**0.1.180**（全局 `dist/cli.js` ≡ 实勘锚 `8c5932422650b375…` 逐字节 ✓）→ web pkg 0.1.45→**0.1.46**（直验 registry 件）→ start pid 1909660（secret-file 原件未触——cookie 形不破，日常浏览器零重登）。
- **④ 浏览器级活体**（:8940 live 真件 0.1.46 × 引擎 0.1.180）：**读面轮询全绿**——12 任务行 + rev 计数器 15 + 零「暂不可用」+ 任务 6 关联区历史执行记录回读（执行 5335f318 行）；**真回合全链 ✓**——任务 12 执行钮 → 真引擎回合（glm 上游）→ 关联区「执行 bcafe5a8 · 已完成 · 列计数器 16 · turn d546e250」→ CLI get 独立复核 owner≡execution_id（bcafe5a8-f7a7-43af-82b9-063cd8cac9f3）+ result 四字段（final_status completed + revision_after 16）✓。
- pw canon 按 F4 裁定不补跑（零应用码 delta 直证 + ④真回合活体功能覆盖；条件「④ 出红即补跑」未触发——④全绿）。
