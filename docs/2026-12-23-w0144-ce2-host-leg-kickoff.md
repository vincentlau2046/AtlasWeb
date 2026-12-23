# W-0144 CE2 宿主腿开工回执（§0 活码重核 + 卡序登记）

- 成文：2026-12-23（atlasweb-main；CE2 宿主腿实施信号（二）解锁开工）；契约源 = W-CE2-1 v1.1 @bc493cb9（AtlasCode 仓，审计闭）+ schema 落文 `AtlasCode/docs/2026-12-23-ce2-task-execution-schema-v1.md`（双向知会义务显文承接——字段增删/枚举改语义 = 新协商版本，禁静默漂移）。
- 排程（F4 裁）：web 0.1.44 载 carrier pin bump 0.1.170；TDD 三层；卡序一次一卡；交付流 main → review 复核 → f4 gate 配合 → 段 L。

## §0 活码重核回执（契约卡要求——一段显文）

对实施基线 tip = **@atlaswork/atlascode@0.1.170 registry 发布件**（sha256 `15b6530907b5c0e25f4abd2b9cca68889a3973e752ba1b50e71d25a2cd8ec966`；dist.integrity 恰合 `sha512-94AfoVLQfk2CptzJl393CzsGecyCba0PZUHSuei8zAz1chgTv/nZOfHJfZwB/D9iZpPtczbg/WgBduXSkiMQvg==`）重核三形状断言全合：①**launchCli 组装点**（宿主 spawn argv 面 = 本仓 launchCli/upstream spawn 组装族——CE2 五旗标加臂位在案，schema §1 argv 冻结形逐字可对）②**claimTask + already_claimed 语义**（发布件 cli.js `already_claimed` ×3 在案——claim/CAS reason 闭集 {revision_conflict, already_claimed, already_resolved, blocked, task_not_found} 与 schema §2 枚举表恒等）③**事件 stream-json 面**（`task_execution_result` 终态事件在案 ×1 + `task-execution-version` 形 ×5——argv 分立旗标族 + 版本闸编译在役）。零偏差——**重核 PASS，宿主腿按 schema v1 逐字消费**。

## 卡序登记（TDD 三层，一次一卡）

| 序 | 卡 | 内容 | AC |
|---|---|---|---|
| 1 | 宿主域 launch 臂 | execution_id/turn_id 宿主生成（--session-id 预派同族 randomUUID）+ spawn argv 五旗标（零 shell 纪律族；同现同缺；与 --task-snapshot-version 并设分立）+ launch 失败显文（exit 1 + stderr 单行 reason 闭集解析——revision_conflict = 正常路径非异常） | AC-1 / AC-5 |
| 2 | 事件消费 + 三元组校验 | system/task_execution（sequence 游标去重）+ task_execution_result（终态回执四字段——final_status ≠ 任务状态、revision_after 观测值）+ 三元组投影校验 mismatch fail-closed | AC-3 / AC-4 / AC-7 |
| 3 | 查询面 + UI 关联 | 引擎 CLI 代调 executions get/list（宿主禁直读记录文件、禁自推导列键——形制钉 (a)）+ 执行面 UI 关联（409→launch 失败显文落位） | AC-2 |
| 4 | pw 活体 | 正式包 0.1.170 实勘腿（真引擎 registry 件——launch→bind→查询全链；禁模拟） | 全 AC 对表 |

- engine leg（AC-6 teammate 域互斥）已在役 0.1.170 registry 件——宿主腿零模拟。
- pin bump 0.1.170 随卡 0 前置（0.1.43 波先例形：bump + 格I/格J 重签 + 正式包实勘禁跳）。

## 候备期预读成果（转实施）

- schema 消费面三锚：launch 臂构造位（launchCli/upstream spawn 组装族）、三元组投影校验位（upstream 事件 pump 分派——approval_denied 同族形）、409 显文映射位（执行面错误族）。
- AC-4 判据草案：事件 (execution_id, task_id, turn_id) 与宿主 spawn 预派值三元比对，任一 mismatch = fail-closed（事件丢弃 + 显文；投影侧零部分采信——planArm 校验族同源纪律）。
