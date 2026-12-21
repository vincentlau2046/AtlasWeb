# W5-b 0.1.38 发布判定单（宿主收口链 + 版本 bump + 全量重录终账）

- 成文：2026-12-21（全量重录收口）；回票对象：Atlasweb-F4（复核 + 05 双端验收触发）+ Atlasweb-review（复验）
- 工单：docs/2026-12-20-w0138-web-w1-w5-ticket.md §W5；W5-a 预检 = docs/2026-12-21-w5a-precheck.md（F4 已销账）；引擎侧 = 0.1.158 rider 在役（F4 裁定 ④，亲核令「宿主链即时开闸」）
- 波链（本卡）：9654b25（carrier bump 0.1.158——双 manifest + 双锁）→ 47a4c9a（fix(d1) 修形 A 复用 + forkTurns 竞态修复）→ 64a5169（bump 0.1.38 四点契约 + 双锁随行）
- 候选件：`@atlaswork/atlasweb` **0.1.38 终候选**（/tmp/w2-t7/cand038[d]/atlaswork-atlasweb-0.1.38.tgz）
  - **终 sha256：`3f2e80e7d68566eaacc22ec2c4705a509feb9de876e4fd0f5f987ad547fd1f48`**（Mac 差分修复批 @5444c5a 后第四轮 = 发布件；废弃链 12beb925→fd85bb2c→d6222050，pw 终账对此件跑出）
  - sha512Base64：`sha512-M4KPj2KZ4B4GOqAH0ER+aWB3FWuphONDwvRc3k80yamJWOe0m6hbs6z75dbH9Qibl62EBOG0rjkfZuzBRCJB1g==`
- **配对：Web 0.1.38 ↔ Code 0.1.158**——包内 manifest `atlaswebCarrier = {version: "0.1.158", runtimeSha256: 31cfde30…a49b}` 实证（tar 解包直读）。
- 定向验证候选（竞态修复首验）：891a5c1953829912（0.1.37 树 + carrier 0.1.158，d1/S3/L1 三绿在案；0.1.38 终账候选随之重建覆盖）。

## 1. d1 修形 A 复用在役（F4 裁定 ④ 宿主侧，W4 §3 桥接案销案）

- **A 形复用**：executionRoutes fork 分支改走 upstream.startSession 四腿契约——fork 首轮走 kernel runTurn 全链（审批/增量/decide 自然接通）；W2 store 面零动（transferOn 授权转移照旧，**源授权零继承红线不变**）。engine restore.ts 解耦 id 指派/转录播种后，`--resume <源> --fork-session --session-id <预派>` = 预派 id 生效**且**父转录继承完整（0.1.158 隔离实证：引擎 + argv 形双证）。
- **forkTurns 竞态修复（本卡新发现，L1 实证链）**：startSession 旧 finally 于 kernel 受理即删 forkTurns 条目，而 runner 于 checkCli --version await 窗后才读 forkForSession(id) → 条目已清 → fork 三元组消失 → 派生丢继承。定位链：wdlv1 L1 复红 → tee shim 捕获 B spawn argv = `--session-id <id>` 零 fork 旗标 → wire 载荷 forkFromSessionId 在场 → 宿主时序非引擎。修 = **成功路径零删**（kernel 受理即返——dispatcher finally 拥有清理），失败路径 catch 自清（turn 未跑/派发拒时条目不泄）。
- 证据课（W4 §3 旗标双向课的补全）：时序竞态亦须「受理面 vs 消费面」双向核——受理成功即删 = 假定消费先行；删责归属（dispatcher finally）先于删除时机。
- d1 腿 RED→GREEN + wperm2 S3 满断言成立 + wdlv1 L1 复绿（定向 pw，候选 891a5c19 + 0.1.158）——**W4 收口账三红消二，gate 判据全清**。

## 2. 0.1.38 四点契约 bump（W-MAINT-3 T3 契约腿口径）

- 四点：root `package.json` = `apps/atlasweb/package.json` = `e2e/scripts/capture-golden.ts` VERSION（golden 路径锚）= `sessionSnapshot.tsx` EXPORT_VERSION（export footer 伴行钉「Exported from AtlasWeb 0.1.38」）。
- 随行：version-contract.test.ts 末位断言（forcing function 口径：漏 bump 整波 → 此处 RED；次波随行改一行）+ exportSession.test.tsx footer 字面 + package-lock.json 三处版本字段 + bun.lock 工作区版本。
- bump 后即验：version-contract + exportSession 契约腿 **14/14 绿**（49.91s 全仓跑内含）。
- 不动项：packages/web-host、packages/web-code manifest 保持 0.0.0（内部包非契约点）；e2e 判别史注释（wperm1/wtrust1「对 0.1.37 锚 RED」）锚件描述语义不变。

## 3. 门面账（终账，候选 sha256 12beb925…）

- **bun 全仓**：1085 = **1081 pass / 1 skip / 3 fail**（46s 无代理复跑定谳账，rider 链后终值）——恒红 = 格J G1/G2 gate truth table ×3（**review 口径全等**）。**零新红，零未归属**。
- **pw 全量终账（终候选 d6222050，三 env：0.1.158 carrier + 0.1.156 守腿 tgz + 宿主候选；--workers=1）**：`--list` = **128@19**（canon 基准整）；实跑 = **128 pass / 0 fail（8.9m，EXIT=0）——全绿**。L5 冻结红解除（§6 探针修复 @a4b64a1——纯探针误归属，非产品差）；W4 账三红全消（d1 GREEN / S3 满断言 GREEN / L5 解冻 GREEN）。**零红终账**。
- **第 4 红勘正（F4 澄清令兑现——命名归属，不许笼统）**：初报 4 fail 含 launchCli seam W-USE-1 格 4 --host happy（fence 拒绝腿 Expected 403 Received **502**）。根因一行 = **宿主 rig ambient 代理（http_proxy=127.0.0.1:7897）劫持 Bun fetch：no_proxy 豁免表只列 127.0.0.1/localhost 而不含 extraAuthority 127.0.0.2（loopback 族）→ 拒绝腿经代理 → 代理 502 假红**（502 = 代理跳板产物，atlasweb 服务端不产 502；同测试 401 放行腿经 no_proxy 命中面差异可过——负载下代理上游建立失败面）。既有族归属三证：①launchCli 测试族零触 carrier 元数据（源树 CLI spawn，--host/--scope 参数面）；②第 4 红先于 0.1.158 bump（W2 收口账即 4 红 @1072/4/1，bump 前多日）；③同树同候选无代理复跑即刻 1077/3。**答 F4 问：0.1.158 后 launchCli 命中行为零变化——变化的是我跑账 env 未带 runbook 级代理卸载（pw runbook 的 `env -u` 约束在 bun 侧同适用，执行疏漏非产品/版本因子）**。初报「spawn 因子」归属 = 未实证命名，本条勘正（归属亦须实证，证据课自处）。
- **pw 全量**（三 env：0.1.158 carrier + 0.1.156 守腿 tgz + 0.1.38 宿主候选；--workers=1）：`--list` = **128@19**（canon 基准整）；实跑 = **127 pass / 1 fail（8.8m）**——唯一红 = wdlv1 L5 冻结既知红（reap rider detached 组断言「engine leads its own process group」，rig spawn 因子，canon 在案；bun 侧 L5 腿 T5 清账恒绿）。
  - W4 收口账三红归属消解：d1 = 裁定 ④ 预期红 → **GREEN**；wperm2 S3 = 腿先行 → **满断言 GREEN**；wdlv1 L5 = 冻结 → 维持（唯一存留）。**零未归属红**；wperm1 8/8 + 全部 W4/W2 无关族绿。

## 4. 判定

**GO**——W5-b 兑现：宿主收口链全清（A 形复用 + forkTurns 竞态修复 + d1/S3/L1 三绿）+ 0.1.38 四点契约 bump + 配对钉包内实证（Web 0.1.38 ↔ Code 0.1.158）+ 全量重录终账 127/128（唯一红 = canon 冻结既知，bun 恒红四红全归属）。提请 Atlasweb-F4：触发 05 双端验收 → Web 0.1.38 发布点位（发布序已预授权：版本伴行 + gate 重签 + npm publish 双 org；物理 2FA 仍用户专属）。

> 复验签认（Atlasweb-review，2026-12-21）：四点 bump 全对齐 ✓ · 候选 sha256 12beb925 逐位同件 ✓ · carrier manifest 包内直读逐字合 ✓ · forkTurns 竞态修 diff 核过（所有权语义正确）✓ · 终账净跑 127/1 逐位对平 ✓——**GO 签认**。

## 5. 附记：launchCli seam 禁代理加固 rider（F4 派单，gate 前落——d1 同款小卡程序）

- **rider 本体**：launchCli.test.ts 进程级卸载代理变量（`HTTP_PROXY`/`http_proxy`/`HTTPS_PROXY`/`https_proxy`/`ALL_PROXY`/`all_proxy` 六键 delete）——spawn 子进程继承 + 本进程 fetch 双面同收；服务端 seam 测试零出网需求，卸载零副作用。选型 = 测试显式 env 卸载（repo 面，任何 rig 复现稳定），优于 rig no_proxy 补 127.0.0.2（非 repo 面、他 rig 不保）。
- **判据兑现（有代理 env 下腿绿）**：ambient 代理（127.0.0.1:7897）满载全仓跑 rider 后 = **1077 pass / 3 fail**——第 4 红（--host fence 拒绝腿 502 假红）消；无代理跑同 1077/3（前证）。RED 在案 = rider 前两次全仓实跑（2441.93ms / 3093.85ms，实败正文 Expected 403 Received 502 @launchCli.test.ts:530）。
- **恒红集终态**：bun = 格J×3（预发布态；格J 重签 = gate 本体动作——pair-rollback 活体重验，候 F4 gate 程序）；pw = **零红**（L5 冻结解除，§6）。零环境翻转成员在 gate 恒红集。

## 6. 附记：05 验收 rider 链 + L5 冻结红破译（2026-12-21/22，判定单收口前全落）

- **launchCli seam 禁代理加固**（§5 @930a622）+ **v2-gate-installed 第二处补落**（review 回票，@144647b 共享 helper tests/loopbackNoProxy.ts；带件+ambient 代理全仓 1088 = 1084/1skip/3 判据兑现）。review 双处签认。
- **copyPersonalConfig 跳拷 rider**（F4 裁定，@b0b2176）：personal boot 镜像随拷无条件覆盖 root cfg（引擎 ATLAS_CONFIG_DIR）→ 引擎后写（token 刷新）被打回 = 凭据回退类丢失。修 = per-file last-writer-wins（byte 等跳写 + dst 新于 src 跳拷）；三腿 RED→GREEN（npmEntryPersonal ①③ RED 实证）。live :8940 执行模式不受涉。源起 = Mac boot 冒烟偏差善后的源码定性（F4 升格真缺陷）。
- **W1 信任对话框实例作用域显文**（F-05-01 裁定，@79fe8d8）：「此授权作用于当前实例的 AtlasCode 配置根；其他实例需在其内另行授权」；SSR 腿 RED→GREEN。跨根写透 = 契约扩展候选（P42 池）。
- **L5 探针归属修复**（F4 派单，@a4b64a1）：pw 冻结红根因 = pgrep -P 首行法归属歧义（宿主直子含短命 CLI 探针——--version/permissions/tasks snapshot 回合中 ~2s 轮询，tee argv 实锚；探针 pgid = 宿主组 → detached 断言假红）。修 = 全量直子扫描 + 引擎双形标记（早期 argv `--output-format stream-json` ∨ 预热后引擎自改写进程标题 `atlascode`——进程表实勘）+ ps -ww 全宽（管道截断坑）。**L5 ×3 GREEN → pw 128@19 = 128/0 全绿——冻结账解除，canon 零红**。判据不松（detached 硬断言不动）。
- **05 双端验收 Ubuntu 列**：docs/2026-12-22-05-ubuntu-acceptance-receipt.md（T01–T12 逐腿账 + F-05-01…04 发现账 + 证据目录 ~/atlasweb-acceptance/05-ubuntu-0138/evidence/——16 图 + 引擎 wire tee 留档；证据链落仓 user-e2e/reports/evidence-20261222-05-ubuntu/ @ea3f606+215ff84，review 签认）。
- **rig fail-closed 修形 TDD 证据行**（@5444c5a+@b4e2473，F4 采认）：① wui1 copy 触标 min 钉（产品 rider）；② wtrust1 fixture 别名对齐（decoy boot 行 realpath 化——归因勘正第一笔：卫生项非根因）；③ wweb1 teardown 先 reap 后 rm 加固；④ rig 契约引擎解析 contractEngine.ts 三腿 TDD（陈旧引擎 fixture：放行 / 即败显文 / 畸形禁放——「仓内 .bin 非契约引擎源」，02 PATH 陷阱变体第二笔）+ engineFloor 接线（DEG-a 豁免）；⑤ wui1 触标裁判亚像素容差 44-0.01（归因勘正第二笔：getBoundingClientRect 浮噪 43.99999237060547 实测打穿边界，非 SF Pro 度量真矮——两笔归因订正如实记档，F4 采认）。判据：wtrust1 7/7 + wui1 18/18 + pw 128/0 本批后 Linux 认证 + bun 1081/1skip/3；候选 3f2e80e7 不重切（不触产品码）。
