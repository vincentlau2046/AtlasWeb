# T0-pw 延伸卡收口四件套（2026-12-21，atlasweb-main 测试实施；F4 点位呈报 + Atlasweb-review 复验）

**总账：canon 113@16（27 原账全数处置讫 + 增量 6 腿）；收口终账 = 111 passed / 2 failed（4.7m，@候选件 sha256 007db08c + 引擎钉 0.1.156 co-extract，commit 93165a4 净树）。唯二红 = 既有裁定账（下详），零未归属红。**

## ① 锚基线账（预注册在案）

- 0.1.37 原 tgz 全量锚跑：**84 passed / 27 failed @111**（预注册第一步，evidence `user-e2e/reports/evidence-20261220-w0138/t0pw-anchor-fails-r1.txt` 27 行逐腿）。
- 候选二轮（W3 件）：87/24 @111（`t0pw-cand-fails-r2.txt`）；稳定交集 15（`t0pw-stable-fails.txt`）。

## ② 稳定 fail 分类账（≥2 轮鉴别后，全数处置）

| 族 | 腿数 | 定性 | 处置（commit） |
|---|---|---|---|
| createAndOpen 守卫族 | 6+L1 | 真产品回归（直推期 7e43cee 守卫收紧） | **修复卡**：守卫收窄 + 回归双腿 @3d4bf81；七腿族终验全绿 |
| mock 内容盲族 | 9 | fixture 粗糙形（首回合恒 Bash 调用 → 审批悬置/工具错配/零时延） | mock prompt 感知六规则 @c78a44a（413/252/deliverables62/腿①-⑬ 清） |
| wfile1 面代际族 | 3 | 直推波 FileTextDialog → 原生 dialog（role 隐式选择器失效） | 面适配 + 焦点还原产品修 + 谓词约定耦合同步 @6eefc82 |
| css 计算族 | 2+2 | color(srgb) 宽域形解析陈旧（196/L6）+ 设计语变更（248 flat tint / 335 glass 退场，F4 裁） | 解析分支直解 @9f37369 + 裁定 refit 三腿 @05798aa |
| S9 本地化 | 1 | 直推波 UI 中文化（aria-label 英→中） | refit @2b59b82 |
| wstart1 personal 种子族 | 2 | mock 种子裁定漏网（seedAtlasHome 拷真实 ~/.atlas）+ cookie 每实例后缀形 | personal launcher mock 化 + 前缀匹配 @2b59b82 |
| wsearch1 shim 契约族 | 2 | shim 未知子命令落空走审批分支（12x 调用环）——**shim 侧定性**（argv 取证：11× capabilities D6 + 1× 真 turn，零重放零重发，T08 红线不涉） | 契约升级三件 + wire v2 形 @dd456ae |
| 216 授权显示 | 1 | F4 裁 fail-closed 为准 + 硬条件（禁用带可读原因） | 产品修（workspaceUnauthorized 告警行 + 重试入口）+ 腿改形 @0c7a4a1 |
| 243 discovery fail-closed | 1 | **裁定：产品改随 W1 同码面**（URL = 意图预选不绕工作区选择）——腿保持 fail-closed 期待 | **现账 RED（裁定在案）**，随 W1 落地转绿 |
| L5 reap | 1 | 产品前置序（W2 rider，F4 在案） | **现账 RED（rider 在案）** |
| 700 drawer | 1 | 互斥轮换 flake（本收口轮 + review 轮双独立绿实证） | flake 单列账（③） |

## ③ flake 单列账

- 互斥轮换族：`refresh-anchor :362` / `wui1 :700`（0.1.20 判例④ 账续）——本收口轮 700 绿；review 复验轮 700 亦绿（双独立观察）；单列不阻 gate，持续观察。
- 本卡期间新 flake 观察零（除上述）。

## ④ 收口 canon 终账

- **111 passed / 2 failed @113 腿 16 文件**（workers=1，4.7m；`/tmp/canon-final.log` 全量日志；候选件 sha256 007db08c，bun 无代理 1008/1/3 恒定并行在档）。
- 唯二红 = 243（裁定随 W1）+ L5（W2 rider）——手册 §07「旧失败要有明确处置」守约，零静默零未归属。
- 增量腿 6（修复卡双腿 + wperm1/T06 前置面）：canon 111@16 → **113@16**（T06 预注册 +1 → 114@16 候实施，docs/2026-12-21-t06-core-preregistration.md review 预审过 + F4 会签候）。

## wsearch1 专诊结论入档（review ④ 要求）

- **定性 = shim 侧（rig）**：argv 取证实锤（12 spawn = 11× `permissions capabilities --json` D6 查询 + 1× 真 turn）；代码锚自洽（permissionMode.ts:58 permissionCommand + upstream.ts:181 supportsPermissionRules 门 = 0.1.156 W-APPROVALRULES 面）；零结算重放零引擎重发——**T08「不重复执行」红线不涉，停规解除，0.1.38 阻塞候选撤销**（F4 确认 + review 复验双闭）。
- rig 修三件：--version/models resolve/permissions capabilities D6 应答；approval_request 升 wire v2 形（preview 门要约）；v1 空摘要断言随代际 refit（「零真实搜索行为」纪律存续）。

## 产品修随卡清单（本卡累计）

createAndOpen 守卫收窄（3d4bf81）/ 216 授权显示告警行（0c7a4a1）/ wfile1 焦点还原 + 谓词同步（6eefc82）——三件均产品码 commit 过 bun gate（纪律常例 F4 采认）。
