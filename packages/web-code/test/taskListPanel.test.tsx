import { test, expect } from 'bun:test'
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
