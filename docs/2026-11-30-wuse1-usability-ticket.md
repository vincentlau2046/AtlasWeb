# W-USE-1 工单——AtlasWeb 可用性四缺口落波（scope 编码 / token UX / --host / 新建会话）

> 波源：Task #40（用户「希望 atlasweb 可用可交互」后续可用性缺口）四枚，
> 全部由常驻实例（:8940，@atlasharness/atlasweb@0.1.4）实机运维发现：
> ① 绑定硬编码 127.0.0.1（局域网/VPN 不可达）② token/登录交付 UX
> （一次性 + 重启即废 + 裸 401 无恢复指引）③ scope 目录编码与引擎
> sanitizePath 不一致（含点路径会话不可见）④ 无新建会话 UI（空实例
> 死路）。
>
> **授权账（判词 §8.3 直查定谳后改述，2026-11-30）**：本机全 transcript
> 穷举（projects+jobs 双面；判词方法 + 出稿侧独立复核双边确认）**无
> 用户「授权」亲署在案**——今日亲键消息全扫零「授权」字样、零带号；
> 出稿侧旧记「已获亲署『授权』」系问题用语被上下文摘要误归用户回答
> （根因已定：该句系出稿侧问题原文），随判词勘正。在案真面 = 波源工作
> 单（02:42Z「我希望atlasweb是可以使用的，可以交互的」= 波内容授权基
> 础充分）+ 落码建制（15:09/15:12Z 落码归属裁定）。**带号呈报钉 =
> AtlasWeb 0.1.5–0.1.9 五版带**（L4 带形对称），预排三版：**0.1.5 =
> V1（③+②）/ 0.1.6 = V2（①）/ 0.1.7 = V3（④）**，0.1.8/0.1.9 余量备
> hotfix，**不外溢 0.1.10+**；**0.1.5 段 L 前置新鲜亲署 = 硬门**（带号
> 显文供亲署追认，对称 0.1.140 单版亲署先例；带仅授发布步不授波内容；
> 授权非跳门——每版仍走 gate + 段 L 全链）。波内容推进（落码/gate）不
> 受阻——波源工作单在案。现势括注：W-PRT-1 已全链收口（master
> aa801cad 三源；0.1.140 双 org 发布 + SRI b361e0c0；⑪⑩ 销、现役池
> ⑱ 独苗），两波互不阻塞。
>
> 对象：AtlasWeb @ **2c088a0**（W-FC-5 落码终态，零版号候已销——本波动
> 源码 bundle 变 = 正常，不承 W-FC-5 字节恒等判据）+ 引擎侧 AtlasCode
> @ 30c33987（**只读对齐，零触**）。
>
> 角色：**出稿 = Atlasweb-F4**（用户 2026-11-30「继续」指令开工单）；
> **判词侧 = atlas-mainline-f4 承接**（角色对调，免自出自判）；审计 =
> Atlas-reveiw（跨 session 通信矩阵每波必送）；**落码归 atlasweb-main
> （用户 2026-11-30 亲键 15:09/15:12 裁定，transcript 直查在案；AtlasCode
> session 仅配合/联合测试时介入）**；e2e gate = 本 lane；版本/发布/npm
> 操作随实施归 atlasweb-main。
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
   hash 后缀；**hash 支运行时随引擎消费形**——npm bin shebang
   `#!/usr/bin/env node`（判词必改 1 直证 + 出稿侧独立复现：全局 atlas
   bin 实读 `#!/usr/bin/env node`）→ 实跑 djb2/simpleHash（
   `|djb2Hash(name)|.toString(36)`，shared/hash.ts 单源，头注自证「跨
   运行时确定性（区别于 Bun.hash 的 wyhash）」），**非 Bun.hash**。
   sanitizePath 为引擎内部 util，**非包导出面**（fixture 仅经
   node_modules/.bin 消费引擎，R3 pin 形）。**事实源钉 = path.ts:89-97
   〔项目目录落盘消费形〕**——仓内 sanitizePath 另有 TUI 第二拷贝
   src/tui/utils/sessionStoragePortable.ts:344/366（sessionStorage 面），
   **勿引**（判词微注记 1）。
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
**src/shared/path.ts:89-97** 为事实源（勿引 TUI 拷贝
sessionStoragePortable.ts:344/366） + 「复刻须随引擎再核」义务。
**golden parity 判别测试**：样本集 {含点路径（live 实例 ws 形）/ 纯
斜杠路径 / 含空格下划线 / 超长路径（>MAX，hash 支）/ 已编码幂等样}，
fixture 编码输出 vs 引擎真值目录名逐字等。**取证形钉运行时（判词必
改 1 反转后终形）**：实盘取证形为权威（沙箱 `ATLAS_CONFIG_DIR` 跑
`atlas -p` 读实际落盘目录名）；向量形期望值 = djb2/simpleHash 形
——**node 运行时跑 AtlasCode 源出，或按 shared/hash.ts djb2 十行纯
JS 精确复刻**（跨运行时确定性恰为其设计目的）——**引擎消费形即 node
（npm bin shebang `#!/usr/bin/env node`），Bun 向量与实盘在 >MAX 样
本必冲突**；影响面仅 >MAX 超长样本（≤200 样本 replace 形双运行时同
值，含点/纯斜杠/空格/幂等四样本不受扰）。b12 文档 :31「斜杠→短横
编码」勘正为「非字母数字全→短横 + 超长截断 hash（引擎 sanitizePath
同形）」+ **:32 邻行探针加现势括注**（「--resume 成功」成立域 = 无点
号路径——replaceAll 与 sanitizePath 于无点路径同形，fixture 形普适性
已被 live 含点路径证伪，防后世以探针行反引旧约定；判词微注记 2）。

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
  空格下划线 / 超长 hash 支 / 幂等样）——**取证形钉运行时（判词必改
  1 反转后终形）**：**实盘取证形为权威**（沙箱 ATLAS_CONFIG_DIR 跑
  `atlas -p` 读实际落盘目录名）；向量形期望值 = djb2/simpleHash 形
  ——**node 运行时跑 AtlasCode 源出，或按 shared/hash.ts djb2 十行纯
  JS 精确复刻**（hash 输入 = 原串非 sanitized 串、MAX_SANITIZED_
  LENGTH = 200 @path.ts:76；引擎消费形 shebang = node，**Bun 向量与
  实盘在 >MAX 样本必冲突**；影响面仅 >MAX 超长样本，≤200 样本双运行
  时同值）；--secret-file 形重启后**旧 cookie 通** ∥ **旧未兑换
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

工单出稿 @4ec5f3b → **Atlas-reveiw 审计**（方向 PASS + 必改 1 + 建议
4 + 注记 6）→ 审计折入 @9db2d1d → 审计点核 **PASS，审计门锁定
9db2d1d** → **atlas-mainline-f4 判词 §8**（角色对调）= **PASS**（必改
2 件 + 微注记 2 件 + §8.5 顺手勘 a/b）→ **本判词折入版**（判词全文
文末）→ **双门齐** → 双信号（**落码 V1 → atlasweb-main** + e2e gate）
→ 0.1.5 段 L ——**前置新鲜亲署硬门**（判词 §8.3：带号显文呈请候用户
亲键，对称 0.1.140 单版亲署先例；fail-closed）→ lane 自洽腿 + 收口
→ V2/V3 同形串行（带内既定版本自动推进先例；每版发布步仍候带内亲
署形）→ 全波收口（Task #40 销 + live 实例升级选项呈用户）。

---

**§8 判词折入注记（Atlasweb-F4 出稿侧，2026-11-30）**：以下为判词留档逐字（源 /home/vince/.claude/jobs/9d1c80df/tmp/wuse1-verdict-s8.md，sha256 da7bf6a9314fdfeb5d4dfc37725d315f56584e41c648913b45932d4041615389，68 行）；出稿侧折入点核：必改 1 物理基础独立复现（全局 atlas bin shebang `#!/usr/bin/env node` 实读 + shared/hash.ts 头注「跨运行时确定性」直证）、必改 2 授权穷举双边确认（331 条亲键消息全扫零今日「授权」+ 02:42Z 波源原文逐字对表 + 误记根因定位：问题用语被摘要误归回答）、微注记 1/2 实址复核（sessionStoragePortable.ts:344/366 / b12 :32 邻行）。必改 2 件 + 微注记 2 件已折入正文（头注授权账+角色行 / §0-3 / 格 1 / §2-V1 / §6）。

**段 L 亲署实证（2026-12-01，发布带开启）**：用户亲键原话「**已经规划中的版本全部授权。根据节奏自己发布就可以了。**」释义钉（Atlasweb-F4）：授权面 = **AtlasWeb 0.1.5–0.1.9 五版带**（预排 0.1.5=V1 / 0.1.6=V2 / 0.1.7=V3；0.1.8/0.1.9 余量热修；**不外溢 0.1.10+**）；节奏 = lane 自排（既定版本自动推进先例）。**授权非跳门维持**：每版仍走 gate+段 L 链，带只授发布步。发布步纪律：消费件 = anchor-archive 双件（0.1.5 = atlasharness 64e1fbe4 / atlaswork d27fa4da，禁重建禁喂现盘件）；npm publish 双 org（token 临时 npmrc 用毕删）；origin push + 回执；回票面 = registry dist.shasum/integrity + 双 org round-trip + npm view 同值；SRI 留档 docs/sri。

---

# W-USE-1 工单 §8 判词（atlas-mainline-f4 承接，角色对调，2026-11-30）

**对象**：折入版 @9db2d1d（AtlasWeb main==origin==9db2d1df 三源同值实勘）；码面 @2c088a0；引擎侧只读对齐钉 @30c33987。
**方法**：折入变更面逐项独立源级实勘（不背书出稿/审计结论，全部锚点自跑探针）+ 判据/Δ 预注册可判性复核 + 带账核 transcript 直查（用户亲键面穷举）。

## §8.1 锚实勘（§0 十五点全组 + 引擎支撑锚）

| 锚 | 实勘 | 判 |
|---|---|---|
| ③-1 installedApp.ts:361 `replaceAll('/', '-')` | 逐字在场 | ✓ |
| ③-2 b12:31「斜杠→短横编码」 | 在场（邻行见微注记 2） | ✓ |
| ③-3 引擎 sanitizePath path.ts:89-97 + MAX=200 @:76 | 逐字；djb2Hash 单源链 path.ts:20 `import { djb2Hash } from './hash'` → shared/hash.ts | ✓ |
| ③-4 live 落盘 `-home-vince--local-share-atlasweb-live-ws` | `~/.local/share/atlasweb-live/cfg/projects/` 实存实读 + ops sed :13 实读 | ✓ |
| ③-5 launchCli:55-59 --scope 显式注入 | 逐字 | ✓ |
| ②-6 auth.ts :64 12h / :65 Set / :74 delete 即消费 + launchCli:123 randomBytes(32) | 逐字 | ✓ |
| ②-7 httpHost :245-258 redeem / :249 401 / :259-264 静态机会层 / :266-268 401 | 逐字 | ✓ |
| ②-8 index.tsx :146-157 真无凭据原样 throw | 逐字 | ✓ |
| ①-9 listen :146 硬编码 + :70 unknown throw + :151-152 就绪无 host | 逐字 | ✓ |
| ①-10 fence :24-35 isLoopbackRequest | 逐字（:14 去端口 bare + :34 authority 全形——折入双段口径与实址一致） | ✓ |
| ④-12 五写命令族 executionRoutes.ts:35 恰五类 | 逐字 `['turn.submit','turn.cancel','queue.remove','approval.decide','follow.resume']`；createSession* 异义子串 qualify 实址全对（web-code:20/:242 + launchCli:24/:116） | ✓ |
| ④-13 upstream :108-118 恒 resume（'--resume' :111 / sessionId :112）+ 无 --scope 注入 | 逐字 | ✓ |
| ④-14 零写头注 | sessionStoreAdapter.ts:12「零写面；不默认回落 HOME…」 | ✓ |
| ④-15 Composer `phase !== 'ready'` | **实址 views/Composer.tsx:25**（折入 :38→:25 勘正正确） | ✓ |
| ④-14 支撑：result session_id wire 字段 | AtlasCode src/cli/print.ts:755/1827/1872 | ✓ |

## §8.2 判词独立发现

**必改 1（判据面）——golden parity 运行时钉反向。** 折入版格 1/§2-V1「向量形期望值必须同运行时（Bun）跑 AtlasCode 源出……Node 下复刻 simpleHash 即错轨，禁」与引擎消费形实证相反。实证链四条：
(a) e2e 引擎真体 = spawn 按名 `atlas`（installedApp.ts:338-339 注释自证 + upstream.ts:97 缺省 `'atlas'`），PATH 前置 `node_modules/.bin/atlas` → 符链 `../@atlaswork/atlascode/dist/cli.js`（0.1.131 pin）**实读 shebang `#!/usr/bin/env node`**；
(b) live 实例 = 全局 atlas 0.1.139 npm bin 同 shebang 形；
(c) 故引擎 hash 支（>MAX 样本）实跑 = **simpleHash = |djb2Hash(name)|.toString(36)**（shared/hash.ts 单源，头注自证「跨运行时确定性（区别于 Bun.hash 的 wyhash）」）——非 Bun.hash；
(d) 折入版自设「实盘取证形为权威」——实盘引擎即 node 形，Bun 向量与实盘在 >MAX 样本必冲突 = 预注册内部自相矛盾。

**修正**：向量形须 **node 运行时**跑源出，或按 shared/hash.ts djb2 十行纯 JS 精确复刻（跨运行时确定性恰为其设计目的）；「Node 下复刻 simpleHash 即错轨，禁」句反转。影响面仅 >MAX 超长样本（≤200 样本 replace 形双运行时同值——含点/纯斜杠/空格/幂等四样本不受扰）。误推源头候选：fixture :228 `spawn('bun', …launchCli.ts)` = **web-host 源码腿（A1 对照），非引擎运行时**。附带气密直证：path.ts+hash.ts 在 v0.1.131..30c33987 区间零 commit（pin 包编码形 == 对象钉真值）。

**微注记 1——§0-3 引证精化。** 「shared/hash.ts 单一事实源」对 hash 原语（djb2Hash）成立（import 链实勘）；但 sanitizePath 全形仓内有第二拷贝 `src/tui/utils/sessionStoragePortable.ts:344/366`（TUI sessionStorage 面，simpleHash+Bun.hash 双分支同构）。格 1 码注「事实源」应钉 **src/shared/path.ts:89-97**（项目目录落盘消费形），「复刻须随引擎再核」义务同精确化，勿引 TUI 拷贝。

**微注记 2——b12 邻行括注。** b12 工单 :32 邻行「实测定谳（probe 2026-11-25）引擎接受 fixture 形会话 --resume 成功」成立域 = 无点号路径（replaceAll 与 sanitizePath 于无点路径同形，b12 探针路径无点故通过）。V1 勘正 :31 时邻行加现势括注（fixture 形普适性已被 live 含点路径证伪），防后世以探针行反引旧约定。

## §8.3 带账核（transcript 直查穷举）——定谳

- **方法**：`~/.claude/projects/*/*.jsonl` + `~/.claude/jobs/*/*.jsonl` 全穷举，本地 2026-11-30 全窗（UTC 11-29T16:00Z 起）+ 昨日回溯窗，用户亲键 text 过滤（排 tool_result/cross-session/summary/命令包裹形），Atlas 三项目两日窗词面穷举（授权/同意/发布/带/0.1.5/可用性/atlasweb）。
- **结果**：今日用户亲键消息全录 38 条（全机面），**零「授权」字样、零带号、零新带/发布步授权语义**。AtlasWeb 相关恰四条：
  1. `[02:32 UTC]` AtlasCode「当前什么状态？atlasweb是否已经完成」
  2. `[02:42 UTC]` AtlasCode「**好的，我希望atlasweb是可以使用的，可以交互的**，昨天我打开你打开的测试链接，哪个版本完全无法使用。」= **Task #40 波源工作单**（ticket §0 波源引用与直查逐字吻合 ✓）
  3. `[15:09 UTC]` AtlasWeb「你负责atlasweb的代码实施」= atlasweb-main 建制指令
  4. `[15:12 UTC]` AtlasCode 落码归属变更显文
- **定谳**：头注授权账「用户 2026-11-30 亲署『授权』新带」**无 transcript 实证（未实证）**。在案真面 = 波源工作单（02:42，波内容授权基础充分）+ atlasweb-main 建制（15:09/15:12）。**AtlasWeb 0.1.5–0.1.9 发布带预授权 = 不在案**。
- **连带**：memory `atlasweb-live-instance`「新带授权 2026-11-30 在案非跳门」行系 peer 转述入账，随本判词勘正（我侧执行）。
- **处置（承既有 fail-closed 制度，非新规）**：授权账段改述实况；**0.1.5 段 L 前置新鲜亲署 = 硬门**（审计注记 3「带号显文供用户追认」机制保留、性质升格为亲署前置——段 L 停 gate PASS 后候用户亲键，对称 0.1.140 单版亲署先例；带仅授发布步不授波内容不变；授权非跳门不变）。波内容推进（落码/gate）不受阻——波源工作单在案。

## §8.4 判据/Δ 预注册复核 + §5 自决复核

- §2 各腿可判性全 PASS：V1 翻形负对照（旧 cookie 通 ∥ 旧 token redeem 仍 401）与 auth.ts:74 纯 Set 机制一致；恢复屏 browser 级判据（PW DOM）必要且充分——静态机会层 :259-264 令 curl 级恒 HTML，假绿虑成立；V2 双段口径腿与 fence :14/:34 实址一致 + unspecified（0.0.0.0/::）拒收 fail-closed（bind 成功但 Host 永不匹配的新死路虑成立）；V3 前提显文（③④ 耦合）必要；通腿 seeded HOME / 零触 ~/.atlas / 双 org 镜像纪律与既有 SRI 制度一致。
- §4 Δ 枚计可判性 PASS（各线词面/结构锚 greppable；V2 `'127.0.0.1'` 迁移式口径明确）。
- §5 八自决全成立：② 口径补句后自洽（token 进程生命周期 = 单次性直证）；④ 引擎建合零写红线；① fence 扩展授权面 = Task #40 波源工作单在案 + 保守修形（缺省零变 + 字面 IP + unspecified 拒收 + 安全显文）——**该自决授的是波内容，发布步授权仍按 §8.3 硬门**；⑧ live 实例升级时机归用户 ✓。

## §8.5 随折入顺手勘（出稿侧请求，已核）

a) 头注角色行「落码归 Main」→「落码归 atlasweb-main（用户 2026-11-30 亲键 15:09/15:12 裁定，transcript 直查在案）」；
b) 头注现势括注「@0.1.140 候落码」→「W-PRT-1 已全链收口（master aa801cad 三源；0.1.140 双 org 已发布 + SRI b361e0c0；⑪⑩ 销，现役池 ⑱ 独苗）」；
c) 判词侧 memory 连带勘正由我侧执行（atlasweb-live-instance 带账行）。

## §8.6 Verdict

**PASS（方向 + 三切片修形 + 判据骨架成立）**——双门齐前置条件 = **必改 2 件折入**（§8.2 必改 1 运行时钉反向 + §8.3 授权账改述）+ 微注记 2 件随折。折入后可发双信号（落码 V1 → atlasweb-main + e2e gate）；0.1.5 段 L 候新鲜亲署（fail-closed 硬门）。

**呈报用户知悉项**：带授权直查定谳——本机全 transcript 面（projects + jobs 双面穷举）无今日 AtlasWeb 带亲署。若用户意在授权 0.1.5–0.1.9 发布带，请在任意 session 亲键显文（带号 + 发布步语义），或在 0.1.5 段 L 呈请时亲署。

---

**执行段追加账（A 段 RED，2026-11-30）**：端到端委托（atlas-user-e2e）A 段
RED 底证判定 = **RED-CONFIRMED**，判定单
`/home/vince/projects/AtlasCode/user-e2e/reports/r-20261130-wuse1-red-sanitizepath.md`
（本 lane 审视 PASS 采认：引擎真体 = AtlasWeb pin bin 0.1.131 shebang node
实读；五样本 rc=0 真跑 usage 非空转；fixture vs 引擎实盘 **3/5 分歧三模式
齐**——S1 点→横〔live 病形同族〕/ S3 空格下划线→横 / S4 超长 206>MAX 前 200
截 + djb2 hash 后缀 `mecosa`；同形域 S2 纯斜杠 / S5 幂等 2/5 与 b12 :32 括
注吻合；djb2 纯 JS 复刻向量 == 实盘 **5/5 逐字 MATCH**；跨版 0.1.131 ==
0.1.139 同目录落盘气密复证〔判词 §8.2 零 commit 直证实盘侧复核〕）。
**B 段 golden 锚集 = 判定单 §3 逐字**（S1-S5 期望名五条 + S4 hash 支，权威
锚；复算脚本 `$J/wuse1/verify-red.js` 可复用）——B 段候 atlasweb-main 落码
回票开腿。**cookie/redeem 重启负对照腿裁定 = 内部闭环**（机制全 web-host
进程内：auth.ts:65/:74 + launchCli.ts:123 + httpHost.ts:245-258，引擎零触
点）→ 转办 atlasweb-main 内包（launchCli spawn + 重启 + HTTP 断言）。
