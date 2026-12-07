import { describe, expect, test } from 'bun:test'
import { createSpawnCliSessionCreator, createSpawnCliTurnRunner, type SpawnSeam } from '../src/execution/upstream'
import { resolveSpawnTarget } from '../src/execution/spawnTarget'

// W-MAINT-1 T5（工单 v1.2 §2 T5）：PDEATHSIG rider——引擎 spawn 单点包装
// resolveSpawnTarget：有效形（linux ∧ setpriv 可达 ∧ mode ≠ off）→
// `setpriv --pdeathsig TERM -- <cli> <原 argv…>`（exec 同 pid，pdeathsig 跨
// execve 存活；TERM 对齐 A 主形收尸 rider 首步）；其余 → 直 spawn（fail-open）。
// config pdeathsig?: 'auto'|'off'（缺省 auto）双工厂（runTurn + creator）。
// 平台门/可达性以注入形钉决策表（hermetic）；接线腿 pin argv 形。

const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`

describe('resolveSpawnTarget · T5 决策表（注入平台/可达性 hermetic）', () => {
  test('linux ∧ 可达 ∧ auto → setpriv + --pdeathsig TERM -- <cli> 头段', () => {
    const t = resolveSpawnTarget('/fake/atlas', { mode: 'auto', platform: 'linux', setprivReachable: () => true })
    expect(t.command).toBe('setpriv')
    expect(t.argsPrefix).toEqual(['--pdeathsig', 'TERM', '--', '/fake/atlas'])
  })

  test('mode 缺省 = auto（缺省值钉）', () => {
    const t = resolveSpawnTarget('/fake/atlas', { platform: 'linux', setprivReachable: () => true })
    expect(t.command).toBe('setpriv')
  })

  test('off → 直 spawn 零前缀（显式关断臂）', () => {
    const t = resolveSpawnTarget('/fake/atlas', { mode: 'off', platform: 'linux', setprivReachable: () => true })
    expect(t.command).toBe('/fake/atlas')
    expect(t.argsPrefix).toEqual([])
  })

  test('非 linux（darwin/win32）→ 直 spawn（平台门）', () => {
    for (const platform of ['darwin', 'win32'] as const) {
      const t = resolveSpawnTarget('atlas', { mode: 'auto', platform, setprivReachable: () => true })
      expect(t.command).toBe('atlas')
      expect(t.argsPrefix).toEqual([])
    }
  })

  test('linux ∧ setpriv 不可达 → 直 spawn（fail-open，缺包保启动）', () => {
    const t = resolveSpawnTarget('atlas', { mode: 'auto', platform: 'linux', setprivReachable: () => false })
    expect(t.command).toBe('atlas')
    expect(t.argsPrefix).toEqual([])
  })
})

/** runner 面 capture seam：录 command/args/cwd，emit 完整 stream-json 回合后 close。 */
function runnerCapture(cliPath: string): { seam: SpawnSeam; calls: Array<{ command: string; args: string[]; cwd: string }> } {
  type Listener = (chunk: Buffer) => void
  const stdoutListeners: Listener[] = []
  const closeListeners: Array<(code: number | null) => void> = []
  const calls: Array<{ command: string; args: string[]; cwd: string }> = []
  const child = {
    stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
    stderr: { on: () => {} },
    stdin: { write: () => true, end: () => {}, on: () => {} },
    on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
    kill: () => { closeListeners.forEach((l) => l(null)) },
  }
  const seam: SpawnSeam = (command, args, options) => {
    calls.push({ command, args: [...args], cwd: options.cwd })
    queueMicrotask(() => {
      stdoutListeners.forEach((l) => l(Buffer.from([
        line({ type: 'system', subtype: 'init' }),
        line({ type: 'result', subtype: 'success' }),
      ].join(''))))
      closeListeners.forEach((l) => l(0))
    })
    return child as never
  }
  void cliPath
  return { seam, calls }
}

async function runRunner(over: { pdeathsig?: 'auto' | 'off' }): Promise<Array<{ command: string; args: string[]; cwd: string }>> {
  const { seam, calls } = runnerCapture('/fake/atlas')
  const runner = createSpawnCliTurnRunner({
    workspaceDir: () => '/tmp/ws1',
    spawn: seam,
    cliPath: '/fake/atlas',
    ...over,
  })
  await runner({
    bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-1' },
    text: 'hi',
    signal: new AbortController().signal,
    requestApproval: async () => 'approved',
    emitDelta: () => {},
  })
  return calls
}

describe('T5 wiring · createSpawnCliTurnRunner argv pin', () => {
  test('缺省 auto（本机 linux ∧ setpriv 在）：argv = setpriv --pdeathsig TERM -- <cli> 原形', async () => {
    const calls = await runRunner({})
    expect(calls.length).toBe(1)
    expect(calls[0]!.command).toBe('setpriv')
    expect(calls[0]!.args.slice(0, 3)).toEqual(['--pdeathsig', 'TERM', '--'])
    expect(calls[0]!.args[3]).toBe('/fake/atlas')
    expect(calls[0]!.args.slice(4)).toEqual(['-p', 'hi', '--resume', 'sess1', '--output-format', 'stream-json', '--verbose', '--approval-channel', 'stream-json'])
  })

  test('off：argv = <cli> 原形（零 setpriv 面，原形逐字）', async () => {
    const calls = await runRunner({ pdeathsig: 'off' })
    expect(calls.length).toBe(1)
    expect(calls[0]!.command).toBe('/fake/atlas')
    expect(calls[0]!.args).toEqual(['-p', 'hi', '--resume', 'sess1', '--output-format', 'stream-json', '--verbose', '--approval-channel', 'stream-json'])
  })
})

describe('T5 wiring · createSpawnCliSessionCreator argv pin', () => {
  function creatorCapture(): { seam: SpawnSeam; calls: Array<{ command: string; args: string[]; cwd: string }> } {
    type Listener = (chunk: Buffer) => void
    const stdoutListeners: Listener[] = []
    const closeListeners: Array<(code: number | null) => void> = []
    const calls: Array<{ command: string; args: string[]; cwd: string }> = []
    const child = {
      stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: { write: () => true, end: () => {}, on: () => {} },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => { closeListeners.forEach((l) => l(null)) },
    }
    const seam: SpawnSeam = (command, args, options) => {
      calls.push({ command, args: [...args], cwd: options.cwd })
      queueMicrotask(() => {
        stdoutListeners.forEach((l) => l(Buffer.from(line({ type: 'result', subtype: 'success', session_id: 't5-sess' }))))
        closeListeners.forEach((l) => l(0))
      })
      return child as never
    }
    return { seam, calls }
  }

  test('缺省 auto：fork 形 argv = setpriv --pdeathsig TERM -- <cli> -p … --resume --fork-session', async () => {
    const { seam, calls } = creatorCapture()
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: seam, cliPath: '/fake/atlas' })
    const sid = await creator({ workspaceId: 'ws1', text: '首发', forkFromSessionId: 'parent-1' })
    expect(sid).toBe('t5-sess')
    expect(calls[0]!.command).toBe('setpriv')
    expect(calls[0]!.args.slice(0, 4)).toEqual(['--pdeathsig', 'TERM', '--', '/fake/atlas'])
    expect(calls[0]!.args.slice(4)).toEqual(['-p', '首发', '--resume', 'parent-1', '--fork-session', '--output-format', 'stream-json', '--verbose', '--approval-channel', 'stream-json'])
  })

  test('off：argv = <cli> 原形（fork 三元组原位）', async () => {
    const { seam, calls } = creatorCapture()
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: seam, cliPath: '/fake/atlas', pdeathsig: 'off' })
    await creator({ workspaceId: 'ws1', text: '首发', forkFromSessionId: 'parent-1' })
    expect(calls[0]!.command).toBe('/fake/atlas')
    expect(calls[0]!.args).toEqual(['-p', '首发', '--resume', 'parent-1', '--fork-session', '--output-format', 'stream-json', '--verbose', '--approval-channel', 'stream-json'])
  })
})
