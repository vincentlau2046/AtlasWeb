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
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TaskExecutionEventProjection, TaskExecutionLaunchRecord } from '../src/execution/taskExecution'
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

/** JSON 单行（stream-json 事件行形）。 */
const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`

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
    for (const reason of ['revision_conflict', 'already_claimed', 'already_resolved', 'blocked', 'task_not_found'] as const) {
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
    const launches: TaskExecutionLaunchRecord[] = []
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted' as const,
      onTaskExecutionLaunch: (rec) => { launches.push(rec) },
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
      trustProbe: async () => { probeCalls += 1; return 'trusted' as const },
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
      trustProbe: async () => 'untrusted' as const,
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
      trustProbe: async () => 'unknown' as const,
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
        trustProbe: async () => 'trusted' as const,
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
      trustProbe: async () => 'trusted' as const,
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
      trustProbe: async () => 'trusted' as const,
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
      trustProbe: async () => 'trusted' as const,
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
      trustProbe: async () => 'trusted' as const,
    })
    await runner(baseDeps() as never)
    expect(f.stdinEnds()).toBe(1)
  })
})

// ---------------------------------------------------------------------------
// 卡 2：事件消费 + 三元组校验（AC-3/AC-4/AC-7——schema §3 事件族）
// ---------------------------------------------------------------------------
describe('streamJsonTaskExecution · §3.1 回合事件解析形（fail-closed 全形校验）', () => {
  test('全形命中（五字段投影 + status 闭集三值）', async () => {
    const { streamJsonTaskExecution } = await import('../src/execution/taskExecution')
    const ev = streamJsonTaskExecution(line({
      type: 'system', subtype: 'task_execution', v: 1,
      execution_id: FX.executionId, turn_id: FX.turnId,
      sequence: 1, status: 'running', ts: '2026-12-23T11:42:34.623Z',
      uuid: '9ae5aa1a-39e4-4316-8e08-e30697023860', session_id: '9fd0f143-f40b-4020-b96a-c561a3ca1c1a',
    }))
    expect(ev).not.toBeNull()
    expect(ev!.executionId).toBe(FX.executionId)
    expect(ev!.turnId).toBe(FX.turnId)
    expect(ev!.sequence).toBe(1)
    expect(ev!.status).toBe('running')
    // drain 附字段透传形（schema 钉面五字段——ts/uuid/session_id 不校验不投影）。
    expect(Object.keys(ev!).sort()).toEqual(['executionId', 'sequence', 'status', 'turnId'])
    for (const status of ['running', 'completed', 'failed'] as const) {
      expect(streamJsonTaskExecution(line({ type: 'system', subtype: 'task_execution', v: 1, execution_id: FX.executionId, turn_id: FX.turnId, sequence: 2, status }))?.status).toBe(status)
    }
  })

  test('fail-closed：缺字段 / status 越界 / v≠1 / subtype 错 / 非 JSON → null', async () => {
    const { streamJsonTaskExecution } = await import('../src/execution/taskExecution')
    const good = { type: 'system', subtype: 'task_execution', v: 1, execution_id: FX.executionId, turn_id: FX.turnId, sequence: 1, status: 'running' }
    expect(streamJsonTaskExecution(line({ ...good, execution_id: undefined }))).toBeNull()
    expect(streamJsonTaskExecution(line({ ...good, turn_id: undefined }))).toBeNull()
    expect(streamJsonTaskExecution(line({ ...good, sequence: 0 }))).toBeNull()
    expect(streamJsonTaskExecution(line({ ...good, sequence: 1.5 }))).toBeNull()
    expect(streamJsonTaskExecution(line({ ...good, status: 'paused' }))).toBeNull()
    expect(streamJsonTaskExecution(line({ ...good, v: 2 }))).toBeNull()
    expect(streamJsonTaskExecution(line({ ...good, subtype: 'task_snapshot' }))).toBeNull()
    expect(streamJsonTaskExecution('not json')).toBeNull()
  })
})

describe('streamJsonTaskExecutionResult · §3.2 终态回执四字段（AC-7）', () => {
  test('四字段命中（final_status 二值 + revision_after 观测值）', async () => {
    const { streamJsonTaskExecutionResult } = await import('../src/execution/taskExecution')
    const ev = streamJsonTaskExecutionResult(line({
      type: 'system', subtype: 'task_execution_result', v: 1,
      execution_id: FX.executionId, task_id: FX.taskId,
      final_status: 'completed', revision_after: 2, uuid: 'e8335a6b-8679-4b1f-b5da-408e471550f5',
    }))
    expect(ev).toEqual({ executionId: FX.executionId, taskId: FX.taskId, finalStatus: 'completed', revisionAfter: 2 })
    expect(streamJsonTaskExecutionResult(line({ type: 'system', subtype: 'task_execution_result', v: 1, execution_id: FX.executionId, task_id: FX.taskId, final_status: 'failed', revision_after: 0 }))?.finalStatus).toBe('failed')
  })

  test('fail-closed：final_status 越界 / revision_after 负非整 / 缺字段 → null', async () => {
    const { streamJsonTaskExecutionResult } = await import('../src/execution/taskExecution')
    const good = { type: 'system', subtype: 'task_execution_result', v: 1, execution_id: FX.executionId, task_id: FX.taskId, final_status: 'completed', revision_after: 2 }
    expect(streamJsonTaskExecutionResult(line({ ...good, final_status: 'running' }))).toBeNull()
    expect(streamJsonTaskExecutionResult(line({ ...good, revision_after: -1 }))).toBeNull()
    expect(streamJsonTaskExecutionResult(line({ ...good, revision_after: 2.5 }))).toBeNull()
    expect(streamJsonTaskExecutionResult(line({ ...good, task_id: undefined }))).toBeNull()
    expect(streamJsonTaskExecutionResult(line({ ...good, execution_id: undefined }))).toBeNull()
  })
})

describe('三元组投影校验（AC-4 判据：任一 mismatch = fail-closed 事件级丢弃 + 显文；零部分采信）', () => {
  test('triadMatches：在场字段全比对（task_execution = 双 id；result = execution_id+task_id）', async () => {
    const { triadMatches } = await import('../src/execution/taskExecution')
    const rec = { workspaceId: 'ws1', sessionId: 's1', kernelTurnId: 'turn-1', executionId: FX.executionId, turnId: FX.turnId, taskId: FX.taskId, expectedRevision: 1 }
    // task_execution 事件形（execution_id+turn_id 在场）。
    expect(triadMatches(rec, { executionId: FX.executionId, turnId: FX.turnId })).toBe(true)
    expect(triadMatches(rec, { executionId: 'other-exec', turnId: FX.turnId })).toBe(false)
    expect(triadMatches(rec, { executionId: FX.executionId, turnId: 'other-turn' })).toBe(false)
    // result 事件形（execution_id+task_id）。
    expect(triadMatches(rec, { executionId: FX.executionId, taskId: FX.taskId })).toBe(true)
    expect(triadMatches(rec, { executionId: FX.executionId, taskId: '999' })).toBe(false)
    // 零部分采信：一字段 mismatch 全拒。
    expect(triadMatches(rec, { executionId: 'other', turnId: 'other', taskId: FX.taskId })).toBe(false)
    // 空在场集 = 不可核 → 拒（零部分采信边界）。
    expect(triadMatches(rec, {})).toBe(false)
  })

  test('mismatch 显文分立（审计投影文本）', async () => {
    const { triadMismatchText } = await import('../src/execution/taskExecution')
    expect(triadMismatchText()).toContain('三元组')
  })
})

describe('runner 事件消费臂 · pump 分派（approval_denied 同族形）', () => {
  function fakeSpawn(lines: string[] | ((rec: TaskExecutionLaunchRecord) => string[]), exitCode: number, holder: { rec?: TaskExecutionLaunchRecord }): { seam: SpawnSeam; stdinEnds: () => number } {
    type Listener = (chunk: Buffer) => void
    const stdoutListeners: Listener[] = []
    const closeListeners: Array<(code: number | null) => void> = []
    let stdinEnds = 0
    const child = {
      stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: { write: () => true, end: () => { stdinEnds += 1 }, on: () => {} },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => { closeListeners.forEach((l) => l(null)) },
    }
    const seam: SpawnSeam = (_command, _args, _options) => {
      queueMicrotask(() => {
        // lines 工厂在 seam 调用时求值（收 launchRecord 真值）——onTaskExecutionLaunch
        // 先于 doSpawn，holder.rec 已填，事件行可按真实预派 id 构造。
        const record = holder.rec
        if (typeof lines === 'function' && record === undefined) {
          throw new Error('fixture process started before the task launch was recorded')
        }
        const resolved = typeof lines === 'function' ? lines(record!) : lines
        stdoutListeners.forEach((l) => l(Buffer.from(resolved.join(''))))
        closeListeners.forEach((l) => l(exitCode))
      })
      return child as never
    }
    return { seam, stdinEnds: () => stdinEnds }
  }

  const baseDeps = () => ({
    bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-1' },
    text: '执行任务',
    signal: new AbortController().signal,
    requestApproval: async () => 'approved' as const,
    emitDelta: () => {},
  })
  const teBinding = { taskId: '7', expectedRevision: 2 }

  function teEvent(seq: number, over: Record<string, unknown> = {}): string {
    return line({ type: 'system', subtype: 'task_execution', v: 1, execution_id: FX.executionId, turn_id: FX.turnId, sequence: seq, status: 'running', ...over })
  }
  function terEvent(over: Record<string, unknown> = {}): string {
    return line({ type: 'system', subtype: 'task_execution_result', v: 1, execution_id: FX.executionId, task_id: '7', final_status: 'completed', revision_after: 3, ...over })
  }
  // launch 预派值 = runner randomUUID（onTaskExecutionLaunch 先于 doSpawn——
  // 事件行工厂在 seam 调用时按 rec 真值构造匹配流）。
  async function capturedRunner(lines: string[] | ((rec: TaskExecutionLaunchRecord) => string[]), exitCode = 0): Promise<{ rec: TaskExecutionLaunchRecord; projections: Array<TaskExecutionEventProjection & { rec?: TaskExecutionLaunchRecord }>; stdinEnds: () => number }> {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const holder: { rec?: TaskExecutionLaunchRecord } = {}
    const f = fakeSpawn(lines, exitCode, holder)
    let rec: TaskExecutionLaunchRecord | undefined
    const projections: Array<TaskExecutionEventProjection & { rec?: TaskExecutionLaunchRecord }> = []
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted' as const,
      onTaskExecutionLaunch: (r) => { rec = r; holder.rec = rec },
      onTaskExecutionEvent: (r, p) => { projections.push({ rec: r, ...p }) },
    })
    await runner(baseDeps() as never)
    if (rec === undefined) throw new Error('launch record missing')
    return { rec, projections, stdinEnds: f.stdinEnds }
  }

  test('匹配流全投影：task_execution（sequence 游标推进）→ task_execution_result（四字段逐字 AC-7）', async () => {
    const { rec, projections } = await capturedRunner(r => [
      teEvent(1, { execution_id: r.executionId, turn_id: r.turnId }),
      terEvent({ execution_id: r.executionId }),
      line({ type: 'result', subtype: 'success' }),
    ])
    expect(projections.length).toBe(2)
    expect(projections[0]).toMatchObject({
      kind: 'task_execution', sequence: 1, status: 'running',
      turnId: rec.turnId, executionId: rec.executionId,
    })
    expect(projections[1]).toMatchObject({ kind: 'task_execution_result', executionId: rec!.executionId, taskId: '7', finalStatus: 'completed', revisionAfter: 3 })
  })

  test('AC-3 逐字回带钉：匹配事件 turn_id ≡ argv 预派（投影携带核对值）', async () => {
    const { rec, projections } = await capturedRunner(r => [teEvent(1, { execution_id: r.executionId, turn_id: r.turnId }), line({ type: 'result', subtype: 'success' })])
    // 回带核对 = 投影事件 turn_id ≡ launch 登记面 turn_id（宿主预派锚）。
    expect(projections[0]).toMatchObject({ kind: 'task_execution', turnId: rec.turnId })
  })

  test('mismatch fail-closed：execution_id 串线 / turn_id 伪带 / result task_id 异源 → rejected:mismatch 零采信', async () => {
    const { projections } = await capturedRunner([
      teEvent(1, { execution_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }),
      teEvent(2, { turn_id: '11111111-2222-4333-8444-555555555555' }),
      terEvent({ task_id: '999' }),
      line({ type: 'result', subtype: 'success' }),
    ])
    expect(projections.length).toBe(3)
    for (const p of projections) {
      expect(p).toMatchObject({ kind: 'rejected', reason: 'mismatch' })
    }
  })

  test('sequence 游标去重：重复/回退 sequence → rejected:duplicate（游标单调）', async () => {
    const { projections } = await capturedRunner(r => [
      teEvent(1, { execution_id: r.executionId, turn_id: r.turnId }),
      teEvent(1, { execution_id: r.executionId, turn_id: r.turnId }),
      teEvent(2, { execution_id: r.executionId, turn_id: r.turnId }),
      teEvent(1, { execution_id: r.executionId, turn_id: r.turnId }),
      line({ type: 'result', subtype: 'success' }),
    ])
    const kinds = projections.map(p => [p.kind, 'sequence' in p ? p.sequence : undefined, 'reason' in p ? p.reason : undefined])
    expect(kinds).toEqual([
      ['task_execution', 1, undefined],
      ['rejected', undefined, 'duplicate'],
      ['task_execution', 2, undefined],
      ['rejected', undefined, 'duplicate'],
    ])
  })

  test('无 launch 绑定回合收到 te 事件 → rejected:unbound（异常流防御，零投影正常面）', async () => {
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const f = fakeSpawn([teEvent(1), line({ type: 'result', subtype: 'success' })], 0, {})
    const projections: TaskExecutionEventProjection[] = []
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      onTaskExecutionEvent: (_r, p) => { projections.push(p) },
    })
    await runner(baseDeps() as never)
    expect(projections.length).toBe(1)
    expect(projections[0]).toMatchObject({ kind: 'rejected', reason: 'unbound' })
  })

  test('result 事件终态权威不动：task_execution_result 不参与终态判定（结算 = close/result 行现役形）', async () => {
    // final_status=failed 但引擎 result 行 success + exit 0 → 现役形 'completed'
    // （schema §3.2：终态回执 = 观测投影，非任务/回合终态权威）。
    const { createSpawnCliTurnRunner } = await import('../src/execution/upstream')
    const holder: { rec?: TaskExecutionLaunchRecord } = {}
    const f = fakeSpawn(r => [teEvent(1, { execution_id: r.executionId, turn_id: r.turnId }), terEvent({ execution_id: r.executionId, final_status: 'failed' }), line({ type: 'result', subtype: 'success' })], 0, holder)
    const projections: Array<TaskExecutionEventProjection & { rec?: TaskExecutionLaunchRecord }> = []
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      pdeathsig: 'off',
      taskExecutionFor: () => teBinding,
      trustProbe: async () => 'trusted' as const,
      onTaskExecutionLaunch: (r) => { holder.rec = r },
      onTaskExecutionEvent: (_r, p) => { projections.push(p) },
    })
    await expect(runner(baseDeps() as never)).resolves.toBe('completed')
    expect(projections.some(p => p.kind === 'task_execution_result' && p.finalStatus === 'failed')).toBe(true)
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

// ---------------------------------------------------------------------------
// 卡 4 前置接线：组合根意图面（launchCli 顶层 Map——upstream options 读面
// take 语义 + routes options 写面；AC-1 全链活体宿主发起路径）
// ---------------------------------------------------------------------------
describe('createExecutionUpstream · taskExecutionFor 组合根读面（take 语义）', () => {
  const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`

  function fakeSpawn(lines: string[], exitCode: number): { seam: SpawnSeam; calls: Array<{ args: string[] }> } {
    type Listener = (chunk: Buffer) => void
    const stdoutListeners: Listener[] = []
    const closeListeners: Array<(code: number | null) => void> = []
    const calls: Array<{ args: string[] }> = []
    const child = {
      stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: { write: () => true, end: () => {}, on: () => {} },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => { closeListeners.forEach((l) => l(null)) },
    }
    const seam: SpawnSeam = (_c, args) => {
      calls.push({ args: [...args] })
      queueMicrotask(() => {
        stdoutListeners.forEach((l) => l(Buffer.from(lines.join(''))))
        closeListeners.forEach((l) => l(exitCode))
      })
      return child as never
    }
    return { seam, calls }
  }

  test('意图一次性消费：首回合 argv 五旗标；次回合意图已清零旗标（take 后零滞留）', async () => {
    const { createExecutionUpstream } = await import('../src/execution/upstream')
    const intent = { taskId: '7', expectedRevision: 2 }
    let taken = 0
    const spawns: Array<Array<{ args: string[] }>> = [[], []]
    const seams = spawns.map(records => {
      const lines = [line({ type: 'result', subtype: 'success' })]
      type Listener = (chunk: Buffer) => void
      const stdoutListeners: Listener[] = []
      const closeListeners: Array<(code: number | null) => void> = []
      const child = {
        stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
        stderr: { on: () => {} },
        stdin: { write: () => true, end: () => {}, on: () => {} },
        on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
        kill: () => { closeListeners.forEach((l) => l(null)) },
      }
      return { seam: ((_c: string, args: readonly string[]) => {
        records.push({ args: [...args] })
        queueMicrotask(() => {
          stdoutListeners.forEach((l) => l(Buffer.from(lines.join(''))))
          closeListeners.forEach((l) => l(0))
        })
        return child as never
      }) as SpawnSeam }
    })
    let n = 0
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-te-intent-'))
    try {
      const upstream = createExecutionUpstream({
        actorId: () => 'conn-1',
        workspaceDir: () => dir,
        deliveryStorage: dir,
        spawn: (...args: Parameters<SpawnSeam>) => (++n === 1 ? seams[0]! : seams[1]!).seam(...args),
        pdeathsig: 'off',
        trustProbe: async () => 'trusted' as const,
        taskExecutionFor: () => {
          // take 语义（组合根闭包形——launchCli 顶层 Map 同构）：首次取走，次回零。
          if (taken > 0) return undefined
          taken += 1
          return intent
        },
      } as never)
      for (const round of [0, 1]) {
        const done = new Promise<void>((resolve, reject) => {
          upstream.onEvent(event => {
            if (event.type === 'turn.completed') resolve()
            if (event.type === 'turn.failed') reject(new Error('turn failed'))
          })
        })
        await upstream.startSession!('ws1', round === 0 ? '执行任务' : '续跑')
        await done
      }
      expect(spawns[0]![0]!.args.filter(a => a.startsWith('--task-execution')).length).toBe(5)
      expect(spawns[1]![0]!.args.some(a => a.startsWith('--task-execution'))).toBe(false)
      expect(taken).toBe(1) // take 后零滞留直证
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
