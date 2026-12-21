# wtrust1 家族补跑核平账（2026-12-22，transcript 摘录形）

**背景**：round-3 全套 5 红全 wtrust1 家族（rig fail-closed 修形未及上远端 + Mac 仓 node_modules 陈旧 atlascode 0.1.156 遮蔽）。Atlasweb-F4 授权 Mac 仓环境维护（bun install 刷新）后单独重跑 wtrust1 家族核平。本跑为前台 ssh 捕获（无独立 log 文件），摘录如实转记。

**前置变更**：
- `bun install`（Atlasweb-F4 授权，诊断已闭后的清理解锁）：`+ @atlaswork/atlascode@0.1.158`，7 packages installed
- 复验：`node_modules/@atlaswork/atlascode/package.json` version = **0.1.158**（lockfile pin 形 ✓）
- 其余不变：ATLASWEB_TGZ = 3f2e80e7 候选件、ATLASCODE_TGZ = 0.1.158 发布件钉（sha256 c358998f…对 SRI）、机器独占

**结果（44.1s）**：

```
  ✓  3 e2e/wtrust1.pw.ts:178:1 › T02-a 信任并打开：真实落盘 granted + revision bump + 切换实例会话可用 (10.4s)
  ✓  4 e2e/wtrust1.pw.ts:198:1 › T02-b 撤销：仅直接授权移除（父级继承 effective 保持）+ revision 再 bump + 最近不变 (1.5s)
  ✓  5 e2e/wtrust1.pw.ts:228:1 › T02-c 写失败（storage_error）：trust_error 显文 + 仅打开可用 + 零伪造 (10.4s)
  ✓  6 e2e/wtrust1.pw.ts:257:1 › T03-a 父级继承：inherited_from 显文 + 打开零新增写入 (9.6s)
  -  7 e2e/wtrust1.pw.ts:276:1 › DEG-a 旧引擎（0.1.156）：降级显文 + 仅打开可用 + 零伪造写入
  1 skipped
  6 passed (44.1s)
```

（T01-a 于同跑前段 ✓ 绿，列表输出略于摘录；全族 = 6 passed / 1 skipped / 0 failed。DEG-a = 旧引擎条件腿，设计 skip。）

**注意**：本补跑清空了 test-results/（Playwright 每跑清空），round-3 轮 T02-b/T03-a 两腿 error-context 未及归档——其错误形以 round-3 log（logs/pw-rerun-final3.log）与回执文档记录为准；T01-a/T02-a/T02-c 三腿现场以 --trace 诊断轮归档为准。
