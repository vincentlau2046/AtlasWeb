import type { TaskWriteCode, TaskWriteResult } from '../src/execution/taskWriteProbe'
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync, symlinkSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTask, updateTask } from '../src/execution/taskWriteProbe'

// W-0142 卡 1（W42b）：宿主任务写适配器——SDD docs/2026-12-23-01x-task.md
// 接口提案镜像 + CT1 对表钉形。argv 数组 + `--flag=值` 单参数形（禁 shell 拼
// 接）；body 白名单闭集（未知键/缺 subject/超帽 → invalid_request 零外呼——
// 宿主前置拒绝不启动写 CLI）；rc 分态映射（rc0 业务错先识别再判成功 / rc2 参
// 数失败 / rc1·超时·断管 → outcome_unknown / spawn ENOENT → unavailable）；
// 成功形单形（create status=pending / update result=updated——no-op 同形）；
// realpath 锚（CT0 symlink 别名分歧标准规避——传 realpath 后 cwd）。

const mkWs = (): string => mkdtempSync(join(realpathSync(tmpdir()), 'w142-ws-'))

interface SpawnRecord { args: readonly string[]; cwd: string }
type SpawnImpl = (args: readonly string[], cwd: string) => Promise<{ stdout: string; stderr: string; code: number; timedOut?: boolean; spawnError?: boolean }>

function okSpawn(stdout: string, code = 0): SpawnImpl {
  return async (args, cwd) => { void args; void cwd; return { stdout, stderr: '', code } }
}

const createOk = '{"v":1,"task_id":"7","revision":4,"status":"pending","subject":"s","description":"","blocks":[],"blockedBy":[]}'
const updateOk = '{"v":1,"task_id":"7","revision":5,"result":"updated"}'

describe('taskWriteProbe create（W-0142 W42b）', () => {
  test('argv 形：tasks create --json --version-contract 1 --cwd <realpath> --expected-revision 0 --subject=… 单参数族', async () => {
    const ws = mkWs()
    try {
      const seen: SpawnRecord[] = []
      const r = await createTask('atlas', ws, { expectedRevision: 0, subject: '补充空态', description: '首页', owner: 'team', blockedBy: ['1', '2'] }, {
        spawn: async (args, cwd) => { seen.push({ args, cwd }); return { stdout: createOk, stderr: '', code: 0 } },
      })
      expect(r).toEqual({ state: 'accepted', taskId: '7', revision: 4 })
      expect(seen).toHaveLength(1)
      expect(seen[0]!.args).toEqual([
        'tasks', 'create', '--json', '--version-contract', '1',
        '--cwd', realpathSync(ws), '--expected-revision', '0',
        '--subject=补充空态', '--description=首页', '--owner=team', '--blocked-by=1', '--blocked-by=2',
      ])
      expect(seen[0]!.cwd).toBe(realpathSync(ws)) // spawn cwd 与 --cwd 同源（realpath 锚）
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  test('blockedBy 去重保序（UI 多选去重宿主兜底）', async () => {
    const ws = mkWs()
    try {
      const seen: SpawnRecord[] = []
      await createTask('atlas', ws, { expectedRevision: 0, subject: 's', blockedBy: ['2', '1', '2', '1'] }, {
        spawn: async (args, cwd) => { seen.push({ args, cwd }); return { stdout: createOk, stderr: '', code: 0 } },
      })
      expect(seen[0]!.args.filter(a => a.startsWith('--blocked-by='))).toEqual(['--blocked-by=2', '--blocked-by=1'])
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  test('宿主前置拒绝族 → invalid_request 零外呼（写 CLI 不启动）', async () => {
    const ws = mkWs()
    try {
      let calls = 0
      const spawn: SpawnImpl = async () => { calls += 1; return { stdout: '', stderr: '', code: 0 } }
      const cases: Array<Record<string, unknown>> = [
        { expectedRevision: 0 }, // subject 缺失
        { expectedRevision: 0, subject: '' }, // 空
        { expectedRevision: 0, subject: 'a\0b' }, // NUL
        { expectedRevision: 0, subject: 'x'.repeat(513) }, // 超帽（512）
        { subject: 's' }, // expectedRevision 缺失
        { expectedRevision: -1, subject: 's' }, // 负
        { expectedRevision: 1.5, subject: 's' }, // 非整数
        { expectedRevision: '0', subject: 's' }, // 串形
        { expectedRevision: 0, subject: 's', status: 'pending' }, // 禁传 status（create）
        { expectedRevision: 0, subject: 's', taskId: '1' }, // 禁自选 ID（create）
        { expectedRevision: 0, subject: 's', extra: 1 }, // 未知键（白名单闭集）
        { expectedRevision: 0, subject: 's', description: 5 }, // 类型违
        { expectedRevision: 0, subject: 's', blockedBy: '1' }, // 非数组
        { expectedRevision: 0, subject: 's', blockedBy: [''] }, // 空依赖 ID
        { expectedRevision: 0, subject: 's', blockedBy: Array.from({ length: 65 }, (_, i) => String(i)) }, // 超 64
      ]
      for (const input of cases) {
        const r = await createTask('atlas', ws, input as never, { spawn })
        expect(r, JSON.stringify(input).slice(0, 60)).toEqual({ state: 'error', code: 'invalid_request' })
      }
      expect(calls).toBe(0) // 前置拒绝零外呼
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  test('目录消失/非目录 → unavailable 零外呼（未发起分立）', async () => {
    let calls = 0
    const spawn: SpawnImpl = async () => { calls += 1; return { stdout: '', stderr: '', code: 0 } }
    const r = await createTask('atlas', '/nonexistent-w142/x', { expectedRevision: 0, subject: 's' }, { spawn })
    expect(r).toEqual({ state: 'error', code: 'unavailable' })
    expect(calls).toBe(0)
  })

  test('symlink 别名 → --cwd 传 realpath（CT0 标准规避锚）', async () => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'w142-link-'))
    try {
      const real = join(root, 'real'); mkdirSync(real)
      const alias = join(root, 'alias'); symlinkSync(real, alias)
      const seen: SpawnRecord[] = []
      await createTask('atlas', alias, { expectedRevision: 0, subject: 's' }, {
        spawn: async (args, cwd) => { seen.push({ args, cwd }); return { stdout: createOk, stderr: '', code: 0 } },
      })
      expect(seen[0]!.args).toContain(realpathSync(real))
      expect(seen[0]!.args).not.toContain(alias)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  test('rc 分态映射（rc0 业务错先识别再判成功）', async () => {
    const ws = mkWs()
    try {
      const cases: Array<[SpawnImpl, TaskWriteResult]> = [
        [okSpawn('{"v":1,"error":"scope_denied"}'), { state: 'error', code: 'scope_denied' }],
        [okSpawn('{"v":1,"error":"revision_conflict","current_revision":9}'), { state: 'error', code: 'revision_conflict', currentRevision: 9 }],
        [okSpawn('{"v":1,"error":"invalid_request"}'), { state: 'error', code: 'invalid_request' }],
        [okSpawn('{"v":1,"error":"storage_error"}'), { state: 'error', code: 'storage_error' }],
        [okSpawn('{"v":1,"error":"hook_rejected","message":"blocked"}'), { state: 'error', code: 'hook_rejected' }],
        [okSpawn('not json'), { state: 'error', code: 'outcome_unknown' }], // rc0 违形 = 已发起未知
        [okSpawn('{"v":1}'), { state: 'error', code: 'outcome_unknown' }], // rc0 缺 task_id
        [okSpawn('{"v":1,"task_id":"7","revision":"4","status":"pending"}'), { state: 'error', code: 'outcome_unknown' }], // revision 串形
        [async () => ({ stdout: 'usage', stderr: 'invalid', code: 2 }), { state: 'error', code: 'invalid_request' }], // rc2 参数失败
        [async () => ({ stdout: '', stderr: 'boom', code: 1 }), { state: 'error', code: 'outcome_unknown' }], // rc1 内部异常
        [async () => ({ stdout: '', stderr: '', code: -1, timedOut: true }), { state: 'error', code: 'outcome_unknown' }], // 超时已发起
        [async () => ({ stdout: '', stderr: '', code: -1, spawnError: true }), { state: 'error', code: 'unavailable' }], // ENOENT 未发起
        [async () => ({ stdout: '', stderr: '', code: -1, spawnError: true, spawned: true }), { state: 'error', code: 'outcome_unknown' }], // spawn 后 error（kill 失败族）= 已发起（安全审查 #1——禁漂移为未发起）
      ]
      for (const [impl, expected] of cases) {
        const r = await createTask('atlas', ws, { expectedRevision: 0, subject: 's' }, { spawn: impl })
        expect(r).toEqual(expected)
      }
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  test('成功形逐字（安全审查 #2——SDD「创建 pending 或更新 result=updated 均匹配」）', async () => {
    const ws = mkWs()
    try {
      const cases: Array<[string, TaskWriteCode]> = [
        ['{"v":1,"task_id":"7","revision":4,"description":"","blocks":[],"blockedBy":[]}', 'outcome_unknown'], // create 缺 status=pending
        ['{"v":1,"task_id":"7","revision":4,"status":"in_progress"}', 'outcome_unknown'], // create status 非 pending（手改存储出集流入面）
        ['{"v":1,"task_id":"7","revision":4}', 'outcome_unknown'], // update 缺 result=updated
        ['{"v":1,"task_id":"8","revision":4,"result":"updated"}', 'outcome_unknown'], // update task_id 与请求不符
      ]
      for (const [stdout, code] of cases) {
        const r = await createTask('atlas', ws, { expectedRevision: 0, subject: 's' }, { spawn: okSpawn(stdout) })
        expect(r, stdout).toEqual({ state: 'error', code })
      }
      const u = await updateTask('atlas', ws, { expectedRevision: 4, taskId: '7', patch: { status: 'completed' } }, { spawn: okSpawn('{"v":1,"task_id":"8","revision":5,"result":"updated"}') })
      expect(u).toEqual({ state: 'error', code: 'outcome_unknown' }) // update ID 错配（防御性——引擎回显 args.taskId）
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })
})

describe('taskWriteProbe update（W-0142 W42b）', () => {
  test('argv 形：patch 闭集映射单参数族 + --task-id= 等号形', async () => {
    const ws = mkWs()
    try {
      const seen: SpawnRecord[] = []
      const r = await updateTask('atlas', ws, { expectedRevision: 3, taskId: '7', patch: { status: 'in_progress', owner: 'agent-b' } }, {
        spawn: async (args, cwd) => { seen.push({ args, cwd }); return { stdout: updateOk, stderr: '', code: 0 } },
      })
      expect(r).toEqual({ state: 'accepted', taskId: '7', revision: 5 })
      expect(seen[0]!.args).toEqual([
        'tasks', 'update', '--json', '--version-contract', '1',
        '--cwd', realpathSync(ws), '--expected-revision', '3',
        '--task-id=7', '--owner=agent-b', '--status=in_progress', // 规范序 subject→description→owner→status（body 键序无关）
      ])
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  test('no-op update（同值 patch）同 receipt 形 → accepted（真件实锚 revision 恒 4 不推进）', async () => {
    const ws = mkWs()
    try {
      const r = await updateTask('atlas', ws, { expectedRevision: 4, taskId: '1', patch: { status: 'in_progress' } }, { spawn: okSpawn('{"v":1,"task_id":"1","revision":4,"result":"updated"}') })
      expect(r).toEqual({ state: 'accepted', taskId: '1', revision: 4 }) // no-op：revision 计数器零推进（真件活体锚）
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  test('宿主前置拒绝族：patch 空闭集/未知键/坏 status/taskId 形 → invalid_request 零外呼', async () => {
    const ws = mkWs()
    try {
      let calls = 0
      const spawn: SpawnImpl = async () => { calls += 1; return { stdout: '', stderr: '', code: 0 } }
      const cases: Array<Record<string, unknown>> = [
        { expectedRevision: 3, taskId: '7', patch: {} }, // 空patch
        { expectedRevision: 3, taskId: '7' }, // patch 缺失
        { expectedRevision: 3, taskId: '7', patch: { status: 'done' } }, // status 出集
        { expectedRevision: 3, taskId: '7', patch: { subject: '' } }, // 空 subject
        { expectedRevision: 3, taskId: '7', patch: { subject: 'x'.repeat(513) } }, // 超帽
        { expectedRevision: 3, taskId: '7', patch: { description: null } }, // 清空禁形（不传 null）
        { expectedRevision: 3, taskId: '7', patch: { extra: 1 } }, // patch 未知键
        { expectedRevision: 3, taskId: '', patch: { subject: 'x' } }, // 空 taskId
        { expectedRevision: 3, taskId: 7, patch: { subject: 'x' } }, // taskId 非串
        { expectedRevision: 3, taskId: '7', patch: { subject: 'x' }, status: 'pending' }, // 顶层未知键
      ]
      for (const input of cases) {
        const r = await updateTask('atlas', ws, input as never, { spawn })
        expect(r, JSON.stringify(input).slice(0, 60)).toEqual({ state: 'error', code: 'invalid_request' })
      }
      expect(calls).toBe(0)
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  test('update rc 分态映射同 create 族（task_not_found 404 形 + outcome_unknown 族）', async () => {
    const ws = mkWs()
    try {
      const cases: Array<[SpawnImpl, TaskWriteResult]> = [
        [okSpawn('{"v":1,"error":"task_not_found"}'), { state: 'error', code: 'task_not_found' }],
        [okSpawn('{"v":1,"error":"revision_conflict","current_revision":6}'), { state: 'error', code: 'revision_conflict', currentRevision: 6 }],
        [async () => ({ stdout: '', stderr: '', code: 1 }), { state: 'error', code: 'outcome_unknown' }],
        [async () => ({ stdout: '{"v":1,"task_id":"7"}', stderr: '', code: 0 }), { state: 'error', code: 'outcome_unknown' }], // 缺 result
      ]
      for (const [impl, expected] of cases) {
        const r = await updateTask('atlas', ws, { expectedRevision: 3, taskId: '7', patch: { status: 'completed' } }, { spawn: impl })
        expect(r).toEqual(expected)
      }
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })
})
