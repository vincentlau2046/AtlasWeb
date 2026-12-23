/**
 * W-0144 CE2 卡 3 —— 查询面 CLI 代调（executions get/list）+ 409 显文落位。
 *
 * 契约源：schema v1 §5（查询动词族——宿主禁直读记录文件、禁自推导列键；
 * 列键 = resolveProjectConfigKey(--cwd ?? process.cwd()) 单源在引擎）+ 契约卡
 * v1.1 钉形（形制钉 (a)）。
 *
 * 实勘锚（2026-12-23 eng170 真件，probe cfg）：
 * - get found   = `{v:1, execution:{…snake_case…}}` exit 0
 * - get 缺席    = `{v:1, error:"not_found", message}` exit 0（schema §5 rc1
 *   stderr 字母与真件 stdout JSON 形分立——**实勘形为准**，fail-closed 分族照真件）
 * - list        = `{v:1, executions:[…snake_case…]}` created_at 升序；未信任
 *   cfg = 空数组 exit 0（trust 门不在 executions 查询面——如实注记）
 * - 记录形      = snake_case 逻辑形（v/execution_id/task_id/task_list_id/
 *   cwd_realpath/owner/status/turn_id/sequence/created_at/updated_at/result?）
 */
import { describe, expect, test } from 'bun:test'

const REC = {
  v: 1,
  execution_id: 'e1d68a4c-74d1-470a-8fca-3376eaf10234',
  task_id: '1',
  task_list_id: '/tmp/ws1',
  cwd_realpath: '/tmp/ws1',
  owner: 'e1d68a4c-74d1-470a-8fca-3376eaf10234',
  status: 'completed',
  turn_id: 'e41e8d0c-110f-4a28-adcd-995ea70095fc',
  sequence: 4,
  created_at: '2026-12-23T11:46:53.236Z',
  updated_at: '2026-12-23T11:47:01.779Z',
  result: { final_status: 'completed', revision_after: 3 },
}

interface ExecLike {
  (args: readonly string[]): { stdout: string; stderr: string; code: number }
}

function execOf(stdout: string, code = 0, stderr = ''): ExecLike {
  return () => ({ stdout, stderr, code })
}

describe('queryTaskExecution · get 代调解析（实勘形 fail-closed）', () => {
  test('found 形：{v:1, execution:{…}} → record 投影（snake_case → camelCase）', async () => {
    const { queryTaskExecution } = await import('../src/execution/taskExecutionQuery')
    const r = await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, execOf(JSON.stringify({ v: 1, execution: REC })))
    expect(r).toMatchObject({ state: 'found', record: { executionId: REC.execution_id, taskId: '1', owner: REC.owner, status: 'completed', turnId: REC.turn_id, sequence: 4, result: { finalStatus: 'completed', revisionAfter: 3 } } })
  })

  test('not_found 形：{v:1, error:"not_found"} exit 0 → state not_found（实勘形——非异常）', async () => {
    const { queryTaskExecution } = await import('../src/execution/taskExecutionQuery')
    const r = await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, execOf(JSON.stringify({ v: 1, error: 'not_found', message: 'execution not found: x' })))
    expect(r).toMatchObject({ state: 'not_found' })
  })

  test('fail-closed：坏 JSON / 非零 rc / 缺 execution 键 / 记录违形 → unavailable 零部分采信', async () => {
    const { queryTaskExecution } = await import('../src/execution/taskExecutionQuery')
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, execOf('not json'))).toMatchObject({ state: 'unavailable' })
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, execOf('{}', 1))).toMatchObject({ state: 'unavailable' })
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, execOf(JSON.stringify({ v: 1 })))).toMatchObject({ state: 'unavailable' })
    // 记录违形：owner ≠ execution_id（CAS 绑定违）/ status 越界 / 缺必出键。
    const bad = (over: Record<string, unknown>) => execOf(JSON.stringify({ v: 1, execution: { ...REC, ...over } }))
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, bad({ owner: 'other-id' }))).toMatchObject({ state: 'unavailable' })
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, bad({ status: 'running?' }))).toMatchObject({ state: 'unavailable' })
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, bad({ turn_id: undefined }))).toMatchObject({ state: 'unavailable' })
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, bad({ sequence: -1 }))).toMatchObject({ state: 'unavailable' })
  })

  test('scope_denied 分立形（F4 仲裁订正——卡 3 实勘「未信任=空数组」判定线废止）：error 先判', async () => {
    const { queryTaskExecution, listTaskExecutions } = await import('../src/execution/taskExecutionQuery')
    const denied = execOf(JSON.stringify({ v: 1, error: 'scope_denied' }))
    expect(await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, denied)).toMatchObject({ state: 'scope_denied' })
    expect(await listTaskExecutions('atlas', '/tmp/ws1', denied)).toMatchObject({ state: 'scope_denied' })
    // 空数组 = trusted 无记录自然形（非授权态承载——禁混族）。
    expect(await listTaskExecutions('atlas', '/tmp/ws1', execOf(JSON.stringify({ v: 1, executions: [] })))).toMatchObject({ state: 'ready', records: [] })
  })

  test('argv 形：tasks executions get <id> --json --version-contract 1 --cwd（零 shell 分立族）', async () => {
    const { queryTaskExecution } = await import('../src/execution/taskExecutionQuery')
    let seen: readonly string[] = []
    const exec: ExecLike = (args) => { seen = args; return { stdout: JSON.stringify({ v: 1, execution: REC }), stderr: '', code: 0 } }
    await queryTaskExecution('atlas', '/tmp/ws1', REC.execution_id, exec)
    expect(seen).toEqual(['tasks', 'executions', 'get', REC.execution_id, '--json', '--version-contract', '1', '--cwd', '/tmp/ws1'])
  })
})

describe('listTaskExecutions · list 代调解析（升序沿袭）', () => {
  test('ready 形：{v:1, executions:[…]} → records（逐条校验；空列 = 零记录非错误）', async () => {
    const { listTaskExecutions } = await import('../src/execution/taskExecutionQuery')
    const r2 = REC.execution_id.replace(/a/g, 'b')
    const r = await listTaskExecutions('atlas', '/tmp/ws1', execOf(JSON.stringify({ v: 1, executions: [REC, { ...REC, execution_id: r2, owner: r2, created_at: '2026-12-23T11:40:00.000Z' }] })))
    expect(r).toMatchObject({ state: 'ready' })
    if (r.state === 'ready') expect(r.records.length).toBe(2)
    const empty = await listTaskExecutions('atlas', '/tmp/ws1', execOf(JSON.stringify({ v: 1, executions: [] })))
    expect(empty).toMatchObject({ state: 'ready', records: [] })
  })

  test('fail-closed：单条违形 → 整体 unavailable（零部分采信——planArm 校验族同源纪律）', async () => {
    const { listTaskExecutions } = await import('../src/execution/taskExecutionQuery')
    const bad = execOf(JSON.stringify({ v: 1, executions: [REC, { ...REC, status: 'weird' }] }))
    expect(await listTaskExecutions('atlas', '/tmp/ws1', bad)).toMatchObject({ state: 'unavailable' })
  })

  test('argv 形：tasks executions list --json --version-contract 1 --cwd', async () => {
    const { listTaskExecutions } = await import('../src/execution/taskExecutionQuery')
    let seen: readonly string[] = []
    const exec: ExecLike = (args) => { seen = args; return { stdout: JSON.stringify({ v: 1, executions: [] }), stderr: '', code: 0 } }
    await listTaskExecutions('atlas', '/tmp/ws1', exec)
    expect(seen).toEqual(['tasks', 'executions', 'list', '--json', '--version-contract', '1', '--cwd', '/tmp/ws1'])
  })
})
