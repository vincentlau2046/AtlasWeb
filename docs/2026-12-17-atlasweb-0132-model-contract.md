# AtlasWeb 0.1.32 模型协议接入

本端、origin/main 与 vince-pc 的 AtlasWeb main 均为 9de3dd6，远端仅有 main。vince-pc 全局 CLI 为 0.1.146，使用隔离安装的 0.1.149 验收。

授权工作区内调用 AtlasCode v1 查询，配置声明投影退出。首发及续轮分别在宿主校验。旧 CLI 仅保留跟随默认路径，查询失败与拒绝保留输入。实际模型只展示运行时回显。发送前校验不代表执行层授权，AtlasCode headless 修复另提 PR。

双端验证发布包、有效模型、拒绝与旧版兼容后，提交 main 和 v0.1.32，同步两组 npm 并回读。

## 验收与边界

AtlasCode 白名单修复交接见 [AtlasCode PR #42](https://github.com/vincentlau2046/AtlasCode/pull/42)。AtlasWeb 查询和发送校验沿用宿主授权目录。查询拒绝时保留输入。实际模型来自 CLI result 的 v1 元数据，宿主保留最近的回显，进程重启后不补填历史。凭据缺失提示不代替引擎认证。旧 CLI 仅允许跟随默认模型。

26 个文件共 355 项测试通过。本端 macOS 安装包完成浏览器模型选择器及引擎诊断检查，真实服务通过模型查询、未知模型拒绝、白名单拒绝和首轮实际模型回显。vince-pc 安装另一组织的包，配套独立 AtlasCode 0.1.149。原有模型服务在验收窗口内未返回结果，改用隔离的 OpenAI 兼容测试端点，验证实际 CLI 的流式响应与同一套查询、拒绝和回显。测试未替换两端全局 CLI 或服务。

[双包完整性记录](sri/v0.1.32.md)。
