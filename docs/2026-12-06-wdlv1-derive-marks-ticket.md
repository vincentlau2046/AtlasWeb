# W-DLV-1 工单：0.1.11 派生新建 + 图表独立打开 v0 + 收尸 rider + W-UI-1 nits

出稿 = Atlasweb-F4（2026-12-06）。**波位** = 产品规划 #13(b)「会话启动关联·UI 派生面」+ #10「图表单独打开」+ 0.1.10 判定单 §7 遗留 rider + W-UI-1 nits 三。
**授权面**：规划带全版授权（「我直接授权到以规划的所有的版本发布，不需要等我授权。」2026-12-03T08:47:34Z + 「未来10版发布默认授权·无人值守·生产可用优先」2026-12-02T07:43Z）＋ 用户 2026-12-06 夜间全权（「OK，你负责继续推进，我需要睡觉了，整体交给你来裁定就可以」）。
**铁律不豁免**：授权非跳门——判定单落盘 + 双 counter 在案 = 段 L 前置；publish 步若撞权限分类器 = 停点候用户晨起亲键（转呈无效铁律），本波发布可能在分类器挂点。

**v1.1（2026-12-06，Atlas-reveiw 波前审计折入）**：方向 PASS（§0 活码主张全数独立实证）+ **必改 1**（workspaceFile 判据面自洽性：401 腿归属重划 + 腿数枚举对表）+ **建议 6**（TOCTOU open/fstat 硬形 / workspaceNotGranted 钉 / NUL·反斜杠 403 / fileDrag URL 透传桩〔noop 桩抑原生拖拽实勘〕/ 跨 ws fork 负腿 / 组杀 POSIX 注明）+ 注记 3（fork 剥 worktree=父零写自洽；abort·dispose 单函数收敛；nits 触 golden 面按 §3 判定形）。逐点已折 §2/§3/§5。

**v1.2（2026-12-06，T1 落码实勘回票折入）**：L8 前提勘正——引擎 `-p --resume <miss> --fork-session` 实勘**容忍 miss → 降级全新会话**（200 假派生零继承，§0-1「cwd 工程目录键天然设界」前提为假）→ fence 收 host 侧 `forkTargetExists` store-membership 预验（缺省 fail-closed，§2 钉）；wire 类型钉——`forkFromSessionId` 键在场且非 string → 400（httpHost 拆包禁 `typeof` 过滤静默降 undefined，§2/§3 钉）。逐点已折 §2/§3/§4/§5/§6。

**v1.3（2026-12-06，Atlas-reveiw v1.2 delta 覆核建议 1 折入；方向 PASS）**：拆包前置 **plain-object guard**（JSON body 为字符串/数值原语 → 400，防 `'forkFromSessionId' in rec` 对原语抛 TypeError→500），gate wire 腿补「非对象 body → 400」态；另裁定入表：scopeId 'main' 装配硬编码 = 单 scope 契约（多 scope 后链随 route scopeId 透传再松开）；已删会话不可派生（listSessions filterDeleted 过滤 = 「不可见即不可派生」对形，与 UI 可得面一致）。

**v1.4（2026-12-06，T3 落码实勘回票折入；F4 spot-check PASS）**：两处**等价形偏差**入票（§2 偏差回票纪律）——① 接口名实形 `ExecutionUpstream.reapAll()` ≡ §2 钉 `dispose()`（功能面逐字契合：TERM→宽限缺省 2s〔≤3s 钉内〕→KILL 组杀 `kill(-pid)`、注册表 close 出口自清、abort 与宿主退出共用 killGroup 幂等单点〔注记 2 兑现〕；命名取 reapAll 避 dispose 资源释放语义误读，无外部消费者）；注册表实形 `Set<pid>` ≡ 钉面 Set<ChildProcess>（runner/creator 出口 unregister 自清，语义恒等）。② pw L5 实形 = **真引擎长回合 × host SIGTERM 组灭**（票面 fake-atlas 变体改为真引擎端到端 + 5s 中段存活防自然终假阳；孙进程收割维度由单测真 sleep 孙腿覆盖——abort 组杀达孙判据在，等效或更强）。**C 先验结论**：引擎零自收口契约（直跑探针 EOF@5s/生成 19.2s 回合正常完成；真 host 形 SIGKILL 后孤儿引擎跑完整回合自然退，pgid=宿主组）→ A 主形双面（abort + 宿主退出）必要成立；结论候 T6 判定单落盘（§3 判据面）。launchCli shutdown 首步 reapAll 5s 界（先杀后关）实勘在。

## §0 活码重核 @bb49481（0.1.10 已发布树）

1. **派生私件全链在引擎侧已备，AtlasWeb 侧零暴露**：
   - 引擎旗 `--fork-session` 随 pin 0.1.143 在库（W-ISS-C C2 格 5 #14，0.1.136 起）：AtlasCode `src/cli/parse.ts:287/:723` 解析 + `src/cli/print.ts:280/:2362` print 模式透传（`--fork-session` 仅 `--resume/--continue` 消费）；语义 = `src/engine/session/restore.ts:131-170`——fork 保留**新启动 session id**，resume 父转录入上下文，父转录零改写。
   - AtlasWeb 逐点无支持：`createSpawnCliSessionCreator` spawn 无 `--resume`（`packages/web-host/src/execution/upstream.ts:320-352`）；`executionRoutes.createSession(workspaceId, text)`（`executionRoutes.ts:59/:146-161`）；`controller.createSession({workspaceId, text})` 裸体（`packages/web-code/src/execution/executionController.ts:260`）；`NewSessionPanel.onCreate(workspaceId, text)`（`views/NewSessionPanel.tsx`）。
   - 注入面既设：spawn seam = `options.spawn ?? nodeSpawn`（upstream.ts:112/:332）+ `cliPath`（缺省 `'atlas'`）——单测可全假形。
2. **图表/交付面：渲染机制已在，装配缺三件**：
   - web-primitives 已有完整「缩略图 + 点击 lightbox 全幅」机制：`markdown/render.tsx:680-733`（`MarkdownImage` → 按钮 → `ImageLightbox`，body portal + Esc/backdrop/close 三路关 + focus 归还），驱动面 = `MarkdownDelegate.fileImages`（`MarkdownDelegate.tsx:49-53`，注释明示 «per-mount load 参数追加到 `api/file` 路由 URL»）。
   - **web-code 零 delegate 装配**（grep `fileImages|openFile|MarkdownDelegateProvider` = 0 命中）：现态 = 本地路径图片渲染 alt 文本、远端 http 图平铺无 lightbox（`preview === undefined` 分支 render.tsx:716）。
   - host **无文件路由**：路由表仅 `/auth/redeem` + 静态面 + `/execution/*` + `/sessions*`（`httpHost.ts:253-290/:346-504`）。`workspaceDir(id)` 真源 = workspaceAuth（`execution/workspaceAuth.ts:31-40`），且 httpHost `options.execution = {upstream, workspaceAuth}`（`httpHost.ts:47-50`）→ 路由可直接消费同实例（E1 同形）。
   - DeliverablesCard 文件级交付面**无数据源**：投影 VM activity = `{kind,label,status}` 仅（`projection.ts:14-16/:103-104`），tool input/文件路径不上 wire——文件级交付物 = carrier artifact API 跨仓候选（本波不做，卡片现文案「载体暂无文件级交付面」维持诚实）。
3. **收尸 rider**：abort 面 `child.kill()` 只达直子（`upstream.ts:184-187`）；宿主退出**零钩子**（`launchCli.ts:237-256` 关序 = sessionHost.close → server.close → exit）。lane 草案已备：`docs/2026-12-05-engine-reap-rider-draft.md`（C 先验 → A 组杀主形 → B PDEATHSIG 挂账）。upstream 句柄在 `launchCli.ts:215-219` 可达 = dispose 接缝。
4. **nits 面**：views.css 零 `::placeholder` 规则（搜索框 placeholder 走浏览器缺省，暗面低对比）；settings 面板规则素形（`views.css:1089-1102` 仅基础行距）；safe-area = ≤768 composer `env(safe-area-inset-bottom)`（headless computed 归 0，无 pw 断言面，rides golden 面 07）。

## §1 范围（T1-T4 本波；T5/T6 收口）

- **T1 派生新建（#13(b)）**：`createSession` 携 `forkFromSessionId?` 全链（route → upstream → spawn `--resume <id> --fork-session`）；NewSessionPanel 派生复选（源 = 当前已 attach 会话）；派生会话新 id、父转录零改写。
- **T2 图表独立打开 v0（#10）**：host 新 `GET/HEAD /api/file`（auth 后、workspaceAuth 同实例、**图片白名单** + realpath 围栏 + 尺寸帽 + nosniff/CSP）+ web-code MarkdownDelegate 装配（`fileImages`）——markdown 图片（本地 workspace 路径 ∥ 远端 URL）缩略图 + 点击全幅 lightbox。
- **T3 收尸 rider**：spawn `detached:true`（独立进程组）+ 活子注册表 + abort/关停组杀（TERM → 宽限 → KILL）；launchCli shutdown 首步接 dispose。**C 先验**（引擎 stdin-EOF 契约核验）照草案先行，结论入判定单。
- **T4 nits**：① 搜索 placeholder 对比度（`::placeholder` token 化，双主题 ≥4.5 computed 断言）② settings 面板素形（surface/elevation 对齐 W-UI-1 设计系统，computed 断言）③ safe-area（仅 golden 面证据 + 入账，零 pw 断言——既裁维持）。
- **非范围（登记不排）**：置顶/分组 → 0.1.12（侧栏信息架构重做，与派生 UI 冲突面隔离）；/webui → 0.1.12 跨仓工单（本 lane 夜间备稿）；`openFile` 文本文件查看面 → 0.1.13 候选；DeliverablesCard 文件级 → carrier artifact API 跨仓候选；mermaid 渲染 → 依赖引入裁定后（本波零新依赖钉）。
- **AtlasCode 侧零改动**（fork 旗 0.1.143 已带，§0-1 直证）→ 跨仓知会 atlas-mainline-f4 记账即可。

## §2 接口钉（跨文件签名，实施按此；偏差须工单回票）

```
// packages/web-host/src/execution/upstream.ts
SpawnSeam options 增 detached?: boolean          // 真体透传 node:child_process.spawn
createSession(input: { workspaceId: string; text: string; forkFromSessionId?: string }): Promise<{ sessionId: string }>
SessionCreator 同 input 形
// spawn args 序：['-p', text, ...(fork ? ['--resume', fork, '--fork-session'] : []),
//                 '--output-format','stream-json','--verbose','--approval-channel','stream-json']
// fork 时 result 行 session_id = 新会话 id（引擎语义，restore.ts:145 直证）
// dispose(): 活子全组 SIGTERM → ≤3s 宽限 → SIGKILL 残留；注册表 Set<ChildProcess> close 自清
//   v1.1：abort 与 dispose 共用同一组杀函数（幂等、单点注入，注记 2 折入）；组杀面
//   POSIX-only（process.kill(-pid)），win32 语义另账不覆盖（建议 6 折入）
ExecutionUpstream 增 dispose(): Promise<void>

// packages/web-host/src/execution/executionRoutes.ts
createSession(workspaceId, text, forkFromSessionId?: unknown)
// host 预验（v1.2 双 fence）：键在场（拆包判据 = 'forkFromSessionId' in rec）→
//   ① typeof string ∧ 非空 ∧ /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
//   （首字符禁 '-' = flag 注入钉）
//   ② store-membership：forkTargetExists(sessionId) 须 === true（oracle 缺省
//   = fail-closed 全拒；v1.2 L8 实勘：引擎 resume miss 容忍→200 假派生）
//   违 → 400 {code:'invalidRequest'}，零 engine 启动
// 装配（launchCli）：forkTargetExists = sessionHost.listSessions({scopeId:'main'})
//   .sessions.some(s => s.sessionId === id)（scope 'main' = 引擎 cwd 工程目录键
//   存储，部署契约；oracle 抛错 → 500 宿主不崩）
// 拆包（httpHost）：先 plain-object guard（typeof body === 'object' ∧ !== null →
//   否则 400；v1.3：原语 body 上 `in` 抛 TypeError→500 违 fail-closed）→
//   'forkFromSessionId' in rec ? rec.forkFromSessionId : undefined
//   （裸值透传 route 单点自证；禁 typeof 过滤静默降 undefined——v1.2 类型钉）

// packages/web-host/src/workspaceFile.ts（新）
serveWorkspaceFile(req, res, url, opts: { workspaceDir(id): string | undefined })
// GET/HEAD /api/file?workspaceId=<id>&path=<urlencoded>
//   **401 归 host auth fence（既有面）——本函数零 auth 参数、零自证**（v1.1 必改 1-a）
//   400 缺参/解码失败
//   403 opts.workspaceDir(id) === undefined → {code:'workspaceNotGranted'}（E1 同形；v1.1 建议 2 钉）
//   403 path 含 NUL/反斜杠（tryServeStatic:180 先例同形；v1.1 建议 3 折入）
//   403 realpath 越界（`../` ∥ 绝对路径根外 ∥ symlink 逃逸——逐腿）
//   404 ENOENT/非 regular file（目录/FIFO 拒）｜415 ext ∉ {png,jpg,jpeg,gif,webp,avif,svg,bmp}
//   413 fstat.size > 25 MiB｜200/HEAD **同一 fd** 流式 + content-type 按 ext
// 打开序（TOCTOU 硬形，v1.1 建议 1 采纳）：open(realpath(join(root,path)), O_RDONLY|O_NOFOLLOW)
//   → fstat(fd) 校验 isFile/size → 该 fd 流式（path 零复开；FIFO/symlink 拒随 open/fstat 免费获得）
// 围栏：realpath(join(root,path)) ∧ 前缀 realpath(root)+sep（root 自 workspaceAuth 逐请求取）
// 响应头恒：X-Content-Type-Options: nosniff；Cache-Control: private, max-age=60
//   svg 额外：Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'

// packages/web-code/src/execution/executionController.ts
createSession(input: { workspaceId: string; text: string; forkFromSessionId?: string })

// packages/web-code/src/views/NewSessionPanel.tsx
props.derive?: { sessionId: string; title: string } | null      // 在场 → 复选「从「<title>」派生」
onCreate(workspaceId: string, text: string, forkFromSessionId?: string): Promise<void>
// 派生勾选 → 工作区锁 binding 工作区（选择器隐藏）；非派生 = 现状形零回归

// packages/web-code/src/index.tsx（Conversation slot，:341-：400 区）
//   派生源 = exec.phase==='ready' ∧ selectedId ∧ list 行 title → derive prop；
//   onCreate 第三参 → execution.createSession
//   MarkdownDelegateProvider 包 ConversationView（:384）：execution 在场 ∧ 工作区可解析
//   （wsSelected ?? 单工作区）→ fileImages = { fileDrag: **URL 透传桩**（v1.1 建议 4 采纳：
//   noop 桩会经 useImageDrag.onDragStart preventDefault 抑原生拖拽=回归；透传桩 =
//   prepare → { start(dt){ dt.setData('text/uri-list', src); dt.setData('text/plain', src); return true },
//   release: noop }），resolve: path → `/api/file?workspaceId=<ws>&path=<encoded>`,
//   labels: {dialog:'Image preview', close:'Close', open:'Open image',
//   loading:'Loading image…', failed:'Image unavailable'} }
//   openFile: undefined v0（非图本地链接维持纯文本，零回归）
```

## §3 gate 形预注册（RED 腿名单 = T6 判据面）

**unit（bun test）**
- `upstreamCreateSessionFork.test.ts`：fork args 逐字（假 spawn 记录 argv）｜fork 缺省零 `--resume`/`--fork-session`（现状形零回归）｜fork 时 result 行 id 回读｜首字符 '-' 注入 → route 400 零 spawn｜**v1.2 oracle 三态**（true → fork spawn；false → 400 零 spawn；oracle 缺省 → 400 fail-closed）｜**v1.2 wire 类型腿**（键在场非 string（数字/对象/数组）→ 400，禁静默降 undefined 假新会话）｜**v1.3 原语 body 腿**（JSON body = 字符串/数值原语 → 400；plain-object guard 防 `in` TypeError→500）。
- `workspaceFile.test.ts` **13 腿**（v1.1 必改 1 重划：401 = host auth fence 既有面，本文件零 401 腿；枚举逐枚对表）：①400 缺参/解码 ②403 `workspaceNotGranted`（code 逐字）③403 `../` 穿越 ④403 绝对路径根外 ⑤403 symlink 逃逸 ⑥403 NUL/反斜杠 ⑦404 目录 ⑧404 缺席 ⑨415 ext ⑩413 超帽 ⑪200 png 字节≡ + 四头恒 ⑫svg nosniff+CSP 双头 ⑬HEAD 200 零体。
- `reapRider.test.ts`：spawn detached≡true｜dispose 序 TERM→宽限→KILL（注入 kill seam 断言 `kill(-pid)`）｜close 自清注册表｜正常回合零影响。

**pw（e2e/wdlv1-deliverables.pw.ts，真候选件 + 真引擎 R3/R4 前置）**
- L1 `derive creates fresh session with inherited context`：会话 A 真回合种标（记住数字 424242）→ derive B 问「我以前让你记住的数字？」→ B 回复含 424242 且 B id ≠ A｜A 转录 sha 前后恒等（父零改写）。
- L2 `derive affordance gates on attached session`：已 attach → 复选在场；未 attach → 零渲染（零回归腿）。
- L3 `file route serves workspace image and markdown lightbox opens`：ws 种 chart.png + 合成转录 `![chart](report/chart.png)` → 缩略图 img src≡`/api/file` → 点击 → `role=dialog` lightbox + 原图 src 在。
- L4 `file route fail-closed wire legs`：直连 URL——未授 cookie 401（auth 前移形既有断言同构）｜越界 403｜非图 415。
- L5 `host shutdown reaps engine process group`：假 atlas（PATH 前置）spawn 孙 `sleep 300` 并记 pid → 宿主 SIGTERM → 宿主 exit 0 ∧ 孙 pid `kill -0` ESRCH。
- L6 `search placeholder contrast AA`（双主题 computed ≥4.5）｜L7 `settings panel surface token`（computed）。
- L8 `derive with foreign workspace session id fails closed`（v1.1 建议 5 折入）：forkFrom = 他 ws 的 session id（引擎检索按 cwd 工程目录键天然设界）→ 干净错误面（route 错误 + 零新会话绑定 + 宿主零崩 + 零跨读），防后链放松 cwd 键面时无判据。

**gate 准绳**：bun 全仓（三包 + web-host test 面）0 fail；pw canon 59 底座 + 新 **8 腿**（L1-L8）全绿；golden = 0.1.10 集为地板，若 nits 触碰 golden 面（04 settings 面必核）→ T6 重采 `e2e/golden/0.1.11/`，否则沿用 + 判定单注记。
**家规**：pw/bun 全量日志落 `.superpowers/sdd/2026-12-06-wdlv1/logs/`；判定单落盘 `docs/`；双 counter（Atlasweb-F4 复核 + atlas-mainline-f4 实物核）在案前置段 L。

## §4 TDD 实施序（atlasweb-main 落码；每 task 末全绿 + 提交）

- **T1 派生**（红：upstreamCreateSessionFork 2F + pw L1/L2 红）→ upstream 三参 + route 双 fence（shape + store-membership oracle，v1.2）+ launchCli oracle 装配 + controller + NewSessionPanel 复选 + index.tsx 接线。
- **T2 图表独立**（红：workspaceFile 十腿 + pw L3/L4 红）→ workspaceFile.ts 新模 + httpHost 路由挂载（execution 缺省 404 E1 形）+ ConversationView provider 装配。
- **T3 收尸**（红：reapRider 3F + pw L5 红）→ 草案 C 先验记录 → detached+注册表+dispose + launchCli shutdown 首步。
- **T4 nits**（红：pw L6/L7 红）→ views.css `::placeholder` token + settings 面板 surface 对齐。
- **T5 回归**：bun 全仓 + pw canon 全量 + golden 判定（重采/沿用）+ 日志落档家规。
- **T6 收口**：bump 0.1.11 → 判定单（含 C 先验结论 + nits 面证据）→ 双 counter → 段 L（publish 双 org——**分类器拦即停点候用户亲键**）→ anchor 固化 → live 升级（anchor 本体消费）→ F4 七面验证（api/file 标记面新入第 4 面）。

## §5 审视记录（逐点自决；报裁项 = 零）

| # | 自决 | 理由 |
|---|---|---|
| 1 | v0 文件面 = **图片白名单** 25MiB（非通用文件服务） | 新读取面红线最小化：ext 白名单 + 围栏 + CSP 三层可断言；文本查看（openFile）体量大、留后链 |
| 2 | /api/file 挂 auth 后、与 /execution 同 authOr/workspaceAuth 实例 | E1 同形「逐命令对表」；未授权 403 零文件系统访问；静态面 pre-auth 例外不扩 |
| 3 | forkFromSessionId host 预验 regex（首字符禁 '-'） | spawn argv 注入面：防 `--resume --evil-flag` 形夹带；引擎 fail-closed 兜底不替代入口钉 |
| 4 | 派生 UI = NewSessionPanel 复选，不新开对话框 | 复用既有创建流（校验/IME/错误面全在）；工作区锁 binding 免除跨 ws 转录错配面 |
| 5 | rider = C 先验 → A 组杀主形；B PDEATHSIG 挂账 | 草案 §3 推荐组合采讫；B 需 bun:ffi 平台分支，独立 rider 候 Linux 部署面加固 |
| 6 | 收尸范围 = 优雅退出路径（SIGTERM/SIGINT/正常 exit） | SIGKILL 宿主面钩子不跑 = 构造性不可达；B 为唯一补形，挂账不默许 |
| 7 | mermaid/新图表库 = 零引入；v0 覆盖 raster+svg+avif | 渲染安全（SVG/mermaid 注入面）+ 包体；mermaid 代码块维持 code 渲染（现状零回归） |
| 8 | 置顶/分组、/webui 不并入 0.1.11 | 侧栏信息架构重做与派生 UI 同文件冲突面；/webui 跨仓候 0.1.12 |
| 9 | DeliverablesCard 文件级不做，文案维持 | 无数据源（activity VM 无 tool input，§0-2 直证）；杜撰数据源违红线，跨仓 API 候后链 |
| 10 | nits 三 ⇒ 二改一记（safe-area 仅 golden 证据） | env() headless computed≡0 构造性不可断言；既有裁维持 |
| 11 | 真引擎派生腿 L1 与常量注入形 | 424242 种子 = 合成直写转录先例（禁网关产出种子纪律同族；L1 = 真回合链路不违） |
| 12 | 401 腿归属重划：workspaceFile 零 401；401 = host auth fence 既有面（pw L4 wire 腿保留） | v1.1 必改 1-a（Atlas-reveiw）：函数无 auth 参数，函数内自证恰违 §2 钉 |
| 13 | workspaceFile 腿数定谳 = 13 枚（枚举逐枚对表） | v1.1 必改 1-b：canon 判据逐枚对表纪律（W-USE-1 37/36 先例：含糊即缩水口子） |
| 14 | TOCTOU 硬形：open(realpath, O_NOFOLLOW) → fstat(fd) → 同 fd 流式 | v1.1 建议 1：stat-open 间 swap 窗；FIFO/symlink 拒形随 open/fstat 免费获得 |
| 15 | `workspaceDir undefined → 403 {code:'workspaceNotGranted'}` + NUL/反斜杠 403 逐钉 | v1.1 建议 2/3：产出层显式防实施自选漂移 + tryServeStatic:180 先例同形 |
| 16 | fileImages.fileDrag = URL 透传桩（拒 noop 桩） | v1.1 建议 4 实勘：noop 桩经 useImageDrag.onDragStart preventDefault 抑原生拖拽 = 回归 |
| 17 | pw L8 跨 ws fork id 负腿 | v1.1 建议 5：引擎 cwd 工程目录键天然设界，判据仍须钉（防后链放松键面） |
| 18 | 组杀 POSIX-only 注记（win32 另账）+ abort/dispose 共用单组杀函数（幂等单点注入） | v1.1 建议 6 + 注记 2 |
| 19 | L8 fence 收 host 侧 = `forkTargetExists` store-membership（缺省 fail-closed；scope 'main'=cwd 工程目录键存储） | v1.2 实勘：引擎 `-p --resume <miss> --fork-session` 容忍 miss 降级全新会话（200 假派生）——工单 §0-1 前提为假，判据前提须勘正 |
| 20 | wire 类型钉：`forkFromSessionId` 键在场非 string → 400（拆包透传裸值，route 单点自证） | v1.2：`typeof` 过滤静默降 undefined = 假新会话 200，违 fail-closed 与「在场 → string∧regex」钉 |
| 21 | 拆包前置 plain-object guard（原语 body → 400） | v1.3 Atlas-reveiw 建议 1：`in` 对原语抛 TypeError→500 违 fail-closed |
| 22 | scopeId 'main' 装配硬编码 = 单 scope 契约 | v1.3 注记：wire 不携 scopeId（与裸形一致）；多 scope 后链随 route scopeId 透传再松开，防硬编码漂移 |
| 23 | 已删会话不可派生（filterDeleted 过滤）= 对形 | v1.3 注记：listSessions 过滤 ⇒「不可见即不可派生」，与 UI 可得面（源=已 attach）一致；后链放开须显式裁 |
| 24 | T3 接口实形命名 `reapAll()` ≡ §2 钉 `dispose()`；注册表 `Set<pid>` ≡ 钉面 Set<ChildProcess> | v1.4 实勘回票：单点 killGroup 幂等 + close 自清语义逐字达成；命名避免 dispose 资源释放误读；无外部消费者，等价替换不构成行为偏差 |
| 25 | pw L5 采真引擎长回合作组灭验证（票面 fake-atlas 变体） | v1.4：真引擎端到端更强（5s 中段存活防自然终假阳）；孙层收割由单测真 sleep 孙腿覆盖（abort 组杀达孙判据在）；判定单注记 |

## §6 风险与红线面

- **spawn 注入**（§5-3 钉）｜**文件读面**：realpath+前缀围栏、目录/FIFO 禁读、nosniff、svg CSP、尺寸帽——全十腿断言，禁静默放宽。
- **detached 变更**：引擎 `--print` 面零控制终端依赖（TUI probe 无涉）；stdio 三 pipe 语义不变（detach 只改进程组归属）；canon 全量回归把门。
- **真引擎腿网关依赖**：L1/L5 候 fixtures R3/R4 前置（~/.atlas settings+credentials 拷贝入沙箱）；网关停滞窗 = 腿红非制品，判定单按既有晨间窗口账形分记。
- **转录零写**：fork 由引擎写新转录（host 只回读 id）；父转录零改写 = L1 sha 恒等腿。
- **fork fence 残余窗（v1.2 记账）**：oracle 判定 → spawn 间源会话被删 → 引擎 miss 降级全新会话（窗极小，v0 记账；后链若收 JSONL 原子删面再收紧）。
- **发布停点**：publish 分类器若拦 → 停候用户晨键（打破「无人值守」的唯一闸，转呈无效铁律既裁）。