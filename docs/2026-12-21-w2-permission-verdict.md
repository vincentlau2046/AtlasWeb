# W2 权限状态机判定单（wperm1 重录 + wperm2-state 新族 @0.1.38 波内）

- 成文：2026-12-21（T7 收口）；回票对象：Atlasweb-F4（复核 + D1 缺陷裁处）+ Atlasweb-review（全量重统算复验）
- 工单：04 工单 v1.3 §W2；预注册：docs/2026-12-21-w2-permission-preregistration.md（v2 @8b28114 + 实施偏差 @207c84d）
- 波链（本卡）：14b9c19（T1 store）→ 463257c/3f59bfd（T2 安全复审两轮处置）→ b3a03a4（T4 settle 窗目标语义）→ 045b8a8（T5 fork rider）→ 6eabc47（T6 授权后重读）→ d43c90b（T3 端点接线）→ 87a8c02（T7-② web-code 确认流）→ ab47fb5（T7-③a echo 版本柄）→ 9c33ef4（T7-③b actor 同源 + 拆包补全）→ 28286a5（wperm2 四腿）
- 候选件：`@atlaswork/atlasweb` 0.1.37 树构建（/tmp/w2-t7/cand，sha256 171ac511…）；引擎钉 `@atlaswork/atlascode` **0.1.157**；DEG 锚件 0.1.156（三 env 跑账在案）

## 1. 七行状态机落码 ↔ 判据映射（bun 单元层：w2PermissionRoutes.test.ts 20 腿 + executionRoutes.test.ts 端点 4 腿 + permissionState.test.ts 7 腿）

| 行 | 判据 | 层 |
|---|---|---|
| R2 宿主确认 | capabilities 失败 → 400 + store 零变更（保留原选择显原因） | 单元 + pw（wperm1 enableBypass 面过 = 探测真形） |
| R2 接缝 | 未确认 bypass 提交 → 400 permissionModeUnavailable（客户端布尔不授权） | 单元 + pw（S4 行为本体：显示态 Bypass 而卡复现） |
| R3 接收/执行分列 | 确认回执 {mode, revision, bypassAuthorized}（显示态单源） | 单元 |
| R4 退出拒复用 | setMode default → bypass 提交 400（旧授权不复用） | 单元 + pw（S2 页 2 退出→重确认链） |
| R6 陈旧写入 | expectedRevision 乐观锁 → 409 stalePermissionRevision | 单元 + pw（S2 多标签：409 明示面 + HTTP 409 + 宿主现值 + 草稿保留） |
| R7 零继承 | 源会话授权对新 sessionKey 零影响（键结构隔离） | 单元 + pw（S3 派生 store 面 + S4 会话行为本体） |
| 版本矩阵 | 缺/非数 400；旧/新 409；匹配 200 | 单元 |

- **store 单主文件**（安全复审②处置）：`<cfgDir>/permission-state.json` 0600 + tmp+rename 原子 + 损坏 fail-closed 自愈 + key = JSON 数组编码（无歧义）——permissionState.test.ts 7 腿；**真形 fs 主判据** = wperm2 S1（0600 + 恰一 bypassAuthorized 条目键尾=真实 sessionId，单次转移消费）。
- **actor 绑定**（F4 终裁②）：confirm 端点 actor = credentialActor（cookie 凭据指纹）；pw 首跑 RED 复盘暴露组合根 actor 域断裂（gate 用 --actor-id 域）→ dispatch/createSession += requestActor 通道（请求 actor 优先；缺省回落组合根域 = 单测零回归）。同凭据放行 / 他 actor 400 / 零请求 actor 回落域拒——T7 单元双腿 + cookie 全链端点腿。

## 2. T4 settle 窗目标语义（F4 防走样钉兑现）

- **主断言（pw S1）**：零会话确认（新会话面板）→ 首条 Bash 任务 → **引擎以 bypass 启动**（回执「实际生效 · Bypass」+ marker 落盘 + 零审批卡）——已确认 Bypass 经草稿引用键 + 版本校验携带（createSession 拆包 rec.draftKey/rec.authorizationRevision 全接；缺旋则恒 fail-closed——pw 首跑实证）。
- **单次转移**：建会话成功 = 会话键 confirmBypass + 草稿键 setMode default（同草稿二次不复用）——单元双腿 + pw S1 store 真形（草稿键授权清零留存）。
- **fail-closed 双形态**：无草稿引用/版本不符/未接线 → 会话照开但 default + 明示 notice（单元 T4 fail-closed 双腿 + cookie 全链零草稿引用腿）。

## 3. T5/T6 rider 兑现

- **T5 fork 域判前置**：fork 400 恒胜于 models 503（单向不遮蔽保持）——单元双腿（域判失败+models 失败 → 400 invalidRequest；域内+models 失败 → 503 照常）。
- **T6 授权后重读**：capability probe 每调用新鲜（400→200 能力翻转随动，零陈旧缓存）+ probe 抛错 = fail-closed 400 store 保留最后已确认态——单元双腿。

## 4. T7 web-code 确认流（接缝显文兑现）

- 客户端布尔/localStorage 永不授权：确认 = POST /execution/permission-mode（actor 绑 + revision 落局）；失败保留原选择（permissionUnconfirmed 明示面照显）。
- 提交载荷：bypass 分臂必携 authorizationRevision（缺版本 = 载荷 fail-closed undefined）；settle 窗携 draftKey（client uuid 键柄 v1）。
- 刷新续接：GET echo 随 store（revision + bypassAuthorized，credentialActor 同源绑定；零授权态字段缺席零杜撰）→ hydrate 版本柄落局——wperm1 T06 刷新续接腿真形过（第四轮直过 = 续接非仅显示）。
- 退出：本地降权 + best-effort 宿主 set:true expectedRevision（R4）+ 版本清零。

## 5. pw 真形账

- **wperm1-bypass.pw.ts：8/8 GREEN（2.2m）**——过渡红（store 接线后 7/8 安全导向红）全数转绿：
  A 审批链守卫 / B bypass 直过（=S1 同形主断言）/ E1 确认独立于发送 / C+D1 正交守卫（模型类失败不清授权态）/ T06 核心形（三轮直过 → 刷新续接（显示真相不变量）→ 第四轮直过 → 退出回归待批 + marker-5 零落盘）/ T06-E 审批三轮 / T06-F Auto 三轮（分段探针三段证据）。
- **wperm2-state.pw.ts（新族，+4 腿）：4/4 GREEN（1.2m）**——S1 store 真形 / S2 多标签陈旧 409 / S3 派生隔离 store 面 / S4 会话隔离行为本体。
- **全量回归（三 env：ATLASWEB_TGZ + ATLASCODE_TGZ + ATLASCODE_156_TGZ）**：`--list` = **128@19**（123@17 冻结账 + wperm2 +4 腿 + d1 回归腿 +1）；实跑 = **125 pass / 2 fail（8.6m）**：
  - wdlv1 L5（reap rider）= 冻结账唯一红既有账（时序敏感探针，非本波触及面——W1 判定单 §4 同记）。
  - wui1 reduce-motion = **顺序敏感非产品回归**（全量序 RED → 单跑 18/18 GREEN，7.9s；review 116/6 Non-Reproduced 同类 rig 账——顺序敏感账不进 gate 基准既有裁定）。
  - **零产品功能红**；wperm1 8 腿 + wperm2 4 腿全数绿在全量序内。
- **D1 回归腿**：`d1-derive-approval.pw.ts` 单腿 RED 落位（对照臂 = 非 fork 审批卡在场 rig 自证绿；被测臂 = fork 首回合卡缺席 RED）——engine 修形落地翻绿；终账按 F4 裁定列预期红（格J 同族记账法）。
- **canon 账**：过渡窗冻结 123@17 不动（review 记账规则）；**终账重统算 = 128@19 基准**（125/2/1d1-red，含上述两笔预期/既知账）——交 review 复验定谳。

## 6. D1 缺陷披露（W2 卡外——derive face，F4 已裁 2026-12-21）

- **现象**：派生会话首回合 default 模式 Bash 工具调用零审批卡（工具未执行、回合以模型续文本终）。
- **实证**（三探针，scratch 复现后删除）：纯 default 源会话（审批卡 → 仅允许本次 → marker 落盘）→ 派生 → 同形 prompt → 零卡 + marker 零落盘；approvals 端点**双侧零条目**（源/派生均无新事件）= 引擎 fork 首回合零 approval.requested 发出（或宿主零接收——事件面未达）。
- **F4 裁定（回执 2026-12-21）**：① 定性 = **引擎侧候选缺陷**（fork 首回合零 approval.requested）；**非 0.1.38 阻塞暂定**（工具未执行 = 零越权，安全面未破；破的是派生会话审批流功能），级判定候诊断。② W2 不被阻塞照常收口。③ **诊断触发**（atlas-mainline-f4 已派）：隔离复现剧本 = fork-session + approval-channel + default + 无害操作 → 断言 approval.requested 缺席 + 引擎续文本终；对照非 fork 同参。④ 若确诊 engine：修形候选 = fork 首回合审批通道接通（0.1.158 修形波或并 P39 前 rider）——**发现即修，不因 0.1.38 在途而压**。
- **回归腿（本侧，先立 RED）**：`e2e/d1-derive-approval.pw.ts` 单腿——断言正确行为（派生首回合 Bash → 审批卡复现）；现 RED = D1 在案证据，engine 修形落地即翻绿；终账按 F4 裁定列预期红（格J 同族记账法）。
- **W2 处置**：S3 腿不断言审批卡（缺陷面）；R7 行为本体由 S4 非派生形承载——W2 判定不被 D1 阻塞。

## 7. 门面账

- **bun 全仓**（六代理 + ATLASWEB_TGZ）：**1067 tests = 1062 pass / 4 fail / 1 skip**（114 文件 3638 expect）。
  - 格J×3：发布钉/物证 attest 跨查——波内预发布预期红（0.1.38 gate 统算重签归位，既有裁定不变）。
  - L5（--host happy）：常驻（W-MAINT-1 在档，spawn 形 rig 因子）。
  - **零功能红**；本卡净增 25 腿（w2 路由 20→24 + 端点 3→4 …见 §1）全绿。
- **W2 卡判定（自评）**：**GO**——预注册 v2 全项兑现（T1-T7）；T4 防走样钉真形落地；两轮自动安全复审四 + 二项处置全闭；pw 过渡红全数转绿 + 新族 4 腿。待 review 全量重统算复验 + F4 复核后归档。

## 8. 实施偏差（预注册 v2 对照）

1. **独立单主 store 文件**（安全复审②，@fac62ca）：共享 .atlas.json 子面 → 独立 permission-state.json——预注册 §3-1 已记。
2. **requestActor 通道**（pw 真形驱动，@9c33ef4）：dispatch/createSession 形参扩展——预注册未显文（组合根 actor 域断裂为实施期发现）；F4 终裁② actor 绑定的忠实化，非语义变更。
3. **echo 授权态字段**（@ab47fb5）：GET permission-mode 回执 += revision/bypassAuthorized——刷新续接版本柄（预注册「显示态单源」的 hydrate 面兑现）。
