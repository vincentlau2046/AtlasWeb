import { describe, test, expect, afterAll } from 'bun:test'
import { spawn as nodeSpawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createReapRider } from '../src/execution/reapRider'
import { createSpawnCliTurnRunner, createSpawnCliSessionCreator, type SpawnSeam } from '../src/execution/upstream'

/**
 * W-DLV-1 T3 收尸 rider（A 主形）——工单 §T3 + 草案 §5 预注册形：
 * detached 独立进程组 + 活子注册表 + abort/关停组杀（TERM → 宽限 → KILL，
 * kill(-pid) 单点幂等）+ close 自清 + 正常回合零影响。真进程腿（草案判据：
 * abort → 断言孙进程死 ESRCH）。POSIX-only（项目无 Windows 部署面既设）。
 */

const dirs: Array<string> = []
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }) })

const newDir = (): string => { const d = mkdtempSync(join(tmpdir(), 'reap-rider-')); dirs.push(d); return d }

/** 假引擎 A：产 sleep 30 孙进程 + 回执 pid 文件 + TERM 无视（KILL 路径实证）。 */
const ENGINE_TRAP_TERM = (pidFile: string): string => `
const { spawn } = require('node:child_process')
const { writeFileSync } = require('node:fs')
const c = spawn('sleep', ['30'], { stdio: 'ignore' })
writeFileSync(${JSON.stringify(pidFile)}, String(c.pid))
process.on('SIGTERM', () => {})
setInterval(() => {}, 1e6)
`

/** 假引擎 B：产孙进程 + 回执 pid 文件 + 自然 exit 0（正常回合零影响腿）。 */
const ENGINE_EXIT_OK = (pidFile: string): string => `
const { spawn } = require('node:child_process')
const { writeFileSync } = require('node:fs')
const c = spawn('sleep', ['30'], { stdio: 'ignore' })
writeFileSync(${JSON.stringify(pidFile)}, String(c.pid))
setTimeout(() => process.exit(0), 200)
`

/** 存活探针（process.kill(pid,0)）；dead = ESRCH 面。 */
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true } catch { return false } }

/** 等 pid 文件（引擎 stdout 不透 raw 行——runner 内解析只面 text delta）。 */
async function awaitPidFile(pidFile: string, timeoutMs = 10_000): Promise<number> {
  const { readFileSync } = await import('node:fs')
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try { return Number(readFileSync(pidFile, 'utf8').trim()) } catch { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('grandchild pid file never appeared')
}

async function awaitDead(pid: number, timeoutMs = 5_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (!alive(pid)) return true
    await new Promise(r => setTimeout(r, 100))
  }
  return false
}

/** spawn seam：钉 detached 透传 + 委托真 spawn 假引擎（引擎 pid 外泄观测面）。 */
function makeSeam(engineSrc: string): { seam: SpawnSeam; detachedSeen: () => unknown; enginePid: () => number | undefined } {
  let detached: unknown
  let enginePid: number | undefined
  const seam: SpawnSeam = (_cmd, _args, opts) => {
    detached = (opts as { detached?: boolean }).detached
    const child = nodeSpawn('node', ['-e', engineSrc], opts)
    enginePid = child.pid
    return child
  }
  return { seam, detachedSeen: () => detached, enginePid: () => enginePid }
}

const runnerDeps = (signal: AbortSignal) => ({
  bind: { workspaceId: 'ws1', sessionId: 'sess-1', turnId: 't-1' },
  text: 'hi',
  signal,
  emitDelta: (_text: string) => {},
  requestApproval: async () => 'denied' as const,
})

describe('reapRider · T3 收尸（A 主形真进程腿）', () => {
  test('abort → 组杀 TERM→宽限→KILL：TERM 无视引擎经 KILL 灭（≥宽限）+ sleep 孙 TERM 即灭（组覆盖）+ detached≡true', async () => {
    const dir = newDir()
    const pidFile = join(dir, 'gc.pid')
    const { seam, detachedSeen, enginePid } = makeSeam(ENGINE_TRAP_TERM(pidFile))
    const rider = createReapRider({ graceMs: 250 })
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => dir, spawn: seam, reapRider: rider })
    const ac = new AbortController()
    const outcome = runner(runnerDeps(ac.signal))
    const grandchild = await awaitPidFile(pidFile)
    expect(detachedSeen(), 'spawn seam carries detached:true (独立进程组)').toBe(true)
    expect(rider.size, '活子注册表在场').toBe(1)
    const tAbort = Date.now()
    ac.abort()
    expect(await outcome, 'aborted signal → cancelled 终态不变').toBe('cancelled')
    expect(await awaitDead(grandchild), 'sleep 孙 TERM 即灭（组杀达孙——草案 §5 判据 ESRCH）').toBe(true)
    // 引擎 TERM 无视（trap）→ 其死亡必经宽限后 KILL（双段实证；孙的快死不证
    // KILL——sleep 不设 trap，TERM 直杀）。
    const engineId = enginePid()!
    expect(await awaitDead(engineId), 'TERM 无视引擎 KILL 灭').toBe(true)
    expect(Date.now() - tAbort, '引擎死亡 ≥ 宽限（KILL 在 TERM 后）').toBeGreaterThanOrEqual(250)
    expect(rider.size, 'close 自清注册表').toBe(0)
  })

  test('正常回合零影响：完成终态不组杀——孙进程存活 + 注册表自清', async () => {
    const dir = newDir()
    const pidFile = join(dir, 'gc.pid')
    const { seam, detachedSeen } = makeSeam(ENGINE_EXIT_OK(pidFile))
    const rider = createReapRider({ graceMs: 250 })
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => dir, spawn: seam, reapRider: rider })
    const ac = new AbortController()
    const outcome = runner(runnerDeps(ac.signal))
    const grandchild = await awaitPidFile(pidFile)
    expect(detachedSeen()).toBe(true)
    expect(await outcome).toBe('completed')
    expect(rider.size, 'close 自清（正常终态同面）').toBe(0)
    await new Promise(r => setTimeout(r, 400))
    expect(alive(grandchild), '完成路径 rider 零组杀（收尸范围 = abort/关停，既设）').toBe(true)
    try { process.kill(grandchild, 'SIGKILL') } catch { /* 已灭 */ }
  })

  test('reapAll（宿主退出钩子面）：活引擎组全灭 + 注册表清零 + 二次幂等', async () => {
    const dir = newDir()
    const pidFile = join(dir, 'gc.pid')
    const { seam } = makeSeam(ENGINE_TRAP_TERM(pidFile))
    const rider = createReapRider({ graceMs: 250 })
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => dir, spawn: seam, reapRider: rider })
    const ac = new AbortController()
    const outcome = runner(runnerDeps(ac.signal))
    const grandchild = await awaitPidFile(pidFile)
    const enginePid = [...([] as number[])] // 引擎 pid 经注册表观测（seam 不外泄）
    void enginePid
    expect(rider.size).toBe(1)
    await rider.reapAll()
    expect(await awaitDead(grandchild), 'reapAll → 组内孙灭').toBe(true)
    expect(rider.size, 'reapAll 后注册表清零').toBe(0)
    await rider.reapAll() // 幂等：二次零抛
    ac.abort()
    await outcome // 收尾 settle（KILL 后 close → cancelled）
  })

  test('killGroup 幂等单点：死 pid / 未注册 pid 零抛；reapAll 空注册表零抛', async () => {
    const rider = createReapRider({ graceMs: 50 })
    await rider.killGroup(999_999_999) // ESRCH 面 = 静默收
    await rider.killGroup(999_999_999) // 幂等
    await rider.reapAll()
    expect(rider.size).toBe(0)
  })

  test('sessionCreator 同形：detached≡true 透传 + 注册表 close 自清', async () => {
    const dir = newDir()
    const { seam, detachedSeen } = makeSeam('setTimeout(() => process.exit(0), 50)')
    const rider = createReapRider({ graceMs: 250 })
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => dir, spawn: seam, reapRider: rider })
    await expect(creator({ workspaceId: 'ws1', text: 'hi' })).rejects.toThrow(/engine session creation failed/)
    expect(detachedSeen(), 'creator spawn 同携 detached:true').toBe(true)
    expect(rider.size, '创建器 close 自清同面').toBe(0)
  })
})
