/**
 * W-MAINT-3 T1：e2e 子进程注册表——spawn 即登记 + 收尾退出等待 + 出口扫杀。
 * 工单 docs/2026-12-10-wmaint3-0.1.20-ticket.md v1.2。
 *
 * 两族接入：Bun 直跑（apps/atlasweb/test/e2e/helpers.ts launchHost）与
 * PW fixture（e2e/fixtures/installedApp.ts 三 launcher）。
 *
 * 保证面（预注册，gate 判定单披露行引用）：
 *  - 正常收尾（stop/close/reapChild）= TERM → 宽限（默认 20s > launchCli
 *    自收预算 ≈9s：engine reapAll 5s + sessionHost 2s + server 2s，勿过早
 *    SIGKILL 截断 execution 自收）→ KILL → 5s 等退出 → 记账（'unknown'）。
 *  - ready 失败（handle 不存在）= 拒绝前 auto-reap，原始 Error 原样上抛。
 *  - 出口钩子（process 'exit'）= 同步 SIGKILL 全部存活注册子（末路兜底；
 *    异步收尾不依赖 exit 事件触发，此处仅扫杀不等待）。
 *  - 扫杀仅限注册身份：邻接未注册子不受波及（判别腿负控）。
 *  - 保证外（显文）：runner 被 SIGKILL / 硬崩溃 / 断电——被杀进程的钩子
 *    不可能运行，不在本机制保证面内。
 */
import { spawn, type ChildProcess } from 'node:child_process'

const live = new Map<ChildProcess, string>()

/** spawn 即登记（launchHost 与三 launcher 在 spawn 后立即调用）。 */
export function registerChild(proc: ChildProcess, label: string): void {
  live.set(proc, label)
  proc.once('exit', () => { live.delete(proc) })
}

export function unregisterChild(proc: ChildProcess): void {
  live.delete(proc)
}

export function registeredCount(): number {
  return live.size
}

/**
 * 文件界回收屏障（reclaimBarrier 消费；review 复验裁定 2026-12-21）：对全部
 * 存活注册子走 reapChild 正形（TERM → 宽限 → KILL 等退出），返回 reap 后仍
 * 存活者的「label(pid)」列表——空 = 屏障过。出口扫杀（进程级）不变；
 * 仅限注册身份（野生子零波及——扫杀面同一纪律，判别腿负控在案）。
 */
export async function reapAllRegisteredChildren(opts: ReapOptions = {}): Promise<string[]> {
  const survivors: string[] = []
  for (const [proc, label] of [...live]) {
    const outcome = await reapChild(proc, opts)
    if (outcome === 'unknown') survivors.push(`${label}(pid=${proc.pid})`)
  }
  return survivors
}

export interface ReapOptions {
  /** TERM 后等退出的宽限（默认 20s，勿低于 launchCli 自收预算）。 */
  graceMs?: number
  /** KILL 后等退出的时限（默认 5s）。 */
  killWaitMs?: number
  label?: string
}

export type ReapOutcome = 'exited' | 'killed' | 'unknown'

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => { const t = setTimeout(resolve, ms); t.unref?.() })
}

function isDead(proc: ChildProcess): boolean {
  return proc.exitCode !== null || proc.signalCode !== null
}

/**
 * 收尾等退出：TERM → 宽限等退出 → KILL → 等退出 → 记账。
 * 不沿用「最多 5s 后死等」旧形；时限与超时后 KILL/记账如实返回，
 * gate 判定单披露行引用。已死子 no-op 快返。
 */
export async function reapChild(proc: ChildProcess, opts: ReapOptions = {}): Promise<ReapOutcome> {
  const { graceMs = 20_000, killWaitMs = 5_000, label = 'registered child' } = opts
  if (isDead(proc)) return 'exited'
  const onExit = new Promise<'exit'>(resolve => { proc.once('exit', () => resolve('exit')) })
  proc.kill('SIGTERM')
  const afterTerm = await Promise.race([onExit, sleep(graceMs).then(() => 'grace' as const)])
  if (afterTerm === 'exit') return 'exited'
  proc.kill('SIGKILL')
  const afterKill = await Promise.race([onExit, sleep(killWaitMs).then(() => 'grace' as const)])
  if (afterKill === 'exit') return 'killed'
  process.stderr.write(`[childRegistry] reap 放弃：${label}（pid=${proc.pid}）TERM+KILL 后仍存活，记账在案\n`)
  return 'unknown'
}

/**
 * 注册表扫杀（同步面）：TERM 全部存活注册子，返回扫杀数。
 * 仅限 process exit 钩子与中断判别腿使用——正常收尾一律走 reapChild
 * （TERM → 宽限 → KILL 等退出形）。已死者顺带出册。
 *
 * TERM 而非 KILL：launchCli 的 TERM 处理器自收引擎孙进程（upstream
 * reapAll，launchCli.ts 关停序）——KILL 直杀会孤儿化 detached 引擎组
 * （附则①勿过早 SIGKILL 截断 execution 自收）。无视 TERM 的顽固子的
 * KILL 升级由出口钩子的 detached reaper 承担（末路兜底之二）。
 */
export function sweepRegisteredChildren(): number {
  let n = 0
  for (const [proc, label] of live) {
    if (isDead(proc)) { live.delete(proc); continue }
    try { proc.kill('SIGTERM'); n++ } catch (error) {
      process.stderr.write(`[childRegistry] sweep ${label} 失败: ${(error as Error).message}\n`)
    }
  }
  return n
}

let sweepInstalled = false

/**
 * 出口钩子装配（幂等；模块加载即装——两族入口 fixture 均经此模块）。
 *
 * 出口面 = TERM 扫杀（本进程即时）+ detached reaper（sleep 5 后对残留者
 * SIGKILL——无视 TERM 的顽固子升级杀；reaper 独立于本进程寿命，弥补
 * exit 钩子内不可等待的约束）。预注册残差：reaper 5s 窗内 pid 复用的
 * 误杀风险（末路兜底之二，接受）；runner 被 SIGKILL/硬崩溃时钩子不运行
 * （保证外）。
 */
export function installExitSweep(): void {
  if (sweepInstalled) return
  sweepInstalled = true
  process.once('exit', () => {
    const alive: number[] = []
    for (const [proc, label] of live) {
      if (isDead(proc)) continue
      try { proc.kill('SIGTERM'); if (proc.pid !== undefined) alive.push(proc.pid) } catch {
        process.stderr.write(`[childRegistry] exit sweep ${label} 失败\n`)
      }
    }
    if (alive.length === 0) return
    process.stderr.write(`[childRegistry] process exit TERM 扫杀 ${alive.length} 个注册子（末路兜底）\n`)
    try {
      const reaper = spawn('sh', ['-c', `sleep 5; for p in ${alive.join(' ')}; do kill -9 "$p" 2>/dev/null; done`], { detached: true, stdio: 'ignore' })
      reaper.unref()
    } catch { /* reaper 装配失败不拖出口（TERM 已发） */ }
  })
}

installExitSweep()
