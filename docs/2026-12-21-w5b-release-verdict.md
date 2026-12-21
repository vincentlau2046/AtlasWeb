# W5-b 0.1.38 发布判定单（宿主收口链 + 版本 bump + 全量重录终账）

- 成文：2026-12-21（全量重录收口）；回票对象：Atlasweb-F4（复核 + 05 双端验收触发）+ Atlasweb-review（复验）
- 工单：docs/2026-12-20-w0138-web-w1-w5-ticket.md §W5；W5-a 预检 = docs/2026-12-21-w5a-precheck.md（F4 已销账）；引擎侧 = 0.1.158 rider 在役（F4 裁定 ④，亲核令「宿主链即时开闸」）
- 波链（本卡）：9654b25（carrier bump 0.1.158——双 manifest + 双锁）→ 47a4c9a（fix(d1) 修形 A 复用 + forkTurns 竞态修复）→ 64a5169（bump 0.1.38 四点契约 + 双锁随行）
- 候选件：`@atlaswork/atlasweb` **0.1.38**（/tmp/w2-t7/cand038/atlaswork-atlasweb-0.1.38.tgz）
  - sha256：`12beb925537d0ea56062b9de7de6afec8bd6bd1eede4d6e57e1d6726b5a01592`
  - sha512Base64：`sha512-jWZGACNsvJ077ck7kyBAVkBwxAKeGxH/laZLiAWVyhFGFNfyrRVWRaiUlEmKgD6Lss8Y7WOmnA+QH56uVmpsLQ==`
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

- **bun 全仓**：1081 = **1076 pass / 1 skip / 4 fail**（49.9s）——四红全归属恒红集：格J G1/G2 gate truth table ×3（review 口径恒红 = 3）+ launchCli seam W-USE-1 格 4 --host happy（我 rig 第 4，spawn 因子，环境依赖）。**零新红，零未归属**。
- **pw 全量**（三 env：0.1.158 carrier + 0.1.156 守腿 tgz + 0.1.38 宿主候选；--workers=1）：`--list` = **128@19**（canon 基准整）；实跑 = **127 pass / 1 fail（8.8m）**——唯一红 = wdlv1 L5 冻结既知红（reap rider detached 组断言「engine leads its own process group」，rig spawn 因子，canon 在案；bun 侧 L5 腿 T5 清账恒绿）。
  - W4 收口账三红归属消解：d1 = 裁定 ④ 预期红 → **GREEN**；wperm2 S3 = 腿先行 → **满断言 GREEN**；wdlv1 L5 = 冻结 → 维持（唯一存留）。**零未归属红**；wperm1 8/8 + 全部 W4/W2 无关族绿。

## 4. 判定

**GO**——W5-b 兑现：宿主收口链全清（A 形复用 + forkTurns 竞态修复 + d1/S3/L1 三绿）+ 0.1.38 四点契约 bump + 配对钉包内实证（Web 0.1.38 ↔ Code 0.1.158）+ 全量重录终账 127/128（唯一红 = canon 冻结既知，bun 恒红四红全归属）。提请 Atlasweb-F4：触发 05 双端验收 → Web 0.1.38 发布点位（发布序已预授权：版本伴行 + gate 重签 + npm publish 双 org；物理 2FA 仍用户专属）。
