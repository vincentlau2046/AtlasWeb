# 联测单：AW 0.1.12 host ↔ AtlasCode 0.1.144 `/webui` 真二进制跨仓（W-WEB-1 收口腿）

- 出稿 = Atlasweb-F4（2026-12-06）。执行 lane = atlas-user-e2e（跨产品端到端）；对表方 = AtlasCode 架构实施Main（AC-T1 实现面）+ atlasweb-main（AW-T1 实现面）。
- **时点**：AW 0.1.12 段 L 后对**候选冻结件**先跑（候选已双 counter GO：sha256 `dbfc1c8a…`）；发布讫对 registry 实拉件复核一次。AC 侧 = AtlasCode **0.1.144** 发布件（`/webui` 已 shipped，AC-T1 gate PASS）。
- **铁律**：真二进制双仓，禁源码宿主回退；隔离 prefix + scratch HOME（零触真实 `~/.atlas` 与 live :8940 正式实例——live 仅只读面外）；token/controlToken 零回显（grep -c 形）；转录零写。

## §0 目的

验证「AC `/webui` 复用运行中 AW host」全链：AW 侧写 `control.json`（0600）+ mint 端点 → AC 侧发现/探活/铸 token/开浏览器 → 同一 host 会话面可见。两仓各自 gate 已闭（AC-T1 注入 deps 单测；AW-T1 pw L1-L4），本单补**真二进制交界面**。

## §1 被测件与装配

- AW：`/tmp/wwb1/t5-release/atlaswork-atlasweb-0.1.12.tgz`（sha256 `dbfc1c8a329cf0dcc5f83e6a47c0e110f57a214262df7cf9286aebbd5662b062`）安装至隔离 prefix；bin = `<prefix>/node_modules/.bin/atlasweb`。
- AC：AtlasCode 仓 0.1.144 构建的 CLI（TUI）真件；`/webui` 命令（`src/tui/commands/webui/webui.ts`）。
- **storageDir 对表钉（跨仓契约，逐字）**：`storageDir = <projectsDir>/<sanitizePath(cwd)>`；`control.json = <storageDir>/.atlasweb/control.json`（**scope 目录位**，非 ATLAS_CONFIG_DIR 位——mainline-f4 注记对表）。AW 侧 spawn 面 `--scope main=<storageDir>` 与 AC 侧推导必须逐字同值；联测以「AC 以 cwd=X 执行 → AW scope main 目录 == AC storageDir(X)」为装配判据。

## §2 判据对表（两仓合同逐字，J 腿断言源）

```
control.json: {v:0, port:int, host:'127.0.0.1', controlToken:43 字符 base64url, pid:int, startedAt:ISO}
             文件 mode 0600；写面原子（tmp+rename）；shutdown pid 自证删
探活:        GET /api/version → 401 ∧ body.error === 'unauthorized'（才算 live）
mint:        POST /auth/launch-token，头 x-atlasweb-control: <controlToken> → 200 {token}
             缺头/错值 → 401 {"error":"unauthorized"}（同形）
URL:         http://127.0.0.1:<port>/?token=<enc>&session=<sid>；客户端 takeLaunchToken 后 URL token 剥除
复用分支:       missing/malformed/dead/假活 → spawn 支；v∉{0} → 不 spawn、零文件触碰、升级 hint
spawn argv:  [bin, --port, 0|<n>, --scope, main=<storageDir>, --execution,
              --workspace, main=<cwd>, --actor-id, <id>, --cli-path, <engineCli 绝对可执行>,
              --session-ttl-ms, 2592000000]；--readonly → 剥 execution/workspace/actor-id/cli-path
版本闸:       bin --version 数值元组 ≥0.1.12（禁字典序）
ready 线:    AW stdout 一行 {ready:true, port, token, host}；AC 读 token 即弃（零回显零落盘）
```

## §3 腿（J1-J8；RED 腿名单 = 执行判据）

- **J1 复用正腿**：预启 AW 0.1.12 host（fixture scope=AC cwd 映射 storageDir，control.json 就位）→ AC TUI 会话执行 `/webui` → 输出含 `Reused running atlasweb host.` + `http://127.0.0.1:<port>`；**mint 实态 200**（AW 日志后向断言）；openBrowser 捕获 URL 形 `?token=<enc>&session=<sid>` → 用该 URL 开页面（e2e 浏览器）→ URL token 剥除 + 会话面可达 + cookie 面 `GET /sessions` 200。
- **J2 spawn 支**：同 storageDir 无 control.json → `/webui` spawn 新 host → argv 逐字断言（`--cli-path` 实绝对且 X_OK；`--scope main=<storageDir>` ≡ AC storageDir）→ ready ≤15s → control.json 轮询出 → mint → open；**AC TUI 退出后 host 存活**（detached+unref；pgid 独立），由清理步 SIGTERM。
- **J3 v∉{0}**：预置 `v=1` control.json → 输出 unsupported 升级 hint，**不 spawn**，文件字节前后 sha256 恒等（零触碰）。
- **J4 pid 死**：control.json `pid` 指向不存在进程 → 落 spawn 支（不误用死实例）。
- **J5 探活假活**：storageDir 指向第三方裸 401 端点（无 `body.error==='unauthorized'`）→ 不铸 token（无带头发射），落 spawn 支。
- **J6 版本闸 RED**：`ATLAS_WEBUI_BIN` 指 <0.1.12 假 bin → 升级 hint 且零 spawn、零 mint。
- **J7 readonly**：`/webui --readonly` spawn argv 恰剥四旗（execution/workspace/actor-id/cli-path）。
- **J8 token 卫生**：AC 输出/stderr/落档零 launch token/controlToken 字面（`grep -c` = 0）；AW host 日志零 token 行（grep -c 形取面）。

## §4 执行面（atlas-user-e2e lane）

- 真二进制；隔离 prefix ×2（AW 安装 prefix、AC 构建件）；scratch HOME；TUI 以 PTY 驱动 `/webui`（send-keys/capture-pane），浏览器 open 以替身钩捕获 URL（实现面 e2e 自定——openBrowser 副作用面 e2e 可注入 `BROWSER` 替身或等价捕获），页面腿用 playwright 开捕获 URL。
- 清理：双 host 组杀（pgid 形）；tmp 目录归零；不触 live :8940。
- 仪器：每腿 PASS/FAIL 行 + 汇总；失败腿附 stderr 尾（token 掩面后）。

## §5 挂账与风险

- AC TUI PTY 驱动环境形差（bun/node 双栈 PATH 归一自决）；spawn host 常驻 = 泄漏面风险 → 清理步必达（pgrep -g 组灭验证）。
- 页面面断言窄口径（URL 剥 token + 会话可达）；深层 UX 由既有 pw 面覆盖，本单不重测。
- 对表钉：以 AC 仓 `webui.ts` 现行实现为准；若 AC 侧 storageDir 推导与 §1 不一致 = 联测 RED 回票两侧（不是本单解释空间）。
- **勿加断言**（AC 对表回票 2026-12-06 补）：AC `classifyControl` 对 `host`/`startedAt` 零核、`controlToken` 仅核非空串（43 字符 base64url 形由 AW 写面保证）——判定单 §8-3 宽容面注记；J 腿**不得**设「AC 拒收异形 host/startedAt」类断言（AC 零消费不拒收）。