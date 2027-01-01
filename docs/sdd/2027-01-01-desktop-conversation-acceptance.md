# AtlasWeb 桌面会话体验验收

本阶段以 Codex 桌面会话中的用户操作为参照，按开启与找回、输入与引用、实时执行、确认与恢复、分支与交付五组路径验收。各组四条，每条等权。覆盖率按已通过路径计数，视觉由桌面与窄屏实测单独评价。采用 AtlasWork 品牌和现有工作台布局。[Codex 会话工作流参考](https://developers.openai.com/blog/mastering-codex-remote-for-engineering?site_locale=en)

在 vince-pc 的独立工作树验证 AtlasWeb 0.1.57 本地候选，Chromium 桌面以 1440px 为主，覆盖 1280px 和 1120px，窄屏检查 390px 与 360px。浏览器实际走安装包、Web 宿主与 AtlasCode CLI，模型使用隔离测试网关。版本化行评审用 AtlasCode `0.1.182-ac12.local.1` 验证。[行评审验收](2027-01-01-ac12-review-acceptance.md)

| 分组 | 用户能完成的操作 | 结果与证据 |
| --- | --- | --- |
| 开启与找回 | 新建会话、明确选中并看到首条真实回复 | 通过。 `first-wave-execution` |
| 开启与找回 | 主会话待回答时切去另一会话独立执行，再回来回答原问题 | 通过。 `conversation-desktop` |
| 开启与找回 | 搜索会话、复制指定消息链接，在另一标签页打开并定位 | 通过。 `wuse2-usable-baseline`、`conversation-desktop` |
| 开启与找回 | 归档并跨刷新查阅、恢复该会话 | 通过。 `conversation-desktop` |
| 输入与引用 | 键盘进入搜索和输入区，中文输入法确认和换行不会误提交 | 通过。 `conversation-desktop`、`wuse2-usable-baseline` |
| 输入与引用 | 从回复选中一段引用到输入区，保留原有草稿 | 通过。 `workbench-core` |
| 输入与引用 | 用键盘选择工作区文件、附件上传与粘贴，刷新恢复文本及上下文 | 通过。 `conversation-desktop`、`wupload1-attach` |
| 输入与引用 | 从旧消息的历史节点修改并重跑后续上下文 | 待完成。现有编辑可预填、恢复原草稿、发送为新回合；现有派生取整段历史 |
| 实时执行 | 看见流式增量和最终回复，展开长会话的思考记录后仍可回到末尾 | 通过。 `wuse2-usable-baseline`、`wuse3-alignment`、`workbench-core` |
| 实时执行 | 预览、编辑和移除排队项，多标签版本冲突时保留编辑内容，按顺序执行 | 通过。 `conversation-desktop`、`executionQueueApprovals.test.ts` |
| 实时执行 | 停止指定回合，作废待答请求，回到历史后可手动继续 | 通过。 `first-wave-execution`、`workbench-journey` |
| 实时执行 | 向正在执行的回合补充指令并收到引擎消费回执 | 待完成。正式 AtlasCode 0.1.182 联试确认该通道缺席 |
| 确认与恢复 | 回答引擎提问，刷新或响应丢失时核实回执，重复提交被拒绝 | 通过。 `workbench-journey` |
| 确认与恢复 | 阅读指定版本的方案、批准或拒绝，验证模型续跑与终态 | 通过。 `w0143-plan` |
| 确认与恢复 | 按条审批工具，拒绝后验证文件状态及部分交付 | 通过。 `first-wave-execution`、`workbench-core`、`workbench-journey` |
| 确认与恢复 | 执行流断开后重连，Web 宿主重启后回读既有回执 | 通过。 `first-wave-execution`、`workbench-journey` |
| 分支与交付 | 将原回复带入旁支会话，在桌面同屏运行，定位原文并收起再打开 | 通过。 `conversation-desktop` |
| 分支与交付 | 从源会话派生独立会话，首轮保留来源并走工具审批 | 通过。 `d1-derive-approval`、`first-wave-execution` |
| 分支与交付 | 验证生成文件，按回合查看、预览及下载交付件 | 通过。 `workbench-core`、`workbench-journey` |
| 分支与交付 | 按版本选行、拦截过期意见、重选并打开逐条修订回执和差异 | 通过。 `line-review` |

阶段结果为 **18/20 条路径通过（90%）**。桌面宽窗保留主会话及输入区，右侧停靠旁支；窄屏可收起旁支，页面与旁支内容均需通过横向溢出检查。消息链接沿用现有会话鉴权；排队编辑限本机同源，修订版本冲突须核对，开始执行后编辑失效。草稿恢复覆盖同一浏览器标签页刷新，队列由仍运行的 Web 宿主管理。旁支面板的开合保存在当前页面，已发送的旁支随会话记录保留。历史消息中的附件和引用目前随正文展示。

候选制品 SHA-256 为 `a2c2199506ab1205a47e8cbc6302596c133df9d94808273da623c45f6547cc13`。两套浏览器回归共 49 条不同用例通过。Bun 测试 1426 条通过、1 条跳过；另有 1 条 G2 发布检查等待干净工作树。TypeScript 诊断数由基线的 152 条降为 147 条。开发工作树保留未提交改动，G2 干净候选门仍待评。CP1 与 AC06 自动权限恢复继续暂停。

下一阶段先与 AtlasCode 对齐回合内补充指令的授权边界、消费回执、取消和过期拒绝，再协商历史节点分叉。通过后复测实际模型、Safari 和原生 200% 缩放。当前交付为本地候选，发布待评审。[AtlasCode #50](https://github.com/vincentlau2046/AtlasCode/issues/50) · [AtlasWeb 需求 PR #7](https://github.com/vincentlau2046/AtlasWeb/pull/7)
