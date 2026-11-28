# W-FC-2 工单——fail-closed 家族并池：follow 流内错形 UI 区分度 + `--workspace` 静默接受加固（AtlasWeb 0.1.4 候）

> 出处：F6-PAGE UI 消费工单 §8-1 挂账池 ①②（fail-closed 家族并池，判词侧建议
> 采认）+ 排程单 `AtlasCode/docs/2026-11-28-debt-pool-schedule.md`（域勘正版
> @62807934：**两件均 AtlasWeb 全域，AtlasCode 零触碰，零 AtlasCode 版号**，
> L4 带不消耗）。落码归 Main；本工单定格定形；双门 = 判词侧（Atlasweb-F4）
> 审视 + Atlas-reveiw 审计。

## §0 活码重核（2026-11-28 @ AtlasWeb main `9e2b0aa`）

| 面点 | 实勘 |
|---|---|
| ② 旗标实址 | `packages/web-host/src/launchCli.ts:63-67`：`--workspace` parse `id=dir` 入 workspaces 数组，**零目录存在性校验**（目录缺席静默接受——挂账本面实锤） |
| ② 校验先例对照 | 同 parse 循环 `launchCli.ts:66` 形参面 throw 先例（`--workspace expects id=dir, got "…"`）+ 同文件族 `httpHost.ts:223-224` `--static`：`statSync` + `!isDirectory()` throw——校验形先例在产；消费点 = `:114 workspaceAuth.grantWorkspace(workspaceId, dir)`（校验位置定形对照面） |
| ② 消费面 | workspaces → execution workspace 绑定（B 附表；`httpHost.ts:309-315` listGranted 面）；缺席目录静默入 → 运行期失败面后置（fail-closed 家族缺陷定性成立） |
| ① 缺陷登记出处 | F6-PAGE 工单 §8-1：「超帽 follow HTTP 200 流内错形（适配器终态处理不重连，UI 无从与 replay 429 区分）」 |
| ① replay 侧区分现状 | `packages/web-code/src/controller.ts:218-221`：replay 429 → `errorFace(error).code === 'resourceLimit'` → 分页行进模式（UI 消费波成果在产）——replay 侧区分面已有 |
| ① follow 侧区分现状 | `controller.ts:264-287` follow 订阅（handle + followState snapshot）——**follow 流内错形（引擎 errorEvent+closed 终态经 HTTP 200 SSE）零区分消费面**，落通用事件模型；适配器 `web-connection/src` error envelope code 面（:20 code ∈ scopeDenied\|resourceLimit\|notFound\|invalidRequest\|…）+ `connectionLost` 合成形（`index.ts:199-202`，error 帧 :200 = 协议嵌套形 `{code:'connectionLost',message}`，A4 定谳形）——**connectionLost 与引擎错形 code 面既有区分（审计必改 1 勘正，原「无区分标记」表述撤）**；真实缺口二分：(a) **同码异义**——follow 流内 resourceLimit ∥ replay 429 resourceLimit（同 code 异语义、零 source 维度）= ① 本义；(b) connectionLost 面 = UI 消费 collapsed（落泛 error 态），仅需 code 直通呈现 |
| ① UI 呈现面 | controller 单一泛 error 态（`status:'error'` + `{code,message}`，:19-20/:90-104/:165-167）——follow 流内错形与 replay 429 呈现同形 |
| 基线 | AtlasWeb 0.1.3（锚 #4 ee2218dc/4ac534b5 @9e2b0aa）；载体三值 cli 62bbc6cf（恒等三连）/ runtime 9bbb766a / execution b14e2ea5；bun canon 561/1/0 + host 125/0 + pw 8/8 |
| 域边界（机判预登记） | AtlasCode 仓 diff 零（① 引擎侧 wire 形已正确——errorEvent resourceLimit + closed 终态形在产；两件修形均消费侧）；carrier 契约零变更 |

## §1 格与范围

- **格 1（② 加固）**：`--workspace` dir 存在性 fail-closed 校验——目录缺席 →
  **启动期显性 throw**（message 显性 workspaceId + dir），禁静默接受。
- **格 2（① 区分度）**：follow 流内错形 UI 区分消费——错形分面（引擎流内
  resourceLimit ≠ replay 429 ≠ connectionLost 合成形三者可区分），显性呈现
  （区分于 replay 分页行进面），F2 族语义维持（明示 resourceLimit 不误吞不误截）。
- **非目标（防扩格）**：重连语义（适配器终态自动重连 = S1 三态语义变更险面，
  登记候选不扩格，§5 自决 2）；carrier 契约变更（零新增 kind/code）；AtlasCode
  仓零触碰（机判格）；TUI 侧排除；`--workspace` 相对路径语义（仅缺席校验，
  相对路径行为维持不扩格，§5 自决 3）。

## §2 判据格（预注册，RED 先行）

1. **② 零回归**：dir 存在 → 启动与行为零变更（含 symlink 形——指向存在目录
   的 symlink 合法入）。
2. **② 缺席显性（审计建议 1 扩两值）**：dir 不存在 **∨ 存在但非目录（file
   形）** → 启动 throw（message 含 workspaceId 与 dir 逐字），进程非零退出；
   多 `--workspace` 混合（一正一缺）首错抛即停；RED 基线 = 现行码静默入
   （file 形同面——statSync 非 isDirectory 腿，existsSync 单腿不覆）。
3. **② 与 --execution 配套语义不变**：缺 workspace 时既有 `--execution
   requires at least one --workspace id=dir` 报错面不变（:87 逐字 @9e2b0aa，
   先报错面保持——先于 dir 校验触发的顺序面随修形 1 维持）。
4. **① 流内错形区分**：构造超帽 follow 场景（会话投影 > 16 MiB follow 帽——
   0.1.131 carrier 后构造面）→ follow 流内 errorEvent(resourceLimit)+closed →
   UI 呈现**区分于 replay 429 分页行进面**（分面 label/code 显性可见）；F2 族
   （单记录独超页帽）维持明示 resourceLimit 不误吞不误截（格 4 既有锚）。
   构造成本备选（审计建议 2，非阻）：如 >16 MiB 巨 fixture 成本超限，可改
   显式注入低帽（maxProjectionBytes 显式小值）替代——区分逻辑与帽值无关，
   面等价性判定单注记；默认路径保真构造为主。
5. **① connectionLost 直通面（审计必改 1 修正形）**：connectionLost 合成形
   （`index.ts:199-202`）与引擎错形 code 面既有区分——本格断言 = **code 直通
   呈现不坍缩丢失**（UI 分面可见），零新标记、**零 web-connection 变更**
   （禁扩 adapter 面——§1 非目标 / §3 边界随件）；三分面判据重心在格 4
   同码异义面（follow 流内 resourceLimit vs replay 429）。
6. **零回归链**：host 125/0 + pw execution 8/8 + bun 全仓 canon（561/1/0 现值
   复核基准）不退；web-code/web-host 既有测试全绿。
7. **域机判（审计必改 2 钉形）**：AtlasCode 零触面机判 = `git -C
   /home/vince/projects/AtlasCode log <波起 master>..<波终 master> -- src
   packages` 空输出 **且** 工作树 `git -C /home/vince/projects/AtlasCode
   status --porcelain -- src packages` 空（命令形+基线随判定单落形）；carrier
   契约零变更 = 导出面 kind/code 枚举 diff 逐字零新增（0.1.129 七字段纪律
   同族）。
8. **载体账**：AtlasWeb 0.1.4 候——server bundle 变（launchCli 入 host 面）+
   client bundle 变（web-code）→ **锚 #5 重出链**（确定性重建 + f4 实勘）；
   AtlasCode 载体三值不动（0.1.131 值延续——本波零 AtlasCode 版号无新构建
   账，审计注记 1 随件）。

## §3 修形定形（落码归 Main，候选对表）

- **修形 1（格 1）——候选 A（采）**：launchCli parse 收敛后、返 args 前统一校验
  workspaces 各 dir（`existsSync` + `statSync().isDirectory()`，对照 `--static`
  :223 同形；throw message 显性 id=dir）。**候选 B（弃）：消费面懒校验**——
  失败面后置违背 fail-closed 家族定性；弃。
- **修形 2（格 4/5）——候选 A（采，最小区分面；审计必改 1 收窄形）**：source
  区分维度仅对**同码异义面**必要——follow 流内引擎 resourceLimit vs replay
  429 resourceLimit（errorFace/事件消费点带 source 标记或等价分面）；
  connectionLost 面 = code 直通呈现（零新标记、零 web-connection 变更），
  ConversationView error 呈现复用 cursorExpired 显性处理先例形（分面 label +
  处置入口提示）。**候选 B（弃）：适配器终态重连**——S1 三态语义变更险面
  （重连=新语义），登记候选挂账不扩格（⑧ 登记行落排程单池，审计建议 3）；
  弃。
- **边界**：web-connection/web-host 契约零变更（① 只动 web-code 消费/呈现 +
  web-host 校验；② 只动 launchCli）；零新 wire 形。

## §4 信号面

本工单（审视判词 PASS @ 折入版 + 审计 PASS）→ 双信号（Main 落码 §3 两修形 /
e2e 判据 §2 八格）→ 载体候 AtlasWeb **0.1.4**：gate PASS → 段 L 形发布链
（bump/tag/双远端/双 org 直发 + 镜像纪律/round-trip/SRI）→ 锚 #5 重出
（f4 实勘）→ 复判面。**先判后版**不变。AtlasCode 侧零信号零版号。

## §5 审视记录（f4 逐点，2026-11-28）

- **自决 1（域勘正）**：排程单原划 ②「AtlasCode CLI 侧」不确——活码重核直证
  旗标实址 AtlasWeb launchCli.ts:63-67；① 消费侧亦全在 AtlasWeb → W-FC-2 =
  AtlasWeb 全域波，零 AtlasCode 版号（排程单勘正 @62807934 随件）。
- **自决 2（重连面不扩格）**：适配器终态自动重连 = S1 三态语义变更（重连后
  generation/cursor 语义、事件去重面全部重开），险面远超挂账本义（UI 区分度）；
  登记候选挂账池，独立波另议。
- **自决 3（相对路径不扩格）**：挂账本面 = 「目录缺席静默接受」；相对路径
  语义（--static 要求 absolute 而 workspace 未要求）为独立语义面，不折入。
- **自决 4（版本面）**：AtlasWeb 0.1.4 候（server+client 双 bundle 变 → 锚 #5
  链）；AtlasCode 零触碰 → L4 带不消耗（余量三版维持）。
- **自决 5（⑦ 归属随勘正）**：carrier json 陈旧再生核（W-FC-1 收口登记）原归
  W-FC-2 波前 → 改归 W-FC-4 波前（下一个 AtlasCode 载体版）。
- **自决 6（① 构造面）**：超帽 follow 场景用 >16 MiB follow 帽构造（0.1.131
  carrier 后唯一超帽路径——0.1.130 根修后 4 MiB 面已销）；格 4 判据不依赖
  replay 429 构造（分页行进面为既有成果作对照面）。
- **报裁项：无**（六项全自决闭环；审视/审计异见回票折入 §5 增补）。

## §6 验收件

RED→GREEN 判定单（e2e，八格）+ 审计 PASS + 域机判腿（格 7 钉形命令）+
载体 Δ 账对账单（格 8，锚 #5 时点）+ 挂账池 ①② 销项注记（排程单状态行翻转
候本波收口）+ 挂账新增登记（重连候选 = 排程单 ⑧ 行）。

## §7 审计采记（Atlas-reveiw 回票 @13c860d，2026-11-28 折入）

- **总判**：方向 PASS + 必改 2 + 建议 3 + 注记 1；§0 活码复证 8/9 站逐字 ✓
  （G3 顺序面机制复核成立——dir 校验循环对空 workspaces 为空循环，:87 先
  触发与校验置位无关）；修形两候选弃理由核成立；八格骨架 G5 修正后无冒格。
- **必改 1（事实勘正，已折 §0/格 5/修形 2）**：connectionLost 合成形
  （index.ts:199-202，error 帧 :200 协议嵌套形）与引擎错形 code 面既有区分——
  原「无区分标记」表述撤；真实缺口二分 = (a) 同码异义（follow
  流内 resourceLimit ∥ replay 429，source 维度仅对此必要）+ (b) connectionLost
  UI collapsed（code 直通即足）；f4 活码复证随件（sed :190-205 直读）。
  行引注：审计引 :196-201，grep 权威 :199-202（±1 调和，沿 :390/:529 先例）。
- **必改 2（机判钉形，已折格 7）**：AtlasCode 零触面机判钉命令形+基线
  （log 区间空 + porcelain 空）；carrier 契约零新增 kind/code 枚举 diff 逐字
  （0.1.129 七字段纪律同族）。
- **建议 1（已折格 2）**：file 形 + 多 workspace 混合首错抛入格。
- **建议 2（已折格 4，非阻）**：低帽注入备选登记，默认路径保真为主，双门裁。
- **建议 3（登记落面）**：重连候选 = 排程单挂账池 **⑧** 登记行（AtlasCode
  随件 commit），防悬空声明（onActiveEvict 呈批书先例教训）。
- **注记 1（已折格 8）**：cli 三连→四连表述删（本波零 AtlasCode 版号无新
  构建账）。
- 处置留痕毕 → 审计点核候；判词侧审视另线，双门齐才双信号。

## §8 判词侧审视（Atlasweb-F4，2026-11-28 @ 折入版 `e4afb2d`）

> 审视对象 = **审计折入版**（§0/格 2/格 5/格 7/修形 2 随必改 1/2 收窄形 + §7 审计
> 采记），非出稿版 `13c860d`。八锚活码独立实勘（非转抄 §0）。角色注记：§5「审视
> 记录」六自决系 Main 出稿期定形决策，判词侧于本节逐条裁定（W-FC-1 工单 §7→§8
> 撞号修整同法）；§7 尾行「审计点核候」系折入时点陈注，点核 PASS 已随 AtlasCode
> 排程单 @9ac07ca5（4c06b6ed 折平）落面——时序陈注不阻。

### §8-1 八锚活码实勘（判词侧独立直证）

| 锚 | 实勘 | 对表 |
|---|---|---|
| ② parse 零校验 | `launchCli.ts:63-67` `--workspace` 仅 `id=dir` 格拆分入数组，循环内零存在性检查 | = §0 行 1 ✓ |
| ② 消费后置失败 | `upstream.ts:99-103` runTurn cwd 直传 spawn（缺席目录 → 运行期 ENOENT 后置） | = §0 行 3 fail-closed 定性 ✓ |
| ② 同族校验先例 | `httpHost.ts:223-228` `--static` statSync + isDirectory + realpathSync throw | = §0 行 2 ✓ |
| ① replay 侧区分 | `controller.ts:218-221` 429→resourceLimit→paging-walk 在产 | = §0 行 5 ✓ |
| ① follow 侧零区分 | `controller.ts:264-287` 订阅直落泛 error 态（:19-20/:90-104），同码异义零 source 维度 | = §0 行 6/7 ✓ |
| ① connectionLost code 面 | `index.ts:199-202` 合成形 `{code:'connectionLost'}` 与引擎错形 code **既有区分**；:275-306 流内 error 帧穿透消费 + :318 终态不重连 | = 必改 1 勘正 ✓（grep 权威 :199-202 采） |
| ① cursorExpired 先例实址 | `ConversationView.tsx:221-223` connectionLost Retry + `:227-229` cursorExpired 显性 Reload（`data-conn-retry-kind`）——view 层先例在产 | 修形 2 先例形锚 view 层成立（§8-3 注记 2） |
| 域勘正复证 | AtlasCode 全后缀 `--workspace` 扫描：`src/tui/main.tsx:2872` `server` 子命令同名旗标 → `startServer` = `src/tui/server/server.ts:1` 一行 stub（`(()=>({}))`），config.workspace 零消费 = **stub lane 非活面** | = 自决 1 域勘正核真补强（§8-4 登记） |

### §8-2 裁定（逐点）

1. **格 1/格 2 + 非目标集：采认**。格 2 三分面随必改 1 收窄后语义精确（重心 = 同码
   异义 follow 流内 resourceLimit ∥ replay 429；connectionLost = code 直通不坍缩）；
   自决 2（重连 = S1 三态语义变更险面）/自决 3（相对路径独立语义面）弃采理由核
   成立，⑧ 登记行落面防悬空。
2. **修形 1 候选 A 采：成立**。补强论据 = `workspaceAuth.ts:15` 文件头合同「零外部
   依赖；零副作用 at import」——校验置 parse 收敛后（launchCli 本地）不触该合同；
   候选 B（消费面懒校验）失败面后置违背 fail-closed 定性，弃有据。注记：statSync
   跟随 symlink——格 1 RED「symlink 指向存在目录合法入」与 A 形（existsSync +
   isDirectory 双真）自然吻合，零额外分支。
3. **修形 2 候选 A 采（必改 1 收窄形）：成立**。source 维度仅对同码异义面必要 =
   最小区分面；双通道可行性直证 = controller replay 侧（:218-221）与 follow 侧
   （:264-287）为独立消费点，source 标记加于 web-code 消费点即可，web-connection
   零触碰可达（格 5「零 adapter 变更」自洽）。
4. **格 3 顺序面：采认**（G3 机制复核成立——:87 检查对空 workspaces 恒触发，dir
   校验循环空转，先报错面与校验置位无关，机判可行）。
5. **格 7 机判钉形：采认**（log 区间空 + porcelain 空 + carrier kind/code 枚举
   diff 逐字——「零触碰」由口头断言升机判钉形，0.1.129 七字段纪律同族）。
6. **自决 1-6：全部成立**（自决 1 与判词侧独立复证合流；自决 4 版本面 = server+
   client 双 bundle 变 → 锚 #5 链 + AtlasCode 零版号带不消耗核真；自决 5 ⑦ 改归
   W-FC-4 与排程单勘正 @62807934 一致；自决 6 构造面主路径 = follow 投影超帽
   :409/:561 站，措辞随 §8-3 注记 1）。
7. **§7 审计采记全项采认**：必改 1 与判词侧 :199-202 独立直读一致（非盲采）；
   必改 2 / 建议 1/2/3 / 注记 1 折入位置逐项核真。

### §8-3 精化注记（2，非阻）

1. **格 4「唯一」措辞不锚**：follow.ts 同码 resourceLimit 产生站 ≥10 处（:293
   serialization-limit / :360 baseline 超界 / :409+:561 投影超帽 / :433 W-FC-1
   ledger oversized / :510+:537+:661 record 面 / :585 catch 腿等）——格 4 判据只须
   「构造出流内 resourceLimit + closed 终态」不须「唯一超帽路径」；判定单落形去
   「唯一」或改「主构造路径」（:409/:561 投影站即 >16 MiB follow 帽构造实址）。
2. **cursorExpired 先例行引**：实址 = `ConversationView.tsx:227-229`（view 层显性
   Reload + `data-conn-retry-kind='cursorExpired'`），connectionLost Retry 同层
   :221-223；判定单落形引用以 view 层实址为准（controller :296 面为注释非先例）。

### §8-4 登记面（1，非阻）

- **AtlasCode `server --workspace` stub lane 预注记**：`src/tui/main.tsx:2872` 同名
  旗标现挂一行 stub（server.ts:1），config.workspace 零消费——server lane 实装时
  波前须补目录校验定性（与修形 1 同形 fail-closed），登记防悬空（onActiveEvict
  呈批书先例同法）。归 AtlasCode 侧预注记池，不随本波执行、不入格。

### §8-5 判定

**审视 PASS**——八格 + 两修形 + 非目标 + 信号面与活码实勘合流，审计折入收窄语义
全部成立，六自决闭环，报裁项确无。**双门齐**（审计门关 @e4afb2d/4c06b6ed 点核
PASS + 本节 PASS）→ **双信号候**：Main 落码 §3 两修形 / e2e 判据 §2 八格（RED
先行，§8-3 两注记随判定单落形采），先判后版，载体候 AtlasWeb **0.1.4**、AtlasCode
零版号带不消耗。
