# AtlasWeb 0.1.58 候选验收

候选范围为已验收的桌面会话改造、G2 干净候选门和类型修复。外部执行 CLI 为 AtlasCode 0.1.183，内置只读载体保留 0.1.181。恢复回合的首段正文协议另有 Phase 6 验收。CP1 和 AC06 自动权限恢复继续暂停。

| 验收项 | 通过条件 |
| --- | --- |
| TypeScript | 固定 5.9.3，仓内类型检查无诊断。编译器、应用版本和构包版本可复验 |
| G2 发布检查 | 从独立干净提交评估所有条目。内置载体的配对背书与本轮外部 CLI 的配对验收分别核对 |
| 安装包联调 | 在安装包上复验会话、审批、双意见、历史节点和补充指令。用旧执行 CLI 核对能力门与升级、回退 |
| 真实模型 | 跑新建、续接、批准、拒绝、中断和宿主重启恢复。审批前无落盘，中断后无延迟写入 |
| 发布与回读 | 从签收的提交现建 tarball。核对版本、锁定载体、registry 摘要、安装包和已公开入口 |

初查 G2 的唯一缺口为 `clean-candidate`。同一基线的干净副本已通过 G2 的五项测试。源工作区留存原有内容，此候选的 G2 以提交后状态为准。TypeScript 的修复覆盖审批和任务等宿主、客户端合同及测试夹具，保持 G2 原判据。

## 正式包回读

发布提交与 `v0.1.58` 标签为 `5ec1be52cce46a69d826f5ef3de6d1a3549a9f28`。从该干净提交重新生成的 npm 包与签收候选逐字节相同。官方 registry 已回读并验证全部 24 个文件。[AtlasWeb 0.1.58 发布包](https://registry.npmjs.org/@atlaswork/atlasweb/-/atlasweb-0.1.58.tgz)

- tarball SHA-256 `87e634bb572c5d6dcbc0c734e02eb0c810455467c733b67d67cf60897bd1c160`
- tarball SHA-1 `865c3ea214267481211c6829ed5292109569df86`
- Registry SRI `sha512-w1zw0ZIMBRcDlfVaBuzDnOh2zdUhPDqsusijZ6xz3SaHl37cqFxq2yEfiVBnskTDnA+qbIfjWWS59ivvD1M6ig==`
- 内置载体 0.1.181，`runtimeSha256` 为 `31cfde3085fbff170fc8bb897fd705d0064cb0ae1c548a74601a67a9e952a49b`。

候选的 G2 五项通过，TypeScript 无诊断，全仓 1,435 项通过，1 项跳过。外部 AtlasCode 0.1.183 联验通过 13 条 Chromium 用例及 8 条真实模型场景，包含宿主重启、旧配对回退、再升级保留同一会话。Phase 6 与 Phase 7 本地候选另行验收。[AtlasCode 0.1.183 回读记录](https://github.com/vincentlau2046/AtlasCode/blob/master/docs/sri/v0.1.183.md)

正式 npm 两包重新安装后，真实模型再次通过 8 项联验。Chromium 初次运行同时匹配会话正文和交付摘要中的计划续跑文本。生产回归的两条正向断言已定位到助手转录，随后正式制品的 13 项 Chromium 全部通过。npm 发布标签继续指向实际构建提交。
