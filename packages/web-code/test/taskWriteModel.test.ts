import { describe, expect, test } from 'bun:test'
import type { WriteState } from '../src/views/taskWriteModel'

// W-0142 卡 1（W42c）：面板任务写状态机纯函数（SDD 用户路径镜像——AskCard
// buildAskAnswer 同族形：纯函数直测零 React）。
// - 迁移闭集：待办→进行中、待办∨进行中→完成、进行中∨已完成→待办（SDD 定；
//   CT-08 引擎零强制——宿主 UI 约束承载语义钉形）。
// - 完成/重开弹确认（标题、ID、可能触发 Hook 显文）；开始直行。
// - 提交单飞锁 + seq 迟到过滤（项目、请求序号过滤迟到响应——SDD W42c）。
// - conflict 三值（原值/当前值/我的改动）+「基于新版重新编辑」rebase。
// - outcome_unknown = 结果未核实：禁重复提交直到用户看过最新清单（回读纪律）。

const { nextStatus, statusActions, needsConfirm, validateDraft, CAPS, idleWrite, openCreate, openEdit, setField, toggleDep, submitWrite, resolveWrite, dismissWrite, rebaseWrite } = await import('../src/views/taskWriteModel')

describe('taskWriteModel 迁移闭集（W-0142 W42c——CT-08 宿主承载）', () => {
  test('nextStatus 九组合（合法迁移表 + 非法 null）', () => {
    expect(nextStatus('pending', 'start')).toBe('in_progress')
    expect(nextStatus('pending', 'complete')).toBe('completed')
    expect(nextStatus('pending', 'reopen')).toBe(null) // 待办无重开
    expect(nextStatus('in_progress', 'complete')).toBe('completed')
    expect(nextStatus('in_progress', 'reopen')).toBe('pending')
    expect(nextStatus('in_progress', 'start')).toBe(null) // 进行中零开始
    expect(nextStatus('completed', 'reopen')).toBe('pending')
    expect(nextStatus('completed', 'start')).toBe(null)
    expect(nextStatus('completed', 'complete')).toBe(null)
  })

  test('statusActions 每态操作钮集 + needsConfirm（完成/重开确认，开始直行）', () => {
    expect(statusActions('pending')).toEqual(['start', 'complete'])
    expect(statusActions('in_progress')).toEqual(['complete', 'reopen'])
    expect(statusActions('completed')).toEqual(['reopen'])
    expect(needsConfirm('start')).toBe(false)
    expect(needsConfirm('complete')).toBe(true) // 可能触发 Hook（TaskCompleted CT-05）
    expect(needsConfirm('reopen')).toBe(true)
  })
})

describe('taskWriteModel 表单（W-0142 W42c）', () => {
  test('validateDraft：非空标题 + 宿主帽（错误聚焦首字段形）', () => {
    expect(validateDraft({ subject: '', description: '', owner: '' })).toBe('subject')
    expect(validateDraft({ subject: 'x'.repeat(513), description: '', owner: '' })).toBe('subject')
    expect(validateDraft({ subject: 's', description: 'y'.repeat(4097), owner: '' })).toBe('description')
    expect(validateDraft({ subject: 's', description: '', owner: 'z'.repeat(129) })).toBe('owner')
    expect(validateDraft({ subject: '标题', description: '', owner: '' })).toBe(null)
    expect(CAPS).toEqual({ subject: 512, description: 4096, owner: 128 })
  })

  test('openCreate：baseline = 表单打开当时项目列表 revision（D1 计数器——0 合法）', () => {
    const s = openCreate(idleWrite(), 0)
    expect(s).toMatchObject({ kind: 'form', mode: 'create', baseline: 0, blockedBy: [] })
    const s2 = openCreate(idleWrite(), 7)
    expect(s2).toMatchObject({ kind: 'form', mode: 'create', baseline: 7 })
  })

  test('openEdit：draft 载入任务现值（subject/description/owner）+ taskId', () => {
    const s = openEdit(idleWrite(), { id: '3', subject: '原标题', description: '原描述', owner: 'agent-a' }, 5)
    expect(s).toMatchObject({ kind: 'form', mode: 'edit', taskId: '3', baseline: 5, draft: { subject: '原标题', description: '原描述', owner: 'agent-a' } })
  })

  test('setField / toggleDep 去重保序', () => {
    let s: WriteState = openCreate(idleWrite(), 0)
    s = setField(s, 'subject', '新标题')
    s = toggleDep(s, '2')
    s = toggleDep(s, '1')
    s = toggleDep(s, '2') // 重复 toggle = 去除
    expect(s).toMatchObject({ draft: { subject: '新标题' }, blockedBy: ['1'] })
  })
})

describe('taskWriteModel 提交生命周期（单飞 + seq 过滤 + 分态收敛）', () => {
  test('submitWrite：form 合法 → busy 单飞 + 请求形（create/update 各形；空 optionals 省略——适配器禁空串）', () => {
    let s: WriteState = openCreate(idleWrite(), 3)
    s = setField(s, 'subject', '新任务')
    s = toggleDep(s, '1')
    const r = submitWrite(s, 101)
    expect(r.request).toEqual({ verb: 'create', input: { expectedRevision: 3, subject: '新任务', blockedBy: ['1'] } })
    expect(r.state.kind).toBe('busy')
    // edit 形（draft 全非空 → patch 全字段；空字段省略——禁清空语义）
    let e: WriteState = openEdit(idleWrite(), { id: '7', subject: 'T', description: 'D', owner: 'O' }, 4)
    e = setField(e, 'subject', 'T2')
    const r2 = submitWrite(e, 102)
    expect(r2.request).toEqual({ verb: 'update', input: { expectedRevision: 4, taskId: '7', patch: { subject: 'T2', description: 'D', owner: 'O' } } })
    const e2 = openEdit(idleWrite(), { id: '7', subject: 'T', description: 'D', owner: '' }, 4)
    const r3 = submitWrite(e2, 103)
    expect(r3.request).toEqual({ verb: 'update', input: { expectedRevision: 4, taskId: '7', patch: { subject: 'T', description: 'D' } } }) // owner 空 = 省略（禁清空）
  })

  test('submitWrite：非法 draft 零请求（错误字段回落）；busy 单飞锁零二发', () => {
    const s = setField(openCreate(idleWrite(), 0), 'subject', '')
    if (s.kind !== 'form') throw new Error('expected create task form')
    const r = submitWrite(s, 1)
    expect(r.request).toBe(null)
    expect((r.state as { kind: string; error?: string }).error).toBe('subject')
    const b = submitWrite({ kind: 'busy', seq: 1, prev: s }, 2)
    expect(b.request).toBe(null) // 单飞：busy 期间零二发
    expect(b.state.kind).toBe('busy')
  })

  test('resolveWrite：seq 迟到弃置（项目请求序号过滤）', () => {
    const s = openCreate(idleWrite(), 0)
    const { state } = submitWrite(setField(s, 'subject', 'X'), 5)
    const late = resolveWrite(state, 4, { state: 'accepted', taskId: '9', revision: 1 }) // 旧 seq 响应
    expect(late.state.kind).toBe('busy') // 弃置（状态机零动）
    expect(late.refresh).toBe(false)
  })

  test('resolveWrite：accepted → idle + refresh 旗（回读纪律）；确认流同形（complete → patch status）', () => {
    const s = openCreate(idleWrite(), 0)
    const { state } = submitWrite(setField(s, 'subject', 'X'), 5)
    const r = resolveWrite(state, 5, { state: 'accepted', taskId: '9', revision: 4 })
    expect(r.state.kind).toBe('idle')
    expect(r.refresh).toBe(true) // 凡已发起写入都回读
    // 确认流（complete——baseline = 确认时项目列表 revision）
    const c = { kind: 'confirm' as const, action: 'complete' as const, taskId: '7', subject: 'T', baseline: 6 }
    const rc = submitWrite(c, 7)
    expect(rc.request).toEqual({ verb: 'update', input: { expectedRevision: 6, taskId: '7', patch: { status: 'completed' } } })
    const done = resolveWrite(rc.state, 7, { state: 'accepted', taskId: '7', revision: 7 })
    expect(done.state.kind).toBe('idle')
    expect(done.refresh).toBe(true)
  })

  test('resolveWrite：conflict 三值态（原值=重读列表/当前=currentRevision/我的=draft）+ rebase', () => {
    const s = openCreate(idleWrite(), 3)
    const { state } = submitWrite(setField(s, 'subject', '我的改动'), 5)
    const r = resolveWrite(state, 5, { state: 'error', code: 'revision_conflict', currentRevision: 9 })
    expect(r.state).toMatchObject({ kind: 'conflict', currentRevision: 9, draft: { subject: '我的改动' } })
    expect(r.refresh).toBe(false) // conflict 不自动回读（用户先看三值）
    const rb = rebaseWrite(r.state, 10) // 「基于新版重新编辑」→ baseline = 重读后列表 revision
    expect(rb).toMatchObject({ kind: 'form', mode: 'create', baseline: 10, draft: { subject: '我的改动' } })
  })

  test('resolveWrite：outcome_unknown → unverified 禁重复提交（用户看过最新清单解除）', () => {
    const s = openCreate(idleWrite(), 0)
    const { state } = submitWrite(setField(s, 'subject', 'X'), 5)
    const r = resolveWrite(state, 5, { state: 'error', code: 'outcome_unknown' })
    expect(r.state.kind).toBe('unverified')
    expect(r.refresh).toBe(true) // 已发起 → 必回读
    const again = submitWrite(r.state, 6)
    expect(again.request).toBe(null) // unverified 禁重复提交
    expect(dismissWrite(r.state).kind).toBe('idle') // 用户看过最新清单（刷新面）后解除
  })

  test('resolveWrite：hook_rejected/storage_error/scope_denied/task_not_found → failed 显文态', () => {
    for (const code of ['hook_rejected', 'storage_error', 'scope_denied', 'task_not_found'] as const) {
      const s = openCreate(idleWrite(), 0)
      const { state } = submitWrite(setField(s, 'subject', 'X'), 5)
      const r = resolveWrite(state, 5, { state: 'error', code })
      expect(r.state).toMatchObject({ kind: 'failed', code })
      expect(r.refresh).toBe(code === 'hook_rejected') // hook_rejected 可能已落盘（CT-05）→ 回读；其余宿主前置面
    }
    expect(dismissWrite({ kind: 'failed', code: 'storage_error', taskId: null }).kind).toBe('idle')
  })
})
