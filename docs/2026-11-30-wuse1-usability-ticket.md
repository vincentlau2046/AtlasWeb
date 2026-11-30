# W-USE-1 工单——AtlasWeb 可用性四缺口落波（scope 编码 / token UX / --host / 新建会话）

> 波源：Task #40（用户「希望 atlasweb 可用可交互」后续可用性缺口）四枚，
> 全部由常驻实例（:8940，@atlasharness/atlasweb@0.1.4）实机运维发现：
> ① 绑定硬编码 127.0.0.1（局域网/VPN 不可达）② token/登录交付 UX
> （一次性 + 重启即废 + 裸 401 无恢复指引）③ scope 目录编码与引擎
> sanitizePath 不一致（含点路径会话不可见）④ 无新建会话 UI（空实例
> 死路）。
>
> **授权账**：用户 2026-11-30 亲署「授权」新带（Task #40 可用性波，出稿
> 时点优先级高于挂账池 ⑪〔⑪ 现已由 W-PRT-1 承接在途 @0.1.140 候落码，
> 两波互不阻塞〕）；**带号本工单呈报钉 = AtlasWeb 0.1.5–0.1.9 五版带**
> （L4 带形对称），预排三版：**0.1.5 = V1（③+②）/ 0.1.6 = V2（①）/
> 0.1.7 = V3（④）**，0.1.8/0.1.9 余量备 hotfix，**不外溢 0.1.10+**；
> 授权非跳门（每版仍走 gate + 段 L 全链）。
>
> 对象：AtlasWeb @ **2c088a0**（W-FC-5 落码终态，零版号候已销——本波动
> 源码 bundle 变 = 正常，不承 W-FC-5 字节恒等判据）+ 引擎侧 AtlasCode
> @ 30c33987（**只读对齐，零触**）。
>
> 角色：**出稿 = Atlasweb-F4**（用户 2026-11-30「继续」指令开工单）；
> **判词侧 = atlas-mainline-f4 承接**（角色对调，免自出自判）；审计 =
> Atlas-reveiw（跨 session 通信矩阵每波必送）；落码归 Main；e2e gate =
> 本 lane。版本/发布/npm 操作归 Main。
>
> **审计折入版（Atlas-reveiw 2026-11-30）**：方向 PASS + **必改 1 采 (a)**
> （格 2 token 存活 claim 证伪——auth.ts:74 token 系不透明随机串纯 Set
> 成员判据，--secret-file 只保 cookie；claim 勘正 + §2 腿翻负对照 +
> §5-3 口径补句）+ **建议 4 全采**（fence 双段口径钉 / golden parity
> 实盘取证实时钉运行时 / V3 可见性前提 = ③ 跨切片耦合点显文 / 恢复屏
> 判据 browser 级）+ 注记 6 折入（行位族微勘 / §0-12 措辞 qualify /
> 0.1.5 段 L 带号呈请追认显文 / ⑪ 历史账现势括注 / 引擎编码查询面远期
> 候选登记）。审计行位「upstream :110-111」经 sed 实址复核为 :111-112
> （'--resume' :111 / sessionId :112，票面原值正确，以 grep 实址为准）。

## §0 活码重核（四源逐项实址直证 @2c088a0）

### ③ scope 编码（V1 主体 a）

1. **病面实址**：`e2e/fixtures/installedApp.ts:361`
   `const scopeDir = join(cfgDir, 'projects', workspaceDir.replaceAll('/', '-'))`
   ——仅斜杠转横，点号等非字母数字保留。
2. **文档同误**：`docs/2026-11-25-b12-e2e-gate-wave.md:31`「cwd
   斜杠→短横编码」——R4 统一目录约定显文与 fixture 同误。
3. **引擎真值**（AtlasCode `src/shared/path.ts:89-97`）：`sanitizePath` =
   `name.replace(/[^a-zA-Z0-9]/g, '-')` + 超 MAX_SANITIZED_LENGTH 截断 +
   hash 后缀（Bun.hash 优先 / Node simpleHash 兜底，shared/hash.ts 单一
   事实源）。sanitizePath 为引擎内部 util，**非包导出面**（fixture 仅
   经 node_modules/.bin 消费引擎，R3 pin 形）。
4. **实机直证**：live 实例 ws = `/home/vince/.local/share/atlasweb-live/ws`
   ——引擎落盘目录 = `-home-vince--local-share-atlasweb-live-ws`（点→横
   双横），fixture 式编码 = `-home-vince-.local-share-atlasweb-live-ws`
   （点保留）→ host scope ≠ 引擎 project dir → 会话不可见（turn 仍
   server 端跑完，转录落引擎编码目录）。实例启动脚本已用
   `sed 's/[^a-zA-Z0-9]/-/g'` 对齐绕过（ops 侧已修，产品/fixture 侧病
   面仍在）。
5. **产品侧零默认推导**：launchCli.ts:55-59 `--scope id=dir` 显式注入
   ——npm bin 不计算 scope 编码，病面 = fixture + 文档约定两处，非
   web-host 运行面。

### ② token/登录 UX（V1 主体 b）

6. **机制实勘**（packages/web-host/src/auth.ts）：:64 缺省 TTL 12h；
   :65 unredeemed = 进程内 `Set`；:74 单次兑换 `delete` 即消费；secret
   缺省 = launchCli.ts:123 `randomBytes(32)` 即弃 → **重启 = 新 secret
   → 全部既有 cookie 失效 + 未兑换 token 作废**。
7. **401 面实勘**（httpHost.ts）：:245-258 redeem 路由（cookie 鉴权前），
   :249 无效/已消费 → 401 JSON `invalid or already-redeemed token`；
   :266-268 无凭据 → 401 JSON `unauthorized`（裸 JSON，零人读恢复指
   引）；:259-264 静态面 auth 前机会层（SPA 首载无 cookie 可达）。
8. **SPA 面实勘**（packages/web-code/src/index.tsx:146-157）：connect
   携 launchToken → 失败回退 ambient cookie → 真无凭据**原样 throw**
   （无登录/恢复 UI）。:153-155 注释 = 重入/reload 形已考虑，缺的是
   终端用户恢复指引面。

### ① --host（V2 主体）

9. **绑定实址**：launchCli.ts:146
   `server.listen(args.port, '127.0.0.1', resolve)` 硬编码；parseArgs
   :70 未知参数 throw → 无 --host 入口。
10. **fence 耦合**（packages/web-host/src/fence.ts:24-35）：
    `isLoopbackRequest` = Host 须 loopback + Origin authority 与 Host
    精确一致且 loopback——**仅改 listen 不扩 fence = 非 loopback Host
    全 403**，① 修形必须 bind+fence 同波。S0 协议 §2 = dsh-decided
    loopback trust fence（用户呈批书面）；① 入四源清单即该面扩展的
    授权在案，修形保守形见 §1-V2。
11. **就绪协议**：launchCli.ts:151 恰一行 `{ready,port,token}` 无 host
    字段——V2 若加 host 字段 = additive（消费面自组 URL）。

### ④ 新建会话（V3 主体）

12. **UI 零在**：**无与会话创建同义之命令/UI 面**（五写命令族
    WRITE_COMMAND_TYPES @execution/executionRoutes.ts:35 恰五类
    [turn.submit / turn.cancel / queue.remove / approval.decide /
    follow.resume]，无 session 建命令；createSession* 字面命中系
    createSessionScopeAdapter（web-code:20/:242）/ createSessionHost
    （launchCli:24/:116）异义子串，审计注记 2 qualify）。
13. **upstream 恒 resume**：execution/upstream.ts:108-118 spawn 数组
    `atlas -p <text> --resume <sessionId> --output-format stream-json
    --verbose --approval-channel stream-json`（'--resume' 实址 :111 /
    sessionId :112，cwd = workspaceDir，**无 --scope 注入**——项目落盘
    cwd 推导）——无 no-resume 支。
14. **零写红线**：AtlasCode src/atlascode/web/sessionStoreAdapter.ts
    头注「零写面」——host 直写 transcript 违红线；**正解 = 引擎建**
    （no-resume 首发 turn，引擎落 transcript，result JSON `session_id`
    回读——headless result 消息含 session_id 为既有 wire 字段）。
15. **能力 gate 同族**：`views/Composer.tsx:25` `phase !== 'ready'`
    零渲染（合同 §10 能力关闭 = 纯只读非 disabled 占位；审计注记 1
    行位勘正 :38→:25）——新建按钮同族 capability-gated，execution
    off 实例零渲染。

## §1 修形 spec（三切片，每片独立版 + 独立 gate/段 L）

### V1（0.1.5）= ③ scope 编码 + ② token UX

**格 1（③）**：installedApp.ts:361 编码改引擎等价形——复刻
sanitizePath（非字母数字全→`-` + 同 MAX 截断 + 同 hash 后缀算法）于
fixture 内（跨仓 import 不可，引擎非导出），码注引 AtlasCode
src/shared/path.ts:89-97 为事实源 + 「复刻须随引擎再核」义务。
**golden parity 判别测试**：样本集 {含点路径（live 实例 ws 形）/ 纯
斜杠路径 / 含空格下划线 / 超长路径（>MAX，hash 支）/ 已编码幂等样}，
fixture 编码输出 vs 引擎真值目录名逐字等（引擎侧真值可经
`ATLAS_CONFIG_DIR` 沙箱跑一发 `atlas -p` 落盘目录取证，或直接以
AtlasCode 源函数在 AtlasCode 侧跑 golden 向量出期望值钉入——gate 时
定取证形，判据 = 逐字等）。b12 文档 :31「斜杠→短横编码」勘正为
「非字母数字全→短横 + 超长截断 hash（引擎 sanitizePath 同形）」。

**格 2（②a 持久 secret 选项）**：launchCli 新增 `--secret-file <path>`
——文件 0600 校验 + 内容 ≥16B fail-closed；读入作 LaunchAuth secret，
**存活面 = 已登录 cookie 跨重启**（HMAC 签名密钥持久化；审计必改 1
采 (a) claim 勘正）；**token 面不动**——launch token 系不透明随机串
（auth.ts:69 randomBytes(32)）纯内存 Set 成员判据（:65/:74），**进程
生命周期绑定，重启必作废，与 secret 持久无关**（内存 Set 机制 = 单
次性诚实直证，非缺陷；token 面用户路径由格 3 恢复屏承担）；
**缺省即弃 randomBytes 形零变**；与 --secret 互斥（同给即 throw）。
**格 3（②b 未授权恢复屏）**：SPA 真无凭据 throw 面（index.tsx:157）
改人读恢复屏——说明 + launch token 输入框（提交 = /auth/redeem 重试）
+ 获取新链接指引（重启实例/向运营方索取 = **token 面唯一正解路径**
显文）；401 JSON API 面不动（机器消费面零变）；静态面 auth 前服务不
动（恢复屏本身经静态面可达 = 既有 boot 路径兼容）。

### V2（0.1.6）= ① --host

**格 4**：launchCli 新增 `--host <addr>`（缺省 `127.0.0.1` 零变）；
listen 用 args.host；fence 扩展 = 允许 Host 集合 {loopback 族
（LOOPBACK_HOSTS :10 四形含 [::1]/::1）, args.host 精确值}——显式配
置才扩，未配置 fence 逐字零变。**比较口径双段钉**（审计建议 1，
fence 实勘 :14/:34）：① args.host（裸 IP/localhost）↔ Host 头
（host:port）**去端口 bare 比较**（复用 :14 归一形）② Origin ↔ Host
= **authority 全形含 port 精确一致**（:34 既有形零变）；IPv6 字面
归一（[x]/x 双形）显文。**fail-closed 三则**：非 IP 形主机名拒收
（仅字面 IP/localhost，防 DNS rebinding 面扩大）；**unspecified
地址（0.0.0.0/::）拒收显性报错**（bind 成功但 Host 头永不等于
0.0.0.0 → 全 403 新死路，可用性波不造新死路；报错提示「请指定具体
IP」）；非法形零部分启动。就绪协议 JSON 加 `host` 字段（additive）。
**安全显文义务**（README + --help 文案）：非 loopback 绑定 = HTTP
明文 bearer token/cookie 可经网络嗅探，生产建议 SSH 隧道或反代
TLS；该显文 = S0 loopback trust fence 扩展的随件告知。

### V3（0.1.7）= ④ 新建会话

**格 5**：upstream 增 no-resume 支（新会话首发 turn：spawn
`atlas -p <text>` 无 --resume，cwd = workspace dir）；result JSON
`session_id` 回读 = 新会话 id（引擎落 transcript，**host 零写红线
维持**）；host 新路由 POST /execution/sessions（execution on 才注册，
off = 404 同族）；UI 会话列表「新建会话」按钮（capability-gated：
execution off 零渲染，Composer 同族）；建后列表刷新 + 自动开会话
+ 绑定 workspace。空实例（零会话）首屏 = 新建入口可见（死路销）。
**跨切片前提显文**（审计建议 3 = ③④ 耦合点）：引擎无 --scope 注入
（upstream :108-118 实勘），新会话落盘目录 = 引擎对 cwd 推导的
sanitizePath 编码——**「建后列表可见」隐含前提 = --scope storageDir
编码 ≡ sanitizePath(workspace cwd)**；产品侧零默认推导维持，gate/
部署配置须按引擎编码构 scope（否则腿假红/假绿）。

## §2 判据（gate 预注册，每版独立）

- **V1**：golden parity 全样本逐字等（含点〔live ws 形〕/ 纯斜杠 /
  空格下划线 / 超长 hash 支 / 幂等样）——**取证形钉运行时**（审计
  建议 2）：**实盘取证形为权威**（沙箱 ATLAS_CONFIG_DIR 跑
  `atlas -p` 读实际落盘目录名）；向量形期望值**必须同运行时（Bun）
  跑 AtlasCode 源出**（sanitizePath hash 支 = `Bun.hash(name)` vs
  `simpleHash(name)` 双运行时分叉、hash 输入 = 原串非 sanitized 串、
  MAX_SANITIZED_LENGTH = 200 @path.ts:76——Node 下复刻 simpleHash 即
  错轨，禁）；--secret-file 形重启后**旧 cookie 通** ∥ **旧未兑换
  token redeem 仍 401**（负对照翻形 = 审计必改 1 采 (a)：token 进程
  生命周期正是单次性语义直证）；恢复屏判据 = **browser 级断言**
  （PW：真无凭据载入 → 恢复屏 DOM 在场、非裸 throw 面；curl 级恒
  返同 HTML 系静态面列管，不作呈现判据——审计建议 4）+ token 输入
  重兑换成功（**同进程新发 token**，跨重启形不可达已勘正）；
  **负对照** = 缺省即弃 secret 形重启 cookie 失效维持 / token 重放
  仍 401 / 未配 --secret-file 时行为与 0.1.4 逐字一致；既有 e2e
  全绿 + tsc exit 0（W-FC-5 清零基线不回退）。
- **V2**：缺省（无 --host）既有 e2e 全绿 + fence 行为零变负对照；
  --host 127.0.0.1 显式 = 缺省等价；--host <非 loopback IP> 时
  **Host=该 IP:port 通（显式 port 与默认 port 双样）** / Host=未配
  置值 403 / Origin 跨源 403 / Origin 与 Host authority 全形一致
  通（双段口径腿）；**unspecified（0.0.0.0/::）fail-closed 非零退
  出 + 「请指定具体 IP」提示**；非 IP 主机名拒收；就绪协议 host
  字段 additive 旧消费面无破；非法 host 输入 fail-closed 非零退出。
- **V3**：空实例新建会话 → 首发 turn → transcript 落引擎编码目录
  （session_id 与 result JSON 一致）→ 列表刷新可见可开可续聊；
  **前提显文**（审计建议 3）：gate 配置 --scope storageDir 按引擎
  sanitizePath(workspace cwd) 编码构（③ 耦合点——前提不满足时腿
  显红定性为配置面非产品面）；host 进程零 transcript 写直证（写者
  = 引擎子进程）；execution off 实例新建按钮零渲染 + POST
  /execution/sessions 404；既有 resume 路径零回归（既有执行 e2e
  全绿）。
- **通腿**：每版 registry 制品安装实测（seeded HOME/沙箱 cfg，真实
  ~/.atlas 零触碰）；Δ 枚计对账（§4）；双组织同 tgz 镜像纪律
  （@atlasharness 主面 + @atlaswork 镜像面，本地测试安装走
  @atlaswork）。

## §3 边界

- **跨仓零触**：AtlasCode 仓（引擎）零改——sanitizePath 只读对齐；
  result JSON session_id 既有字段消费零改。
- **零触红线**：sessionStoreAdapter 零写面；token 单次 redeem 语义；
  缺省即弃 secret 形；缺省 bind 127.0.0.1 + fence 未配置零变；
  Composer 能力 gate 合同 §10 语义。
- **触面**：V1 = e2e/fixtures/installedApp.ts + web-host（auth/
  launchCli secret-file）+ web-code（恢复屏）+ docs b12 勘 + 新判别
  测试；V2 = launchCli.ts + fence.ts（+ 就绪协议）+ README；V3 =
  execution/upstream.ts + executionRoutes.ts + httpHost.ts + web-code
  新建 UI + 测试。
- **版本契约**：AtlasWeb 默认只升 0.1.x；W-FC-5 零版号候已销，本波
  每片 bundle 变 = 正常升版。

## §4 Δ 枚计预注册（轻形，落码时实核）

- V1：`replaceAll('/', '-')` 词面 1→0（installedApp）；`--secret-file`
  0→N；恢复屏组件 0→1；b12 旧句「斜杠→短横编码」1→0。
- V2：`'127.0.0.1'` 字面在 listen 调用点 1→0（迁 args.host 缺省值
  定义点）；`--host` 0→N；fence 允许集构造 0→1。
- V3：`--resume` 调用点条件化（恒在 → resume 支在 + no-resume 支
  新增）；`POST /execution/sessions` 路由 0→1；新建按钮组件 0→1。
- carry-over：W-FC-5 tsc exit 0 基线每版复跑不回退。

## §5 审视记录（逐点自决）

1. **切片分版**（②③ 合 V1 / ① 独 V2 / ④ 独 V3）：V1 = 交付/可见性
   UX 小中面同波合版；① 触 S0 信任模型独版独立判据；④ 能力面最大
   独版。替代案「四格一版」弃——信任模型面与 UX 面混版使回滚粒度
   变粗。
2. **① fence 扩展授权面**：S0 loopback trust fence 系用户呈批书面，
   但 ① --host 入四源清单即该扩展授权在案（① 的全部意义即非
   loopback 可达）——自决成立，修形保守（显式配置才扩 + 字面 IP
   fail-closed + 安全显文义务），**报裁项无**。
3. **② token 单次性维持**：单次 redeem 是安全设计非病面；UX 缺口
   由恢复屏 + 持久 secret 选项消解，不碰单次性。多 redeem 窗案弃
   （安全模型倒退）。**口径补句（审计必改 1 连带）**：② 用户面价值
   重述 = cookie 面跨重启（已登录不被重启踢出）；**token 面 UX 由
   格 3 恢复屏承担**（token 进程生命周期 = 内存 Set 机制诚实直证，
   --secret-file 与之无关）。
4. **③ 复刻而非产品 helper**：launchCli 显式 --scope 注入零默认推导，
   病面仅 fixture + 文档——产品侧导出 scope 编码 helper = YAGNI
   （消费面仅 fixture/ops 脚本两处），复刻 + golden parity + 事实源
   码注义务足够；若日后 launchCli 增默认 scope 推导再评 helper。
   **远期候选登记（审计注记 5，不入本波）**：引擎暴露编码查询面
   （如 `atlas debug sanitize-path`）根除跨仓复刻漂移 = 候选。
5. **④ 引擎建而非 host 写**：零写红线不动；no-resume 首发 turn 由
   引擎落 transcript = 唯一合红线形；session_id 回读既有 wire 字段
   零新协议。
6. **带形五版带 0.1.5–0.1.9**：L4 带形对称，预排三版 + 余量备
   hotfix，不外溢 0.1.10+。
7. **判词角色对调**：本工单出稿 = Atlasweb-F4（用户指令），判词侧
   = atlas-mainline-f4 承接——免自出自判，双门独立性维持。
8. **live 实例不随波自动升级**：:8940 用户实例升级时机由用户定
   （波收口后呈升级选项）， ops 侧 sed 绕过在 V1 落地后仍可保留
   （与引擎编码一致即无害）。

## §6 待办链

工单出稿 commit（docs lane @4ec5f3b）→ **Atlas-reveiw 审计**（方向 PASS
+ 必改 1 + 建议 4 + 注记 6，2026-11-30）→ 本折入版 → 审计点核 +
**atlas-mainline-f4 判词**（角色对调）→ 双门齐 → 双信号（Main 落码
V1 + e2e gate）→ 0.1.5 段 L（带授权在案；**呈请时带号显文供用户追
认**——审计注记 3，对称 0.1.140 单版亲署先例）→ lane 自洽腿 + 收口
→ V2/V3 同形串行（带内既定版本自动推进先例）→ 全波收口（Task #40
销 + live 实例升级选项呈用户）。
