import { test, expect, describe } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { TaskListPanel } from '../src/views/TaskListPanel'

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
