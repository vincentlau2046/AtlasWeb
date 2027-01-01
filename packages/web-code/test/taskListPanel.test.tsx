import { test, expect, describe } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { TaskListPanel, TaskWriteUi } from '../src/views/TaskListPanel'
import { idleWrite, openCreate, resolveWrite, setField, submitWrite, toggleDep } from '../src/views/taskWriteModel'

const tasks = ['completed', 'in_progress', 'pending', 'pending'].map((status, i) => ({
  id: String(i + 1), subject: 'Job ' + (i + 1), status, owner: 'main',
  blockedBy: i === 3 ? ['2', '3'] : [], metadata: 'private',
}))
const snapshot = { schemaVersion: 1, mode: 'private', sessionId: 's', revision: 'v1', tasks }
const render = (value: unknown) => renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={value}/>)

test('真实进度和未完成依赖，不渲染 metadata', () => {
  const html = render(snapshot)
  expect(html).toContain('已完成 1/4')
  expect(html).toContain('负责人 main')
  expect(html).toContain('等待 #2、#3')
  expect(html).not.toContain('private')
  expect(render({ ...snapshot, tasks: [] })).toBe('')
})

test('跨会话、重复、悬空、过期依赖或 Todo 不投影', () => {
  for (const change of [
    { sessionId: 'other' }, { mode: 'todo' }, { schemaVersion: 2 },
    { tasks: [...tasks, tasks[0]] }, { tasks: tasks.slice(2) },
    { tasks: [tasks[0], { ...tasks[1], blockedBy: ['1'] }] },
  ]) {
    const html = render({ ...snapshot, ...change })
    expect(html).toContain('暂不可用')
    expect(html).not.toContain('Job')
  }
})

// —— W-0141 卡 1：项目列分节扩展（P40-6 list face 消费——D1 双义硬判据）。
describe('TaskListPanel 项目列分节（W-0141）', () => {
  const projectList = {
    state: 'ready', revision: 3,
    tasks: [{ task_id: 'p1', subject: 'CLI 登记任务', status: 'in_progress', owner: 'swarm-a', description: null, blocks: [], blockedBy: [] }],
  }

  test('分节呈现：源标签分列（D1 双义）+ 项目任务透传 + 只读零操作钮', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} />)
    expect(html).toContain('项目列（CLI/TUI 共列）') // 源标签（C3-(a) 两列互斥显文）
    expect(html).toContain('本会话') // 既有节标签（D1 双义分列）
    expect(html).toContain('计数器') // D1 revision 语义标签（list=计数器）
    expect(html).toContain('快照') // D1 对侧标签（snapshot=哈希）
    expect(html).toContain('CLI 登记任务')
    expect(html).toContain('已完成 0/1')
    expect(html).not.toContain('<button') // 只读零操作钮（写 face 另单）
  })

  test('prop 缺席 = 零渲染零显文（0.1.40 既有消费零回归）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} />)
    expect(html).not.toContain('项目列（CLI/TUI 共列）')
    expect(html).toContain('Job 1') // 既有会话列语义零变
  })

  test('virgin 列（revision=0 零任务）= 项目节零渲染（单形）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={{ state: 'ready', revision: 0, tasks: [] }} />)
    expect(html).not.toContain('项目列（CLI/TUI 共列）')
  })

  test('fail-closed 显文族：scope_denied/unavailable → 节级不可用显文（禁静默伪绿）', () => {
    for (const state of ['scope_denied', 'unavailable']) {
      const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={{ state }} />)
      expect(html).toContain('项目任务暂不可用')
      expect(html).not.toContain('CLI 登记任务')
    }
  })

  test('违形载荷 → 不可用显文（fail-closed 禁部分采信）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={{ state: 'ready', revision: 3, tasks: [{ task_id: 'p1', subject: 'x', status: 'done', owner: null, description: null, blocks: [], blockedBy: [] }] }} />)
    expect(html).toContain('项目任务暂不可用') // status 出集（预注 2a 镜像）
  })

  test('真形选出键：空 owner 省略（0.1.168 活体实锚）→ 照常呈现（负责人零显文）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={{ state: 'ready', revision: 2, tasks: [{ task_id: '1', subject: '项目列活体任务', status: 'pending', blocks: [], blockedBy: [] }] }} />)
    expect(html).toContain('项目列（CLI/TUI 共列）')
    expect(html).toContain('<strong>#1 项目列活体任务</strong><div>待处理</div>') // 项目行 owner 零显文（会话节「负责人 main」为既有语义不涉）
  })
})

// —— W-0142 卡 1（W42c）：面板写 UI（SDD 用户路径——有权时空列表新建/详情
// 编辑/开始/完成/重开；本会话节恒只读零写入口——C3-(a) 沿袭；CT-08 宿主
// 承载 = 迁移闭集 + 未完成前置阻止）。
describe('TaskListPanel 写 UI（W-0142 W42c）', () => {
  const writeProps = {
    write: {
      create: async () => ({ state: 'accepted' as const, taskId: '9', revision: 1 }),
      update: async () => ({ state: 'accepted' as const, taskId: '1', revision: 2 }),
      refresh: () => {},
    },
  }
  const projectReady = { state: 'ready', revision: 3, tasks: [
    { task_id: 'p1', subject: '待办件', status: 'pending', blocks: [], blockedBy: [] },
    { task_id: 'p2', subject: '进行件', status: 'in_progress', blocks: [], blockedBy: [] },
    { task_id: 'p3', subject: '完成件', status: 'completed', blocks: [], blockedBy: [] },
  ] }

  test('write 缺席 = 零写 UI（W41 既有消费零回归——零新建/零操作钮）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectReady} />)
    expect(html).not.toContain('data-project-new')
    expect(html).not.toContain('data-task-action')
    expect(html).not.toContain('<button')
  })

  test('virgin 列 + write → 项目节显文 + 空列表「新建任务」入口（SDD 有权空列直建）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={{ state: 'ready', revision: 0, tasks: [] }} {...writeProps} />)
    expect(html).toContain('项目列（CLI/TUI 共列）') // virgin 写形显文（W41 零渲染腿仅约束 write 缺席形——零删除零变）
    expect(html).toContain('data-project-new')
    expect(html).toContain('新建任务')
  })

  test('有任务 + write → 条目操作钮按迁移闭集（CT-08 宿主承载）：开始/完成/重开各态到位 + 完成带确认语义', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectReady} {...writeProps} />)
    expect(html).toContain('data-task-action="start"')
    expect(html).toContain('data-task-action="complete"')
    expect(html).toContain('data-task-action="reopen"')
    // 迁移闭集：p1 待办 = 开始+完成（零重开）；p3 已完成 = 仅重开（零开始/完成）
    const seg = html.slice(html.indexOf('data-project-tasks'))
    expect(seg).toContain('data-task-id="p1"')
    expect(seg).toContain('data-task-id="p3"')
    expect(html).toContain('data-needs-confirm="true"') // 完成/重开可能触发 Hook（CT-05）——确认语义显文
    const p3seg = html.slice(html.indexOf('#p3'))
    expect(p3seg).not.toContain('data-task-action="start"')
    expect(p3seg).not.toContain('data-task-action="complete"')
    expect(p3seg).toContain('data-task-action="reopen"')
  })

  test('会话节恒只读（C3-(a) 沿袭）：write 在场时会话节条目零操作钮', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectReady} {...writeProps} />)
    const sessionSeg = html.slice(html.indexOf('本会话工作任务'))
    expect(sessionSeg).not.toContain('data-task-action')
    expect(sessionSeg).not.toContain('data-project-new')
  })
})

describe('TaskWriteUi 分态显文（W-0142 W42c——SDD 响应契约 UI 面）', () => {
  const uiTasks = [
    { id: 'p1', subject: '待办件', status: 'pending' as const, owner: null, description: '描述甲', blockedBy: [] },
  ]
  const noop = () => {}

  test('form create：data-project-form + 字段族（subject/description/owner）+ 前置多选 + 校验错误聚焦首字段', () => {
    const draft = openCreate(idleWrite(), 3)
    const s = toggleDep(setField(draft, 'subject', '我的改动'), 'p1')
    if (s.kind !== 'form') throw new Error('expected create task form')
    const html = renderToStaticMarkup(<TaskWriteUi state={{ ...s, error: 'subject' }} tasks={uiTasks} revision={3} onOp={noop} />)
    expect(html).toContain('data-project-form')
    expect(html).toContain('data-form-field="subject"')
    expect(html).toContain('data-form-field="description"')
    expect(html).toContain('data-form-field="owner"')
    expect(html).toContain('data-form-dep="p1"') // 前置项仅创建时选（多选、展示 ID+标题——SDD）
    expect(html).toContain('待办件')
    expect(html).toContain('data-form-error="subject"') // 错误聚焦首字段（键盘可达）
  })

  test('busy：单飞锁显文零提交钮（双击只发一次——T3）', () => {
    const html = renderToStaticMarkup(<TaskWriteUi state={{ kind: 'busy', seq: 1, prev: openCreate(idleWrite(), 0) }} tasks={uiTasks} revision={3} onOp={noop} />)
    expect(html).toContain('data-write-busy')
    expect(html).not.toContain('data-form-submit')
  })

  test('confirm：标题 + ID + 可能触发 Hook 显文（CT-05 对表）+ 确认/取消', () => {
    const html = renderToStaticMarkup(<TaskWriteUi state={{ kind: 'confirm', action: 'complete', taskId: 'p1', subject: '待办件', baseline: 3 }} tasks={uiTasks} revision={3} onOp={noop} />)
    expect(html).toContain('data-task-confirm')
    expect(html).toContain('待办件')
    expect(html).toContain('#p1')
    expect(html).toContain('Hook') // 可能触发 Hook 显文
    expect(html).toContain('data-confirm-go')
    expect(html).toContain('data-confirm-cancel')
  })

  test('conflict 三值显文（原值基线/当前计数器/我的改动）+「基于新版重新编辑」rebase 钮', () => {
    const form = setField(openCreate(idleWrite(), 3), 'subject', '我的改动')
    const { state: busy } = submitWrite(form, 1)
    const { state: conflict } = resolveWrite(busy, 1, { state: 'error', code: 'revision_conflict', currentRevision: 9 })
    const html = renderToStaticMarkup(<TaskWriteUi state={conflict} tasks={uiTasks} revision={9} onOp={noop} />)
    expect(html).toContain('data-task-conflict')
    expect(html).toContain('3') // 原值（基线 revision）
    expect(html).toContain('9') // 当前值（revision 计数器）
    expect(html).toContain('我的改动') // 我的改动
    expect(html).toContain('data-task-rebase')
  })

  test('unverified：结果未核实 + 禁重复提交显文（回读纪律——SDD）；failed：错误类别显文', () => {
    const html = renderToStaticMarkup(<TaskWriteUi state={{ kind: 'unverified' }} tasks={uiTasks} revision={3} onOp={noop} />)
    expect(html).toContain('data-task-unverified')
    expect(html).toContain('结果未核实')
    expect(html).toContain('禁止重复提交')
    const html2 = renderToStaticMarkup(<TaskWriteUi state={{ kind: 'failed', code: 'hook_rejected', taskId: 'p1' }} tasks={uiTasks} revision={3} onOp={noop} />)
    expect(html2).toContain('data-task-failed')
    expect(html2).toContain('hook_rejected')
  })
})

// —— W-0144 CE2 卡 3：执行记录关联（execution_id↔task_id↔turn_id 面板呈现）。
describe('TaskListPanel 执行记录关联（W-0144 CE2 卡 3）', () => {
  const projectList = {
    state: 'ready', revision: 3,
    tasks: [{ task_id: 'p1', subject: 'CLI 登记任务', status: 'in_progress', owner: 'swarm-a', description: null, blocks: [], blockedBy: [] }],
  }
  const executions = {
    state: 'ready',
    records: [{
      executionId: 'e1d68a4c-74d1-470a-8fca-3376eaf10234',
      taskId: 'p1',
      taskListId: '/tmp/ws1',
      cwdRealpath: '/tmp/ws1',
      owner: 'e1d68a4c-74d1-470a-8fca-3376eaf10234',
      status: 'completed',
      turnId: 'e41e8d0c-110f-4a28-adcd-995ea70095fc',
      sequence: 4,
      createdAt: '2026-12-23T11:46:53.236Z',
      updatedAt: '2026-12-23T11:47:01.779Z',
      result: { finalStatus: 'completed', revisionAfter: 3 },
    }],
  }

  test('关联区呈现：三 id + 终态（execution 短码 8hex + turn 短码 + final_status）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} executions={executions} />)
    expect(html).toContain('data-task-execution')
    expect(html).toContain('e1d68a4c') // execution 短码（8hex 呈现）
    expect(html).toContain('e41e8d0c') // turn 短码（8hex 呈现——三元组面板锚）
    expect(html).toContain('completed') // status + final_status
  })

  test('task_id 不匹配的记录零关联（按 taskId 归并）；executions 不可用/缺席 = 零区', () => {
    const other = { state: 'ready', records: [{ ...executions.records[0]!, taskId: '999' }] }
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} executions={other} />)
    expect(html).not.toContain('data-task-execution')
    const html2 = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} />)
    expect(html2).not.toContain('data-task-execution')
    const html3 = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} executions={{ state: 'unavailable' }} />)
    expect(html3).not.toContain('data-task-execution')
  })

  test('执行钮（W-0144 CE2 卡 4 前置）：onExecuteTask 在场 = 任务行 data-task-exec-start；缺席 = 零钮（W41/W42 形零回归）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} onExecuteTask={() => {}} />)
    expect(html).toContain('data-task-exec-start')
    expect(html).toContain('data-task-exec-start="p1"') // taskId 锚
    const html2 = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} />)
    expect(html2).not.toContain('data-task-exec-start')
  })

  test('scope_denied 分立显文（F4 仲裁订正——trust_required 同族，grant 对话框引导）', () => {
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} executions={{ state: 'scope_denied' }} />)
    expect(html).toContain('data-task-executions-trust')
    expect(html).toContain('授信')
    expect(html).not.toContain('data-task-execution=')
    // 空数组 = trusted 自然形——零显文零关联（禁混族）。
    const html2 = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} executions={{ state: 'ready', records: [] }} />)
    expect(html2).not.toContain('data-task-executions-trust')
  })

  test('fail-closed：owner ≠ executionId（CAS 绑定违）记录零投影（零部分采信）', () => {
    const bad = { state: 'ready', records: [{ ...executions.records[0]!, owner: 'other-owner' }] }
    const html = renderToStaticMarkup(<TaskListPanel sessionId="s" snapshot={snapshot} projectList={projectList} executions={bad} />)
    expect(html).not.toContain('data-task-execution')
  })
})
