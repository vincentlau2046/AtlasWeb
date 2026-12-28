# AtlasWeb 0.1.53 发布判定单（2026-12-28——Atlasweb-F4 发布托管）

- 形制：**直推期形**（用户侧 Codex 实施 + 用户发布令；发布托管 = Atlasweb-F4）
- 判定：**发布成功——`@atlaswork/atlasweb@0.1.53` 在役**（2026-12-28 21:5x，一次过）

## 发布链

1. **实施**：PR #4「AtlasWeb 0.1.53 工作台布局与审批交付」（squash @930dd14，六 commit 内容：workbench 布局 + 投递导航 + 验证账；46 文件 +799/-320）——用户侧合入 main 并 tag `v0.1.53` @930dd14（bump-即-tag 已在位）。PR #3（f64b928）档案归置随行。
2. **发布门**：合并树全仓 bun **1414 pass / 1 skip / 0 fail**（46.8s，双跑一致；候选树与发布树各一）。
3. **制件**：`scripts/build-npm-package.ts --name @atlaswork/atlasweb`（单组织指令面；默认 @atlasharness 名域弃用）→ tgz sha256 `8db74d1b…`。
4. **发布**：tgz 直传形（registry 字节 ≡ 候选件，零 D-8 repack 差）`npm publish ./build/atlaswork-atlasweb-0.1.53.tgz --access public` → 一次过。
5. **registry 直验**：endpoint 直拉发布件 sha256 = 候选件 sha256 逐字节同（**REGISTRY-EQ-CANDIDATE**）；dist.integrity = `sha512-RwU+Vnuy…`（npm 元数据传播窗内元数据面延迟，tarball 端点即时在役——已知仪器课再证）。
6. **格I**：免重签（Web-only bump，carrier pin = AtlasCode 0.1.181 不变，attestation carrier 锚 0.1.180↔0.1.181 沿袭）。
7. **格J**：四刷+一 = gezi-refresh env 形 stamp（hostPass 1412→**1414** @930dd149，写后自验 satisfied，suites 1414/0+139/0）。
8. **SRI**：`docs/sri/v0.1.53.md` 订正为发布件值（预置稿 5fd4f4df 构建形 → 发布件 8db74d1b 为唯一权威）。

## Token 事件（发布唯一阻碍与解法）

- 新 npm token（Publish 型）发布即 **EOTP**（401 OTP required，npm 日志直证）——用户无法过 2FA。
- 解法 = **C 路**：用户自密码管理器提供老 token（**Automation 型**，免 OTP = 历史 0.1.46–0.1.52 全链发布同型本体）。
- 装机按单源纪律：`~/.ssh/npmjs-atlas-token.txt`（600）单源重写 → 文件引用 sed 刷 `~/.npmrc` + `~/.ssh/npmrc-atlas` → 哈希对表 + `npm whoami` 在役验证。新 2FA token 不落盘（单源纪律；值存会话档候选）。制度沉淀 = memory `npm-token-file-discipline`。
- 残留扫描：`npm_` 串仅三预期面（txt + 双 rc），零杂散副本。

## 登记

- **O1 [观测项]** 同 commit（930dd14）构建非确定性：Codex 本地构建 `5fd4f4df…` vs 本机发布构建 `8db74d1b…`——候选打包器时间戳/路径嵌入疑因；发布件以 tag+registry 逐字节验证为权威，复现性观测候后续波。
- **O2 [仪器课再证]** npm 元数据（packument/view）传播窗滞后于 tarball 端点在役——registry 直验主用 endpoint 直拉形（0.1.48/0.1.51 后第三次实证）。
- **O3 [SRI 稿序]** 直推形 SRI 预置稿的构建哈希 ≠ 发布构建哈希——SRI 订正步（发布件值覆盖）为直推发布链常置步登记。
- **回退演练**：Codex 侧已在隔离工作区演练（0.1.52 重开同配置/会话/工作区，转录与交付文件字节不变，Code 全程 0.1.181）——SRI 回退节在档。

## live 姿态

:8940 用户实例升级候用户直键（0.1.53 × Code 0.1.181 配对件已备；本 lane 不触 live 进程）。

## 事后审视

直推形（先例 0.1.29–0.1.37）：本判定单为发布账；逐面核候选用户启动。lane 暂停令维持（本发布 = 用户直接指令，暂停令对该单指令让位）。
