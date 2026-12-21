# W5-a 预检清单（正式包适配·现可做段 @0.1.38 波内）

- 成文：2026-12-21；回票对象：Atlasweb-F4；工单：docs/2026-12-20-w0138-web-w1-w5-ticket.md §W5（W5-b 候 0.1.158 在役 + d1 转绿）
- 候选件基准：atlaswork-atlasweb-0.1.37.tgz（sha256 326f4390…，W4 收口候选）

## 1. 实际启动 CLI 命中实证（02 教训「PATH 前插 ≠ 命中」显式面）✓

- **实证形**：发布 tgz 安装形（tar 直解——发布 manifest 零运行时依赖，`bin: atlasweb → server/atlasweb.js`）+ 受控 PATH shim（记录宿主 spawn argv 后 exec pin 引擎 0.1.157 真件）→ boot `--execution` → redeem → 触发 + 读账。
- **判据三件**：
  1. 宿主 spawn 链 = PATH 解析 `atlas` → shim → pin 引擎真件（spawn log：`--version` ×N + `permissions capabilities --json --version-contract 1`——checkCli 与 capabilities 探针同源命中）；
  2. `GET/POST /execution/cli-health = {"state":"ready","version":"0.1.157"}`（宿主读得 pin 版本——运行时命中非 pin 纸面）;
  3. `atlaswebCarrier` 发布 manifest 元数据 = {version: 0.1.157, runtimeSha256}（build-npm-package.ts 构建时精确锁定——bun.lock 实解析件）。
- **发布件引擎不捆扎**：carrier 仅元数据钉；运行时引擎 = 机器 PATH/`--cli-path` 的 `atlas`——live 部署的版本一致性由 live runbook 的引擎安装面保证（F4 T01–T12 域）。

## 2. 依赖精确钉核查 ✓（发现并修复一处漂移）

| 面 | 结果 |
|---|---|
| 根 package.json | `@atlaswork/atlascode: 0.1.157` ✓ |
| packages/web-host/package.json | `0.1.157` ✓ |
| bun.lock | 精确钉 0.1.157（npmmirror 实解析；bin atlas/atlascode → dist/cli.js）✓ |
| **package-lock.json** | **漂移发现并修复 @44723d9**：carrier pin bump（1c0a7f8）未再生 npm 锁——root deps + node_modules 解析均滞留 0.1.156（不一致锁面，npm ci 形流程隐患）→ `npm install --package-lock-only` 再生双对齐 0.1.157 ✓ |

## 3. 样本 shim 清点（生产零假数据复核）✓

| shim | 形 | 定性 |
|---|---|---|
| wupload1 gateway shim | 测试内 mkdtemp 产 `atlas` shell 脚本（录 argv + 发 result + exit 0），`--cli-path` 绝对注入（W-WEB-1 T3 放行形） | **测试夹具** ✓（零生产数据、per-test 生命周期、报告卫生既有钉） |
| w0138 mock model | e2e fixture（确定性假模型后端，端口 0 随机 + 计数文件） | **测试夹具** ✓ |
| wtrust1 | 头注钉「零 shim 依赖」（W1 退役收口） | ✓ 零涉 |
| W2/W4 argv/tee 诊断 shim | scratch 探针（诊断毕即删；证据存 /tmp/w2-t7/d1-capture + 判定单） | ✓ 零残留于树 |

- **结论：零生产假数据 shim 在树**；全部 shim = 测试夹具（in-test 创建/清理/隔离目录）。W1 退役钉维持。

## 4. real-form 重录清单（0.1.38 gate 账编制基准）

**已 real-form（现候选 129@20 全量在案，sha 326f4390…）**：canon 全族 = 真 install + 真引擎（0.1.157）+ 真浏览器（wtrust1 7 / wperm1 8 / wperm2 4 / wdlv1 8 / wupload1 3 / wstart1 3 / wfile1 4 / wuse2 8 / wuse3 3 / sidebar 14 / wui1 18 / wweb1 4 / wshare 等——逐族账见判定单族）。

**候 0.1.158 在役后补录/转绿项（裁定 ④ 时序）**：
1. `d1-derive-approval` 腿：RED → 宿主 A 形复用落码（forkFrom 机制在树 @499ec94，半小时级）→ GREEN；
2. `wperm2 S3`：卡断言成立（现腿先行——store 断言形披露中）；
3. `wdlv1 L1`：回归watch（继承完整面——复归后已绿，0.1.158 后重验）。

**W5-b 清单（候 0.1.158 + d1 转绿）**：0.1.38 版本 bump（四点：root + apps/atlasweb + build 契约 + footer 伴行钉）→ A 形复用落码 → 全量重录终账（canon 129@20 全绿 + d1/S3 转绿 = 0.1.38 gate 基准）→ 判定单 → 发布序（gate 重签 + publish 双 org + live——点位 F4）。
