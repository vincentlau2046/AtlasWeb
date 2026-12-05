/**
 * W-DLV-1 T3 收尸 rider（A 主形）——引擎孙进程收割。
 *
 * 形（docs/2026-12-05-engine-reap-rider-draft.md §3-A/§4，工单 §T3）：
 *  - 引擎 spawn `detached: true`（upstream 侧）→ 子得独立进程组（pgid = pid）；
 *  - 活子注册表：spawn 登记 / close 自清（正常终态同面）；
 *  - 组杀单点 killGroup：`process.kill(-pid, SIGTERM)` → 宽限 →
 *    `process.kill(-pid, SIGKILL)`——负 pid = 进程组全体（引擎 spawn 的工具
 *    孙含）。幂等（killed 集合；unregister 反清）。abort 路径与宿主退出钩子
 *    （launchCli shutdown 首步 reapAll）同消费此单点。
 *
 * C 先验（2026-12-06 实勘，结论入判定单）：引擎零自收口契约——回合中 stdin
 * EOF 容忍（直跑探针 EOF@5s/生成 19s：回合正常完成 exit 0）；host SIGKILL
 * 死亡形孤儿引擎存活并跑完整回合后自然退（真 host 形探针）。故宿主死亡路径
 * 引擎层零自愈，A 主形双面必要（abort 面 + 宿主退出面）。
 *
 * POSIX-only：负 pid 组杀为 POSIX 语义；Windows 零覆盖（项目无 Windows 部署
 * 面既设）。B PDEATHSIG（SIGKILL 宿主面补形）挂账独立 rider（草案 §3-B）。
 *
 * 零外部依赖；零副作用 at import。
 */

/** kill seam（真体 = process.kill；单测注入观测面）。 */
export type KillSeam = (pid: number, signal: NodeJS.Signals) => void

export interface ReapRider {
  /** spawn 后登记（活子面；非正整数 pid 静默忽略——fake 子无 pid 形）。 */
  register(pid: number | null | undefined): void
  /** close 注销（正常终态同面；幂等）。 */
  unregister(pid: number | null | undefined): void
  /** 组杀单点：TERM → 宽限 → KILL（负 pid 组面）。幂等；ESRCH 静默收。 */
  killGroup(pid: number): Promise<void>
  /** 全量组杀（宿主优雅退出钩子消费面）；毕后注册表清零。 */
  reapAll(): Promise<void>
  /** 活子数（观测面）。 */
  readonly size: number
}

export function createReapRider(options?: {
  /** TERM→KILL 宽限 ms（缺省 2000——引擎 TERM 优雅退窗口）。 */
  graceMs?: number
  /** kill seam 注入（单测观测；缺省 process.kill）。 */
  kill?: KillSeam
}): ReapRider {
  const graceMs = options?.graceMs ?? 2000
  const kill = options?.kill ?? ((pid, signal) => { process.kill(pid, signal) })
  const live = new Set<number>()
  // 幂等守卫：组杀进行中/已毕 pid（unregister 反清——pid 复用防陈旧误跳）。
  const killed = new Set<number>()

  const killGroup = async (pid: number): Promise<void> => {
    if (!Number.isInteger(pid) || pid <= 0) return
    if (killed.has(pid)) return
    killed.add(pid)
    try {
      kill(-pid, 'SIGTERM')
    } catch {
      return // ESRCH = 组已灭（直子先自退常见）
    }
    await new Promise((resolve) => setTimeout(resolve, graceMs))
    try {
      kill(-pid, 'SIGKILL')
    } catch {
      // 宽限内全组已灭——KILL 落空无害（幂等收口）。
    }
  }

  return {
    register: (pid) => {
      if (typeof pid === 'number' && Number.isInteger(pid) && pid > 0) live.add(pid)
    },
    unregister: (pid) => {
      if (typeof pid === 'number' && Number.isInteger(pid) && pid > 0) {
        live.delete(pid)
        killed.delete(pid)
      }
    },
    killGroup,
    reapAll: async () => {
      const snapshot = [...live]
      await Promise.all(snapshot.map((pid) => killGroup(pid)))
      live.clear()
      killed.clear()
    },
    get size(): number {
      return live.size
    },
  }
}
