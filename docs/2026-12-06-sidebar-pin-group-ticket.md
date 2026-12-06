# W-SIDE-1 工单：侧栏置顶/分组（0.1.13）

出稿 = Atlasweb-F4（2026-12-06）。**波位** = 产品规划 #13(a)「侧栏信息架构」+ 0.1.11 判定单 §8「置顶/分组 → 0.1.12」顺延（0.1.12 版位已被 W-WEB-1 AW-T1 占用 → 本波 **0.1.13**；openFile 顺候 0.1.14）。
**授权面**：规划带全版授权（2026-12-03 亲键「我直接授权到以规划的所有的版本发布」+ 2026-12-02「未来10版发布默认授权·无人值守·生产可用优先」）＋ 2026-12-06 夜间全权（「整体交给你来裁定」）。
**铁律不豁免**：授权非跳门——判定单落盘 + 双 counter 在案 = 段 L 前置；publish 分类器撞 = 停点候用户亲键（转呈无效）。本工单先呈 Atlas-reveiw 波前审计（§0 活码主张逐点实证），审计 PASS + 必改折入后才发双信号。
**排程约束**：不与 W-WEB-1 AW-T1（atlasweb-main 进行中，0.1.12）混面——本波开工信号 **候 AW-T1 段 L 收口**后触发。

**v1.1（2026-12-06，Atlas-reveiw 波前审计折入）**：方向 PASS（§0 主张全数直核命中，零引错行；runtime listSessions 全量性补充实证 = 非分页全量 + 4096 超限 429 非伪完整）+ **必改 1**（deleteGroup 缺组语义 §2/§3 自相矛盾 → 取 §2 **幂等**：HTTP DELETE 幂等惯例 + 读后删除竞态 UX；§3 腿勘正 = PATCH 缺组 400 / DELETE 缺组 200 幂等）+ **建议 4 全采**（① 新写路由 `?scopeId=` 显式钉 + connection URL 同形；② **pin×group 双现正交** v0 允许（pin=快捷区与组织分组正交，零特判）：组区不排除已 pin 行、rest = 未 pin ∧ 未分组、gate 补 S12 腿；③ envelope op 名逐条钉；④ pinnedAt 同毫秒 tiebreak = sessionId 字典序 + S2 腿形钉）。注记 4 入账（双枚举成本 / 4096 轴 429 / 写侧零校验无害 / **多标签整文件丢更新** = 非仅显示面，ETag 后链）。

## §0 活码重核 @98151a7（origin/main tip = 0.1.11 收口树）

1. **sidecar 命名空间既设 = `.atlasweb/`（scope 目录内，host 自有）**：`sessionSidecar.ts` 已承载 `deleted.json`（tombstone）+ `titles.json`（标题 override）——原子写（同目录 `tmp-<pid>-<ts>-<rand>` + rename）、损坏 fail-open（坏 JSON → 视为空 + stderr 注记）、**零引擎转录触碰**（W-USE-2 v1.1 必改 1 红线：custom-title 行禁直写）。本波同族扩面（pins/groups）零新命名空间。
2. **host 投影钩子既设**：`sessionHost.ts`（229 行）`listSessions` 后处理链 = `filterDeleted` + `withTitleOverrides`（scopeDirs map 定位，零二次探测）；`deleteSession`/`renameSession` 写 sidecar（scopeDenied/invalidRequest fail-closed error 族）。本波钩子并入同链。
3. **wire 族既设**：`httpHost.ts:545-586`——`GET /sessions`（envelope = `sendEnvelope(res,'listSessions',...)`）；`/sessions/<id>` DELETE/PATCH（`readJsonBody` + 类型 fail-closed 400 + 合同 error 族 scopeDenied 403 / invalidRequest 400）。新路由挂同 auth fence（401 归既有面）。
4. **client 族既设**：`web-connection/index.ts:75-96/:391-399`——`listSessions(opts{scopeId,pageToken})` / `deleteSession` / `renameSession`；scope 缺省 'main'；envelope `request()` 封装。
5. **controller VM 既设**：`controller.ts:10-14` `SessionRowVM {id,title,messageCount,updatedAt}`；`SessionListModel {status,error,rows}`；`deleteSession`/`renameSession` 在 :201/:211。
6. **视图族既设**：`NavigationColumnView.tsx`（194 行）——`data-session-list`、行 `data-session-id`、hover 菜单 `data-session-menu` + `data-session-action='rename'|'delete'`、行内重命名表单、删除确认 dialog（role=dialog aria-modal）；受控 props 归装配面 `index.tsx:341-381`（pendingDeleteId/renamingId 态 + controller 调用）。`SidebarColumnView.tsx` = header/body/footer 三段框架。
7. **引擎零 pin/group 概念**（AtlasCode 0.1.143 parse.ts/session 面 grep 零命中）+ **转录零写红线** ⇒ 置顶/分组**必落 host sidecar**（与 delete/rename 同族判例），引擎面零改动。
8. **排他面**：现列表顺序 = carrier/runtime 序（mtime 族）；搜索面 = 命中行平铺（snippet）；mobile drawer 复用同视图。

## §1 范围（T1-T4 本波；T5/T6 收口）

- **T1 置顶（pin）**：hover 菜单「置顶/取消置顶」；侧栏置顶区（顶部独立 section，按 pinnedAt 倒序）；持久化 `.atlasweb/pins.json`；删会话级联清 pin。
- **T2 分组（group）**：分组 CRUD（新建/重命名/删除）+ 会话归属（**v0 单归属**：一个会话至多在一个分组）；侧栏分组区（分组序 = 创建序；组内按 carrier 序）；「移至分组…/移出分组」菜单；删组 → 成员回落未分组区。
- **T3 UI 装配 + a11y**：sections 渲染（置顶 → 分组区 → 其余）；组头折叠（**折叠态 ephemeral，不持久化 v0**）；aria（置顶钮 `aria-pressed`；section `aria-labelledby`；组头 `aria-expanded`）；键盘可达（菜单 Tab/Enter，无拖拽依赖——WCAG dragging-alternative 先行，**拖拽 v0 不做**）。
- **T4 零回归 + 空态**：sidecar 缺席 → 扁平列表逐字节同现状（data-* 稳定）；空组渲染组头 + 轻提示；搜索面零变。
- **非范围（登记不排）**：拖拽排序/跨组拖拽；多组归属；折叠持久化；分组颜色/图标；置顶数量帽调优；`/webui`（0.1.12 AW-T1）；openFile（0.1.14候）。

## §2 接口钉（实施按此；偏差须工单回票）

```
// packages/web-host/src/sessionSidecar.ts（扩面，同族纪律恒守）
// pins.json：{v:0, pins:[{sessionId, pinnedAt}]}（pinnedAt = ISO 串）
// groups.json：{v:0, groups:[{groupId, title, members:[sessionId...]}]}
//   （数组序 = 展示序；members 序 = 组内展示序〔写入时并入尾部〕）
readPins(scopeDir): Map<string /*sessionId*/, string /*pinnedAt*/>
writePin(scopeDir, sessionId, pinned: boolean): void      // 幂等；pinned=false 移除
readGroups(scopeDir): Array<{groupId,title,members:string[]}>
createGroup(scopeDir, title): {groupId:string}            // groupId = `g-${Date.now()}-${rand6}`
renameGroup(scopeDir, groupId, title): void               // 缺组 → invalidRequest
deleteGroup(scopeDir, groupId): void                      // 缺组幂等零错（v1.1 必改 1）；成员自动回落（members 移除）
setSessionGroup(scopeDir, sessionId, groupId: string|null): void
//   单归属强执：并入前先自其它组 members 移除；null = 移出；缺组 → invalidRequest
// 帽（fail-closed 400 invalidRequest 由上层抛）：pins ≤ 500 / groups ≤ 50 /
//   每组 members ≤ 200 / 组标题 1-40 码点
// 写侧恒原子（writeSidecarJson 同族）；读侧恒 fail-open（损坏 → 空 + stderr）

// packages/web-host/src/sessionHost.ts
SessionHost 增：
  sidebarState(request:{scopeId}): Promise<{
    pins: Array<{sessionId: string; pinnedAt: string}>
    groups: Array<{groupId: string; title: string; members: string[]}>
  }>
  // 投影过滤：pins/groups.members 中不存在于「当前可见会话集」的 id 一律剥除
  //   （可见集 = runtime listSessions 行 id 集 ∩ 非 tombstone）——外域/陈旧 id
  //   零泄漏零渲染；空组仍返回（管理面可见）
  pinSession(request:{scopeId,sessionId,pinned:boolean}): Promise<void>
  createSessionGroup(request:{scopeId,title}): Promise<{groupId:string}>
  renameSessionGroup(request:{scopeId,groupId,title}): Promise<void>
  deleteSessionGroup(request:{scopeId,groupId}): Promise<void>
  setSessionGroup(request:{scopeId,sessionId,groupId:string|null}): Promise<void>
  // deleteSession 增：同 op 级联移除 pins 与 groups.members 中的该 id（幂等）

// packages/web-host/src/httpHost.ts（同 auth fence；envelope/合同 error 族同族；
// 全部新路由携 `?scopeId=`（缺省 main，与 /sessions 同形——v1.1 建议 1））
GET    /ui/sidebar?scopeId=                → sendEnvelope(res,'sidebarState',...)
PUT    /sessions/<id>/pin?scopeId=          body {pinned: boolean}（非布尔 → 400）
POST   /ui/groups?scopeId=                 body {title: string}   → {groupId,title}
                                           → sendEnvelope(res,'createSessionGroup',...)
PATCH  /ui/groups/<groupId>?scopeId=       body {title: string}   → 'renameSessionGroup'
DELETE /ui/groups/<groupId>?scopeId=       → 'deleteSessionGroup'；缺组恒 200（幂等，v1.1 必改 1）
PUT    /sessions/<id>/group?scopeId=       body {groupId: string|null}（缺键/类型错 → 400）
                                           → 'setSessionGroup'
// envelope op 名逐条钉（v1.1 建议 3）：sidebarState / pinSession / createSessionGroup /
//   renameSessionGroup / deleteSessionGroup / setSessionGroup
// body 拆包前置 plain-object guard（v1.3 判例：原语 body → 400，禁 in 抛 TypeError→500）

// packages/web-connection/src/index.ts（AtlasConnection 加性；URL 携 scopeId 同形——
// v1.1 建议 1：`ui/sidebar?scopeId=` / `sessions/<id>/pin?scopeId=` / `ui/groups?scopeId=`）
getSidebarState(opts?): Promise<SidebarState>
setPinned(sessionId, pinned, opts?): Promise<void>
createGroup(title, opts?): Promise<{groupId}>
renameGroup(groupId, title, opts?): Promise<void>
deleteGroup(groupId, opts?): Promise<void>
setSessionGroup(sessionId, groupId|null, opts?): Promise<void>

// packages/web-code/src/controller.ts
SidebarModel = { status:'idle'|'loading'|'ready'|'error'; pins: Map<string,string>;
                 groups: Array<{groupId;title;members:string[]}>; error?:... }
controller.sidebar: ObservableSnapshot<SidebarModel>            // 新快照面
controller.sections(): Array<{kind:'pinned'|'group'|'rest'; key?:string; title?:string;
                              rows: SessionRowVM[]}>            // 纯派生
//   pinned 区 = 按 pinnedAt 倒序（同毫秒 tiebreak = sessionId 字典序升，v1.1 建议 4）；
//   groups = 组数组序（**组区不排除已 pin 行**——pin 与分组正交，v1.1 建议 2）；
//   rest = 未 pin ∧ 未分组（carrier 序）
// loadSessions/refreshSessions 并行拉 sidebarState（失败 → status error，
//   列表本体照常渲染——侧栏状态非阻断面）

// packages/web-code/src/views/NavigationColumnView.tsx
props.sections?: NavSection[]           // 在场 → 分节渲染；缺省 undefined → 现状扁平（零回归）
props.onTogglePin?(sessionId, pinned): void   // 菜单钮（aria-pressed=当前态）
props.groupChoices?: Array<{groupId,title}>   // 「移至分组…」子菜单源
props.onSetGroup?(sessionId, groupId: string|null): void
props.onCreateGroup?(sessionId): void         // 「新建分组并移入」流
props.onRenameGroup?(groupId, title): void
props.onDeleteGroup?(groupId): void
// 菜单形：hover 菜单增 data-session-action='pin'；行级「分组」项 data-session-group-menu
// 组头 data-group-header={groupId} + data-group-toggle + aria-expanded
// 置顶区 data-section='pinned'；组区 data-section='group'
```

## §3 gate 形预注册（RED 腿名单 = T6 判据面）

**unit（bun test）——sessionSidecar 族**
- pins：取舍幂等/round-trip（pinnedAt ISO 保序）/损坏 pins.json fail-open/cap 500 → invalidRequest。
- groups：create→read→rename→delete round-trip；members 单归属强执（并入 B 组 → A 组自动移除）；null 移出；缺组 invalidRequest；cap 50/200、标题 1-40。
- 级联：deleteSession 后 pins 与 members 中该 id 消失（幂等重放）。
- 原子写形：写入后 `.atlasweb/` 无残留 tmp 文件（rename 收口）；并发串行（同进程两写 = 后胜形状、无坏 JSON）。
- **转录零写断言**：全测试面 scope 目录内 `.jsonl` mtime/sha 前后恒等。

**unit——sessionHost / wire 族**
- sidebarState 过滤：pins/groups 引用的外域/已删（tombstone）id 剥除；空组保留。
- sidecar 全程缺席 → listSessions 行与基线逐字等价（零回归判据）。
- 路由族：GET /ui/sidebar 401（未授）/200；PUT pin 非布尔 → 400；PUT group 缺键 → 400、原语 body → 400；PATCH（rename）缺组 → 400；**DELETE 缺组 → 200 幂等**（幂等重放腿对表，v1.1 必改 1）；scopeDenied → 403；新路由 `?scopeId=` 透传核查（非 main scope → 对应 sidecar 定位）。

**pw（e2e/sidebar-pin-group.pw.ts，真候选件；readonly 宿主为主 + exec 宿主一条）**
- S1 置顶持久化：置顶 → reload → 置顶区在（行同 id）。
- S2 置顶序：pin A 再 pin B（间隔 ≥1ms）→ B 在 A 上；同毫秒形按 sessionId 字典序 tiebreak 断言（v1.1 建议 4）。
- S3 分组：新建组「项目」→ 会话移入 → 组区渲染 + data-section。
- S4 单归属：A 组行移入 B 组 → A 组无此 id、B 组有。
- S5 移出：null → 回未分组区。
- S6 删组：组头消失、成员回落 rest。
- S7 删会话：行、pin、组成员位三面同清（reload 后）。
- S8 搜索零变：分组态下搜索命中行为不变（data-search-hit 在）。
- S9 a11y：pin 钮 aria-pressed 翻面；组头 aria-expanded 翻面；键盘 Tab/Enter 可达全菜单动作。
- S10 零回归：sidecar 全缺席 → 列表 DOM（data-* 集）与 0.1.12 基线一致（golden 面外另证）。
- S11 exec 宿主：置顶/分组不扰 execution 会话流（打开已 pin 会话照常回放）。
- S12 pin×group 双现正交（v1.1 建议 2）：同 id 置顶 + 归组 → 置顶区与组区各现一次（同 id 两处 data-session-id）、rest 区无该 id。

**gate 准绳**：bun 全仓 0 fail；pw canon 全量（**新基数 = AW-T1 收口计数 + 本波 12 腿**〔S1-S12〕，逐枚对表）；golden——侧栏面必触（01/04/05/06/07/08 侧栏可见）→ T6 按判定形**重采 `e2e/golden/0.1.13/`**（0.1.12 地板原封），pixel-diff 全归因表入判定单。
**家规**：pw/bun 全量日志落 `.superpowers/sdd/2026-12-06-wside1/logs/`；判定单 `docs/` 落盘；双 counter（Atlasweb-F4 复核 + atlas-mainline-f4 实物核）前置段 L。

## §4 TDD 实施序（atlasweb-main 落码；每 task 末全绿 + 提交）

- **T1 sidecar+host+wire**（红：sidecar pin 族 + host sidebarState 过滤 + 路由 400/403 腿）→ pins.json 读写 + sidebarState/pinSession + GET /ui/sidebar + PUT pin + connection 三方法 + controller.sidebar 快照。
- **T2 分组面**（红：group CRUD 族 + S3-S6）→ groups.json + 5 host 方法 + 路由族 + connection 其余方法。
- **T3 UI 分节**（红：S1/S2 + sections 渲染）→ controller.sections + NavigationColumnView sections 分支 + 置顶区/组区/组头折叠 + index.tsx 装配。
- **T4 菜单+a11y+回归**（红：S7-S12）→ 行菜单 pin/分组子菜单 + aria + 键盘可达 + 空组空态 + 级联清 + 双现正交。
- **T5 回归**：bun 全仓 + pw canon + golden 重采判定（必重采 0.1.13 集）。
- **T6 收口**：bump 0.1.13 → 判定单（含 pixel-diff 归因表）→ 双 counter → 段 L（publish 双 org——分类器拦即停点候用户亲键）→ anchor 固化 → live 升级 → F4 七面验证（**新第 5 面候选：/ui/sidebar 标记面**——安装树标记 + unauth 401 + 自属实例 pin/group 回合腿 + golden 照案）。

## §5 审视记录（逐点自决；报裁项 = 零）

| # | 自决 | 理由 |
|---|---|---|
| 1 | 存储 = `.atlasweb/pins.json` + `groups.json`（sidecar 同族扩面） | W-USE-2 判例：转录零写红线，delete/titles 同族；引擎零 pin 概念（§0-7 直证） |
| 2 | v0 单归属（会话至多一组） | 多归属 = 渲染重复与排序歧义，UI 复杂度陡增；实际使用「分区」语义足够；多归属登记后链 |
| 3 | 置顶序 = pinnedAt 倒序；组序 = 创建序；组内 = 并入序 | 用户心智「最近置顶在上」；组为手动组织面，稳定序优于时间序 |
| 4 | 跨区排序 = 置顶 → 分组区（按组序）→ 未分组（carrier 序） | 置顶最高优先；分组区承载手动组织面；其余保持现状零扰动 |
| 5 | 折叠态 ephemeral（不持久化） | 持久化折叠 = sidecar 第三次写面+多标签竞态；收益低；后链候 |
| 6 | 拖拽 v0 不做（菜单动作先行） | WCAG dragging-alternative：拖拽必须有单指针/键盘替代；先做替代面再评估拖拽增益 |
| 7 | sidecar 损坏 fail-open + 外域 id 剥除 | 与 deleted/titles 同纪律（host 零崩、不渲染脏数据）；除列投影以可见集为权威 |
| 8 | sidebarState 独立 GET（不并入 listSessions envelope） | carrier envelope 形状零污染（测的=发布的判据面稳定）；组合失败非阻断（列表照常） |
| 9 | 删会话级联清 pin/membership（写时清 + 读时剥双保险） | 写时清保 sidecar 不膨胀；读时剥保陈旧 id 零渲染（双保险同族既有 filterDeleted） |
| 10 | 版本位 0.1.13（0.1.12 = AW-T1）；openFile 顺候 0.1.14 | §8 原「→0.1.12」被 AW-T1 占用；串行同仓防混面（ticket v1.4 既定纪律延伸） |
| 11 | 置顶/分组均受 auth fence 后（401 归既有面，新路由零自证） | W-DLV-1 workspaceFile 必改 1-a 判例同形 |
| 12 | 帽值 500/50/200/40 码点 | 防 sidecar 膨胀（titles 教训 64KB 面）；上限远大于实际用量，超帽 = 400 fail-closed |
| 13 | deleteGroup 缺组 = **幂等零错**（DELETE 恒 200） | v1.1 必改 1（Atlas-reveiw）：HTTP DELETE 幂等惯例 + 读后删除竞态 UX；PATCH rename 缺组仍 400 |
| 14 | pin×group **双现正交**（组区不排除已 pin 行；rest = 未 pin ∧ 未分组） | v1.1 建议 2：pin=快捷区与组织分组正交，实现零特判；S12 腿直证 |
| 15 | 新写路由 `?scopeId=` 显式（缺省 main 同 /sessions 形） | v1.1 建议 1：wire 形状统一，防多 scope 后链漂移 |
| 16 | pinnedAt 同毫秒 tiebreak = sessionId 字典序升 | v1.1 建议 4：ISO ms 分辨率下序不确定；S2 断言按 tiebreak |

## §6 风险与红线面

- **转录零写**：本波全部写路径恒在 `.atlasweb/`（测试断言 jsonl mtime/sha 恒等）。
- **多标签并发**：sidecar 后写胜——**整文件丢更新**（两标签各建一组 → 后写者组集合并面丢前者），非仅显示陈旧（v1.1 注记 4 勘正措辞）；单用户本机工具量级 v0 可接受，ETag/版本位后链候。
- **双枚举成本**（v1.1 注记 1）：每次载入 = GET /sessions + GET /ui/sidebar 各一次全量 scan + 每会话头读——本地量级 v0 接受，ids-only 优化需引擎包加性方法（跨仓，不在本波）；4096 会话轴 → 两 face 各自 429（侧栏 pin/group 数据在盘不丢，v1.1 注记 2）。
- **wire 新增面**：全部 envelope 合同 error 族 + plain-object guard（W-DLV-1 v1.3 判例）；401 归既有 auth fence。
- **golden 面必触**：侧栏视觉变更 → 0.1.13 集重采 + 全归因（无归因不放过）。
- **发布停点**：分类器拦 → 停候用户亲键（唯一闸，转呈无效铁律既裁）。