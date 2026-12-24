# W-0144 判定单（gate report）——CE2 宿主腿 0.1.44

- 成文：2026-12-24；回票对象：Atlasweb-F4（段 L 单 org 发布序托管——预授权在档）
- 判定：**GO**——候选件齐备，验证面全绿（bun 全仓 **1330 pass / 1 skip / 0 fail** + pw canon 终轮 **139 passed / 0 failed / 1 skipped @12.8m** 含 W44 三活体腿），提请发布序执行。
- 工单：W-CE2-1 v1.1 @bc493cb9（AtlasCode 仓审计闭）+ schema v1 落文（AtlasCode/docs/2026-12-23-ce2-task-execution-schema-v1.md）；kickoff @daa5ef8 + 卡序四卡 + AC-4 判据草案。

## 1. 候选件

- 包：`@atlaswork/atlasweb` **0.1.44**（**单 org 首发形**——2026-12-23 用户令，@atlasharness 历史在档不动）
- tarball：`/home/vince/.claude/jobs/8006879d/tmp/ce2/t5-release-0144/atlaswork-atlasweb-0.1.44.tgz`（**自 tagged 树构建**——worktree v0.1.44 @f5aead7，build-npm-package.ts --name @atlaswork --out 形）
- sha256：`27e393cd45e783ac18907e2218aeeba3e0dfe7591c4aff391fa6e3a8bf8af347`
- dist.integrity（sha512-base64）：`sha512-S1UFBvtn34QHJbAiGF/hZxfYyZg32QO9eVYzxziQQ+q5VEZIIMQD0ZjIKKvDARzD9YVa0X1VwMZdW7RFCHDfpA==`
- commit：tag v0.1.44 = post-bump HEAD f5aead7（波链 = a3bcafb 卡 4 + 探针复元 → 9462ff6 review 登记 1 头注订正 → f5aead7 bump）
- version contract：root = apps/atlasweb = capture-golden = sessionSnapshot EXPORT_VERSION = **0.1.44**（bump 八文件形——0.1.43 波先例复制；bun/npm 双锁随行）
- carrier pin：**0.1.170**（@39b4b21 bump + 格I 重签 @0ab17ea——upgrade 0.1.170/15b6530907b5c0e2 ↔ downgrade 0.1.169/19f1acf278166160，reportCommit 39b4b21ffe205492cc29de09ed244e37304c11c0；gezi-i.json verdict closed）

## 2. 实施面（卡 0-4 五卡全链，commit 链在档）

- **卡 0 实勘 @0ab17ea**：0.1.170 正式包 probe 全绿（五旗标 argv 逐字样本 + turn_id 逐字回带 + 执行记录 owner≡execution_id + result 四字段 + reason 闭集两员反腿 revision_conflict/already_claimed + claim 判定序五值定谳 + 宿主消费发现四件）；格I 重签四锚 + pairing doc（载体锚语义注记：15b65309=cli.js 锚，tgz 件 428d940c/integrity 恰合两值分立）。
- **卡 1 launch 臂 @1552a50**：taskExecutionLaunchArgs 五旗标原子发射 + trust 门前置（显文形——review/F4 终裁采认：宿主对 trust 态只读永不代写）+ parseLaunchFailure reason 封闭枚举 fail-closed + 双 randomUUID（kernel turnId `turn-<n>` 形定谳——登记面关联）。
- **卡 2 事件消费 @91c4e68**：te/ter 解析全形 fail-closed + triadMatches 零部分采信 + sequence 游标单调去重 + **终态权威不动**（ter 不参与回合终态判定——result 行现役形，final_status=failed∧result success→completed 观测投影 schema §3.2 合）。
- **卡 3 查询面+UI @a02f90d**：executions get/list CLI 代调（形制钉 (a)——禁直读记录文件/禁自推导列键；实勘四形为准）+ 两 GET 面（域检先行零外呼）+ recordView fail-closed（owner≡CAS 违→unavailable）+ 409→launch 失败显文 face 正典映射。
- **卡 4 pw 活体 @817ce0c/a3bcafb**：组合根意图面接线（launchCli intent Map take 语义 + POST task-execution-launch 域检+形校验 + trustProbe 组合根透传）+ UI 发起链（执行钮两形一致 + 意图 ok→submit——登记未成零 spawn）+ pw 三腿（AC-1/3/7 全链含 CLI get owner≡execution_id 独立复核；AC-5 CAS 烧 stale 显文+零模型请求；AC-5 trust_required revoke 显文+零 spawn）。
- **仲裁订正并轨（F4 终裁）**：executions 查询面 trust 门在场（未信任 = `{error:"scope_denied"}` rc0——query/connection/panel 三层 scope_denied 分立 + trust_required 同族显文；「未信任=空数组」判定线废止——probe-ws2 cfg 污染根因如实披露）。
- **harness 陷阱 0.5 系统解**：coInstall 解包后 npm install 依赖树（0.1.170 引擎 tasks storage 懒 require 全形——w0141 vendor 手工形升级）+ trustSeed 单给即种子 + 分段探针 stageA 复元（@a3bcafb）。

## 3. 账目与复核

- **bun 全仓**：1330 pass / 1 skip / 0 fail（133 文件；bump 后终账复跑恒等）。
- **pw canon**：终轮 **139 passed / 0 failed / 1 skipped @12.8m**（137 基线 + W44 三活体腿；1 条件 skip = DEG-a ATLASCODE_156_TGZ 缺席先例形）。首轮 138/1f（wperm T06-F harness 探针污染）如实披露——单腿复跑绿 + 修正 @a3bcafb + 终轮全绿两连。canon 件形 = 本仓 build 候选（w0144-cand——**仪器课**：旧发布件零当波代码假红）+ 引擎 0.1.170 registry tgz。
- **review 总复核**：五卡全签 PASS（仓直取 @a3bcafb 零漂移 rev-list 0）+ 独立跑账双绿（bun 1330 恒等 + pw 六腿独立复跑 6 passed @1.8m——W43 三腿 0.1.170 兼容回归 + W44 三腿活体；ATLASCODE_TGZ SRI 恰合独立重算 94AfoVLQ…）+ W43 判定单对账 ✓（canon 136 + bun 1275 恒等）。
- **登记三件折入态**：①头注残留订正 = 前置 fix @9462ff6 ✓；②pump te/ter 解析 include 前置守卫 = 后续波（微注——正确性零损，本地回环流量级可受）；③expectedRevision 允许 0（schema 字面「正」——域语义自洽 trust 面同形 revision 0 起点；引擎 usage fail-closed 兜底零风险）记录在案。

## 4. 发布序提请（F4 段 L 托管——预授权在档）

1. publish 单 org **@atlaswork**（现建门 → npm publish → registry 层核验）
2. 直验三层 + live 升级（**live 配对 = web 0.1.44 × 引擎全局 0.1.170**——pin bump 对应）——我 lane
3. 浏览器级真件抽验：**执行钮全链 / CAS 烧显文 / trust_required 显文三形入列**（F4 令）——我 lane
4. 发布后链回执（直验三层收尾 + live 探针 + 抽验回执）→ W-0144 全链收口
