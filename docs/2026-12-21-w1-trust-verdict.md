# W1 信任面 real-form 重录判定单（wtrust1 @0.1.38 波内）

- 成文：2026-12-21（F4 裁定收口后终版）；回票对象：Atlasweb-F4（复核 + T02-c 裁决）+ Atlasweb-review（复验）
- 工单：docs/2026-12-20-w0138-web-w1-w5-ticket.md v1.3；预注册：docs/2026-12-21-w1-trust-preregistration.md（含实施修正案）
- 波链：f647983（A 契约 real-form 对齐）→ 1c0a7f8（W5 先行：carrier pin 0.1.157）→ ac95783（actor v2）→ 188f947（trust 面三修）→ 7fbaf54（wtrust1 六腿）
- 候选件：`@atlaswork/atlasweb` 0.1.37 树构建（cand-w1，bbf289dd… 重建后 sha 另记）；引擎钉 `@atlaswork/atlascode` **0.1.157**（sha 0c92643cc6b7022c…，live smoke 在案）；DEG 锚件 0.1.156（4301853B @.cache）

## 1. wtrust1 腿族（real-form 重录终形）：**7/7 GREEN（56.2s）**

| 腿 | 断言面 | 结果 |
|---|---|---|
| T01-a 切换→取消 | 零跳转零记最近零写信任 + 当前行「当前」徽标（F4 UX 裁） | ✓ |
| T01-b 仅打开 | 跨端口切换实例 → 新建会话 mock PONG + 双 cfg 零信任写入 | ✓ |
| T02-a 信任并打开 | 真实 CLI 落盘 granted（键=绝对路径 + revision≥1）+ 切换实例会话可用 | ✓ |
| T02-b 撤销 | direct+inherited 并存显文 → 撤销 → 置 false 非删键（A-T14）+ 父键零串 + rev≥4 + 最近不变 + 继承面回显 | ✓ |
| T02-c 写失败（storage_error，F4 裁定替代腿） | 配置只读 → 真实 storage_error rc0 → trust_error 显文 + 零伪造 + ref 不消费改选仅打开 → 切换实例 PONG | ✓ |
| T03-a 父级继承 | inherited_from 显文（父绝对路径）+ 仅打开零新增写入（rev 恒 3） | ✓ |
| DEG-a 旧引擎 0.1.156 | envPath 前插 → 降级显文（**实际版本 0.1.156**）+ 信任并打开缺席 + 仅打开 + PONG + 双 cfg 零伪造 | ✓ |

- trust 状态断言一律读**真实配置根**：personal 模式 host 子进程 `ATLAS_CONFIG_DIR = <data>/roots/<key(ws)>/cfg` → `.atlas.json`（projects[绝对路径].hasTrustDialogAccepted + 顶层 trustRevision）——live 探针与腿面双重实证。
- 样本 shim 退役测试专用（F4 派单「生产零假数据」）：零腿引用，文件头退役标注在案。

## 2. 波内产品修三件（188f947，全部 e2e 实勘驱动、RED→GREEN 在案）

1. **confirmTrustOpen open {url} 归一**：projectActions.switchProject = IPC `Promise<string>`（监督 mint 面真实形）；裸串穿传 → 对话框 `value.open?.url` 恒 undefined = **零导航静默**（run2 T02-a 实勘：信任已落盘、页面不跳）。ConfirmDeps 类型拓宽 + asOpen 归一，bun 判据 2 腿先行红。
2. **createTrustCli.status 降级版本显文**：status 不可用面挂版本探针（probe 缺席/失败 = 「未知版本」容忍形）——预注册 DEG「版本显文」面兑现。
3. **personalMode 信任态随拷**：copyPersonalConfig 增拷 `~/.atlas/.atlas.json`（0600；缺席零告警——信任态零基线正常）。不随拷则预置/既有信任态对工作区实例不可见（trust CLI 实读 ATLAS_CONFIG_DIR 面）。

## 3. T02-c——F4 裁定收口（2026-12-21 回执）

- **裁定**：conflict e2e 真驱动竞态窗不可确定 = **不设该 e2e 腿**（禁 flaky）；conflict/升浮语义 = 宿主 bun 确定性测试 + A 卡 A-T09 CLI 侧已实证，双层覆盖足够。
- **替代腿立**：T02-c 写失败（storage_error）——配置根只读（chmod 555）→ 真实 CLI `{"v":1,"error":"storage_error"}` rc0 → 宿主 trust_error 显文「信任写入失败，可改选仅打开。」+ 零伪造（.atlas.json 不存在）+ ref 不消费改选仅打开 → 切换实例会话 PONG 可用。**wtrust1 7/7 绿（56.2s）**，canon 收 123@17。

## 6.5 F4 集成缝两裁（2026-12-21 回执）

1. per-workdir 信任态分叉 + boot 后授权不可见 → **判据入 W2**：授权动作后必须重读信任/能力（手册流程 2 同则），实例内信任查询不作永久缓存（缓存须标过期 + 授权后失效）——W2 联调实证；不升阻塞。
2. registry.list 剔除当前工作区行 → **UX 裁：当前行保留**（标「当前」+ 信任管理/撤销入口可达——手册「已打开项目复用同一管理入口」）；re-open 语义不变。**本波同码面收尾已落**（projectRegistry.list 含当前行 + isCurrent 标注 @bun RED→GREEN；ProjectMenu 「当前」徽标 @wtrust1 T01-a 域内判据）——canon 兼容性由全量回归复账（§5）。

## 4. 门面账（F4 裁定后终账）

- **bun gate**（六代理 + ATLASWEB_TGZ 双 env）：**1042 tests / 1037 pass / 4 fail / 1 skip**（112 文件 3553 expect）。
  - 格J×3：发布钉/物证 attest 跨查——**F4 判读确认 = 波内预发布预期红**（0.1.38 gate 统算重签时归位，既有裁定不变）。
  - forkFrom L5：常驻（W-MAINT-1 在档）。
  - **零功能红**。
- 单测：w1TrustSelection 21 腿 + npmEntryPersonal 32 腿 + projectRegistry 3 腿（含 isCurrent 新腿 RED→GREEN）全绿。

## 5. canon 终账

- 波前 116@16（T06 终账 @c260025）→ wtrust1 **7 腿**（F4 裁定终形）→ **123@17**。
- **全量回归终账（0.1.157 钉 + 156 锚件双 env，workers=1，7.4m）：123@17 = 122 passed / 1 failed**。
  - 唯一红 = **wdlv1 L5（reap rider）= T06 终账既列 W2-rider 既有账**（时序敏感探针「engine still mid-turn at host-kill time」——防自然终假阳断言，非本波触及面）。
  - T06 另一常驻红 first-wave:257（243 rider）**本波转绿**（243 意图预选 + 豁免集四条 @079f3e7）。
  - **零新增红**；wtrust1 七腿首入 canon 全绿。
- **rig 顺序鲁棒化（review 复验裁定 + F4 执行令 2026-12-21）**：review 全量 116/6 Non-Reproduced（wtrust1 邻接序徽标断言呈异实例 registry 态）= rig 顺序敏感非产品回归。根因 = childRegistry 出口扫杀为**进程出口**（单 worker 全文件后），腿级 close 未清尽子跨文件存活。修 = 文件界回收屏障（fixtures/reclaimBarrier.ts + childRegistry.reapAllRegisteredChildren RED→GREEN 判据在案；17 个 spawn 族 pw 文件 afterAll 全接线，残留 throw fail-visible）。屏障后复账 = 123@17 = 122/1 零屏障异常零兜底扫杀；顺序敏感账不进 0.1.38 gate 基准（F4）。gate runbook 注记：DEG-a 依赖 `ATLASCODE_156_TGZ` env，漏设即条件 skip 静默缩账（review 首跑诚实记档）——跑账必带三 env（ATLASWEB_TGZ + ATLASCODE_TGZ + ATLASCODE_156_TGZ）。

## 6. 集成缝记档（呈 F4，非本卡阻塞）

- **per-workdir 配置根信任态分叉**：personal 多实例每 workdir 独立 cfg（roots/<key>/cfg）——boot 实例的 grant 落 boot cfg；切换实例 bootstrap 只随拷 `~/.atlas`（本波修后含 .atlas.json），**boot 后的授权对已存实例不可见**。现 UX（信任对话框 = 打开流）+ 随拷 = 覆盖预置与开机态；运行中实例间的授权传播 = 引擎/宿主跨实例语义（A 卡 CLI 契约外），记档待 F4 定方向。
- `registry.list` 剔除当前工作区自身行 → 同实例 UI 无 re-open 入口（T02-b 改预置授权面的根因；UX 是否需「当前工作区信任管理」入口 = F4/Product 裁量）。

## 7. 勘误四课（wtrust1 重录过程，2026-12-21）

1. 模态对话框行点击：裸 `.first()` 命中遮罩后同名触发按钮 → 收敛 `dialog.project-menu[open]` 域内 + decoy 首项（boot 工作区 ≠ 候选）。
2. personalMode argv 面严格（任一额外 flag 落回 launchCli parseArgs）→ 旧引擎降级 = **PATH 前插**（envPath 首段位，engine/trust/checkCli 三面同源），--cli-path 不可走 argv。
3. trust 配置根 = 实例 data cfg（非 ~/.atlas 本体）——预置态走 ~/.atlas 种子 + 随拷。
4. 打开导航 = 跨端口（新实例）且 grant 同源重载——**origin/timeOrigin 判换代**，元素可见性在换代前后同形（boot 页假阳性）；registry.list 剔除当前工作区行（T02-b 预置授权面根因）。
