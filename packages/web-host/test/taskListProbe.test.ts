import { describe, expect, test } from 'bun:test'
import { readTaskList } from '../src/execution/taskListProbe'

// W-0141 卡 1：TaskListPanel 项目列读扩展——`atlas tasks list` 探针封装
// （P40-6 判定单 @d609bb45 契约镜像：回执白名单钉死 {v, revision, tasks:[七键]}
// 顶层单 revision（必改 1）/ status 闭集出集判别（预注 2a）/ virgin revision=0
// 单形（预注 3）/ scope_denied rc0 业务拒绝闭集 / D6 rc 形）。fail-closed：
// 违形一律 unavailable（禁部分采信——w0140 失效显文族同形）。

const execSeam = (impl: (args: readonly string[]) => { stdout: string; stderr: string; code: number }) => impl

function probe(impl: (args: readonly string[]) => { stdout: string; stderr: string; code: number }) {
  return readTaskList('atlas', '/tmp/ws1', { exec: impl })
}

const okReceipt = (overrides: Record<string, unknown> = {}): string => JSON.stringify({
  v: 1,
  revision: 3,
  tasks: [
    { task_id: 't1', subject: '任务一', status: 'pending', owner: null, description: null, blocks: [], blockedBy: [] },
    { task_id: 't2', subject: '任务二', status: 'in_progress', owner: 'swarm-a', description: 'd', blocks: ['t1'], blockedBy: [] },
  ],
  ...overrides,
})

describe('readTaskList（atlas tasks list 探针——W-0141 卡 1）', () => {
  test('args 形：tasks list --json --version-contract 1 --cwd <dir>（Form A 逐字）', async () => {
    let seen: readonly string[] = []
    const r = await probe(args => { seen = args; return { stdout: okReceipt(), stderr: '', code: 0 } })
    expect(r.state).toBe('ready')
    expect(seen).toEqual(['tasks', 'list', '--json', '--version-contract', '1', '--cwd', '/tmp/ws1'])
  })

  test('合法回执 → ready + tasks 透传 + revision 整数', async () => {
    const r = await probe(() => ({ stdout: okReceipt(), stderr: '', code: 0 }))
    expect(r).toMatchObject({ state: 'ready', revision: 3 })
    if (r.state === 'ready') expect(r.tasks).toHaveLength(2)
  })

  test('virgin 列 revision=0 零任务（预注 3 单形）', async () => {
    const r = await probe(() => ({ stdout: JSON.stringify({ v: 1, revision: 0, tasks: [] }), stderr: '', code: 0 }))
    expect(r).toMatchObject({ state: 'ready', revision: 0 })
    if (r.state === 'ready') expect(r.tasks).toEqual([])
  })

  test('scope_denied rc0 业务拒绝闭集 → scope_denied 态（trust 同门）', async () => {
    const r = await probe(() => ({ stdout: JSON.stringify({ v: 1, error: 'scope_denied' }), stderr: '', code: 0 }))
    expect(r.state).toBe('scope_denied')
  })

  test('白名单违形族 → unavailable（禁部分采信）', async () => {
    const cases: Array<Record<string, unknown>> = [
      { v: 1, revision: 3, tasks: [] , extra: 'x' }, // 顶层未知键
      { v: 1, tasks: [] }, // revision 缺失（必改 1 单形）
      { v: 1, revision: null, tasks: [] }, // revision 非整数
      { v: 1, revision: '3', tasks: [] }, // revision 串形
      { v: 2, revision: 0, tasks: [] }, // 版本门
      { v: 1, revision: 0 }, // tasks 缺失
      { v: 1, revision: 0, tasks: 'x' }, // tasks 非数组
      { v: 1, revision: 0, tasks: [{ task_id: 't1', subject: 's', status: 'pending', owner: null, description: null, blocks: [], blockedBy: [], extra: 1 }] }, // 任务未知键
      { v: 1, revision: 0, tasks: [{ subject: 's', status: 'pending', owner: null, description: null, blocks: [], blockedBy: [] }] }, // task_id 缺失
      { v: 1, revision: 0, tasks: [{ task_id: 't1', status: 'pending', owner: null, description: null, blocks: [], blockedBy: [] }] }, // subject 缺失
      { v: 1, revision: 0, tasks: [{ task_id: 't1', subject: 's', owner: null, description: null, blocks: [], blockedBy: [] }] }, // status 缺失
      { v: 1, revision: 0, tasks: [{ task_id: 't1', subject: 's', status: 'pending', owner: null, description: null, blockedBy: [] }] }, // blocks 缺失（必出核）
      { v: 1, revision: 0, tasks: [{ task_id: 't1', subject: 's', status: 'pending', owner: null, description: null, blocks: [] }] }, // blockedBy 缺失（必出核）
    ]
    for (const body of cases) {
      const r = await probe(() => ({ stdout: JSON.stringify(body), stderr: '', code: 0 }))
      expect(r.state, JSON.stringify(body).slice(0, 80)).toBe('unavailable')
    }
  })

  test('真形选出键：空 owner/description 省略（0.1.168 活体实锚 + CT0 实证）→ ready；混合键形同列 → ready', async () => {
    // 真件形：必出核五键恒出；空 owner/description 零键出（真回执省略形）。
    const r = await probe(() => ({ stdout: JSON.stringify({ v: 1, revision: 2, tasks: [{ task_id: '1', subject: '项目列活体任务', status: 'pending', blocks: [], blockedBy: [] }, { task_id: '3', subject: '第三件-全键', status: 'pending', owner: 'agent-a', description: '带描述', blocks: [], blockedBy: [] }] }), stderr: '', code: 0 }))
    expect(r.state).toBe('ready')
    if (r.state === 'ready') {
      expect(r.revision).toBe(2)
      expect(r.tasks).toHaveLength(2)
      expect(r.tasks[0]).toEqual({ task_id: '1', subject: '项目列活体任务', status: 'pending', blocks: [], blockedBy: [] })
      expect(r.tasks[1]!.owner).toBe('agent-a')
    }
  })

  test('status 闭集出集（预注 2a——防手改存储出集值流入呈现）', async () => {
    for (const status of ['done', 'PENDING', 'cancelled', '']) {
      const r = await probe(() => ({ stdout: okReceipt({ tasks: [{ task_id: 't1', subject: 's', status, owner: null, description: null, blocks: [], blockedBy: [] }] }), stderr: '', code: 0 }))
      expect(r.state, `status=${status}`).toBe('unavailable')
    }
  })

  test('per-task revision 出现 = 禁形（必改 1——双义禁混族源头）', async () => {
    const r = await probe(() => ({ stdout: okReceipt({ tasks: [{ task_id: 't1', subject: 's', status: 'pending', revision: 1, owner: null, description: null, blocks: [], blockedBy: [] }] }), stderr: '', code: 0 }))
    expect(r.state).toBe('unavailable')
  })

  test('D6 rc 形：rc2 语法违规（stdout 空）/ rc1 内部异常 / 非 JSON stdout → unavailable', async () => {
    for (const out of [{ stdout: '', stderr: 'usage', code: 2 }, { stdout: '', stderr: 'boom', code: 1 }, { stdout: 'not json', stderr: '', code: 0 }]) {
      const r = await probe(() => out)
      expect(r.state, `rc=${out.code}`).toBe('unavailable')
    }
  })
})
