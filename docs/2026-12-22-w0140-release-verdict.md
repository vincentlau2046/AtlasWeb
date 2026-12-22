# W-0140 @0.1.40 判定单（gate report）

- 成文：2026-12-22（统点段 L 收口）；回票对象：Atlasweb-F4 + Atlasweb-review
- 判定：**GO**——0.1.40 定版（改钉 engine 0.1.167）发布链全绿，dual-org 已发布在役
  （F4 publish 亲核：integrity 双 org 逐位对 + latest 0.1.40 双回），live :8940
  升级完成，活体探针全绿。
- 工单：docs/2026-12-22-w0140-web-ticket.md（**v0.2**；F4 五件派单 + Codex 复核五腿
  采纳 + 定版改钉裁②在案）

## 1. 候选件（已发布）

- 包：`@atlaswork/atlasweb` **0.1.40** + `@atlasharness/atlasweb` **0.1.40**（双 org）
- tarball sha256：atlaswork = `efed15f95102bc019d09b114c28cf7adb7ad1cd09f9aa9f3dbd685d4862dbe89`
  / atlasharness = `e02256eff522c74fb874ad5020e90cea245b69530d73a27c57acd3af9a986dbe`
  （/tmp/w0140-release/ staging + pack-integrity 双份；镜像纪律 = 双包逐文件 sha
  diff 唯 package.json name 行）
- carrier 块双包同核：`{version: "0.1.167", runtimeSha256: 31cfde30…a49b}`（沿袭核
  @8a4e1be——bump 零触 carrier 源）
- 配对 = **Web 0.1.40 ↔ Code 0.1.167**（定版改钉 4a32671；格I 重签 @1eea486 双腿
  双向探针：upgrade 0.1.167/6af51e6f ↔ downgrade 0.1.166/490a2ca1 前次 upgrade 态，
  docs/2026-12-22-gezi-i-0167-pairing.md）
- commit 链：25806d4（五件）→ f4210c4（R1 安全）→ a1c9eb9（creator 破案）→ 540780d
  （R2 安全）→ 455ca9c（活体收口）→ 53970ad（pin 0.1.166）→ 0f33308/251fb43（格I
  0.1.166 重签）→ dc0a719（五 gate 腿）→ 2026d8a（R3 exactly-once）→ ba7227d
  （Auto/Bypass 活体）→ 4a32671（pin 0.1.167）→ 1eea486/97a9982（格I 0.1.167 重签）
  → 72bd172（bump 0.1.40）→ 8a4e1be（沿袭核）

## 2. 实施面（卡 1-2 + Codex 五腿）

- **卡 1 AC-06 答案通道消费面**（五件全链）：宿主臂（runner/creator 双面 ask 桥
  单例）+ 路由（pending 投影 + 答案 API 域绑定三防）+ AskCard（受控 reducer）+
  去重（引擎重发幂等）+ 脱敏（warn 计数形零载荷）。pw 活体腿 6.5s 全链绿。
- **安全账三轮五发现全修**：R1-HIGH routes 跨工作区 confused deputy（域绑定三防）/
  R1-MEDIUM controller stale（代际+快照）/ R1-MEDIUM no-store / R2-HIGH creator
  预派 sid（'pending-session' 共享 fallback 收口）/ R2-MEDIUM settled 权威
  （exactly-once）+ R3-MEDIUM backpressure 精确形（write false = 缓冲接受零重试）。
- **卡 2 carrier pin 0.1.161→0.1.166→0.1.167**（追加改钉随 W-P40-5 段 L）+ 格I/格J
  双轮重签。
- **Codex 复核五验收腿**（0.1.40 gate 预注册）：a stdin 写失败≠成功（exactly-once
  精确形）/ b 终局实证（tool_result 实收 = 唯一成功判据）/ c 取消+进程亡清理 /
  d fork+并发 / e 三模式 args + **Auto/Bypass pw 活体完整回路双直证**（0.1.167
  模式短路销项：auto 双种子 9.3s + bypass 确认流 9.3s；0.1.166 对照 = 分类器零卡片）。

## 3. 验证面（全绿）

- bun 全仓 **1138 = 1137 pass / 1 skip / 0 fail**（pin 0.1.167 + bump 0.1.40 树；
  格J G2 admitted = true）
- pw canon 全量 **131 passed / 1 skipped / 9.8m**（@0.1.40 发布件安装形——
  **测的=发布的**：canon 消费 efed15f9 tgz co-extract + 0.1.167 引擎件；w0140
  主腿 + Auto + Bypass 三活体腿计入）
- 配对/回滚实测双腿双向探针（真 npm registry 链，0167 报告在案）

## 4. 直验三层（发布后，F4 publish 亲核 + 本 lane 复核）

- **层 1 registry tgz 逐字节**：npm pack 双 org 拉件 sha256 = efed15f9 / e02256
  与 staging 逐位同（零传播窗）
- **层 2 packument integrity 双 org**：`sha512-0GH7voL6…` / `sha512-kE1va6t…`
  与 publish 回执逐位对；latest = 0.1.40 双 org
- **层 3 安装实跑公开面**：隔离安装 → atlasweb --version = 0.1.40 + carrier 块
  0.1.167 + dist/index.html 公开面在位

## 5. live :8940 升级（隔离 HOME 铁律）

- settings 备份 `cfg/settings.json.bak-0140-20261222`（0139 先例形）
- web pkg 0.1.39→**0.1.40**（npm @atlasharness）+ 引擎 -g 0.1.161→**0.1.167**
  （@atlaswork，`atlas --version` 实锚）
- stop→start 重启换件（secret-file 持久 cookie 用户无感——0139 先例形）
- **活体探针**：
  - redeem → cookie 130 字节（HMAC 会话面）
  - 真回合：`hello 请回一个词` → 转录 user+assistant（thinking+text「你好！👋」）
    ——引擎 0.1.167 真回合「在线」
  - **session.model 回显**：`{"status":"resolved","ref":"iff/glm-5.3-flash",
    "source":"user"}`（0.1.39 波新验点沿袭 ✓）
  - **ask 通道三模式抽验**：三模式活体完整回路的确定性判据 = e2e gate 环境
    0.1.167 真件三活体腿（131/0 计入 canon；0.1.166 对照销项形）——live 真上游
    不可脚本化 ask 臂（mock 专有；live ask-proof 回合真模型入 skill 域自由应答
    + Bash/Skill 工具链活 = 引擎链在役旁证）；live asks 表投影活（GET 200 形）
- 引擎进程双实例挂 live 宿主（ATLAS_CONFIG_DIR=live/cfg 隔离 ✓——真实 ~/.atlas
  零触碰）

## 6. 遗留与候派

- §① TaskListPanel 扩展卡（项目列读 face）候引擎读 face（atlas-mainline-f4
  0.1.168 候）段 L 钉形——勘察拟面三裁已采认（F4）
- Auto/Bypass pw 活体回路依赖 W-P40-5 Auto 真路径（0.1.167 已入役）——gate
  复跑清单项已闭合
- 运营面沿袭：glm-5 上游云死（model not found）——live 默认已切 glm-5.3-flash
  （0139 波先例），本波零变
