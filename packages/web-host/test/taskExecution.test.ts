/**
 * W-0144 CE2 卡 1 —— 宿主域 task_execution launch 臂（AC-1/AC-5）。
 *
 * 契约源：docs/2026-12-23-ce2-task-execution-schema-v1.md（§1 argv 冻结 +
 * §2 绑定即认领 + reason 封闭枚举）+ binding doc §二（宿主腿分工 @42）。
 * 实勘锚：docs/2026-12-23-w0144-ce2-shikan-0170.md（AC-1 argv 逐字样本 +
 * reason 两员实测 + stdin 生命周期 + trust 门形）。
 *
 * TDD 先行（红→绿）：本文件先于实现落位。
 */
import { describe, expect, test } from 'bun:test'
import type { SpawnSeam } from '../src/execution/upstream'

// ---------------------------------------------------------------------------
// fixture（AC-1 实勘样本转 fixture——F4 裁定④；probe-te.ts 2026-12-23 正腿逐字）
// ---------------------------------------------------------------------------
const FX = {
  executionId: '0f791876-6aab-4d12-b945-f675ff8aac1b',
  turnId: '0cfcf455-ce43-48df-8249-f63283eeb42e',
  taskId: '1',
  expectedRevision: 1,
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** stderr 单行形（schema §2 钉 b：`task execution launch failed: <reason>` + exit 1）。 */
const launchFailLine = (reason: string): string => `task execution launch failed: ${reason}\n`

// ---------------------------------------------------------------------------
// 纯函数域：taskExecutionLaunchArgs / parseLaunchFailure / launchFailureText
// ---------------------------------------------------------------------------
describe('taskExecutionLaunchArgs · §1 argv 冻结形（分立旗标族，零 shell）', () => {
  test('五旗标全形：分立参数逐字（version=1 + uuid 双 id + task id + revision）', async () => {
    const { taskExecutionLaunchArgs } = await import('../src/execution/taskExecution')
    const args = taskExecutionLaunchArgs({
      taskId: FX.taskId, expectedRevision: FX.expectedRevision,
      executionId: FX.executionId, turnId: FX.turnId,
    })
    // AC-1 实勘样本逐字对表（te 段五旗标，顺序 = probe argv 冻结序）。
    expect(args).toEqual([
      '--task-execution-version', '1',
      '--task-execution-id', FX.executionId,
      '--task-execution-task-id', FX.taskId,
      '--task-execution-expected-revision', String(FX.expectedRevision),
      '--task-execution-turn-id', FX.turnId,
    ])
    // 零 shell 纪律：单字符串内禁空白串接（每旗标/值独立元素）。
    for (const a of args) expect(a.includes(' ')).toBe(false)
  })

  test('原子性：任一 id 畸形 → throw（同现同缺宿主侧保证——五旗标不可拆分发射）', async () => {
    const { taskExecutionLaunchArgs } = await import('../src/execution/taskExecution')
    expect(() => taskExecutionLaunchArgs({ taskId: '', expectedRevision: 1, executionId: FX.executionId, turnId: FX.turnId })).toThrow()
    expect(() => taskExecutionLaunchArgs({ taskId: '1', expectedRevision: 1, executionId: 'not-a-uuid', turnId: FX.turnId })).toThrow()
    expect(() => taskExecutionLaunchArgs({ taskId: '1', expectedRevision: 1, executionId: FX.executionId, turnId: 'turn-3' })).toThrow()
    expect(() => taskExecutionLaunchArgs({ taskId: '1', expectedRevision: -1, executionId: FX.executionId, turnId: FX.turnId })).toThrow()
    expect(() => taskExecutionLaunchArgs({ taskId: '1', expectedRevision: 1.5, executionId: FX.executionId, turnId: FX.turnId })).toThrow()
  })

  test('与 --task-snapshot-version 并设分立（冻结条款 4：组装面两族互不吞并）', async () => {
    const { taskExecutionLaunchArgs } = await import('../src/execution/taskExecution')
    const args = taskExecutionLaunchArgs({ taskId: '1', expectedRevision: 0, executionId: FX.executionId, turnId: FX.turnId })
    expect(args).not.toContain('--task-snapshot-version')
    expect(args.filter(a => a.startsWith('--task-execution')).length).toBe(5)
  })
})

describe('parseLaunchFailure · §2 reason 封闭枚举（stderr 单行判别）', () => {
  test('五 reason 闭集各一腿（逐字行形 → reason）', async () => {
    const { parseLaunchFailure } = await import('../src/execution/taskExecution')
    for (const reason of ['revision_conflict', 'already_claimed', 'already_resolved', 'blocked', 'task_not_found']) {
      expect(parseLaunchFailure(launchFailLine(reason))).toBe(reason)
    }
  })

  test('fail-closed：未知 reason / 无行 / 空串 → null（走普通 issue 面，零误判）', async () => {
    const { parseLaunchFailure } = await import('../src/execution/taskExecution')
    expect(parseLaunchFailure('task execution launch failed: unknown_reason\n')).toBeNull()
    expect(parseLaunchFailure('some other error\n')).toBeNull()
    expect(parseLaunchFailure('')).toBeNull()
    expect(parseLaunchFailure('task execution launch failed:\n')).toBeNull()
    // 前缀混淆防：行首不齐 = 零命中。
    expect(parseLaunchFailure('x task execution launch failed: revision_conflict\n')).toBeNull()
  })

  test('多行 stderr 摘准（混诊断流仍识别单行钉形）', async () => {
    const { parseLaunchFailure } = await import('../src/execution/taskExecution')
    expect(parseLaunchFailure(`[atlas][info] booting\n${launchFailLine('already_claimed')}[atlas][exit] code=1\n`)).toBe('already_claimed')
  })

  test('blocked 附显文保留（stderr 余行不吞——依赖清单透传基座）', async () => {
    const { parseLaunchFailure, launchFailureDetail } = await import('../src/execution/taskExecution')
    const stderr = `${launchFailLine('blocked')}blockedBy: 3, 7\n`
    expect(parseLaunchFailure(stderr)).toBe('blocked')
    expect(launchFailureDetail(stderr)).toContain('blockedBy')
  })
})

describe('launchFailureText · reason→显文映射（F4 封闭枚举正典）', () => {
  test('五 reason 各显文（revision_conflict = 正常路径 409 同族语气）', async () => {
    const { launchFailureText } = await import('../src/execution/taskExecution')
    expect(launchFailureText('revision_conflict')).toContain('已被其他操作更新')
    expect(launchFailureText('already_claimed')).toContain('其他执行')
    expect(launchFailureText('already_resolved')).toContain('已完成')
    expect(launchFailureText('blocked')).toContain('前置依赖')
    expect(launchFailureText('task_not_found')).toContain('不存在')
  })

  test('trust 门前置显文分立（裁定③：禁静默失败）', async () => {
    const { launchFailureText } = await import('../src/execution/taskExecution')
    expect(launchFailureText('trust_required')).toContain('信任')
  })
})

// ---------------------------------------------------------------------------
// runner 注入臂：options.taskExecutionFor + trust 前置 + launch 失败分立
// ---------------------------------------------------------------------------
describe('createSpawnCliTurnRunner · CE2 launch 臂（options 注入先例形）', () => {
  const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`

  function fakeSpawn(lines: string[], exitCode: number, stderrText = ''): {
    seam: SpawnSeam
    calls: Array<{ command: string; args: string[]; cwd: string }>
    stdinEnds: () => number
  } {
    type Listener = (chunk: Buffer) => void
    const stdoutListeners: Listener[] = []
    const stderrListeners: Listener[] = []
    const closeListeners: Array<(code: number | null) => void> = []
    const calls: Array<{ command: string; args: string[]; cwd: string }> = []
    let stdinEnds = 0
    const child = {
      stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
      stderr: { on: (_: string, l: Listener) => { stderrListeners.push(l) } },
      stdin: {
        write: () => true,
        end: () => { stdinEnds += 1 },
        on: () => {},
      },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => { closeListeners.forEach((l) => l(null)) },
    }
    const seam: SpawnSeam = (command, args, options) => {
      calls.push({ command, args: [...args], cwd: options.cwd })
      queueMicrotask(() => {
        if (stderrText) stderrListeners.forEach((l) => l(Buffer.from(stderrText)))
        stdoutListeners.forEach((l) => l(Buffer.from(lines.join(''))))
        closeListeners.forEach((l) => l(exitCode))
      })
      return child as never
    }
    return { seam, calls, stdinEnds: () => stdinEnds }
  }

  const baseDeps = () => ({
    bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-1' },
    text: '执行任务',
    signal: new AbortController().signal,
    requestApproval: async () => 'approved' as const,
    emitDelta: () => {},
  })

  const teBinding = { taskId: '7', expectedRevision: 2 }

  test('te 在场 → argv 追加五旗标（executionId/turnId = randomUUID 形；base 现役形零破坏）', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success' })], 0)
    const launches: Array<Record<string, unknown>> = []
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted',
      onTaskExecutionLaunch: (rec) => { launches.push(rec as Record<string, unknown>) },
    })
    await runner(baseDeps() as never)
    expect(f.calls.length).toBe(1)
    const args = f.calls[0]!.args
    // 现役 base 形冻结（回归钉）。
    expect(args[0]).toBe('-p')
    expect(args).toContain('--output-format')
    expect(args).toContain('--approval-channel')
    // 五旗标段 = 纯函数域输出逐字（executionId/turnId 由 runner 生成）。
    const vIdx = args.indexOf('--task-execution-version')
    expect(vIdx).toBeGreaterThan(-1)
    const seg = args.slice(vIdx)
    expect(seg.slice(0, 2)).toEqual(['--task-execution-version', '1'])
    expect(seg.slice(2)).toEqual([
      '--task-execution-id', seg[3],
      '--task-execution-task-id', '7',
      '--task-execution-expected-revision', '2',
      '--task-execution-turn-id', seg[9],
    ])
    expect(seg[3]).toMatch(UUID_RE)
    expect(seg[9]).toMatch(UUID_RE)
    // launch 登记面（卡 2 三元组核对消费基座）：kernel turnId ↔ CE2 双 id 关联。
    expect(launches.length).toBe(1)
    expect(launches[0]).toMatchObject({ workspaceId: 'ws1', sessionId: 'sess1', kernelTurnId: 'turn-1', taskId: '7', expectedRevision: 2 })
    expect(launches[0]!.executionId).toMatch(UUID_RE)
    expect(launches[0]!.turnId).toMatch(UUID_RE)
    expect(launches[0]!.executionId).not.toBe(launches[0]!.turnId)
  })

  test('te 缺席 → argv 零 task-execution 字面 + trust probe 零调用（零开销回归）', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success' })], 0)
    let probeCalls = 0
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      trustProbe: async () => { probeCalls += 1; return 'trusted' },
    })
    await runner(baseDeps() as never)
    expect(f.calls.length).toBe(1)
    expect(f.calls[0]!.args.some(a => a.startsWith('--task-execution'))).toBe(false)
    expect(probeCalls).toBe(0)
  })

  test('trust 前置：untrusted → throw trustRequired + 引擎 spawn 零调用（fail-closed 禁静默）', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success' })], 0)
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'untrusted',
    })
    await expect(runner(baseDeps() as never)).rejects.toThrow(/taskExecutionTrustRequired/)
    expect(f.calls.length).toBe(0)
  })

  test('trust 前置：probe unknown（spawn 败/坏形）→ fail-closed 同形', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success' })], 0)
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'unknown',
    })
    await expect(runner(baseDeps() as never)).rejects.toThrow(/taskExecutionTrustRequired/)
    expect(f.calls.length).toBe(0)
  })

  test('launch 失败分立：exit 1 + stderr reason 行 → throw taskExecutionLaunchFailed:<reason>', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    for (const reason of ['revision_conflict', 'already_claimed'] as const) {
      const f = fakeSpawn([], 1, launchFailLine(reason))
      const runner = createSpawnCliTurnRunner({
        workspaceDir: () => '/tmp/ws1',
        spawn: f.seam,
        pdeathsig: 'off',
        taskExecutionFor: () => teBinding,
        trustProbe: async () => 'trusted',
      })
      await expect(runner(baseDeps() as never)).rejects.toThrow(new RegExp(`taskExecutionLaunchFailed:${reason}`))
    }
  })

  test('launch 失败 blocked：分立形 + detail 透传（依赖清单不吞）', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const stderr = `${launchFailLine('blocked')}blockedBy: 3, 7\n`
    const f = fakeSpawn([], 1, stderr)
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted',
    })
    await expect(runner(baseDeps() as never)).rejects.toThrow(/taskExecutionLaunchFailed:blocked/)
    await expect(runner(baseDeps() as never)).rejects.toThrow(/blockedBy/)
  })

  test('exit 1 非 launch 失败：未知 stderr → resolve "failed"（零误判分立）；识别形 stderr → 普通 issue 路径仍在', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const f = fakeSpawn([], 1, 'model not found or not allowed\n')
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted',
    })
    // startupIssue 识别面外 → issue undefined → 现役形 resolve 'failed'（非 throw）。
    expect(await runner(baseDeps() as never)).toBe('failed')
    // 普通识别形 stderr 不被 launch 臂吞（分立判定 fail-closed 零误判的反面钉）。
    const f2 = fakeSpawn([], 1, 'error: 401 unauthorized\n')
    const runner2 = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f2.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted',
    })
    await expect(runner2(baseDeps() as never)).rejects.toThrow(/atlasAuthRequired/)
    await expect(runner2(baseDeps() as never)).rejects.not.toThrow(/taskExecutionLaunchFailed/)
  })

  test('stdin 生命周期（F4 裁定②钉形）：CE2 回合 result 行 → stdin.end()（现役形对 CE2 同形）', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success' })], 0)
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted',
    })
    await runner(baseDeps() as never)
    expect(f.stdinEnds()).toBe(1)
  })
})

// ---------------------------------------------------------------------------
// trust probe 真体解析形（spawn 注入测——禁依赖 ambient CLI，盒态纪律）
// ---------------------------------------------------------------------------
describe('probeWorkspaceTrust · trust status CLI 代调解析形', () => {
  test('effective true/false/未知三态（spawn seam 注入）', async () => {
    const { probeWorkspaceTrust } = await import('../src/execution/taskExecution')
    const ok = JSON.stringify({ v: 1, workspace_id: 'w-x', revision: 1, direct: true, inherited: false, effective: true, allowed_actions: ['grant', 'revoke'] })
    const probe = (stdout: string, code: number) => async (_args: readonly string[]) => ({ stdout, stderr: '', code })
    expect(await probeWorkspaceTrust('atlas', '/tmp/ws1', probe(ok, 0))).toBe('trusted')
    expect(await probeWorkspaceTrust('atlas', '/tmp/ws1', probe(ok.replace('"effective":true', '"effective":false'), 0))).toBe('untrusted')
    expect(await probeWorkspaceTrust('atlas', '/tmp/ws1', probe('', 1))).toBe('unknown')
    expect(await probeWorkspaceTrust('atlas', '/tmp/ws1', probe('not json', 0))).toBe('unknown')
  })

  test('argv 形：--json --version-contract 1 --cwd 必带（零 shell 分立族）', async () => {
    const { probeWorkspaceTrust } = await import('../src/execution/taskExecution')
    let seen: readonly string[] = []
    const probe = async (args: readonly string[]) => { seen = args; return { stdout: '{"effective":true}', stderr: '', code: 0 } }
    await probeWorkspaceTrust('atlas', '/tmp/ws1', probe)
    expect(seen).toEqual(['permissions', 'trust', 'status', '--json', '--version-contract', '1', '--cwd', '/tmp/ws1'])
  })
})
