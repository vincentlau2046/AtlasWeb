/**
 * W-MAINT-3 T1 判别腿（工单 docs/2026-12-10-wmaint3-0.1.20-ticket.md v1.2）。
 *
 * 四臂判别矩阵 {ready 失败 | 领 handle 后中断} × {Bun 直跑 | PW fixture}：
 *  - 腿 1「ready 失败臂」：ready 拒绝（handle 不存在，close/stop 无从调起）
 *    后子进程必须在时限内退出。修形 = spawn 即登记 + ready 失败 auto-reap
 *    （原始 Error 原样上抛）。Bun 直跑 = 真 launchHost（readyTimeoutMs:1
 *    确定性先于 ready 拒绝）；PW fixture = 真 consumeReadyLine + 自失效假子
 *    （审计实证①同形：拒绝时原子仍活即泄漏）。
 *  - 腿 2「中断臂」：领 handle 后收尾中断（stop/close 不达）→ 注册表扫杀
 *    兜底须杀注册子；邻接未注册子存活 = 负控（扫杀仅限 own-run 注册身份，
 *    不波及）；正常 stop() 收尾回归 = 退出码 0 + 零残 + 注册表清空。
 *
 * 外部观察面：/proc/<pid>/cmdline 含本腿唯一标记（mkdtemp 目录路径 / -e 脚本
 * 内嵌唯一串）——own-run 进程身份；显文不采 /tmp/atlasweb-e2e* 泛扫描为
 * 清理证据（工单 T1）。扫描仅作观察，清理一律经注册表 API。
 *
 * 预注册（判定单披露行引用）：出口扫杀 = 同步 SIGKILL（exit 钩子同步约束，
 * 末路兜底）；正常收尾 = TERM → 20s 宽限（> launchCli 自收预算 ≈9s，勿过早
 * KILL 截断 execution 自收）→ KILL → 5s 等退出 → 记账。runner 被 SIGKILL/
 * 硬崩溃不在保证面（被杀进程的钩子不可能运行）。
 */
import { describe, expect, test } from 'bun:test'
import { execFileSync, spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { launchHost, makeSeedDir, rmDir } from '../../apps/atlasweb/test/e2e/helpers'

/** own-run 外部观察：cmdline 含标记的存活 pid 列表。 */
function pidsWithMarker(marker: string): number[] {
  if (process.platform === 'darwin') {
    // macOS exposes process arguments through ps. Keep the same per-run
    // marker and positive/negative controls as the Linux observer.
    const processes = execFileSync('/bin/ps', ['-axww', '-o', 'pid=', '-o', 'command='], { encoding: 'utf8' })
    return processes.split('\n').flatMap(line => {
      const match = /^\s*(\d+)\s+(.*)$/.exec(line)
      return match?.[2]?.includes(marker) ? [Number(match[1])] : []
    })
  }
  const out: number[] = []
  for (const ent of readdirSync('/proc')) {
    if (!/^\d+$/.test(ent)) continue
    try {
      const cmd = readFileSync(`/proc/${ent}/cmdline`).toString().split('\0').join(' ')
      if (cmd.includes(marker)) out.push(Number(ent))
    } catch { /* 竞态退出，忽略 */ }
  }
  return out
}

function pidAlive(pid: number | undefined): boolean {
  if (pid === undefined) return false
  try { process.kill(pid, 0); return true } catch { return false }
}

async function waitFor(label: string, predicate: () => boolean, deadlineMs: number): Promise<void> {
  const t0 = Date.now()
  while (!predicate()) {
    if (Date.now() - t0 > deadlineMs) throw new Error(`deadline ${deadlineMs}ms exceeded: ${label}`)
    await new Promise(r => setTimeout(r, 100))
  }
}

/** 泄漏判别核心：标记对应子进程须在时限内全灭。 */
async function waitForAllDead(label: string, marker: string, deadlineMs: number): Promise<void> {
  await waitFor(label, () => pidsWithMarker(marker).length === 0, deadlineMs)
}

/** 自失效假子：静默活子（零 ready 行），cmdline 内嵌唯一标记供 /proc 观察。 */
function spawnSilentFakeChild(marker: string): ReturnType<typeof spawn> {
  return spawn('bun', ['-e', `setInterval(() => {}, 1000) // ${marker}`], { stdio: ['ignore', 'pipe', 'pipe'] })
}

describe('W-MAINT-3 T1 子进程注册表判别', () => {
  test('ready 失败臂：ready 拒绝后子进程时限内退出（Bun 直跑 + PW fixture 两族）', async () => {
    // —— Bun 直跑族：真 launchHost，readyTimeoutMs:1 确定性在 ready 前拒绝
    const dirBun = makeSeedDir('wr3-rf-bun-XXXXXX', {})
    let caughtBun: unknown
    try {
      await launchHost({ scopes: [{ id: 'main', dir: dirBun }], readyTimeoutMs: 1 })
    } catch (e) { caughtBun = e }
    expect(caughtBun).toBeInstanceOf(Error)
    expect((caughtBun as Error).message).toContain('ready timeout')
    // RED 判别：拒绝后 launchCli 子进程（cmdline 含 dirBun）曾无限存活；GREEN 须时限内退出
    await waitForAllDead('ready 拒绝后 Bun 直跑族子进程存活泄漏', dirBun, 10_000)

    // —— PW fixture 族：真 consumeReadyLine + 自失效假子（300ms 确定性超时）
    const { consumeReadyLine } = await import('./installedApp')
    const markerPw = `wr3-rf-pw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const fakePw = spawnSilentFakeChild(markerPw)
    let caughtPw: unknown
    try {
      await consumeReadyLine(fakePw, 'wr3 ready-failure fake', 300)
    } catch (e) { caughtPw = e }
    expect(caughtPw).toBeInstanceOf(Error)
    expect((caughtPw as Error).message).toContain('not ready in 0s')
    await waitForAllDead('ready 拒绝后 PW fixture 族假子存活泄漏', markerPw, 10_000)

    rmDir(dirBun)
  }, 60_000)

  test('中断臂：收尾中断扫杀注册子 + 邻接未注册负控 + 正常 stop() 收尾回归', async () => {
    const reg = await import('./childRegistry').catch(() => {
      throw new Error('W-MAINT-3 T1 RED：childRegistry.ts 注册表未实现（feature-missing）')
    })

    // —— 邻接未注册子：先于扫杀起跑，扫杀后须仍存活（负控）
    const adjacent = spawn('/bin/sleep', ['300'])
    await waitFor('邻接负控子起跑', () => pidAlive(adjacent.pid), 5_000)

    // —— Bun 直跑族中断：真 launchHost ready 成功（handle 在领），不调 stop()
    const dirInt = makeSeedDir('wr3-int-bun-XXXXXX', {})
    const host = await launchHost({ scopes: [{ id: 'main', dir: dirInt }] })
    expect(pidsWithMarker(dirInt).length).toBeGreaterThanOrEqual(1)
    expect(reg.registeredCount()).toBeGreaterThanOrEqual(1)

    // 中断模拟：teardown 扫杀（process exit 钩子同函数）。扫杀 = TERM 面：
    // launchCli TERM 处理器自收引擎孙进程（reapAll），exitCode 0 = 优雅关停
    // 走通；KILL 直杀会孤儿化引擎（附则①勿过早 KILL 截断 execution 自收）。
    const swept = reg.sweepRegisteredChildren()
    expect(swept).toBeGreaterThanOrEqual(1)
    await waitForAllDead('中断后注册子未被扫杀', dirInt, 10_000)
    const hostExit = await new Promise<number | null>(resolve => {
      if (host.proc.exitCode !== null) { resolve(host.proc.exitCode); return }
      host.proc.once('exit', code => resolve(code))
    })
    expect(hostExit, '扫杀须经 TERM 优雅关停（exitCode 0，引擎孙进程获自收）').toBe(0)
    // 负控：扫杀不波及邻接未注册子
    expect(pidAlive(adjacent.pid)).toBe(true)
    adjacent.kill('SIGKILL')

    // —— PW fixture 族正常收尾形（真 reapChild）：登记假子 → 收尾等退出
    const markerClose = `wr3-int-pw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const fakeClose = spawnSilentFakeChild(markerClose)
    reg.registerChild(fakeClose, 'wr3 close-wait fake')
    const outcome = await reg.reapChild(fakeClose, { label: 'wr3 close-wait' })
    expect(outcome === 'exited' || outcome === 'killed').toBe(true)
    await waitForAllDead('reapChild 后假子仍存活', markerClose, 10_000)

    // —— 正常收尾回归：stop() = 退出码 0 + 进程灭 + 注册表清空
    const dirStop = makeSeedDir('wr3-stop-bun-XXXXXX', {})
    const host2 = await launchHost({ scopes: [{ id: 'main', dir: dirStop }] })
    const code = await host2.stop()
    expect(code).toBe(0)
    await waitForAllDead('stop() 后子进程仍存活', dirStop, 10_000)
    expect(reg.registeredCount()).toBe(0)

    rmDir(dirInt)
    rmDir(dirStop)
  }, 90_000)

  test('文件界回收屏障：reapAllRegisteredChildren 正形清尽 + 残留显名（review 裁 2026-12-21 顺序敏感账根因）', async () => {
    const reg = await import('./childRegistry')

    // —— 全清形：两个存活假子 → 屏障 reap → 零残留零幸存者
    const m1 = `wr3-barrier-a-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const m2 = `wr3-barrier-b-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const fakeA = spawnSilentFakeChild(m1)
    const fakeB = spawnSilentFakeChild(m2)
    reg.registerChild(fakeA, 'barrier fake a')
    reg.registerChild(fakeB, 'barrier fake b')
    const survivors = await reg.reapAllRegisteredChildren({ graceMs: 10_000, killWaitMs: 3_000 })
    expect(survivors).toEqual([])
    expect(reg.registeredCount()).toBe(0)
    await waitForAllDead('屏障 reap 后假子 A 仍存活', m1, 10_000)
    await waitForAllDead('屏障 reap 后假子 B 仍存活', m2, 10_000)

    // —— 残留显名形：unregister 绕过收尾的「野生」子不在注册表 = 屏障零波及
    //（负控：屏障仅限注册身份——扫杀面同一纪律）。
    const wild = spawn('/bin/sleep', ['300'])
    await waitFor('野生负控子起跑', () => pidAlive(wild.pid), 5_000)
    expect(await reg.reapAllRegisteredChildren({ graceMs: 1_000, killWaitMs: 1_000 })).toEqual([])
    expect(pidAlive(wild.pid)).toBe(true)
    wild.kill('SIGKILL')
  }, 60_000)
})
