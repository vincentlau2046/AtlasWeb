// AtlasCode #45 proposal. Only mount with a confirmed, authorized session snapshot.
// W-0141 卡 1：项目列分节扩展（P40-6 list face 消费）——D1 双义硬判据（list
// revision=计数器 vs snapshot revision=哈希，两节语义标签分列禁混族）+ C3-(a)
// 两列互斥同屏分节（源标签「项目列（CLI/TUI 共列）」/「本会话」）+ 只读条目
// 零操作钮（写 face 另单——勘察 Q3 裁定）。
// W-0142 卡 1（W42c）：项目任务写 UI——write props 在场 = 项目节写形（空列
// 「新建任务」/条目操作钮/表单/确认/冲突三值/unverified 禁重复提交显文）；
// **本会话节恒只读零写入口**（C3-(a) 沿袭 + CT0 跨列隔离）；write 缺席 =
// W41 只读形零回归（W41 断言全冻结）。状态机纯函数 = taskWriteModel（迁移
// 闭集 CT-08 宿主承载 + 单飞锁 + seq 迟到过滤 + 回读纪律）。
import { useRef, useState } from 'react'
import type { TaskWriteOutcome } from '@atlasweb/web-connection'
import { dismissWrite, idleWrite, needsConfirm, openCreate, openEdit, rebaseWrite, resolveWrite, setField, statusActions, submitWrite, toggleDep,
  type TaskAction, type WriteState } from './taskWriteModel'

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

type ProjectEntry = { id: string; subject: string; description: string; status: 'pending' | 'in_progress' | 'completed'; owner: string | null }

function projectTasksFor(raw: unknown): { revision: number; tasks: ProjectEntry[] } | 'unavailable' {
  if (!raw || typeof raw !== 'object') return 'unavailable'
  const pl = raw as Record<string, unknown>
  if (pl.state === 'scope_denied' || pl.state === 'unavailable') return 'unavailable'
  if (pl.state !== 'ready' || !Number.isInteger(pl.revision) || (pl.revision as number) < 0 || !Array.isArray(pl.tasks)) return 'unavailable'
  const out: ProjectEntry[] = []
  for (const t of pl.tasks) {
    if (!t || typeof t !== 'object') return 'unavailable'
    const rec = t as Record<string, unknown>
    if (typeof rec.task_id !== 'string' || !label(rec.task_id, 64)
      || !label(rec.subject, 512)
      || (rec.status !== 'pending' && rec.status !== 'in_progress' && rec.status !== 'completed')
      // owner/description 选出键（真件空值零键出——0.1.168 活体实锚）；在场即 string|null。
      || (rec.owner !== undefined && rec.owner !== null && typeof rec.owner !== 'string')
      || (rec.description !== undefined && rec.description !== null && typeof rec.description !== 'string')) return 'unavailable'
    if ('revision' in rec) return 'unavailable' // 必改 1：per-task revision 禁形（双义禁混族源头）
    out.push({
      id: rec.task_id, subject: rec.subject, status: rec.status,
      owner: (rec.owner as string | null | undefined) ?? null,
      description: (rec.description as string | null | undefined) ?? '',
    })
  }
  return { revision: pl.revision as number, tasks: out }
}

/** W-0144 CE2 卡 3：执行记录关联投影（schema §4 记录形校验 fail-closed——
 *  owner ≡ executionId（CAS 绑定）+ uuid 形 + status 闭集；单条违形 = 整体
 *  unavailable 零部分采信（planArm 校验族同源纪律）；载荷白名单闭集）。
 *  归并 = taskId → rows（面板呈现 execution_id↔task_id↔turn_id 三元锚）。 */
export type TaskExecutionRow = {
  executionId: string
  turnId: string
  status: 'running' | 'completed' | 'failed'
  finalStatus: 'completed' | 'failed' | null
  revisionAfter: number | null
}

const EXECUTION_STATUSES = new Set(['running', 'completed', 'failed'])
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function projectExecutionsFor(raw: unknown): Map<string, TaskExecutionRow[]> | 'scope_denied' | 'unavailable' {
  if (!raw || typeof raw !== 'object') return 'unavailable'
  const pl = raw as Record<string, unknown>
  // 仲裁订正（F4 独立探针矩阵）：scope_denied = 授权态分立（trust_required
  // 同族显文）——禁以空数组承载未信任态。
  if (pl.state === 'scope_denied') return 'scope_denied'
  if (pl.state !== 'ready' || !Array.isArray(pl.records)) return 'unavailable'
  const out = new Map<string, TaskExecutionRow[]>()
  for (const r of pl.records) {
    if (!r || typeof r !== 'object') return 'unavailable'
    const rec = r as Record<string, unknown>
    if (typeof rec.executionId !== 'string' || !UUID_RE.test(rec.executionId)
      || typeof rec.taskId !== 'string' || !label(rec.taskId, 64)
      || typeof rec.turnId !== 'string' || !UUID_RE.test(rec.turnId)
      || typeof rec.status !== 'string' || !EXECUTION_STATUSES.has(rec.status)
      || typeof rec.owner !== 'string' || rec.owner !== rec.executionId) return 'unavailable'
    const row: TaskExecutionRow = {
      executionId: rec.executionId, turnId: rec.turnId,
      status: rec.status as TaskExecutionRow['status'], finalStatus: null, revisionAfter: null,
    }
    if (rec.result !== undefined) {
      if (!rec.result || typeof rec.result !== 'object') return 'unavailable'
      const res = rec.result as Record<string, unknown>
      if ((res.finalStatus !== 'completed' && res.finalStatus !== 'failed')
        || !Number.isSafeInteger(res.revisionAfter) || (res.revisionAfter as number) < 0) return 'unavailable'
      row.finalStatus = res.finalStatus
      row.revisionAfter = res.revisionAfter as number
    }
    const list = out.get(rec.taskId) ?? []
    list.push(row)
    out.set(rec.taskId, list)
  }
  return out
}

/** 关联区呈现（execution 短码 8hex + status + final_status + turn 短码——
 *  三元组面板锚：task_id = 行上下文）。 */
export function TaskExecutionNote({ rows }: { rows: TaskExecutionRow[] }) {
  if (rows.length === 0) return null
  const STATUS: Record<TaskExecutionRow['status'], string> = { running: '执行中', completed: '已完成', failed: '已失败' }
  const FINAL: Record<'completed' | 'failed', string> = { completed: '执行完成', failed: '执行失败' }
  return <div className="webcode-task-exec" data-task-execution>
    {rows.map(r => <div key={r.executionId} data-task-execution-id={r.executionId} data-task-execution-turn={r.turnId} data-task-execution-status={r.status}>
      执行 {r.executionId.slice(0, 8)} · {STATUS[r.status]}{r.finalStatus !== null ? ` · ${FINAL[r.finalStatus]}` : ''}{r.revisionAfter !== null ? ` · 列计数器 ${r.revisionAfter}` : ''} · turn {r.turnId.slice(0, 8)}
    </div>)}
  </div>
}

/** W-0142 W42c：写 UI 操作判别（面板状态机 op——TaskWriteUi 零逻辑纯呈现）。 */
export type WriteOp =
  | { type: 'open-create' }
  | { type: 'open-edit'; task: ProjectEntry }
  | { type: 'action'; task: ProjectEntry; action: TaskAction }
  | { type: 'field'; field: 'subject' | 'description' | 'owner'; value: string }
  | { type: 'toggle-dep'; id: string }
  | { type: 'submit' }
  | { type: 'confirm-go' }
  | { type: 'dismiss' }
  | { type: 'rebase'; revision: number }

const ACTION_LABELS: Record<TaskAction, string> = { start: '开始', complete: '标记完成', reopen: '重新打开' }

const FAILED_HINTS: Record<string, string> = {
  hook_rejected: '写入被 Hook 拒绝——可能已落盘，请核对清单。',
  scope_denied: '授权失效——请重新建立信任后重试。',
  task_not_found: '目标任务已消失。',
  storage_error: '存储故障——写入未确认。',
  invalid_request: '请求无效——请检查输入。',
  unavailable: '写入通道不可用——本次未发起。',
}

/** W-0142 W42c：写 UI 分态呈现（零逻辑纯呈现——状态机在 taskWriteModel，
 *  装配在 TaskListPanel onOp；SSR 分态直测）。 */
export function TaskWriteUi({ state, tasks, revision, onOp, onExecuteTask, execRowsFor }: {
  state: WriteState
  tasks: ProjectEntry[]
  revision: number
  onOp: (op: WriteOp) => void
  /** W-0144 CE2 卡 4 前置：任务执行发起（写形行内同钮——只读形行内同形）。 */
  onExecuteTask?: (taskId: string, expectedRevision: number) => void
  execRowsFor?: (taskId: string) => TaskExecutionRow[]
}) {
  if (state.kind === 'idle') {
    return <>
      <button type="button" data-project-new onClick={() => onOp({ type: 'open-create' })}>新建任务</button>
      <ul>
        {tasks.map(task => <li key={task.id}>
          <strong>#{task.id} {task.subject}</strong>
          <div>
            {{ pending: '待处理', in_progress: '进行中', completed: '已完成' }[task.status]}
            {task.owner && <span> · 负责人 {task.owner}</span>}
            <span data-task-actions>
              {statusActions(task.status).map(action => (
                <button key={action} type="button" data-task-action={action} data-task-id={task.id}
                  data-needs-confirm={needsConfirm(action) ? 'true' : undefined}
                  onClick={() => onOp({ type: 'action', task, action })}>{ACTION_LABELS[action]}</button>
              ))}
              {onExecuteTask && <button type="button" data-task-exec-start={task.id}
                onClick={() => onExecuteTask(task.id, revision)}>执行</button>}
            </span>
          </div>
          {execRowsFor && <TaskExecutionNote rows={execRowsFor(task.id)} />}
        </li>)}
      </ul>
    </>
  }
  if (state.kind === 'form') {
    const depCandidates = state.mode === 'create' ? tasks.filter(t => t.status !== 'completed') : []
    return <div data-project-form>
      <div>{state.error !== undefined && <span data-form-error={state.error}>{state.error === 'subject' ? '标题必填' : '输入超限'}</span>}</div>
      <label>标题 <input data-form-field="subject" value={state.draft.subject} onChange={e => onOp({ type: 'field', field: 'subject', value: e.target.value })} /></label>
      <label>说明 <input data-form-field="description" value={state.draft.description} onChange={e => onOp({ type: 'field', field: 'description', value: e.target.value })} /></label>
      <label>负责人 <input data-form-field="owner" value={state.draft.owner} onChange={e => onOp({ type: 'field', field: 'owner', value: e.target.value })} /></label>
      {state.mode === 'create' && depCandidates.length > 0 && <fieldset>
        <legend>前置任务（仅创建时可选）</legend>
        {depCandidates.map(t => <label key={t.id}>
          <input type="checkbox" data-form-dep={t.id} checked={state.blockedBy.includes(t.id)} onChange={() => onOp({ type: 'toggle-dep', id: t.id })} />
          #{t.id} {t.subject}
        </label>)}
      </fieldset>}
      <button type="button" data-form-submit onClick={() => onOp({ type: 'submit' })}>{state.mode === 'create' ? '创建' : '保存'}</button>
      <button type="button" data-form-cancel onClick={() => onOp({ type: 'dismiss' })}>取消</button>
    </div>
  }
  if (state.kind === 'busy') {
    return <div data-write-busy role="status">已受理，正在核对……</div>
  }
  if (state.kind === 'confirm') {
    return <div data-task-confirm role="alertdialog">
      <span>确认{ACTION_LABELS[state.action]}？#{state.taskId} {state.subject} —— 完成或重开可能触发 Hook。</span>
      <button type="button" data-confirm-go onClick={() => onOp({ type: 'confirm-go' })}>确认</button>
      <button type="button" data-confirm-cancel onClick={() => onOp({ type: 'dismiss' })}>取消</button>
    </div>
  }
  if (state.kind === 'conflict') {
    return <div data-task-conflict role="alert">
      <span>项目列已被并发更新——原值基线 revision {state.baseline} · 当前 revision 计数器 {state.currentRevision} · 我的改动「{state.draft.subject}」</span>
      <button type="button" data-task-rebase onClick={() => onOp({ type: 'rebase', revision })}>基于新版重新编辑</button>
      <button type="button" data-form-cancel onClick={() => onOp({ type: 'dismiss' })}>放弃</button>
    </div>
  }
  if (state.kind === 'unverified') {
    return <div data-task-unverified role="status">
      <span>结果未核实——请刷新清单核对后再操作；禁止重复提交。</span>
      <button type="button" data-write-dismiss onClick={() => onOp({ type: 'dismiss' })}>已核对</button>
    </div>
  }
  return <div data-task-failed role="alert">
    <span>写入未完成（{state.code}）——{FAILED_HINTS[state.code] ?? '请核对清单。'}</span>
    <button type="button" data-write-dismiss onClick={() => onOp({ type: 'dismiss' })}>知道了</button>
  </div>
}

export function TaskListPanel({ snapshot, sessionId, projectList, executions, onExecuteTask, write }: {
  snapshot: unknown
  sessionId: string
  projectList?: unknown
  /** W-0144 CE2 卡 3：执行记录投影（projectExecutionsFor 校验——fail-closed
   *  整体 unavailable；按 taskId 归并呈现关联区）。缺席 = 零区（W41/W42 形
   *  零回归）。 */
  executions?: unknown
  /** W-0144 CE2 卡 4 前置：任务执行发起（装配面 = 意图 POST + 回合提交链）。
   *  缺席 = 零钮（W41/W42 形零回归）。expectedRevision = 项目列计数器现值。 */
  onExecuteTask?: (taskId: string, expectedRevision: number) => void
  /** W-0142 W42c：写 face 装配（create/update 走 controller——回读纪律由其
   *  承载；refresh = 轮询拉取）。缺席 = W41 只读形（零回归）。 */
  write?: {
    create(input: { expectedRevision: number; subject: string; description?: string; owner?: string; blockedBy?: string[] }): Promise<TaskWriteOutcome>
    update(input: { expectedRevision: number; taskId: string; patch: { subject?: string; description?: string; owner?: string; status?: string } }): Promise<TaskWriteOutcome>
    refresh(): void
  }
}) {
  // 状态机钩子先于条件返（hooks 序纪律——早期返在纯函数之后）。
  const [writeState, setWriteState] = useState<WriteState>(idleWrite)
  const seqRef = useRef(0)
  const tasks = tasksForSession(snapshot, sessionId)
  if (!tasks) return <div role="status">任务清单暂不可用，请重新同步。</div>
  const project = projectList === undefined ? null : projectTasksFor(projectList)
  const execs = executions === undefined ? null : projectExecutionsFor(executions)
  const execRowsFor = (taskId: string): TaskExecutionRow[] =>
    execs !== null && execs !== 'unavailable' && execs !== 'scope_denied' ? execs.get(taskId) ?? [] : []
  const canWrite = write !== undefined && project !== null && project !== 'unavailable'

  const runWrite = (request: { verb: 'create' | 'update'; input: Parameters<typeof write.create>[0] | Parameters<typeof write.update>[0] }, seq: number, state: WriteState): void => {
    if (!write) return
    const p = request.verb === 'create' ? write.create(request.input as Parameters<typeof write.create>[0]) : write.update(request.input as Parameters<typeof write.update>[0])
    void p.then(outcome => {
      const r = resolveWrite(state, seq, outcome)
      setWriteState(r.state)
      if (r.refresh) write.refresh() // 回读纪律——凡已发起写入都回读（轮询拉取）
    })
  }

  const onOp = (op: WriteOp): void => {
    if (!canWrite || write === undefined || project === null || project === 'unavailable') return
    switch (op.type) {
      case 'open-create': setWriteState(openCreate(writeState, project.revision)); break
      case 'open-edit': setWriteState(openEdit(writeState, op.task, project.revision)); break
      case 'field': setWriteState(setField(writeState, op.field, op.value)); break
      case 'toggle-dep': setWriteState(toggleDep(writeState, op.id)); break
      case 'action': {
        if (needsConfirm(op.action)) {
          setWriteState({ kind: 'confirm', action: op.action, taskId: op.task.id, subject: op.task.subject, baseline: project.revision })
        } else {
          const seq = ++seqRef.current
          const status = op.action === 'start' ? 'in_progress' : op.action === 'complete' ? 'completed' : 'pending'
          const { state, request } = submitWrite({ kind: 'confirm', action: op.action, taskId: op.task.id, subject: op.task.subject, baseline: project.revision }, seq)
          setWriteState(state)
          if (request !== null && request.verb === 'update') runWrite(request, seq, state)
          void status
        }
        break
      }
      case 'submit': case 'confirm-go': {
        const seq = ++seqRef.current
        const { state, request } = submitWrite(writeState, seq)
        setWriteState(state)
        if (request !== null) runWrite(request, seq, state)
        break
      }
      case 'dismiss': setWriteState(dismissWrite(writeState)); break
      case 'rebase': setWriteState(rebaseWrite(writeState, project.revision)); break
    }
  }

  const projectSection = project === null
    ? null
    : project === 'unavailable'
      ? <div role="status" data-project-tasks-unavailable>项目任务暂不可用</div>
      : project.tasks.length === 0 && !canWrite
        ? null // virgin 列（revision=0 零任务）零渲染（单形——W41 只读消费零回归；write 在场 = 空列表「新建任务」入口形 SDD）
        : <details className="webcode-task-list webcode-task-project" open data-project-tasks>
          <summary>项目列（CLI/TUI 共列） · 已完成 {project.tasks.filter(t => t.status === 'completed').length}/{project.tasks.length} · revision 计数器 {project.revision}</summary>
          {execs === 'scope_denied' && <div data-task-executions-trust role="status">工作区尚未授信（trust）——执行记录需授信后可见，请在信任对话框授信后重试。</div>}
          {canWrite
            ? <TaskWriteUi state={writeState} tasks={project.tasks} revision={project.revision} onOp={onOp}
                onExecuteTask={onExecuteTask} execRowsFor={execRowsFor} />
            : <ul>
                {project.tasks.map(task => <li key={task.id}>
                  <strong>#{task.id} {task.subject}</strong>
                  <div>
                    {{ pending: '待处理', in_progress: '进行中', completed: '已完成' }[task.status]}
                    {task.owner && <span> · 负责人 {task.owner}</span>}
                  </div>
                  <TaskExecutionNote rows={execRowsFor(task.id)} />
                  {onExecuteTask && <button type="button" data-task-exec-start={task.id} onClick={() => onExecuteTask(task.id, project.revision)}>执行</button>}
                </li>)}
              </ul>}
        </details>
  if (!tasks.length && projectSection === null) return null
  const done = tasks.filter(task => task.status === 'completed').length
  return <>
    {projectSection}
    <details className="webcode-task-list" open>
      <summary>本会话工作任务（只读） · 已完成 {done}/{tasks.length} · revision 快照</summary>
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
