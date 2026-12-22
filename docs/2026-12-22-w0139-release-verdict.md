# W-0139 段 L 判定单（0.1.39 发布收口回执）

**VERDICT: CLOSED**（2026-12-22，F4 统点段 L；发布序 = 规划版本全量预授权在档
2026-12-21 + 物理物理 2FA 用户专属；gate runner = atlasweb-main）

判定：**0.1.39 发布完成 + 发布后链全绿**——双 org publish + 直验三层 + live :8940
升级 + 活体探针（含 session.model 回显新验点）。

## 发布件

- 双 org pack（release tag v0.1.39 = d1cea0b tag 树重切，测的=发布的）：
  - @atlaswork/atlasweb 0.1.39 sha256 `a2b6ad9810bddc2a87429e71cc02d659c5cf454c1d9ae15196bc327613d0474d`（= cand039c 定版逐字节同）
  - @atlasharness/atlasweb 0.1.39 sha256 `b458f7d29ffca20dd3a17e4828bedb507661122c10af55d349e59995bb9f2da0`
  - 镜像纪律：tar 全树 diff 唯一 diff = package.json name 行；atlaswebCarrier 双包同 = `{0.1.161, 31cfde30…a49b}`
- 配对 = Web 0.1.39 ↔ Code 0.1.161（carrier pin 锚 50238bc075ad1062；降级锚 = Web 0.1.38 × 0.1.158 在役对）
- 格I/格J 链：格I 第二签 @d1cea0b（suites 470/0 + 129/0；reportCommit = cbf5fff）+ 格J 5/5 GREEN

## 直验三层（publish 后）

| 层 | 结果 |
|---|---|
| packument integrity | 双 org `sha512-FuSAy+…` / `sha512-iwIPIp7…` = pack-integrity 面逐字 ✓（npmmirror 同步零传播窗） |
| registry tgz 逐字节 cmp | 双 org sha256 `a2b6ad98…0474d` / `b458f7d2…2da0` = pack 逐位 ✓ |
| 安装实跑公开面 | `npm install @atlaswork/atlasweb@0.1.39 @atlaswork/atlascode@0.1.161` → `atlasweb --version` = 0.1.39 ∧ `atlas --version` = 0.1.161 ∧ cli.js 锚 `50238bc0…94813` 恒等 |

## live :8940 升级

- web 0.1.38 → **0.1.39**（`$LIVE/pkg` npm 安装 @atlasharness/atlasweb@0.1.39；carrier 机器钉随装在位）
- 引擎 0.1.158 → **0.1.161**（npm-global `-g`；`atlas --version` = 0.1.161 (AtlasCode)）
- 隔离 HOME 铁律维持（`ATLAS_CONFIG_DIR = $LIVE/cfg`；真实 ~/.atlas 零触碰）；
  settings 备份 `settings.json.bak-0139-20261222`（0.1.38 波 bak-glm5 先例形）；
  secret-file 持久 cookie 跨重启（用户无感升级）。
- start ready 行在案（host pid=2808481 port=8940）。

## 活体探针（redeem → 真回合 → session.model 回显新验点）

| 项 | 结果 |
|---|---|
| redeem → cookie | 200 set-cookie（持久 HMAC 形） |
| POST /execution/sessions | sessionId `e0a1464d-324a-4fe1-9d98-2269f2a8d338`（permission applied default） |
| 真回合 | assistant 应答「**在线**」（引擎 glm-5.3-flash 真跑——live cfg 模型） |
| **session.model 回显（本波新验点）** | `GET /sessions/:id/model` = **resolved `iff/glm-5.3-flash`（source: user）**——真引擎 capabilities --session-id 历史事实经宿主臂透传，详情头 wire 链 live 首验 ✓ |

## 账面对平

- pw canon **129/0**（9.5m，+ 卡 2 验收腿）@cand039c + 0.1.161；bun 全仓 **1105 = 1104 pass / 1 skip / 0 fail** 零红守恒；格J **5/5 GREEN**。
- 版本四点契约 0.1.39（root/apps/capture-golden/EXPORT + 双锁）随 bump @9bf1ca6。

## 收口采认（F4 2026-12-22 wave CLOSED）

- 直验三层 + live 升级 + 活体探针（**session.model live 首验** = P39 G2 wire 链
  端到端成立）全采认。
- review 修形增量 verdict = **PASS**（裁 A 五条件 diff 实锤 + pw 独立实跑）——
  verdict 在档于 F4 账 + Atlasweb-review 回执（跨会话双档），本判定单引用归档
  即闭（wave 收口随行件，F4 收口令 ②）。
