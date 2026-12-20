// AtlasCode #45 proposal. Only mount with a confirmed, authorized session snapshot.
type Task = {
  id: string
  subject: string
  status: 'pending' | 'in_progress' | 'completed'
  owner?: string
  blockedBy: string[]
}

function label(value: unknown, limit: number): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= limit
    && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value)
}

function tasksForSession(raw: unknown, sessionId: string): Task[] | null {
  if (!raw || typeof raw !== 'object') return null
  const snapshot = raw as Record<string, unknown>
  if (!sessionId || snapshot.sessionId !== sessionId || snapshot.schemaVersion !== 1
    || snapshot.mode !== 'private' || !label(snapshot.revision, 256)
    || !Array.isArray(snapshot.tasks) || snapshot.tasks.length > 1000) return null
  const byId = new Map<string, Task>()
  for (const task of snapshot.tasks) {
    if (!task || !label(task.id, 64) || byId.has(task.id) || !label(task.subject, 512)
      || !['pending', 'in_progress', 'completed'].includes(task.status)
      || (task.owner !== undefined && !label(task.owner, 128))
      || !Array.isArray(task.blockedBy) || task.blockedBy.length > snapshot.tasks.length
      || new Set(task.blockedBy).size !== task.blockedBy.length) return null
    byId.set(task.id, task)
  }
  for (const task of byId.values()) {
    for (const id of task.blockedBy) {
      const dependency = byId.get(id)
      if (!dependency || dependency === task || dependency.status === 'completed') return null
    }
  }
  return [...byId.values()]
}

export function TaskListPanel({ snapshot, sessionId }: { snapshot: unknown; sessionId: string }) {
  const tasks = tasksForSession(snapshot, sessionId)
  if (!tasks) return <div role="status">任务清单暂不可用，请重新同步。</div>
  if (!tasks.length) return null
  const done = tasks.filter(task => task.status === 'completed').length
  return <details className="webcode-task-list" open>
    <summary>工作任务 · 已完成 {done}/{tasks.length}</summary>
    <ul>
      {tasks.map(task => <li key={task.id}>
        <strong>#{task.id} {task.subject}</strong>
        <div>
          {{ pending: '待处理', in_progress: '进行中', completed: '已完成' }[task.status]}
          {task.owner && <span> · 负责人 {task.owner}</span>}
          {!!task.blockedBy.length && <span> · 等待 {task.blockedBy.map(id => '#' + id).join('、')}</span>}
        </div>
      </li>)}
    </ul>
  </details>
}
