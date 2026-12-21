# 05 Ubuntu 列证据档案（2026-12-22，0.1.38 终候选 d6222050）

- 回执：docs/2026-12-22-05-ubuntu-acceptance-receipt.md（§08 全格式）；落仓 = review 必办件（段 L 前）@02 卡先例格式（evidence-20261220-w0138 同形）
- 内容：真浏览器（Playwright Chromium 桌面）真点击驱行截图 16 张 + 引擎 wire/argv tee 实弹留档 2 份 + personal 宿主启动日志 1 份

## 脱敏检记录（review 令逐项）

- **截图 16 张**：全部 = page.screenshot 视口捕获（零浏览器 chrome/地址栏入画）；redeem URL（含一次性 token）从未渲染进页面内容（应用 redeem 即剥除 URL）——逐张 token 面检零命中。
- **engine-wire.log / engine-argv.log**（tee shim 引擎 stdout/argv 全量留档）：真实凭据直查零命中——providers.iff.apiKey 值 0 次、Bearer/Authorization 0 次、历次 redeem token 串 0 次。模式扫描 24 命中全为 `inputTokens`/`maxOutputTokens`/`permission_denials` 类遥测字段假阳。
- **host-personal-launch.log**：启动器 stdout（ready/redeem 行——**redeem token 已掩码 @review 独立扫描必改**：完整 43 字符明文曾落仓，现 = 前 8 位 + 「已废一次性令牌·重启轮换即废」注记；该 token 随实例 teardown 失效，零活体风险，掩码 = 死密钥不入档纪律）。数据目录路径 = 验收隔离沙箱（非用户真实路径）。
- 用户真实 ~/.atlas / live :8940 / 生产路径：零入档。

## 清单

- T01-01…06：原生入口/回合完成+硬拒绝面板空态/信任对话框/仅打开切换/终候选仅打开/对话腿
- T02-01…03：信任落盘 Auto 启用/撤销入口/撤销后下次启动 Auto 禁用
- T03-01/02：父级继承显文/路径变更拒绝
- T04-01/02：Auto 分类器 fail-closed 拒绝全录/审批卡目标不可核批准禁用
- T05-01：Bypass 激活 + 退出入口
- T09-01：派生会话首回合审批卡批准（d1 活体全链）
- T12-01：375px 暗色
- SMOKE-01/02：**终候选 3f2e80e7 bounded live smoke**（信任对话框 real-form 含 79fe8d8 实例作用域显文行 / Write deny-only 落钉 c 语义）——安全面活体对发布件补跑（F4 勘补令 2026-12-22）
- engine-wire.log：0.1.158 真引擎 stdout（approval_request 实弹——Bash 可批形 + Write sensitive 形逐字段）
- engine-argv.log：引擎 spawn argv 全录（首回合 --session-id 形 / 续回合 --resume 形 / 探针族）
- host-personal-launch.log：personal 启动器 stdout
