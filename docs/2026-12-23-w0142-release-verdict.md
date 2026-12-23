# W-0142 @0.1.42 判定单（gate report）

- 成文：2026-12-23（卡 1 收口）；回票对象：Atlasweb-F4（发布托管 + 复核）+ Atlasweb-review（预审六焦点复验）
- 判定：**GO**——0.1.42 候选件齐备，验证面全绿（bun 全仓 1215 pass / 1 skip / 0 fail + pw canon 133 passed / 0 failed @27.0m），提请发布序执行（F4 托管——预授权在档）。
- 工单：docs/2026-12-23-w0142-web-ticket.md（**v1.0 @5bf6b18 双签源**；F4 会签 + review 预审六焦点「W42a–d 落码开工」签认 + CT1 对表腿折入终闭在案）
- 波链：393ccec（草案 v0.1）→ 5bf6b18（v1.0 双签 + CT1 对表腿 T1–T5 映射折入）→ d26683d（W42a 只读断言锁定）→ f19990e（W42b 宿主写适配器 + 双 POST）→ 9c5311b（W42c 面板写 UI + 状态机 + connection/controller 写消费）→ 546cd4f（W42d pw 活体腿）→ d55f3c6（bump 0.1.42 + **tag v0.1.42 = post-bump HEAD**——release-point 顺序规则第二执行）

## 1. 候选件

- 包：`@atlaswork/atlasweb` **0.1.42**（双 org 发布序含 `@atlasharness/atlasweb` 同源件）
- tarball（atlaswork）：`~/.claude/jobs/8006879d/tmp/w142-release/atlaswork-atlasweb-0.1.42.tgz`
- sha256（atlaswork）：`8a8ab3950929e5ab8c9d8685c2c3e98934de310ab8287d2c0179e8dd5ec54596`
- tarball（atlasharness）：`~/.claude/jobs/8006879d/tmp/w142-release/atlasharness-atlasweb-0.1.42.tgz`
- sha256（atlasharness）：`65966f8604ec796d778bd8af7de79226ad2ed71850da85853bda53fd89e24374`
- 镜像纪律：双包逐文件 diff 唯 package.json name 行（5 行 = 1 hunk）
- 发布件自 **tagged 树构建**：tag v0.1.42 @d55f3c6（bump commit = post-bump HEAD）
- carrier 块双包同核：`{version: "0.1.168", runtimeSha256: 31cfde30…a49b}`（**pin 沿袭零 bump 零格I 重签**——CT0 定谳写 face 0.1.168 已足；格J 真值表原针续绿）
- 配对 = **Web 0.1.42 ↔ Code 0.1.168**（沿袭 0.1.41 配对；格I attestation 锚 4aebde3e↔6af51e6f 不变）
- version contract：根 package.json = apps/atlasweb/package.json = 0.1.42（capture-golden/version-contract/sessionSnapshot EXPORT_VERSION 四点同值，契约腿绿）

## 2. 实施面（卡 1——TaskListPanel 项目任务写入）

- **W42a 只读断言锁定**（d26683d）：错项目双 cwd 读隔离 / 坏配置读面 rc0 unavailable 分族（CT-06 对表）/ 撤销 scope_denied 同形——写卡先行基座，W41 断言全冻结零删。
- **W42b 宿主写适配器 + 双 POST**（f19990e）：taskWriteProbe（argv 数组 + `--flag=值` 单参数形禁 shell 拼接；body 白名单闭集——未知键/缺 subject/超帽/禁传 status·自选 ID → invalid_request **零外呼**；realpath 锚 CT0 规避 + 消失目录 unavailable 未发起分立；非阻塞 spawn 超时 SIGKILL + 输出帽 + 退出清理；rc 分态映射——rc0 业务错先识别再判成功，rc2 → invalid_request，rc1/超时/rc0 违形 → outcome_unknown **已发起结果未知禁视作未写**；成功形逐字——create status=pending / update result=updated ∧ ID 一致）+ httpHost 双 POST（同源 fence + no-store + 域检 403 零写外呼 + 失败体统一形 + 状态映射 400/403/404/409×2/502/503×2）。
- **W42c 面板写 UI**（9c5311b）：taskWriteModel 纯函数状态机（迁移闭集九组合——**CT-08 引擎零强制 = 宿主 UI 承载语义钉形**；单飞锁；seq 迟到过滤；conflict 三值 + rebase；unverified 禁重复提交直到看过最新清单——回读纪律；空 optionals 省略——禁清空语义）+ TaskListPanel 写形（write 缺席 = W41 只读零回归；virgin「新建任务」入口；条目操作钮按迁移闭集；**本会话节恒只读零写入口**——C3-(a) 沿袭）+ connection 双方法（**写安全降形 outcome_unknown** 与读面分立）+ controller 回读纪律（accepted/outcome_unknown/hook_rejected 必回读；conflict 零自动回读；代际守卫域切弃置）。
- **W42d pw 活体腿**（546cd4f，10.3s 绿）：UI「新建任务」（中文 subject——argv 安全面 T5 子集）→ 宿主 POST → 引擎 CLI create 持久 → **独立 CLI list 回读可见**（不经宿主面第二读路径——**写后读反向闭合，W41 读直证成环**）+ 面板回读收敛 + 开始迁移 → CLI in_progress（CT-08 宿主承载活体）。
- **安全审查随批三发现**：#1 spawn 后 error 禁漂移为未发起（spawned 旗跟踪——post-spawn → outcome_unknown）#2 成功形逐字校验（SDD「创建 pending 或更新 result=updated 均匹配」+ update ID 一致）双修落码；#3 依赖强制前置 = CT-08 语义钉形已裁（引擎 expected-revision CAS 为原子闸；事务性前置 = CT2 引擎卡另裁——工单随行注记在档）。

## 3. 验证面（全绿）

- bun 全仓：**1215 pass / 1 skip / 0 fail**（126 文件 4264 expect；post-bump 终跑；含词表负腿 + 版本四点契约 0.1.42 + 格J 5/5）
- pw canon：**133 passed / 0 failed（27.0m）**（发布候选件 0.1.42 × 真件 0.1.168；含 w0141 读腿 + w0142 写腿活体双向环）。三次跑账如实记档：第一跑 1 fail = W41 腿「项目节零 button」冻结项被 W42c 写 UI 合法超越（5 = 新建 + 2 任务 × 开始/完成——迁移闭集正确呈现非回归）→ 工单变更冻结项迁形 @1f9276d（**本会话节恒只读零写入口**承继断言；SSR 腿 write 缺席零钮仍锁 0.1.41 只读形——非删断言换绿）；第二跑 1 fail = wui1 stagger 动画时序采样 flake（全载机器形——单腿复跑 18/18 绿 @7.7s 实证）；第三跑终绿零红。
- 格I/格J：pin 零 bump 零重签——attestation 锚 0.1.168/4aebde3e 续役，格J 5/5 原针绿（suites 计数随本判定单订正为信息面）

## 4. 随行账

- 复核基线：**本判定单落盘 commit**（含 W42a-d 全增量 + bump + pw 腿——F4 令「交付回执含后续卡增量一并注明」：复核面 = 六焦点 + 活体双向环 + W42a 锁定腿 + 安全审查三发现处置）。
- CE0/CE1 共审：Web 侧四点意见全数入合流（六项终裁全采——owner=execution_id / 落盘登记 / 旗标并设 / cwd_realpath 宿主保证已落码 / snapshot 零增列 / turn_id 案 A 双侧闭）；W-0142 写面 ≠ 执行绑定承诺分界入卡。
- 词表：本波零新增豁免呈请。
- 待办移交：W43（Plan——引擎 0.1.169 pin bump 随行裁）；CE2 候双签合流契约卡。

## 5. 发布后链（直验三层 + live 升级——F4 publish 双 org 后实测）

- **层1 registry tgz 逐字节 cmp**：atlaswork + atlasharness（registry.npmjs.org——**npmmirror 复制延迟窗实锚**：元数据/integrity 先活、tarball 404 滞后约 2 分钟窗内轮询自愈，同 0.1.38/0.1.41 窗形三度记档）≡ 候选件 8a8ab395…/65966f86… **BYTE-IDENTICAL**。
- **层2 packument integrity 双 org**：`sha512-LLCDKcyU…bFgKnS+A==` / `sha512-tj3TkKRU…LWlgbFgKnS+A==` = 构建面 sha512Base64 恰合。
- **层3 隔离安装实跑**：`npm install @atlaswork/atlasweb@0.1.42 @atlaswork/atlascode@0.1.168` → `atlasweb --version` = **0.1.42** ∧ `atlas --version` = **0.1.168** + carrier `{0.1.168, 31cfde30…a49b}` + 装后引擎锚 `4aebde3e2253b336…` = 格I 腿① 恒等 + **特征字面**（`data-project-new`/`tasks-create` 于 app chunk index-jStcfenh.js 双锚在役——W42 写面随装实证）。
- **live :8940 升级**：settings 备份 `settings.json.bak-w0142-20261223` → stop → web pkg `@atlasharness/atlasweb@0.1.42`（carrier 核）+ 引擎全局 0.1.168 不动（沿袭核）→ start（pid 353242；secret-file 持久 cookie 200 用户无感）。
- **live 浏览器级抽验全绿**（真件 0.1.42 页面实驱——本波升格：0.1.41 API 面 + 本波浏览器面）：真回合「你好！👋」终局 + 模型回显 iff/glm-5.3-flash；**项目节写钮 2 形**（新建 + completed 条目「重新打开」——迁移闭集正确形；5 形 = e2e 语境 2 pending 任务形，闭集语义同源）；**本会话节恒只读零钮**（C3-(a) 不变式活体）；**UI 写 → CLI list 双向环复验 ✓**（面板「新建任务」→ `live 写面复验-0142` → revision 计数器 2→3 + 待处理钮形（开始/标记完成）→ **独立 CLI list 回读 rev 3 任务在列**）。console 5 errors = 既知瞬态 404（model 首拍 + task-snapshot 启动窗——polish 池既有 nit，非 W42 涉）。
