# Gate F 面定义表（canonical）

- 成文：2026-12-08（W-MAINT-2 T4，工单 v1.1 @1b8e801 §T4——审计必改 3 落点指实）
- 地位：判定单（gate report）F 面引用的 canonical 定义源。判定单写 F 面时按本表行文；
  本表记**定义与判据**，各时点实测值以最近发布波 SRI 为准（本表锚 0.1.17 时点值作基线）。
- 维护：随波演进（新增面/判据改形走工单，改动在判定单披露）。

## Patch 发布同步（2026-12-14 起）

每次 AtlasWeb patch 升级同步推送 main、对应 vX.Y.Z 标签和 npm 双组织版本。用同一提交分别构建并验证 @atlaswork/atlasweb 与 @atlasharness/atlasweb，发布后回查两包 latest、dist.integrity 和安装后的 atlasweb --version。若仅部分成功，记录待补发的组织和版本，核对已发布包的完整性后再续发，避免重复升版。

## 1. F2 — web-host 测试面（宿主 HTTP API 面权威形）

- **canonical = web-host 全包**：`bun test packages/web-host` 全量绿。
  - 0.1.17 时点实测（Atlasweb-F4 独立核）：**338 pass / 0 fail / 37 文件**。
  - 0.1.18 波内复跑（T2 加 property 腿后）：**339 pass / 0 fail / 37 文件**。
- **史账注记**：0.1.13 / 0.1.17 判定单中「27/27 api 套件」= **子集抽样形**
  （四文件定向抽样），非全包——历史字面不改，自本表起 F2 引用以全包为准。
- 复跑环境硬规矩：六代理 env（`no_proxy` 须**同含 127.0.0.1 与 127.0.0.2**——
  后者缺则 `--host 127.0.0.2` 腿走代理 502 假红，standalone 可复现，仪器陷阱账在案）。
  可复跑命令形（0.1.18 波 Atlas-reveiw 建议折入）：
  `env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY -u all_proxy -u ALL_PROXY NO_PROXY='127.0.0.1,127.0.0.2,localhost' no_proxy='127.0.0.1,127.0.0.2,localhost' bun test packages/web-host`。

## 2. live 升级七面核（canonical 清单）

自 W-FILE-1 SRI 固化，v0.1.17 全绿在案（自跑 + F4 独立核双面）。live 升级波
（段 L live 子项）自跑与 counter 独立核均按本表逐面；判定单引用记
「七面核 per docs/gate-faces.md」。**定形注记（Atlas-reveiw 0.1.18 波折入）**：
本表 = live **冒烟七项**，不替代 SRI 文档 F1-F7 独立复核链（两链并存，各司其面）。

| # | 面 | 判据 |
|---|----|------|
| ① | root 面 | `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8940/` = **200** |
| ② | 未鉴权 /api/version | 同法 = **401** |
| ③ | 未鉴权 /api/file（③b /sessions 加腿） | = **401** |
| ④ | host.log token 卫生 | `grep -c 'token=' host.log` = **0**（计数形硬规矩 §3） |
| ⑤ | ready 线 | `grep -c '"ready":true' host.log`（升级窗 = **1**） |
| ⑥ | bin + 安装面版本 | `pkg/node_modules/.bin/atlasweb --version` = 目标版 ∧ 安装面 manifest version 同值 |
| ⑦ | OPEN_LINK 重写 | 只查 mtime/size（新 mtime > 旧，size 同形），**内容零读** |

## 3. token 卫生硬规矩（随文）

- live host.log 的一切 token 检查**只许计数形** `grep -c 'token='`（命中数比对），
  禁 `grep -m1` 等直出行形（0.1.16 违例判例，违例形 = 记账项）。
- OPEN_LINK.txt 内容**永不读**——只查 mtime/size 形（⑦ 同源）。

## 4. 落点排除记录（审计必改 3 附账）

- `docs/gate-truth-table.md` = G1/G2 门快照（repo-created 行族 + gateTruthTable.ts
  复评命令，Atlas-reveiw 实测**无 F2 行**）——schema 不合不落。
- 仓内**无判定单模板文件**（实测）——判定单沿波内先例形
  （docs/2026-12-06-wwb1-0.1.12-gate-report.md）。
- 「27/27」字面仅存 docs/sri/v0.1.13.md、v0.1.17.md（历史不改 ✓）与工单链。

## 5. 零产品 src 波 anchor 件 bundle 版本常量定性（0.1.18 判例）

- **定性行**：零产品 src 波的 anchor 件，web 资产束（`dist/assets/index-*.js`）
  版本常量 = **前版**字面（0.1.18 候选束内 HI="0.1.17"——build 复用前版 dist
  的必然产物，与「dist 全树逐字节同 0.1.17 发布件」判别腿自洽）。
  publish/live 涉及波必重采候选件，此面惰性无害；**若零产品 src 波 anchor 件
  日后被当作发布件直用，export footer 将自报前版**——bin `--version` 读
  package.json 不受涉（正确显面）。
- 修形候（维护波）：版本常量注入改 pack-time，或 build 无条件重注入。
  判例源：atlas-mainline-f4 实物核腿 6/7 + 本侧 `tar -xzO` 复验
  （web 束恰 1 处 `0.1.17`，server 束零版本串）。**用途限界（Atlas-reveiw
  勘定）**：零产品 src 波 anchor 件仅限 anchor+tag 用途，**不可直接作发布件**。
