# W-WEB-1 工单（备稿 v0）：/webui 零授权 + CLI↔Web 会话绑定

出稿 = Atlasweb-F4（2026-12-06）。**状态 = 备稿，未开工**——候 Atlas-reveiw 波前审计折入 → 双信号（AtlasCode 侧先行并行；AtlasWeb 侧 0.1.12 候 0.1.11 收口放行）。
**波位**：AtlasWeb **0.1.12**（host 控制面）；AtlasCode 侧 `/webui` 命令随其 lane 排期（版本带 0.1.141–0.149 覆盖）；跨产品 e2e = atlas-user-e2e 委托。
**用户原话（产品规划，2026-12-03）**：「/webui 零授权」+「会话启动关联」(a) CLI↔Web 绑定（两面之 (b) 派生已落 0.1.11 W-DLV-1）。
**授权面**：规划带全版授权 + 夜间全权（同 W-DLV-1 头注）；授权非跳门；publish 分类器停点候用户亲键照常。

## §0 活码重核（AtlasWeb @89e549b / AtlasCode @3afdccdc，0.1.143）

1. **浏览器面全备，零新增 client 工程**：AtlasWeb client 已支持 `?token=` 自动兑换（`apps/atlasweb/src/main.tsx:35/:135` → `GET /auth/redeem`）与 `?session=` 深链（main.tsx:62/:102 → `initialSessionId` → openTarget，`packages/web-code/src/index.tsx:223-230`）。**/webui 所需 = 打开形 URL**，client 零改动。
2. **host 启动契约既设**：launchCli args（`--port/--scope id=dir/--execution/--workspace/--actor-id/--session-ttl-ms/--host`，launchCli.ts:65-90）；ready 线一行 JSON `{ready, port, token, host}`（launchCli.ts:~232）；launch token 单次兑换（auth.ts:73-79，redeem-exactly-once）；cookie HMAC + TTL；loopback/Host/Origin fence 全局罩（httpHost.ts:242 区）。
3. **缺三件（本工单 AW 侧工作面）**：① **运行中 host 的 token 再铸造面**——现 token 只在启动时经 ready 线发一次，重复 `/webui` 无法复用同实例（每次都得 spawn 新 host）；② **control 发现文件**（复用路径）；③ **`--version` 与 `--cli-path` 旗**（版本闸 + 引擎版本对齐）。
4. **sidecar 先例**：host 自有命名空间 = `<scopeDir>/.atlasweb/`（sessionSidecar.ts:17-18，原子写 tmp+rename :83-88；转录零触碰红线内）；**注意** `writeFileSync` 默认 0644 → control 文件须显式 0600。
5. **AtlasCode 侧零 web 依赖**（package.json 无 atlasweb 引用）：/webui 走 PATH + env 覆盖 + 安装 hint，不新增包依赖。
6. **AtlasCode 侧组件先例**：命令注册 = `src/tui/commands.ts` import 表 + `commands/<name>/index.ts` `{type:'local-jsx', name, description, argumentHint, load}`（`commands/ide/index.ts` 直证）；浏览器打开 = `src/tui/utils/browser.ts:45 openBrowser(url)`；projects 根 = `join(getAtlasConfigHomeDir(), 'projects')`（`tui/utils/sessionStorage.ts:196`），每 cwd 子目录 = sanitizePath 编码（既设仪器先例）；当前 session id 于命令上下文可达（实施时点核 hook 名）。
7. **scope 语义**：`--scope main=<dir>` 的 storageDir = **含 `<uuid>.jsonl` 转录的项目目录**（web-host test 用法直证：`scopes:[{scopeId:'main',storageDir:dir}]`）；engine 项目目录 = `<configHome>/projects/<sanitizePath(cwd)>` → /webui 传此即让 Web 列表 ≡ CLI 该项目会话。

## §1 范围

- **AW-T1（AtlasWeb 0.1.12）host 控制面**：
  - `control.json`：启动时写 `<scopeDir>/.atlasweb/control.json`（每 scope 一份，同 token），形 `{v:0, port, host, controlToken, pid, startedAt}`；**0600 + 原子写**；shutdown 删除；损坏/异形 → 忽略（fail-open 无此面）。
  - `POST /auth/launch-token`：请求头 `x-atlasweb-control` ≡ controlToken（`timingSafeEqual` 常量时间）→ 200 `{token}`（复用 `auth.issueLaunchToken()` 单次 token）；其余一律 401（缺头/错值/缺 control 面）。fence 全局罩沿用；不设 rate-limit（单用户本机，记账）。
  - `--version` → stdout 单行 semver，exit 0。`--cli-path <path>` → upstream `cliPath`（缺省 `'atlas'`；upstream.ts:82 选项既设，launchCli 未暴露）。
- **AC-T1（AtlasCode /webui 命令）**：`/webui [--readonly] [--port <n>] [--actor-id <id>]` 行为 = 解析 storageDir（configHome/projects/sanitizePath(cwd)）→ control 复用（读文件 → GET `/api/version` 探活：预期 401 即 live → POST `/auth/launch-token` → 得 token）→ 失败自动落 spawn（`--port 0 --scope main=<storageDir> --execution --workspace main=<cwd> --actor-id <user> --cli-path <argv[1]> --session-ttl-ms 2592000000`；ready 线 ≤15s）→ `openBrowser('<base>/?token=<t>&session=<sid>')`；terminal 打印无 token 的 URL + session8。错误面 fail-closed 明示（atlasweb 缺席 → `npm i -g @atlaswork/atlasweb` hint；`--version` < 0.1.12 → 升级 hint；ready 超时 → 杀子进程 + 报错）。
- **e2e（委托 atlas-user-e2e）**：TUI 真会话 → `/webui` → 浏览器 URL 兑换 → Web 会话面 ≡ TUI 会话（同一 transcript）→ Web 发回合 → TUI 侧转录增长（双向可续）。
- **非范围**：跨机/反代面（loopback 铁律不动）；多实例主动收割（记账）；cookie 长期化改造（TTL 旗既设）。

## §2 契约钉（两仓逐字对齐；偏差须工单回票）

```
// control.json（0600，原子写 tmp+rename，同目录）
{ v: 0, port: <int>, host: '127.0.0.1', controlToken: <base64url 32B>,
  pid: <int>, startedAt: <ISO8601> }

// POST /auth/launch-token        （fence 全局面照旧）
请求头: x-atlasweb-control: <controlToken>
200: { token: <string base64url> }          // 一次性，redeem-exactly-once
401: { error: 'unauthorized' }               // 缺头 | 错 token | control 面缺席

// GET /api/version —— 探活面即用（未认证恒 401 {error:'unauthorized'}）
// 判定：HTTP 层可达且 JSON 401 ⇒ host live（零新探针端点）

// atlasweb --version   → stdout '<semver>\n'（如 0.1.12），exit 0
// atlasweb --cli-path <path> → upstream cliPath 透传（spawn argv 用）

// AtlasCode /webui spawn argv（逐字）：
//   [<atlaswebBin>, '--port', '0', '--scope', 'main=<storageDir>',
//    '--execution', '--workspace', 'main=<cwd>', '--actor-id', <actorId>,
//    '--cli-path', <engineCli>, '--session-ttl-ms', '2592000000']
//   --readonly 在场 → 剥 --execution/--workspace/--actor-id/--cli-path
// 浏览器 URL：`http://127.0.0.1:<port>/?token=<t>&session=<sid>`
```

**复用算法（AC 侧，顺序即规范）**：读 control.json（缺失/坏形/pid 死 → spawn）→ `GET http://127.0.0.1:<port>/api/version`（≤1.5s；非 401 JSON → spawn）→ `POST /auth/launch-token`（401 → spawn）→ openBrowser。**版本闸**：spawn 前 `atlasweb --version` ≥ 0.1.12（复用路径同样先核——旧件无 control 面自然落 spawn 且版本闸拦）。

## §3 gate 形预注册

- **AW unit**：control.json 原子写 + 权限 0600 + shutdown 删除 + 坏形忽略；launch-token 端点四态（缺头/错值 401、正确 200、token 兑换单次 + 复用新 token 单次）；`--version` 输出形；`--cli-path` 透传（假 spawn argv）。
- **AW pw（wweb1-control.pw.ts）**：真候选件启动 → control.json 0600 在位 → 直接 POST mint → redeem → cookie 面 `/sessions` 200；deep link `?token&session` 端到端开至该会话。
- **AC unit**：storageDir 推导；复用算法四分支（缺文件/尸 port/坏 token/成功）；spawn argv 逐字；ready 超时杀子；--readonly 剥旗；openBrowser URL（seam 注入）。
- **AC e2e（委托）**：如上 §1；真两产品、单机 loopback。
- 准绳/家规：两仓各自 bun 全仓 0 fail + pw canon 底座零回归；日志落 `.superpowers/sdd/2026-12-0?-wweb1/logs/`；判定单落盘 + 双 counter 前置段 L；AtlasWeb publish 分类器停点候键。

## §4 审视记录（逐点自决；报裁项 = 零）

| # | 自决 | 理由 |
|---|---|---|
| 1 | control 端点形（非法长寿命文件凭据 / cookie 复用） | token 单次可审计、零新 cookie 语义；复用 = 每次 mint 新一次性 token |
| 2 | control.json 落 `.atlasweb/`（sidecar 先例） | 转录零触碰红线内既有命名空间；0600 + 原子写 + shutdown 删 |
| 3 | AtlasCode 零新增依赖（PATH + env + 安装 hint） | 包体/供应链最小面；版本闸靠 `--version`（0.1.12 新增） |
| 4 | /webui 默认全执行（--execution），--readonly 备选 | 用户主诉求 = Web 可用（可续聊）；只读当降级选项 |
| 5 | 多实例不主动收割（后启动覆写 control 文件） | 跨进程管辖出范围；失联实例退化为「下次再 spawn」，记账 |
| 6 | `--cli-path` = 调用方 argv[1] | Web 回合所用引擎 ≡ 创建会话的引擎（版本对齐） |
| 7 | 探活用 `/api/version` 401 判定 | 零新端点；401 响应即「host 活着且 fence 在」双证 |
| 8 | e2e 归 atlas-user-e2e（跨产品委托） | 归属裁定既设（内部闭环仅端到端委托） |
| 9 | AtlasWeb 0.1.12 先行发布，AC 侧随其 lane | 契约提供方先行；AC 件按已发布 AW 0.1.12 验证 |

## §5 风险与红线

- 新端点 = 新授权面：仅「持 controlToken 者可 mint 登录 token」；controlToken 落盘 0600、never log、never 走 ready 线；401 面统一无差分描述。
- `control.json` 写入必须绕开一切静态/文件服出面（.atlasweb 非 UI 资产、ext json 不在 /api/file 白名单）。
- AC spawn 的子进程生命周期：宿主独立存活（断 TUI 不退）；shutdown 归 AC（TUI 退出不杀 web host——语义 = 「Web UI 常驻」；杀面走既有 host SIGTERM）。
- 版本错配：旧 AW 无 `--version` → 明确升级 hint（不静默 spawn）。
- 旧 ready 线 token 仍会出现在 AC 派生子进程 stdout——AC 读毕即弃，不落盘不回显。