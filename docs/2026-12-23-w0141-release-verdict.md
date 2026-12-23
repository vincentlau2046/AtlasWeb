# W-0141 @0.1.41 判定单（gate report）

- 成文：2026-12-23（卡 1 收口）；回票对象：Atlasweb-F4（发布托管 + 复核）+ Atlasweb-review（预审六焦点复验）
- 判定：**GO**——0.1.41 候选件齐备，验证面全绿（bun 全仓 1161 pass / 1 skip / 0 fail + pw canon 132 passed / 1 skipped / 0 failed @10.2m），提请发布序执行（F4 托管——预授权在档）。
- 工单：docs/2026-12-22-w0141-web-ticket.md（**v1.0 @62e5770 契约源**；F4 会签 + review 预审签认「落码放行」在案）
- 波链：07ee6fb（草案）→ 62e5770（工单 v1.0 双签）→ 866a6e2（pin bump 0.1.168 双锁实解）→ af1a48c（卡 1 五层落码 + pw 活体腿）→ 7b8c902（格I/格J 0.1.168 重签）→ 8e13561（bump 0.1.41 + **tag v0.1.41 = post-bump HEAD——release-point 顺序规则首执行**）

## 1. 候选件

- 包：`@atlaswork/atlasweb` **0.1.41**（双 org 发布序含 `@atlasharness/atlasweb` 同源件）
- tarball（atlaswork）：`~/.claude/jobs/8006879d/tmp/w141-release/atlaswork-atlasweb-0.1.41.tgz`
- sha256（atlaswork）：`7df2db663c14591bede14ed3a9e143f852c709003b260618b6395caf163d34ef`
- tarball（atlasharness）：`~/.claude/jobs/8006879d/tmp/w141-release/atlasharness-atlasweb-0.1.41.tgz`
- sha256（atlasharness）：`61642c4cf4e82efb152d6ba1ac39864b221ad48fe74895ee1e9e5170bbdd2279`
- 镜像纪律：双包逐文件 diff 唯 package.json name 行（5 行 = 1 hunk）
- 发布件自 **tagged 树构建**：tag v0.1.41 @8e13561（bump commit = post-bump HEAD；F4 release-point 顺序规则首执行——「bump 归发布点」指时点，tag 打 bump 后 HEAD，发布件自 tagged 树构建）
- carrier 块双包同核：`{version: "0.1.168", runtimeSha256: 31cfde30…a49b}`（沿袭核——pin bump 零触 carrier 源；runtimeSha256 沿袭 0.1.158 以降零 diff）
- 配对 = **Web 0.1.41 ↔ Code 0.1.168**（格I 重签 @7b8c902 三腿闭环：腿① fresh clone @af1a48c lockfile install 锚 `4aebde3e2253b336…16d43da6` ≡ registry tgz 逐字节恒等 → 腿② 降级真 registry web 0.1.40/engine 0.1.167 锚 `6af51e6ffdada0e3…84675ef8` = 前波 upgrade 锚复现 → 腿③ 回升候选 tgz 锚恒等 + atlaswebCarrier 实装在位；沿袭链五波零断链 0.1.158→161→166→167→168，docs/2026-12-23-gezi-i-0168-pairing.md）
- version contract：根 package.json = apps/atlasweb/package.json = 0.1.41（capture-golden/version-contract/sessionSnapshot EXPORT_VERSION 四点同值，契约腿绿）

## 2. 实施面（卡 1——TaskListPanel 项目列读扩展）

- **探针层** taskListProbe（af1a48c）：`atlas tasks list --json --version-contract 1 --cwd <workspaceDir>` Form A 封装（spawnSync 参数数组零 shell）——白名单**键闭集语义**（F4 裁定：必出五键 task_id/subject/status/blocks/blockedBy + 选出键 owner/description 空值零键出；0.1.168 真形活体实锚 + CT0 实证，「七键恰等」修正呈报照准）+ status 闭集（预注 2a）+ 顶层单 revision（必改 1）+ virgin=0 单形（预注 3）+ scope_denied rc0 业务拒绝闭集 + D6 rc 形（rc2/rc1 → unavailable）。
- **路由层**：httpHost `GET /execution/tasks-list`（no-store + isGranted 403 域检零外呼 + 探针透传）+ launchCli 组装（cliPath 闭包绑）。
- **连接层**：web-connection `fetchProjectTasks` face——scope_denied/unavailable 原样透传；HTTP 错误/非 JSON → unavailable 降形（轮询自愈）。
- **控制器层**：`projectTasks` Source + `pollProjectTasks`/`setProjectTasksWorkspace`——代际守卫同 ask 面形（陈旧域响应落地零写）；工作区作用域（openSession 零清——ask 会话域清位面不外溢）。
- **面板层** TaskListPanel 分节：D1 双义标签分列（「项目列（CLI/TUI 共列） · revision 计数器」vs「本会话 · revision 快照」——预注 2b 混族禁形）+ C3-(a) 两节互斥同屏 + virgin 零渲染单形 + fail-closed 显文族（scope_denied/违形 → 节级「项目任务暂不可用」禁静默伪绿）+ 只读零操作钮（写 face 另单——勘察 Q3）。
- **pw 活体腿** w0141-taskslist（9.5s 绿）：CLI `atlas tasks create`（真件 0.1.168 写 face）×2 → 宿主面板项目节 `[data-project-tasks]` 同 subject 呈现 + revision 计数器 2 显文 + 会话节分列 + 项目节零 button——**写后读可见性闭合直证（C3-(a) 缺口闭合）**。

## 3. 活体锚三条（F4 已裁定采认）

1. **`--expected-revision` = create 必需形**（usage 非方括号；缺省 rc2 = fail-closed 正形）——发现制语义 CLI 面。
2. **list 键闭集语义**：P40-6 白名单 = 允许键闭集非恒全出——必出五键 + 选出键（空值零键出）；review 复验时对 P40-6 判定单回填语义注记（F4 令）。
3. **引擎写 face 依赖**：tasks create/update 懒加载 `proper-lockfile@^4.1.2`（声明依赖）——裸 tar 直置环境 storage_error（读 face 零锁不受涉）；pw 腿仓源同版 vendoring（真件真依赖非 mock）；live/npm 安装形无涉。

## 4. 验证面（全绿）

- bun 全仓：**1161 pass / 1 skip / 0 fail**（122 文件 4009 expect；含格J 真值表 5/5、词表负腿、版本四点契约 0.1.41）
- pw canon：**132 passed / 1 skipped / 0 failed（10.2m）**（发布候选件 0.1.41 × 真件 0.1.168；含 w0141 活体腿）
- 格I：docs/2026-12-23-gezi-i-0168-pairing.md **CLOSED**（三腿全绿）
- 格J：真值表 5/5 GREEN @7b8c902（attestation 重签 + EXPECTED 四锚同步 + clean-candidate 自闭）

## 5. 发布后链（直验三层 + live 升级——F4 publish @atlaswork latest 0.1.41 后实测）

- **层1 registry tgz 逐字节 cmp**：atlaswork（npmmirror）≡ 候选件 7df2db66… **BYTE-IDENTICAL**；atlasharness（registry.npmjs.org——npmmirror 元数据滞后 ETARGET 同 0.1.38 CDN 窗形）≡ 候选件 61642c4c… **BYTE-IDENTICAL**。
- **层2 packument integrity 双 org**：`sha512-KENXsz1N…mpLlRQ==` / `sha512-B5VXWGBx…umpLlRQ==` = 构建面 sha512Base64 恰合（F4 publish 回执逐位对）。
- **层3 隔离安装实跑**：`npm install @atlaswork/atlasweb@0.1.41 @atlaswork/atlascode@0.1.168`（真 registry）→ `atlasweb --version` = **0.1.41** ∧ `atlas --version` = **0.1.168 (AtlasCode)** + carrier `{0.1.168, 31cfde30…a49b}` + 装后 cli.js 锚 `4aebde3e2253b336…` = 格I 腿① 恒等。
- **live :8940 升级**：settings 备份 `settings.json.bak-w0141-20261223` → stop → web pkg `@atlasharness/atlasweb@0.1.41`（carrier {0.1.168, 31cfde30…a49b} 随装核）+ 引擎全局 `@atlaswork/atlascode@0.1.167→0.1.168`（锚恒等）→ start（pid 55626，secret-file 持久 cookie 用户无感——cookie 200 复核）。
- **live 活体探针全绿**：① 真回合（session msgs=2 终局）② session.model 回显 `{"state":"ready","model":{"status":"resolved","ref":"iff/glm-5.3-flash","source":"user"}}`（W-0139 G2 面沿袭）③ **TaskListPanel 项目节抽验**：`atlas permissions trust grant`（live ws w-dbaa58e7…，revision 0→1——live cfg 原无 .atlas.json，tasks CLI 门首授）→ `atlas tasks create`（live 引擎 0.1.168 写 face）→ **`GET /execution/tasks-list` = `{"state":"ready","revision":1,"tasks":[…live 抽验-项目列可见…]}`**（CLI 写项目列 → 宿主项目节可见——live 实态直证；面板渲染面由 pw canon 腿承载）。

## 6. 随行账

- 安全沿袭：路由层 isGranted 域检（w0140 R1-HIGH 同门——未授权 403 零外呼）+ no-store + 探针 spawnSync 参数数组零 shell + cwd 作用域安全（W0139 卡 2——--cwd 必本属工作区防跨库探）+ realpath 传 cwd（CT0 symlink 别名分歧标准规避）+ 载荷零入日志（w0140 脱敏族）。
- review 预审六焦点随行注记：--cwd 来源显文（面板当前工作区 canonical git-root 归一与写面同源）折入 af1a48c。
- 词表：本波零新增豁免呈请（wui1 先例程序无涉）。
- 待办移交：W42 工单草案（SDD docs/2026-12-23-01x-task.md + CT0 结果为判据源——本波收口后即出）；后队列 W43（CP0 分界：auto/bypass 计划审阅 unavailable 显文形）。
