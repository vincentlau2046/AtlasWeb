# W48 收官波工单 v1.0 · 存储键两卡消费 + G 卫生 + CP1 freeze 议程

- 地位：**v1.0 双签（2026-12-28）**——Atlasweb-review 预审**零异议**（§0 四锚逐项复核全合/四裁定全采认/技能红线条件线成立/冻结面义务界显文齐）× F4 预裁四件 → **T1-T3 开工（序贯随令）**；收官波（预判缩形验证为主，零 UI 面）。
- 勘误史：v0.1 起草 @6779692 → F4 四裁定折入本版
- 波性质：**收官波**（W47 收官 PASS 后继——预判缩形验证为主；零 UI 面预判）
- 前置：W47 全弧收官 PASS（0.1.52 在役，两波账全清）+ Code 存储键两卡在役（卡 1=0.1.179 memory 单射化 / 卡 2=0.1.180 CT2 realpath 入键，过渡窗至 ~2027-01-26）+ Code 0.1.181 在役（Web pin 恒）

## §0 宿主侧勘察（本稿实勘四锚——对树直证）

1. **memory 域透传形（对 Code 卡 1）**：cliGateway memory 域 = `--scope project|user` 纯透传（cliGateway.ts:103-106），键推导全引擎侧（getAutoMemPath 换装不触 Web 面）——过渡读回退（新键缺席读旧 lossy 键）对 Web 全透明。**预判：零码改**。
2. **scope leaf parity 自证钉（对 Code 卡 2）**：launchCli.ts:298-300 fork 域探针 `basename(scopeDir) ∈ {sanitize(realpath(ws)), sanitize(raw ws)}` **双形候选在案**——CT2 realpath 入键（引擎列键收敛 realpath）落 parity 钉既有候选集，fail-closed 方向不变。**预判：零码改**。
3. **live 部署形**：live ws 路径链零符号链接（stat -c %N 直证三级皆字面）——realpath ≡ 字面，卡 2 对 live 实例零 delta；通用部署形（ws 含 symlink）由 T1 腿覆盖。
4. **G 卫生残债三笔（gateTruthTable.ts 在案）**：①登记债「安装品 cli.js sha256 重算」步（:8-10，锚恒住报告腿/人工程序）；②真来源性签名背书债（:69-70，CI 波载体）；③格J 刷新现人工程序（bun 全仓计数→gezi-i.json 手改 hostPass/reportCommit——三刷/四刷皆手工）+ EXPECTED 常量（upgradeVersion 等）随 pin bump 手改双点（EXPECTED vs carrierPin() 双源）。**缩形预判证实**：G1/G2 机评 + gezi-i schema 严验 + 祖先绑定已在役，可机械化残面 = ③ 的刷新脚本化 + EXPECTED 单源化 + ① 重算步（②CI 债非宿主侧，候 CI 波不动）。

## §技能出处节（红线①——预判零 UI 面）

本波 T1/T2 皆宿主/验证/脚本卡，**零 UI 面改动**——ui-ux-pro-max 技能锚零触发点。若裁定项①裁定升级出 UI 面（如 memory 面过渡窗显文），届时该卡补技能出处节并走红线全链（工单修订 + 抽验腿）。

## §1 冻结面承接（Code 侧两 SDD 逐字——零重开）

- **卡 1（Code 0.1.179）**：getAutoMemPath 双命名空间（恒等直名/`-h`+sha256[:24]）+ lossy 惰性重键 + 过渡读回退（窗常数 30d + 版本注入隔离）——Web 零旁路零参与（键推导/迁移全引擎侧执法）。
- **卡 2（Code 0.1.180）**：findCanonicalGitRoot realpath 入列键 + getAutoMemBase canonical 履行 + 三代读链（[canonical+单射]→[字面+单射]→[字面+lossy]）+ 链级窗以最新卡发布为锚——Web 唯一接触面 = cwd 传递与 scope leaf parity 钉（既有双形候选）。
- Web 侧契约义务：**零派生键、零迁移动作、零孤儿清理**（诊断≠清理授权纪律；孤儿清理由用户亲键另案）。

## §2 实施卡序（T1-T3——候 F4 裁序）

- **T1 存储键消费兼容腿**（验证形卡）：①memory 域过窗行为腿（0.1.181 引擎 memory list/project 域直证 + 过渡窗语义对 Web 透明直证——engine mock 双形：新键在场/缺席回退旧键，Web 面输出恒等）②parity 钉 realpath 候选腿（symlink ws 部署形——realpath(ws)≠raw ws 时 fork 探针双候选直证 + fail-closed 保持）③旧端兼容腿（Web 0.1.52 × 引擎 <0.1.179 形——memory 输出形兼容零假设）④跨升级腿（回退 0.1.180→0.1.179→回升引擎链 Web 零感）。
- **T2 G 卫生机械化**（缩形两件 + 登记债销项）：①`scripts/gezi-refresh.ts`——格J 刷新脚本化（bun 全仓计数 → gezi-i.json hostPass/reportCommit stamp → 祖先/schema 自验；人工程序退役，三执行先例 = 1372/1403/1405 手工账）②gateTruthTable EXPECTED 单源化（upgradeVersion 对表 carrierPin() 派生——pin bump 双源改单源；配对档案锚保留字面）③cli.js sha256 重算腿（登记债 :8-10 销项——安装品对 registry 件重算入 test 腿）。
- **T3 CP1 freeze 提案**（议程位并窗——非实施卡）：CP1（plan-review capability 协商，01x-plan.md W43c/W43d 面）freeze 提案文件起草（docs/contracts/ 形，W-APPROVALRULES-1 冻结契约先例结构：冻结面+版本槽+宿主消费边界）→ 呈 F4 会同 Code 组排冻结评审窗。本波零 CP1 落码。

## §3 纪律与停止条件

- 逐 T 完成即推即报 + 讫即双发回票（自审节 + Atlasweb-review 独立审计并行——三波先例续行）。
- 停止条件：发现 Web 侧需派生键/迁移动作/孤儿清理 → 停呈 F4（契约义务越界）；Code 侧两卡兼容面发现破口 → 停登记禁私修；CP1 提案涉契约面变更 → 候双签。
- 词表/格J/bundle 账纪律全族随行（零 bump 则免格I 不免格J 规则成文沿用）。

## §4 不做范围

引擎侧键推导/迁移/读链（全 Code 侧在役）/ 孤儿目录清理（候用户另案）/ CP1 落码（freeze 提案止）/ CI 签名背书债（候 CI 波载体）/ UI 面改动（预判零——若裁定升级另走红线链）。

## §5 裁定项（F4 预裁四件全采认 2026-12-28——随文走 review 预审对照）

① **存储键两卡 Web 幅面 = 验证形采认**（§0①②直证零码改；升格码改卡违证据优先——验证形四腿即诚实范围）。② **cli.js 重算腿 = test 腿形采认**（登记债的正确销形 = canon 常驻 fail-closed 锁，脚本步一次性无守恒力；格J 机械化同向）。③ **格J 刷新 = 纯工具脚本起步采认**（先机械化证一波，段 L 强制步升格候下一波——工具未证先强制 = 过程债风险；**promotion 候选登记**）。④ **CP1 提案 = 本波 T3 成文呈审采认**（议程位并窗兑现，零落码纯 paperwork——X3 已采认内容锚在案）。
- 技能红线预裁：零 UI 面预判采认（出处节零触发注记形）；若升格出 UI 面则补节走红线全链——条件线成立。
