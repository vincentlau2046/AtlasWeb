# W45 CB 卡 1 工单 v1.0——settings view 消费（CS1 投影 + CS2a 显文 + CS2b failureKind 读数面）

- 成文：2026-12-26（v0.1 草案 @845cb7d → 订正 @f630df1 → **v1.0 折入版 2026-12-27**：Atlasweb-review 预审回票放行候双签 + 登记三件折入 + 裁定项 A~G review 意见折入）；草案 lane：atlasweb-main；流序：~~Atlasweb-review 审~~（**审毕放行**——三域对表主干全合 + 登记三件）→ **F4 终审双签**（候）→ 实施（未双签不开工）
- 基线：Web 0.1.46 在役（tag v0.1.46 @3c350af）× 引擎 0.1.180（pin 0.1.180 已随卡 0 收敛；live :8940 = 0.1.46 × 0.1.180 活体在案）
- **对表面钉（F4 裁定重申，2026-12-26 卡 1 令）**：CS2b 按 **permission_denials 记账面（B-form）**对表，approval_denied 零发射守恒形保持；schema 锚 = AtlasCode `docs/2026-12-24-w44-cs-settings-view-schema-v1.md`（§1-§6）+ SDD `2026-12-23-web-01x-settings-workbench.md` §CS1-CS3（ AtlasCode 仓）+ Web 侧 `docs/2026-12-23-01x-settings.md`（S1-S6 判据）；**registry 实件为准勿按文档臆形**。
- 预判**零 bump 形**（纯消费卡——三域 faces 均为 0.1.171+ additive，在役 pin 0.1.180 ⊇ 全部；载体域零涉。候 gate 裁定：随下自然版 or 独立小版）。
- 纪律常置：TDD 三层（host 投影 → route 面 → web view）+ 活码重核先行（§0 已勘）+ 波级表逐卡工单化双签后落码 + 授权非跳门。

## §0 活码重核实锚（2026-12-26 实勘 @0.1.180 在役件——probe 脚本 `$CLAUDE_JOB_DIR/tmp/w0146-postl/probe-cs.js`）

| 域 | 命令面 | 实锚结果 |
|---|---|---|
| CS1 | `atlas models settings-read --json --schema-version 1`（**K 管道** fd3 恰 32B raw + EOF——`providerSettings.ts` 既有 spawn 形同构） | ①空 cfg：`view` 全形在役——`cwd_realpath`=process.cwd() / `default_model_ref`+`default_model_source` 双 null / `providers` [] / `settings_file_errors` [] ✓；②corrupt user settings：`settings_file_errors` `[{"source":"user","code":"corrupt"}]` ✓ 恰合 schema §1 |
| CS2a | `atlas permissions capabilities --json --version-contract 1`（D6 rc 形，**零 K 依赖**——直调实测过） | 七键 canonical 恒在场 `v,workspace_id,session_id,model,modes,rules,auto_diagnostic` ✓；`auto_diagnostic` 四键 `{configured:true, model_ref:"iff/glm-5.3-flash", credential_status:"unverified", note:"static_config_only"}` ✓ 恰合 schema §3 |
| CS2b | wire 面 = stream-json **result 事件** `permission_denials[]` 条目 additive `auto_failure_kind` ∈ {unparseable, timeout, service_error}（B-form 裁定形） | 0.1.180 dist 锚在件（`auto_failure_kind` ×1 + `permission_denials` ×4）✓；web-host 零消费（正确——本卡落）。活体触发腿入 T2（harness 控制探针，SDD CS-04 五腿） |

**§0 live 实 cfg 发现（F4 定谳订正版——引擎卡 W-PSREAD-1 已开）**：用户现役 live cfg 上 settings-read = **exit 1 stdout 空（lossless 门 fail-closed）**。根因定谳（F4 独立复现 + 全键排除扫描 + 下钻）：live cfg `providers` 表 **iff.models 内 `glm-5.3` id 完全重复条目 ×2** → read 投影 id 键化塌缩 = 无损不可能 → D4 fail-closed 触发**正确**；缺陷真身 = **爆炸半径失比**（单条重复 id 砖化整面 + 无定位显文）。~~初勘「顶层 model × modelRoles 组合域」~~ = 我 lane 二分误判在案（探针误差串匹配截断 head -c 40 致假过分类 + 漂移前提——仪器课：误差串判读禁截断）。引擎处置 = **W-PSREAD-1 工单 v0.9 @d5f41ee8**（Code lane，Atlas-reveiw 预审中：A=D4 定位显文〔exit 1 形不动〕/ B=投影数组保序形候裁 / C=写面防再入）。**消费面义务 = fail-visible**（整面不可用须显文，禁伪空表禁崩）；裁定项 A 定 HTTP 形。live 即解砖路径 = cfg 去重 glm-5.3 条目（用户资产，禁自动改写——候用户项，F4 已列）。

## §1 范围与卡序（TDD 三层；零引擎面改动）

**T1 CS1 view 投影读面**（host：`execution/providerSettings.ts` project('read') + route：`httpHost.ts:438-460` provider-read 臂；web：controller + `settings/ProviderSettingsPanel.tsx`）
- additive 容忍形（CS-06）：`view` 缺席（旧引擎）= 照旧投影零新增（现形守恒）；在场 = 严格校验——`cwd_realpath` string / `default_model_ref` string|null / `default_model_source` 五值(user|project|local|policy|environment)|null / `providers[]` 九字段（id + origin 四值 + source 五值 + `writable_via_cli` bool + `policy_locked` bool + baseUrl/protocol/models/hasKey 既有形）/ `settings_file_errors[]` {source 三值(user|project|local), code 二值(corrupt|invalid)}；任一违形 = fail-closed 整体弃 view（照旧六字段 + 诊断注记），零部分采信。
- **整面失败分立形**：settings-read exit 1/超时/K 失败（现拒绝路径）→ 新分立 `settingsUnavailable` face（裁定项 A 定 HTTP 形）——web 显文「设置读取不可用」+ 可重试入口；CS-07（corrupt 文件明示不崩）走 view.settings_file_errors 正常投影臂，与整面失败分立。
- web 显文（ProviderSettingsPanel）：默认模型来源行（default_model_ref + source）；providers 行加 origin/source 徽记（writable_via_cli=false / policy_locked=true → 只读显文）；settings_file_errors 明文条目（「配置文件读取异常：user: corrupt」形）。
- `editable` 自算面（HTTP 级 Web 自算——SDD §CS1 现状注记）与 view.writable_via_cli 并列时以 **view 为准**（引擎权威）——裁定项 E。

**T2 CS2b permission_denials 读数面**（host：`execution/upstream.ts` pump result 臂 `streamJsonResult`:492；web：turn 诊断显文臂 `index.tsx` turn.failed 同族）
- result 事件扩析：`permission_denials[]` 在场 → 条目 additive `auto_failure_kind` ∈ 三值闭集校验；聚合为回合诊断 `{unparseable:n, timeout:n, service_error:n}`（**纯分类计数三键——v1 不记 denials 总数**，裁 C 零噪音钉）；**闭集外 failureKind 值 = 条目级忽略**（additive 容忍语义——不整面弃），显文计数口径 n = a+b+c（三键之和恒等入账异常条目数——闭集外条目不入账不显文，账面零违和）。
- **B-form 钉**：`streamJsonApprovalDenied` 解析零动（approval_denied 零发射守恒——引擎侧 mapDenyEvent classifier→null 防线，宿主零重开）；普通 classifier 拒绝（shouldBlock，无 failureKind）不入异常计数（裁定项 C：是否另记 denials 总数显文）。
- 显文形（正文零泄露——CS-04）：回合注记臂「Auto 分类器异常 n 次（unparseable×a · timeout×b · service_error×c）」；零异常消息原文（引擎 reason 只含类名——宿主同纪律）；无异常条目 = 零显文（零噪音）。
- 归属域：**本 face 只挂回合诊断注记，永不挂任务执行关联区**（CE2 关联区 = 执行记录权威面，零混域）。

**T3 CS2a auto_diagnostic 显文**（host：`execution/permissionMode.ts:57` queryPermissionCapabilities；web：controller 权限域）
- additive 容忍：`auto_diagnostic` 缺席 = 字段缺省（旧引擎零涉）；在场 = 四键校验（`configured` bool / `model_ref` string|null / `credential_status` ∈ unverified|missing / `note` string）——`verified|invalid` 为冻结枚举保留位，宿主按未知值 fail-closed 弃显（照旧）。
- 显文位（裁定项 D）：Auto 模式诊断行（ModeSlot/权限 combobox 诊断区）——configured=false 或 credential_status=missing → 解释 Auto 可能不可用/受限原因；model_ref 经引擎披露门（宿主零二次加解，原样投影）。
- CS-05 脱敏直证：响应/日志/导出/截图零凭证零 env（T4 pw 断言腿）。

**T4 pw 活体腿**（canon 新增 ≤5 腿——候 gate 裁账面）
- W45-CS-1（CS-01/S1 变体）：双 cfg 隔离根 view.origin/source 分列 + 无串读。
- W45-CS-2（CS-04）：harness 控制探针分类器失败腿 → 回合注记显文 + 正文零泄露 + approval_denied 零新发射（守恒直证）。
- W45-CS-3（CS-05）：auto_diagnostic 显文 + **脱敏断言面扩全域**——零凭证零 env 扫描覆盖 CS1 view 响应（schema §2 禁返面宿主消费背书腿）+ CS2a 面。
- W45-CS-4（CS-06）：旧引擎锚件（0.1.170）——view/auto_diagnostic/permission_denials 扩析全缺席零解析失败（现形守恒）。
- W45-CS-5（CS-07）：corrupt settings → settings_file_errors 显文不崩。

## §2 AC 判据（对 CS-01～07 表裁剪本卡消费面）

| ID | 判据 | 腿 |
|---|---|---|
| AC-1 | view 投影六域严格形 + additive 双态（在场/缺席）零解析失败 | T1 单测 + W45-CS-1/4 |
| AC-2 | settings_file_errors 明文显文，读取不崩 | T1 单测 + W45-CS-5 |
| AC-3 | 整面失败 fail-visible（显文 + 重试），零伪空表 | T1 单测（exit 1 注入）+ W45-CS-2 变体 |
| AC-4 | permission_denials.failureKind 三值聚合如实 + 正文零泄露 + approval_denied 零发射守恒 | T2 单测 + W45-CS-2 |
| AC-5 | auto_diagnostic 四键显文 + 脱敏直证（零凭证零 env） | T3 单测 + W45-CS-3 |
| AC-6 | 旧引擎全缺席零涉（CS-06 双向：旧 Web 不涉——本卡零引擎改动） | W45-CS-4 |
| AC-7 | 域规则不破：provider-read 仍 origin/域检先行 + editable/canProbe 白名单 + 零渲染函数发请求 | T1/T3 单测 + 既有 routes 测试回归 |

## §3 裁定项（review 意见已折入——v1.0 全采认形，F4 终审候签）

- **A**（HTTP 形）：settings-read 整面失败 → **200 业务形分立** `{status:"unavailable"}`（review 采认：tasks-list/executions 查询面同构先例；503 会把消费分立态误作基础设施故障——禁伪空表 AC-3 钉不涉状态码）。
- **B**：本卡零涉 W44a-f 全设置中心页（review 范围切分确认）——本卡消费只落现役 ProviderSettingsPanel + 诊断臂，无新页面。
- **C**：普通 classifier 拒绝（无 failureKind）**v1 不记 denials 总数**（review 采认：零噪音——B-form 读数面义务仅 failureKind；T2 行伴行订正已折——聚合删总数）。
- **D**：CS2a 显文位置 = **Auto 诊断行**（review 采认：离决策点最近；设置面板属 W44a-f 域）。
- **E**：`editable` 自算 vs view.writable_via_cli 冲突时**view 为准**（review 采认：引擎权威 + 宿主减自算面）。
- **F**：段 L 形——**零 bump 预判成立**（review 核：§0 实锚 0.1.180 ⊇ 三域 faces + 载体域零涉 = 格I 零重签）；**实施排程采认（F4）= 随下自然版双卡形并入 0.1.48**（一次 bump 一次段 L——卡 1 落码毕随 0.1.48 gate；引擎面再进则 bump 姿态随行重判常置）。
- **G**（引擎域对齐，F4 定谳为准）：live lossless 门触发根因 = providers 表重复模型 id（非初勘 model×modelRoles——订正在案）；引擎卡 **W-PSREAD-1 v0.9 @d5f41ee8**（A=D4 定位显文 exit 1 形不动 / B=投影数组保序形候裁 / C=写面防再入）。本卡消费面 fail-visible 兜底不变，与引擎卡解耦推进零阻塞；本工单表述随 W-PSREAD-1 §0 定谳为准（repo-first）。**review 注**：live 用户面项已由 0.1.47 线闭环（特征复验 @582de7a + 解砖活体首验 @b890dec）——live 披露项收档零余腿；AC-3 注记可引「定位显文 exit 1 形不动」对表（宿主 settingsUnavailable 仅「整面不可用」级，与引擎定位显文互补不重叠）。

## §4 测试与账面

- 单测：providerSettings.test.ts 扩（view 双态/违形弃/整面失败三形）+ upstream 测试扩（permission_denials 聚合/守恒/零泄露）+ permissionMode 测试扩（auto_diagnostic 双态/违形弃）。
- bun 全仓 + pw canon 终轮（新腿 ≤5——账面变更候 gate 裁）。
- 活码重核回执 = §0（已勘，随本工单归档）。
