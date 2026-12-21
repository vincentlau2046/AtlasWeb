# 05 双端验收 · macOS 列回执（0.1.38 波内）

- 成文：2026-12-22；负责 lane：atlas-mainline-f4（用户 12-20 指挥链：AtlasCode 工作整体交其带队；Mac 端验收执行 lane）；回票对象：Atlasweb-F4（统点）+ Atlasweb-review（复验）
- 依据：docs/2026-12-20-atlasweb-atlascode-roadmap.md §05 + §08（回执格式）；Ubuntu 列 = atlasweb-main（docs/2026-12-22-05-ubuntu-acceptance-receipt.md），本档 = macOS 列
- **被测件**：`@atlaswork/atlasweb` **0.1.38 终候选第四轮 sha256 `3f2e80e7d68566eaacc22ec2c4705a509feb9de876e4fd0f5f987ad547fd1f48`**（= d6222050 + Mac 差分修复批 @5444c5a：wui1 触标地板 + wtrust1 fixture 别名对齐 + wweb1 teardown 加固）× 引擎 `@atlaswork/atlascode` **0.1.158 发布件钉**（ATLASCODE_TGZ，sha256 `c358998f…` 对 SRI docs/sri/v0.1.158.md 逐字节核）
- 驱行形：pw 自动腿 = Chrome for Testing v160（Playwright cache 零安装 symlink 桥接 1228→1259，可逆留档合规；headless 腿分列不混记）+ 机器独占测量纪律（Safari 实例/隧道静默窗内跑）；spec = Mac 仓 ff @a1464b3
- 环境维护（Atlasweb-F4 授权）：Mac 仓 `bun install` 刷新陈旧 node_modules（@atlaswork/atlascode 0.1.156 → 0.1.158 复验 pin ✓）——根因链见下

## 测试命令账（两账 splice，同件同引擎钉 + 归因链披露）

1. **round-3 全量**（独占，对 3f2e80e7）：pw 128@19 = **122 passed / 5 failed / 1 skipped**（12.5m）——wui1 mobile 375 ✓ + wweb1-control L1 ✓（修复批收效转绿）；5 红全 wtrust1 家族（rig fail-closed 修形当时未及上远端 + 仓内陈旧树遮蔽，见根因链）；d1 腿真跑 GREEN（13.0s，非 placeholder）、L5 探针修复后 GREEN。
2. **wtrust1 族补跑**（bun install 刷新后）：**6 passed / 1 skipped（DEG-a 旧引擎条件腿，设计 skip）/ 0 failed**（44.1s）——T01-a/T02-a/T02-b/T02-c/T03-a 全绿。
3. **合成终账：128 腿 = 127 passed + 1 条件 skip / 0 failed**。splice 披露：stale 树仅染 REPO_ROOT/.bin 回退腿 = wtrust1 族（spawn PATH REPO_ROOT/node_modules/.bin 无条件第二位，installedApp.ts:534）；其余腿 ATLASCODE_TGZ 钉不受染；两账同件同引擎钉。
4. 证据：user-e2e/reports/evidence-20261222-05-mac/——三腿现场各两实体文件（`wtrust1.pw.ts-T01-a…/`、`-T02-a…/`、`-T02-c…/` 下 `trace.zip` + `error-context.md`）+ `api-projects-response-bodies.md`（响应体自 trace 内嵌 network 快照提取成文）+ `wtrust1-supplementary-summary.md`（补跑核平摘录）+ `logs/pw-rerun-final{2,3}.log`（两轮全量 log，受 `*.log` ignore 规则工作树留档——Ubuntu 列 engine-wire.log 同形态）。

## wtrust1 5 红根因链（已获 F4 采认，平台差分假象破译）

trace /api/projects 响应体 `{"trustAvailable":false,"reason":"unavailable","version":"0.1.156"}` → cliHealth checkCli `atlas --version` 真回 0.1.156 → 全树搜出 **Mac 仓 node_modules/@atlaswork/atlascode = 0.1.156 陈旧残留**（12-13 bun install）→ 嵌套引擎/trust CLI/checkCli 三面全命中（trust 契约 0.1.157 才生）→ status 探针 unavailable → 信任对话框永不现。Linux 仓同位非陈旧 = 128/0 假象。**仪器教训：02 故障① PATH 前插 ≠ 命中陷阱第二复发（变体 = 仓内陈旧引擎树）**。归因订正在档：前轮 alias 对齐派单 = 卫生项非根因（alias 混形仍真卫生缺陷，修保留）。rig fail-closed 修形（契约腿引擎钉死前置 + 版本地板预检）= atlasweb-main 末件，**防复发性质，不阻本账**；落地后 git pull 即得、不重跑全量。

## 逐腿账（§08 简式——自动腿归 pw 终账，手动腿候用户）

| ID | 平台/浏览器 | 件 | 实际 | 证据 |
|---|---|---|---|---|
| pw canon 128 腿 | macOS/CfT v160 | 3f2e80e7 | **127 pass + 1 条件 skip / 0 failed**（合成，见上） | evidence-20261222-05-mac/ |
| L5（reap rider） | 同上 | 同 | **GREEN**（探针修复 @a4b64a1 后 Mac 首跑即绿） | logs/pw-rerun-final3.log |
| d1 派生审批腿 | 同上 | 同 | **GREEN**（ATLASCODE_TGZ 钉真跑 13.0s） | 同上 |
| wui1 mobile 375 | 同上 | 同 | 首轮红（并载负载）→ 独占 **GREEN**；修复批触标地板随件 | logs 两轮对读 |
| wweb1-control L1 | 同上 | 同 | 首轮红（teardown 竞态）→ 修复批后 **GREEN** | 同上 |
| wtrust1 信任族 6 腿 | 同上 | 同 | 环境刷新后 **全绿** | wtrust1-supplementary-summary.md |
| T01–T12 Safari 手动清单（10 项） | macOS/Safari（用户手） | 同 | **候用户执行回报**（实例已交付：隔离 HOME + fabric-lite 隧道 + 一次性链接；每项记 通过/异常+截图，异常禁自修报回） | 候补档 |

## 发现账（Mac 列）

- **7 红簇（d6222050 轮）全定谳**：wtrust1×5 = 环境根因（上链）+ wui1 = 负载 flake（独占转绿实锤）+ wweb1 = 真 teardown 竞态（修复批 ③ 对位）。零未归属。
- **alias 混形卫生缺陷**（/var↔/private/var 三方键形失配）= fixture 对齐修保留项 + **0.1.159 候选登记 = engine trust CLI 双侧 realpath 归一（atlas-mainline-f4 契约面 lane）+ 宿主 registry available() 展示归一**——零现役用户影响，潜伏鲁棒性（F4 裁定在档）。
- L5 探针归属修复（@a4b64a1）Mac 侧收效确认：首跑绿，macOS 列闭。

## 发布记录与校验值

- 终候选第四轮 3f2e80e7（换装逐字节核 sha ✓ + 安装件 diff -rq rc=0）；d6222050 第三轮作废在案。**未发布**（候 F4 统点）。
- Safari 手测实例对 3f2e80e7 在役（隔离 HOME=/tmp/acc038-home + ATLAS_CONFIG_DIR 隔离 + fabric-lite 反向隧道 127.0.0.1:8999；引擎实轮探针「正常」exit 0）。

## 阻塞项 / 风险 / 需要谁决定

- 零阻塞。候件：Safari 手动清单用户腿（atlas-mainline-f4 收档随报）+ 格J 重签（F4 点位程序内）+ rig fail-closed 修形落地 pull（防复发）。
- 下一动作：F4 统点（Ubuntu 列✅ + Mac 列 pw 账✅ + Safari 用户腿候 + review Mac 账复验）→ 0.1.38 发布点位（双 org publish 预授权在案；物理 2FA 用户专属）。
