# 05 双端验收 · Ubuntu Desktop Chromium 列回执（0.1.38 波内）

- 成文：2026-12-22（T01–T12 驱行收口）；负责 lane：atlasweb-main（用户 12-20 指挥链：听 Atlasweb-F4 指挥）；回票对象：Atlasweb-F4（统点）+ Atlasweb-review（复验）
- 依据：docs/2026-12-20-atlasweb-atlascode-roadmap.md §05（T01–T12 表）+ §08（回执格式）；Safari 列 = Mac lane（atlas-mainline-f4），本档 = Ubuntu Desktop Chromium 列
- **被测件**：`@atlaswork/atlasweb` **0.1.38 终候选 sha256 d6222050d49acacc07afbbde662c997832002c7f248b4a3202e5dc92a9dc05dd**（含 forkTurns 竞态修复 + copyPersonalConfig 跳拷 rider + W1 显文 rider @79fe8d8）× 引擎 `atlas` **0.1.158**（同 prefix npm 隔离安装，`--version` 双验）；配对包内钉 atlaswebCarrier=0.1.158
- 驱行形：真浏览器（Playwright Chromium 桌面窗，真点击/真键盘，零 JS 值注）+ 真引擎回合（隔离 HOME/cfg = 用户模型网关凭据副本 0600；真实 ~/.atlas 零触碰）；引擎 wire tee shim 实弹留档（evidence/engine-wire.log + engine-argv.log）
- 驱行会话记录（§08 格式逐腿）：状态词按 §08 八态

## 逐腿账（用例 ID | 平台与浏览器 | 候选 | 期待 | 实际 | 证据）

| ID | 平台/浏览器 | 件 | 期待 | 实际 | 证据 |
|---|---|---|---|---|---|
| T01 原生选目录/取消/仅打开 | Ubuntu/Chromium | d6222050 | 取消零变化、仅打开不新增信任、Auto 有原因和入口、审批对话正常 | **已验收**：ProjectMenu→候选行→信任对话框三选；取消=对话框闭+零跳转+零 .atlas.json；仅打开=跨端口切 project-b 实例+会话可用+roots 零 .atlas.json；Auto 禁用带「工作区未在 AtlasCode 信任」；审批对话真通（读 calc.py 真工具执行+答对+零修改；硬拒绝面板空态） | T01-01…06（6 图） |
| T01 对话腿（终候选重跑） | 同上 | d6222050 | 同上 | **已验收**：notes.md 读+原样复述零修改 | T01-05/06 |
| T02 授权/重入/撤销 | 同上 | d6222050 | 进程回读一致；Auto 再检查；撤销影响下次启动；最近记录不变 | **已验收**：信任并打开→真实配置根 `.atlas.json` hasTrustDialogAccepted:true rev1+Auto 启用；重载回读一致；撤销→落盘 false rev2+「已撤销此目录的直接授权」；重启后 boot=project-b 未信任 Auto 禁用；workspaces.json 行不变 | T02-01…03 |
| T03 直接授权与父级继承并存/别名/路径变更 | 同上 | d6222050 | 只改目标直接记录、继承如实显示、路径变更拒绝、其他项目不串 | **已验收**：ws 直授+project-b 对话框显文「继承自 <父绝对路径> 的信任」并存；别名「主项目」全显文路径键不变；mv project-a 后行点击=「操作失败，请检查目录是否存在」零跳转零写入；project-b 直接=false 撤销态不被 ws 授污染 | T03-01/02 |
| T04 Auto 未信任/分类拒绝/恢复重试 | 同上 | d6222050 | 启动前拒零推理；分类拒绝目标工具零执行；恢复后手动重试允许路径有实际证据 | **已验收**（含 F-05-02/04）：Auto 下写类恒 fail-closed 拒（classifier response unparseable ×7——notes.md 磁盘缺席=目标工具零执行）；未信任 Auto 禁用零推理面（T01/T02 图）；恢复=审批模式重试→Bash 卡可批→**probe-t.txt 磁盘落盘**（允许路径实锚） | T04-01/02 + engine-wire.log |
| T05 无正文开 Bypass/取消/确认/键盘 | 同上 | d6222050 | 取消不切换、确认不发送、状态和退出入口可见 | **已验收**：Esc 取消→回原模式未切换；确认开启→Bypass 锁定+「Bypass 已开启·命令与文件修改直接执行」+退出钮显文；消息零发送 | T05-01 |
| T06 审批对照→Bypass 三轮→刷新→退出再发 | 同上 | d6222050 | 每轮回执正确；Bypass 无普通审批各执行一次；退出后再待批 | **已验收**：Bypass 三轮写 b1/b2/b3 磁盘全落（first/second/third）零审批卡；刷新回真 Bypass 态；退出→再发→审批卡重现（待批回真） | b1-3 磁盘 + T05-01 |
| T07 Bypass 强制 ask/硬拒绝 | 同上 | d6222050 | 强制原因可辨、硬拒绝不能批准、普通操作不误报强制 | **部分验收**（pw 覆盖补全）：rm -rf /tmp 探针于 Bypass 直执行=普通操作零误报强制 ✓；强制 ask/硬拒绝活体触发需引擎侧 fixture（安全检查分类器路径）→ pw 覆盖（wperm2/w4s2 canon 强制徽标+硬拒绝分列腿 GREEN）；硬拒绝面板空态显文（T01 图） | T01-02 |
| T08 排队/切换/重复提交/停轮 | 同上 | d6222050 | 不升级旧请求、不恢复已退出授权、不重复执行 | **部分验收**（活体际遇面）：排队显文「消息排队中·第 1 项」+移除钮；停止本轮→队列晋升新回合→再停→「任务已取消」；旧卡拒绝后模型重试新卡（审批记录逐项计）——双标签竞争/旧回执晚到= pw 覆盖 | T04-02 序列 |
| T09 新会话/派生/刷新/重启/槽位 | 同上 | d6222050 | 模式按已确认生命周期恢复、隔离成立 | **已验收**（派生核腿）：派生复选→派生会话**首回合审批卡现形且可批**→批准→d1-derived.txt 落盘 "inherited"——**d1 修形（A 形+forkTurns 竞态修复）活体全链**；刷新/重启模式恢复=T02/T05/T06 面（F-05-03 known-transient 记档） | T09-01 |
| T10 WebSearch Always/换参/撤销/版本冲突 | 同上 | d6222050 | 精确匹配才免批、撤销后再待批、保存失败分列 | **pw 覆盖**（W4-S2 canon：offer 门/撤销四态/保存失败携执行状态全腿 GREEN；活体 drive 需 WebSearch 会话 fixture——网关 fabric 侧可达性已验 200） | canon 账 |
| T11 旧引擎/缺字段/零工具/超时 | 同上 | 0.1.156 tgz | 旧功能仍可用、未验证能力不开放、未知不报成功 | **pw 覆盖**（DEG-a 旧引擎 0.1.156 降级显文腿 + 0.1.156 守卫腿族 canon GREEN @三 env 重录）；glm-5 上游死=模型失效活体实例（F-05-02 关联，报错解释可恢复形 T01 显文） | canon 账 |
| T12 375/768/1280/宽屏/200%/明暗 | 同上 | d6222050 | 入口可达、无横向截断重叠焦点丢失 | **部分验收**（375+暗色）：375px 零横向溢出+设置/发送入口可达；暗色 data-ds-dark-theme 真翻面；768/1280/200% 缩放=pw 覆盖（wui1/wdlv1 响应式腿 canon） | T12-01 |

## 发现账（F-05-01…04，F4 已裁定）

- **F-05-01（已落码 @79fe8d8）**：跨实例信任授权落对话框宿主实例根 = A 契约设计语义；处置 = 信任对话框显文「此授权作用于当前实例的 AtlasCode 配置根；其他实例需在其内另行授权」（SSR 腿 RED→GREEN @trustDialog.test.tsx）。
- **F-05-02（记档不改码）**：Auto 分类器对 glm-5.3-flash 恒 unparseable → fail-closed 全拒写类；模型兼容面非引擎缺陷（网关 fabric-classifier/fabric-flash 均 200 可达）。验收 cfg 注明「Auto 在该模型配置下不可用」。
- **F-05-03（known-transient）**：settle 窗瞬态标签错位（T06-B 已知过渡形，显文在场即合规）；polish 候选池。
- **F-05-04（销案）**：初报「审批模式批不了任何写」= 样本全为 Write 的过概（已勘正采认）。实弹收死：Bash 写审批链路全通（wire session_id≡bind + kind=command + digest complete + purpose；批准→probe-t.txt 磁盘落盘）；Write deny-only = 0.1.156 落钉 c A 契约本体（引擎 digest {state:unavailable,reason:sensitive} + 宿主无文件臂）；可批化 = wire 扩展先报审（P42 候）。polish 候 = 卡面附 A 契约原因 + Bash native reason=unknown→未报告 display nit。
- **附带勘定**：用户默认模型 glm-5 上游云已死（model not found or not allowed；glm-5.3=配额 429；glm-5.3-flash/fabric 200 正常）——**live :8940 同病**（普通对话将报模型未配置），候用户换默认/恢复上游；验收隔离 cfg 已切 glm-5.3-flash。
- **task-snapshot 404 轮询 nit**：无任务会话每轮询 404（console 噪声，功能无损）——polish 候选池。

## 测试命令账

- pw 全量（终候选 d6222050 + 0.1.158 carrier + 0.1.156 守腿，--workers=1）：`npx playwright test -c e2e/playwright.config.ts` = **128@19 = 128/0 全绿（8.9m，EXIT=0）**——L5 探针修复 @a4b64a1 后冻结红解除，canon 零红。
- bun 全仓：1085 = 1081 pass / 1 skip / 3 fail（格J×3 预发布态恒红；零新红）。
- 波链（判定单后新增）：930a622（launchCli 禁代理 rider）→ 144647b（v2-gate-installed 第二处 + 共享 helper）→ b0b2176（copyPersonalConfig 跳拷 rider）→ 79fe8d8（W1 显文 rider）→ a4b64a1（L5 探针修复）。

## 发布记录与校验值

- 终候选 `@atlaswork/atlasweb` 0.1.38：sha256 `d6222050d49acacc07afbbde662c997832002c7f248b4a3202e5dc92a9dc05dd`，sha512Base64 `sha512-fPxHvF4Fh5FdcXToJwL3re9crQdW7xFUn+BO16BCZPFYeLrlxIqYT1k76zwvcTgVqV5XznOdVwksJvYjmxaBKA==`；路径 /tmp/w2-t7/cand038[c]/atlaswork-atlasweb-0.1.38.tgz；**未发布**（候 F4 统点：05 双端汇 + 格J 重签 → 发布点位）。

## 勘补段：终候选序列与安全面活体补跑（2026-12-22，F4 勘补令）

- **终候选序列**：12beb925（初建）→ fd85bb2c（copyPersonalConfig 跳拷 rider）→ d6222050（W1 显文 rider——**活体驱行被测件**）→ **3f2e80e7（Mac 差分修复批 @5444c5a 后 = 发布件）**。差分清单（d6222050→3f2e80e7）：产品一行 = wui1 copy 触标 CSS min-width/min-height 44px 地板；余 = test-side（wtrust1 fixture 别名对齐 / wweb1-control teardown 加固 / 契约引擎解析 + 版本地板预检 / wui1 触标裁判亚像素容差）——零安全面码移。
- **pw 认证**：128@19 = 128/0 对 3f2e80e7 双平台（Ubuntu 9.0m/9.1m 两轮 + Mac 列终账 127+1skip/0）。
- **安全面活体 bounded smoke（对 3f2e80e7 实装，Ubuntu/Chromium）**：
  1. 信任对话框 real-form ✓——继承态显文 + **79fe8d8 实例作用域行在位** + 三选（SMOKE-01）；
  2. Bash 审批批准链 ✓——卡显命令全文 + 仅允许本次 → 批准 → `smoke.txt` = "smoke-ok" 磁盘落盘；
  3. Write deny-only ✓——「触发原因：普通审批 + 无法核对操作目标 → 批准禁用」恒定（0.1.156 落钉 c A 契约语义，SMOKE-02）；
  4. 权限模式切换 + 刷新回显 ✓——审批→自动切换显文；刷新后 combobox/实际生效 = 审批一致（零失配；F-05-03 known-transient 未现形）。
  - 引擎拒绝回执达模型面（"permission denied: approval denied" 显文）随 3 顺带实证。

## 阻塞项 / 风险 / 需要谁决定

- 零阻塞项。风险：F-05-02（用户模型面 Auto 不可用=配置敏感性，文档/说明候选）；glm-5 上游死（用户运营面）。格J 重签 = F4 gate 程序（预注册照旧）。Mac 列 = atlas-mainline-f4（换装 d6222050 + pull a4b64a1 后 ff 复跑）。
- 下一动作：F4 统点两线回执 → 格J 重签 → 0.1.38 发布点位（npm publish 双 org 预授权在案；物理 2FA 用户专属）。
