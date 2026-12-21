# W2 预注册草案（会话权限状态与排队；B 联调）——v2（review 预审裁定并入 @2026-12-21，呈 F4 会签）

- 成文：2026-12-21；呈：Atlasweb-review（预审）→ Atlasweb-F4（会签）
- 工单：docs/2026-12-20-w0138-web-w1-w5-ticket.md §W2（v1.3）；手册 W2 状态机表七行（roadmap :174-182）
- F4 派单（2026-12-21 回执）：W2 = revision 授权态 + 状态机七行 + settle 窗目标语义 + forkFrom L5 rider + 授权后重读判据 + 接缝显文

## 0. 勘察记（码位锚点，2026-12-21 实勘）

| 锚点 | 现状 |
|---|---|
| createSession 顺序（executionRoutes.ts:309+） | workspaceAuth → permissionSelection → **modelRejection（503 能）** → attachments/references/text → **forkFrom 域判** → spawn——**L5 rider 病灶：域判后于 models resolve，503 可遮蔽 fork fail-closed** |
| permissionSelection（executionRoutes.ts:181） | verifyPermissionSelection(value, confirmed, local, available)——**零 revision/零宿主持久**（T06-B 过渡形：引擎回显 = 展示源，payload 窗内落 default） |
| permission-mode 端点（httpHost.ts:654） | observedPermission 引擎回显（展示态）；宿主无 `用户+产品+工作区+会话` 授权态存储 |
| settle 窗（web-code index.tsx） | T06-B settle 门（queue 0 + 未确认面 0）+ 窗内落 default 过渡形 |
| 队列（queue.ts） | 队列读投影（§3 纯视图零执法）——W2 执法语义待落 |
| fork 域判（forkTargetProbe.ts） | workspace 域判 oracle 已在（W-MAINT-1 T3 v1.4）；唯顺序待 rider |

## 1. 卡结构（TDD 分段，一次一卡内分段提交）

- **T1 宿主 revision 授权态**：`H/execution/permissionState.ts` 新存储——键 = `用户(actor 指纹)+产品+工作区+会话`（无会话期 = 草稿引用键），值 = {mode, revision, bypassAuthorized, confirmedAt}；持久化面 = 会话 sidecar 同域（0600）；**客户端标志位/localStorage 永不授权**（接缝显文：引擎回显 = 展示态）。
- **T2 状态机七行逐行**（roadmap 表；每行 bun 判据 + 禁止行为断言）：待确认窗（关闭/取消不提交不切换）/ 确认开（宿主确认成功入 Bypass，失败保留原选择显原因不自动发送）/ 发送成功失败分列（选择不清零，草稿保留）/ Bypass 退出（拒复用旧授权 + 队列处置 + 目标不可用明确退审批）/ Auto 失效（信任或模型变更 → 原因 + 修复入口）/ 刷新多标签（宿主 revision 查询，陈旧写入失败，鉴权失效暂停高权限）/ 新建派生切换（绝不继承源会话授权）。
- **T3 submit 携带与队列**：每次 submit 固定 mode + 授权版本；turn.accepted 绑真实 turnId；排队切高权限**不升级旧轮**（运行前重校验）；退出阻断未开始旧 Bypass 轮（暂停 + 重确认提示；队列不可暂停 = 契约显文，禁默默换模式执行）；运行中轮禁下拉热改。
- **T4 settle 窗目标语义**（T06-B 落钉替换过渡形）：绑定/回显未建立窗内的提交——已显式确认 Bypass = **payload 随草稿引用 + 授权版本校验携带**（建会话单次转移）；授权不可核 = fail-closed default + 明示「未确认按审批呈现」。取消/切目录/派生/新草稿不复用确认；重试同提交标识查结果不重复启动；草稿正文与授权记录分开存。
- **T5 forkFrom L5 rider**：createSession 内**域判前置到 modelRejection 之前** + models resolve 503 不遮蔽 fork 400（域判先判 → 域外 400 零 models 触达；域内才 models）——wdlv1 L5 腿转绿（W2-rider 既有账清账）。
- **T6 授权后重读判据**（F4 W1 集成缝裁）：信任/能力授权动作后**强制重读**信任/能力；缓存标过期（stale + 失效戳）；models/能力查询失败 = 保留最后已确认信息并标过期，禁发起未证实高权限操作。
- **T7 pw 腿族**（新文件 e2e/wperm2-state.pw.ts，预注册 --list 另行推导；基线 = 现状态机表七行 pw 可驱行 + settle 窗目标语义两腿 + fork rider 一腿）。

## 2. 预注册判定面（草案，待会签钉死）

- bun 判据：T1 存储形/修订冲突/陈旧写入/多标签并发（假 upstream 注入形，同 w1TrustSelection 家法）；T2 七行每行一判据 + 禁止行为断言；T3 排队不升级/退出阻断/重试幂等；T4 窗内 Bypass 携带（不落 default）+ fail-closed 明示 + 单次转移 + 不复用矩阵（取消/派生/新草稿）；T5 顺序判据（models 失败下 fork 域外仍 400）+ wdlv1 L5 转绿；T6 授权后重读 + 过期标注 + 禁未证实高权限。
- pw 判据：settle 窗 Bypass 携带端到端（确认 → 窗内提交 → 建会话以 Bypass 启动非 default）+ fail-closed 明示面 + 刷新陈旧写入失败面 + 派生不继承授权面。
- bun gate + 全量 pw 回归（三 env）+ 词表负腿纪律照常；canon 增量 = --list 实测随实施。
- 不做：引擎侧语义（supportsAutoMode 角色缝 = 独立波）；W3 客户端展示面重构（仅接缝显文必需的最小改）。

## 3. 预审裁定（review，2026-12-21——七段结构批准，四裁定并入）

1. **存储位置：sidecar 同域采认 + 命名空间隔离硬要求**——单一配置根面（信任态已在 `<cfgDir>/.atlas.json`，permissionState 作同域 sidecar 免第二状态域），0600 + 原子写（temp+rename）；**旗标：permissionRevision 与 trustRevision 必须分命名空间**（同文件两子面各计各的 revision，禁共享计数器——否则 W1 撤销信任顶掉 W2 授权态乐观锁，两卡互踩）。**〔实施偏差记档 @fac62ca，安全复审 2026-12-21〕**：T1 落码后自动安全复审四项（键歧义 HIGH / 共享文件 RMW 竞态 HIGH〔引擎 CLI 同样 RMW .atlas.json 且不守主机锁——共享文件 + rename = 整文件 last-writer-wins〕/ bootstrap 复制传播 HIGH / 乐观锁 TOCTOU MEDIUM）→ 存储面升级为 **`<cfgDir>/permission-state.json` 独立单主文件**（宿主唯一写者，单线程同步 RMW = 临界区——②④结构性消除；键 = JSON 数组无歧义编码——①消除；bootstrap 拷贝排除负控——③消除）。同目录同 0600 = ①「同域 sidecar」精神保持，隔离从逻辑子面升级为文件级；隔离硬要求由结构性满足（更强）。
2. **actor 入键：采认（Bypass 授权绑 actor）+ fail-closed 面**——grant 记录绑定确认 actor；同凭据他 actor 的 bypass 提交 = **未确认拒绝**（fail-closed，复用 T06-B「未确认 · 按审批呈现」明示面）；显示面照 re-derive 真相（他 actor 可见 bypass 在案但自身未确认）。安全正确 > 多标签便利，此裁可逆候 F4 改判。
3. **队列契约：最小形采认**——入队 revision 校验 + 退出/降权时阻断未启动旧 bypass 轮（显式重确认或取消提示，禁静默按他模式执行）；不做会话级暂停原语（真需要另立卡）；运行中轮不热改（手册原文）。本裁定 = 手册「先提队列契约」之契约本体，入档。
4. **503 单向不遮蔽：保持确认**——fork 域判前置，域判 400 恒胜于 resolve 503；bun 腿断言排序面（域判失败 → 400 与 resolve 状态无关）。W2-T5 落地 = L5 canon 红转绿，最后一笔既有账清零。
5. **T4 补（F4 防走样钉 2026-12-21 终版）**：settle 窗目标语义 = 窗内**已显式确认 Bypass 的提交随草稿引用 + 授权版本校验携带**（建会话以 Bypass 启动，不落 default = pw 主断言）；**仅授权不可核**（无草稿引用/版本不符）才 fail-closed default + 明示。T06-B「窗内一律 default」= **过渡形非目标**——T4 判据按目标语义写，禁把过渡形当目标照抄。不复用矩阵（取消/切目录/派生/新草稿）照草案。

## 4. 原 F4 会签候问（已由预审裁定收敛，呈会签确认）

1. ~~存储位置~~ → 预审①（sidecar 同域 + 命名空间隔离）。
2. ~~actor 维度~~ → 预审②（入键 + fail-closed；可逆候 F4 改判——若 F4 改判放宽，fail-closed 面降级为明示不阻断）。
3. ~~队列暂停契约~~ → 预审③（最小形）。
4. ~~503 语义~~ → 预审④（保持）。
