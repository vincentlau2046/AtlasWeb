# 05 Mac 列证据档案（2026-12-22）

被测：终候选 `@atlaswork/atlasweb` 0.1.38 第四轮（sha256 `3f2e80e7d68566eaacc22ec2c4705a509feb9de876e4fd0f5f987ad547fd1f48`）× 引擎 `@atlaswork/atlascode` 0.1.158 发布件钉（sha256 `c358998f4daf478f9da404c0fbf05f5d0eed0958da7497336062144ff66e6280`，对 SRI docs/sri/v0.1.158.md 在档值）。

## 内容

- `wtrust1.pw.ts-T01-a…/`、`wtrust1.pw.ts-T02-a…/`、`wtrust1.pw.ts-T02-c…/`：三腿诊断轮现场（每腿 = `trace.zip` + `error-context.md` 两实体文件），--trace on、机器独占、Safari 实例/隧道静默
- `api-projects-response-bodies.md`：三腿 /api/projects 响应体提取（自各腿 trace.zip 内嵌 network 快照提取成文；根因决定性证据：trust 探针 `trustAvailable:false reason:unavailable version:0.1.156`）
- `wtrust1-supplementary-summary.md`：bun install 刷新后 wtrust1 族补跑核平账（6/1，transcript 摘录形）
- `logs/pw-rerun-final2.log`：d6222050 轮全量账（120/7/1，7 红簇首现轮）
- `logs/pw-rerun-final3.log`：round-3 全量账（122/5/1，wui1/wweb1 修复批转绿轮）
- 注：logs/ 两件受仓 `*.log` ignore 规则不入 git（Ubuntu 列 engine-wire.log 等同形态——工作树留档 + README 引用），实体在落仓机工作树。

回执文档：`docs/2026-12-22-05-mac-acceptance-receipt.md`

## 脱敏检记录（Ubuntu 列先例程序）

- 两轮 log `auth/redeem?token=` 命中 = **0**；30+ 位随机串扫描仅命中临时目录 UUID 片段与测试文件名片段
- error-context.md 内 `redeem|token=` 命中 = 测试源码变量名（`env.handle.redeemUrl`）非实体值
- pw runner 设计内：令牌与宿主目录不进报告（打开链接 runner 内存构造）
- Safari 手测实例启动日志（含一次性 redeem 链接）**未入档**（实例侧产物，非 pw 证据面）
