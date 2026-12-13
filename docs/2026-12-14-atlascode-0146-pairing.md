# AtlasWeb 与 AtlasCode 0.1.146 配套验证

2026-12-14，本地 macOS arm64。AtlasWeb 基线 c17da85，验证对象包含工作区内首启及界面修改。此记录仅证明下列配套检查，不代表整版发布通过。

## 上游

npm 官方 registry 查询 @atlaswork/atlascode 与 @atlasharness/atlascode 的 latest 均为 0.1.146。Git 标签 v0.1.146 指向 c99ac370，master 指向 359912df，后续 5 次提交仅涉及文档、报告。Web 继续使用 @atlaswork 组织的精确版本。两个 tarball 的完整性摘要不同，实测 dist/cli.js 的 SHA-256 相同。

## 安装与回退

在独立目录经 npm install --ignore-scripts 从 registry 按顺序安装 @atlaswork/atlascode，逐次计算 dist/cli.js 的 SHA-256。另用 npm pack 获取 @atlasharness 对应件并验证 CLI。

| 顺序 | 版本 | SHA-256 |
|---|---|---|
| 安装及回升 | 0.1.146 | ad73c87ced81254f09333fe1f1063884d85ca56f65431ebf84c5c86b63701b6a |
| 回退到原 Web 配套版 | 0.1.143 | 26d855c57bb7f89a76a1b4bd218e5aa1b4346fbea29afc17a63cba8aebe26778 |

回退验证范围为安装与文件校验。项目 Bun 冻结锁安装通过。AtlasWeb 构建清单 atlaswebCarrier.version 为 0.1.146，runtimeSha256 为 31cfde3085fbff170fc8bb897fd705d0064cb0ae1c548a74601a67a9e952a49b。

## 运行结果

- 宿主专项 74 通过，0 失败。覆盖 redeemRoute、staticFace、followStream、searchFace、security、dualInstance、httpHost、workspaceDiscovery、launchCli。首次 3 个绑定用例在 macOS 因未分配 127.0.0.2 失败，测试改用映射回环地址后复测通过，保留 Host 与 Origin 正反检查。
- 带件验证 e2e/v2-gate-installed.test.ts 共 8 通过，0 失败。
- 另有 8 项 Playwright 回归通过，覆盖安装启动、过期链接、未授权恢复、长会话、搜索、键盘、刷新定位和个人启动。使用本机 Chromium headless shell 1255。
- 本地临时 HOME、真实模型、进程 PATH 优先项目 node_modules/.bin，浏览器提交首轮与续轮均验证指定回复，刷新后仍可读取。系统全局 atlas 仍为 0.1.122，未经版本选择的外部启动路径不在成功范围内。
