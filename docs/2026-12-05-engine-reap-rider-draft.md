# 收尸 rider 设计草案（engine 孙进程收割）— DRAFT v1

- 成文：2026-12-05（0.1.10 判定单回票 F4 复核等待窗口；本 lane 设计起草，F4 派单）
- 状态：**已实施终态（2026-12-07 勘正——原「草案——未实施」状态行陈旧）**：
  A 主形 = W-DLV-1 T3 @0.1.11 全链落码（reapRider.ts killGroup/reapAll + upstream
  `detached: true` + abort 组杀 + launchCli shutdown 首步 reapAll :385 + SIGTERM/
  SIGINT 钩子）；C 先验 = 2026-12-06 实勘（引擎零自收口契约，W-DLV-1 判定单既记）；
  B 形 = W-MAINT-1 T5 @0.1.15（setpriv PDEATHSIG，SIGKILL 宿主面内核级）；
  e2e 孤儿事件防形 2026-12-06 生效（harness 组杀 + bracketed pgrep 零残留断言
  + 制品 floor ≥0.1.11）。本文保留为设计沿革档；活码以源码为准。

## 1. 现状勘察（packages/web-host/src/execution/upstream.ts）

- 每回合 spawn 引擎：`spawnCliTurnRunner` → `nodeSpawn('atlas', ['-p', …, '--resume', …], { cwd, signal, stdio: ['pipe','pipe','pipe'] })`（:127-141）。
- 中止面：`signal.addEventListener('abort')` → `child.kill()`（:184-187）——**只杀直子（atlas CLI）**。
- 宿主退出面：**零钩子**——host 进程死亡（crash / SIGKILL / 正常 exit 无 abort）时回合子进程不收。
- 孙进程面：engine 运行期 spawn 的工具子进程（bash 等）——`child.kill()` 只达 atlas 本体，工具树**零收割**。

## 2. 缺口两面

1. **abort/cancel 路径**：回合取消/超时杀 atlas，engine 已 spawn 的工具进程成孤儿继续跑（写文件/占端口风险）。
2. **宿主死亡路径**：host 死 → atlas 孤儿 → 工具树孤儿（两层逃逸）。stdio pipe 断开是否触发引擎自abort 未验证（dispatch.ts 3s peek 是启动 probe，非回合中 EOF 契约）。

## 3. 方案比选

- **A. 进程组收割（推荐主形）**：spawn 加 `detached: true`（子得独立进程组）→ 杀面改 `process.kill(-child.pid, sig)`（组杀，达全部孙）。abort 路径 + 宿主退出钩子（SIGINT/SIGTERM/beforeExit → 活回合注册表组杀）。可移植（Linux/macOS）。残余风险：宿主 SIGKILL 仍漏（钩子不跑）。
- **B. PDEATHSIG（Linux 加固可选形）**：`prctl(PR_SET_PDEATHSIG, SIGTERM)` —— 父死内核自动杀子（覆盖 SIGKILL 面）。Node 无 preexec；bun:ffi 可达（live 宿主 = Linux ECS ✓）。macOS 开发机无 prctl → 平台分支降级 A。子先于父死时无碍（PDEATHSIG 只看父存活）。
- **C. 引擎 stdin-EOF abort 契约验证（先行动作，零代码）**：宿主死 → stdin pipe EOF。若 atlas 引擎已把回合中 stdin EOF 视为 abort，宿主死亡路径的 atlas 层自动收口，缺口收窄为「EOF 契约是否存在 + 工具树层」。**验证先行再定 A 的必要性边界**。

## 4. 推荐组合

C 验证 → A 落主形（detached + 组杀 + 宿主退出钩子 + 活回合注册表）→ B 作为 Linux 部署面加固（可独立 rider）。

## 5. 验证面（实施工单预注册候选）

- bun 单测：spawn seam 注入假引擎（spawn 真 sleep 孙进程）→ abort → 断言孙进程死（`process.kill(pid, 0)` 抛 ESRCH）。
- pw/e2e 腿：exec 宿主跑真回合 → 宿主 SIGTERM → 组内进程全灭（`pgrep -g` 清空）。
- 回归面：canon 全量 + 上游三.pipe 悬挂定谳面不回退（stdin end() 时序不受 detached 影响——detached 只改进程组归属，pipe 语义不变）。

## 6. 风险与记账

- `detached: true` 改变子进程会话归属——引擎若有依赖控制终端面（TUI probe）需回归验证。
- 组杀信号选型：SIGTERM（优雅）vs SIGKILL（兜底）——双段（TERM → 短宽限 → KILL）。
- Windows 平台零覆盖（项目无 Windows 部署面——既设）。
