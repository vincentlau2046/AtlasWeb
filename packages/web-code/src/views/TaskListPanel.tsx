// AtlasCode #45 proposal. Only mount with a confirmed, authorized session snapshot.
// W-0141 卡 1：项目列分节扩展（P40-6 list face 消费）——D1 双义硬判据（list
// revision=计数器 vs snapshot revision=哈希，两节语义标签分列禁混族）+ C3-(a)
// 两列互斥同屏分节（源标签「项目列（CLI/TUI 共列）」/「本会话」）+ 只读条目
// 零操作钮（写 face 另单——勘察 Q3 裁定）。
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

/** W-0141：项目列 list face 载荷（web-host taskListProbe 探针产出透传）。
 *  fail-closed：ready 形 tasks 逐条七键白名单 + status 闭集镜像校验（探针侧
 *  已判，呈现侧镜像禁部分采信）；scope_denied/unavailable = 节级不可用显文。 */
type ProjectList = { state: 'ready'; revision: number; tasks: Array<Record<string, unknown>> } | { state: string }

function projectTasksFor(raw: unknown): { revision: number; tasks: Array<{ id: string; subject: string; status: 'pending' | 'in_progress' | 'completed'; owner: string | null }> } | 'unavailable' {
  if (!raw || typeof raw !== 'object') return 'unavailable'
  const pl = raw as Record<string, unknown>
  if (pl.state === 'scope_denied' || pl.state === 'unavailable') return 'unavailable'
  if (pl.state !== 'ready' || !Number.isInteger(pl.revision) || (pl.revision as number) < 0 || !Array.isArray(pl.tasks)) return 'unavailable'
  const out: Array<{ id: string; subject: string; status: 'pending' | 'in_progress' | 'completed'; owner: string | null }> = []
  for (const t of pl.tasks) {
    if (!t || typeof t !== 'object') return 'unavailable'
    const rec = t as Record<string, unknown>
    if (typeof rec.task_id !== 'string' || !label(rec.task_id, 64)
      || !label(rec.subject, 512)
      || (rec.status !== 'pending' && rec.status !== 'in_progress' && rec.status !== 'completed')
      // owner 选出键（真件空 owner 零键出——0.1.168 活体实锚）；在场即 string|null。
      || (rec.owner !== undefined && rec.owner !== null && typeof rec.owner !== 'string')) return 'unavailable'
    if ('revision' in rec) return 'unavailable' // 必改 1：per-task revision 禁形（双义禁混族源头）
    out.push({ id: rec.task_id, subject: rec.subject, status: rec.status, owner: (rec.owner as string | null | undefined) ?? null })
  }
  return { revision: pl.revision as number, tasks: out }
}

export function TaskListPanel({ snapshot, sessionId, projectList }: { snapshot: unknown; sessionId: string; projectList?: unknown }) {
  const tasks = tasksForSession(snapshot, sessionId)
  if (!tasks) return <div role="status">任务清单暂不可用，请重新同步。</div>
  const project = projectList === undefined ? null : projectTasksFor(projectList)
  const projectSection = project === null
    ? null
    : project === 'unavailable'
      ? <div role="status" data-project-tasks-unavailable>项目任务暂不可用</div>
      : project.tasks.length === 0
        ? null // virgin 列（revision=0 零任务）零渲染（单形）
        : <details className="webcode-task-list webcode-task-project" open data-project-tasks>
            <summary>项目列（CLI/TUI 共列） · 已完成 {project.tasks.filter(t => t.status === 'completed').length}/{project.tasks.length} · revision 计数器 {project.revision}</summary>
            <ul>
              {project.tasks.map(task => <li key={task.id}>
                <strong>#{task.id} {task.subject}</strong>
                <div>
                  {{ pending: '待处理', in_progress: '进行中', completed: '已完成' }[task.status]}
                  {task.owner && <span> · 负责人 {task.owner}</span>}
                </div>
              </li>)}
            </ul>
          </details>
  if (!tasks.length && projectSection === null) return null
  const done = tasks.filter(task => task.status === 'completed').length
  return <>
    {projectSection}
    <details className="webcode-task-list" open>
      <summary>本会话工作任务 · 已完成 {done}/{tasks.length} · revision 快照</summary>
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
  </>
}
