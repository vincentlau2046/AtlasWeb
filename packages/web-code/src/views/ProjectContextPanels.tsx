// W47 首卡 T4（工单 v1.0 §2——CD2 changes + CX0 只读投影消费面）。
// 分域（裁②终裁形）：changes/goal/usage = 会话域块族（Composer 挂载，
// sessionId 系）；context/plugins/skills/hooks = 设置面「项目上下文」tab
// （mcp tab 同族——能力清单域归设置壳）。
// 技能锚：color-not-only（双源 icon+text 双通道）/empty-states/null+unavailable
// 诚实显文（CX-06 禁伪造零值）/field-grouping/progressive-disclosure。
import { useEffect, useState } from 'react'

async function postCli(workspaceId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch('/execution/projcli', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId, ...body }),
  })
  const value = await res.json() as Record<string, unknown>
  if (!res.ok) {
    const message = typeof value.message === 'string' ? value.message : ''
    throw new Error(res.status === 503 ? `通道暂不可用，可重试。${message}` : `请求形态无法执行（不可重试）。${message}`)
  }
  return value
}

const SOURCES: Record<string, { label: string; hint: string }> = {
  tool_checkpoint: { label: '检查点', hint: 'Atlas 工具文件变更' },
  git_worktree: { label: '工作树', hint: 'Git 工作区变更' },
}

// ── CD2：changes list（会话域块族）────────────────────────────
export interface ChangeItem { path?: string; source?: string }
export function gateChanges(value: Record<string, unknown>): ChangeItem[] {
  if (!Array.isArray(value.items)) return []
  return value.items.filter((it): it is ChangeItem => {
    if (typeof it !== 'object' || it === null) return false
    const rec = it as Record<string, unknown>
    return typeof rec.source === 'string' && (rec.source === 'tool_checkpoint' || rec.source === 'git_worktree')
  })
}

export function ChangesPanel({ workspaceId, revision }: { workspaceId: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<ChangeItem[] | undefined>()
  const [error, setError] = useState<string>()
  const [businessError, setBusinessError] = useState<string>()
  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    setItems(undefined); setError(undefined); setBusinessError(undefined)
    postCli(workspaceId, { domain: 'changes', verb: 'list' })
      .then(value => {
        if (abort.signal.aborted) return
        // D6 业务形（rc0 error 字段——非 Git not_git_repo 闭集）→ 专面显文。
        if (typeof value.error === 'string') { setItems([]); setBusinessError(value.error); return }
        setItems(gateChanges(value))
      })
      .catch((e: Error) => { if (!abort.signal.aborted) setError(e.message) })
    return () => abort.abort()
  }, [workspaceId, open, revision])
  return (
    <details className='webcode-changes-panel' data-exec-changes-block onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>工作区变更</summary>
      {error !== undefined && <p role='alert' data-changes-error>{error}</p>}
      {businessError !== undefined && <p data-changes-business={businessError}>变更读取：{businessError === 'not_git_repo' ? '本工作区不是 Git 仓库，无法列出工作树变更。' : businessError}</p>}
      {items !== undefined && businessError === undefined && items.length === 0 && <p data-changes-empty>本工作区暂无变更记录。</p>}
      {items !== undefined && items.length > 0 && (
        <ul data-changes-list>
          {items.map((item, i) => {
            const source = item.source !== undefined ? SOURCES[item.source] : undefined
            return (
              <li key={i} data-change-source={item.source}>
                {source !== undefined && <span data-change-source-badge>{source.label}</span>}
                {source !== undefined && <small>{source.hint}</small>}
              </li>
            )
          })}
        </ul>
      )}
    </details>
  )
}

// ── CX0d：memory（T5——只读 list/get + CAS 变更 create|update|delete）──
export interface MemoryItem { path: string; revision: string }
export function gateMemoryList(value: Record<string, unknown>): MemoryItem[] {
  if (!Array.isArray(value.items)) return []
  return value.items.filter((it): it is MemoryItem => {
    if (typeof it !== 'object' || it === null) return false
    const rec = it as Record<string, unknown>
    return typeof rec.path === 'string' && typeof rec.revision === 'string' && rec.revision.startsWith('sha256:')
  })
}


export function MemoryPanel({ workspaceId }: { workspaceId: string }) {
  const [scope, setScope] = useState<'project' | 'user'>('project')
  const [items, setItems] = useState<MemoryItem[] | undefined>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<{ verb: 'create' | 'update' | 'delete'; path: string; content: string; revision: string | null }>()
  const reload = (signal: AbortController): void => {
    postCli(workspaceId, { domain: 'memory', verb: 'list', scope })
      .then(value => { if (!signal.signal.aborted) setItems(gateMemoryList(value)) })
      .catch((e: Error) => { if (!signal.signal.aborted) setError(e.message) })
  }
  useEffect(() => {
    const abort = new AbortController()
    setItems(undefined); setError(undefined); setForm(undefined); setNotice(undefined)
    reload(abort)
    return () => abort.abort()
  }, [workspaceId, scope])
  async function submit(): Promise<void> {
    if (!form) return
    setBusy(true); setError(undefined); setNotice(undefined)
    try {
      const input: Record<string, unknown> = { path: form.path, confirmed: true, expected_revision: form.revision }
      if (form.verb !== 'delete') input.content = form.content
      await postCli(workspaceId, { domain: 'memory', verb: form.verb, scope, input })
      setNotice(`${form.verb} 完成。`)
      setForm(undefined)
      reload(new AbortController())
    } catch (e) {
      // D6 业务形（rc0 error 字段）= CAS 冲突/路径校验失败显文——就近就地。
      setError((e as Error).message)
    } finally { setBusy(false) }
  }
  return (
    <section data-context-memory>
      <strong>记忆（CAS 变更）</strong>
      <div data-memory-scope-toggle>
        <button type='button' data-memory-scope='project' aria-pressed={scope === 'project'} onClick={() => setScope('project')}>项目</button>
        <button type='button' data-memory-scope='user' aria-pressed={scope === 'user'} onClick={() => setScope('user')}>用户</button>
      </div>
      {error !== undefined && <p role='alert' data-memory-error>{error}</p>}
      {notice !== undefined && <p role='status' data-memory-notice>{notice}</p>}
      {items !== undefined && items.length === 0 && <p data-memory-empty>此范围暂无记忆文件。</p>}
      {items !== undefined && items.length > 0 && <ul data-memory-list>
        {items.map(item => (
          <li key={item.path} data-memory-item={item.path}>
            <code dir='ltr'>{item.path}</code>
            <button type='button' disabled={busy} data-memory-edit={item.path}
              onClick={() => setForm({ verb: 'update', path: item.path, content: '', revision: item.revision })}>编辑</button>
            <button type='button' disabled={busy} data-memory-delete={item.path}
              onClick={() => setForm({ verb: 'delete', path: item.path, content: '', revision: item.revision })}>删除</button>
          </li>
        ))}
      </ul>}
      {form !== undefined && (
        <form data-memory-form={form.verb} onSubmit={event => { event.preventDefault(); void submit() }}>
          <strong>{{ create: '新建记忆', update: '更新记忆', delete: '删除记忆' }[form.verb]}</strong>
          {form.verb === 'create' && <label>路径<input data-memory-input-path value={form.path} onChange={e => setForm({ ...form, path: e.currentTarget.value })} required /></label>}
          {form.verb !== 'delete' && <label>内容（markdown）<textarea data-memory-input-content value={form.content} onChange={e => setForm({ ...form, content: e.currentTarget.value })} rows={6} /></label>}
          <small>{`CAS 提交：expected_revision = ${form.revision ?? 'null（新建要求文件不存在）'}`}</small>
          <div className='webcode-context-actions'>
            <button type='button' data-memory-form-cancel disabled={busy} onClick={() => setForm(undefined)}>取消</button>
            <button type='submit' data-memory-submit disabled={busy || form.verb !== 'delete' && form.content.length === 0}>
              {form.verb === 'create' ? '创建' : form.verb === 'update' ? '更新' : '确认删除'}
            </button>
          </div>
        </form>
      )}
      <button type='button' data-memory-new disabled={busy || form !== undefined} onClick={() => setForm({ verb: 'create', path: '', content: '', revision: null })}>新建记忆</button>
    </section>
  )
}

// ── CX0a/c：goal + usage（会话域块族——sessionId 系）──────────
const MEMORY_MUTATE_VERBS = new Set(['create', 'update', 'delete'])
export interface GoalView { state?: string; condition?: string; session_id?: string }
export interface UsageView {
  input_tokens?: number | null; output_tokens?: number | null
  cache_read_tokens?: number | null; cost_usd?: number | null
  estimated?: boolean; source?: string; session_id?: string
}
export function gateGoal(value: Record<string, unknown>): GoalView {
  const state = value.state
  return {
    state: state === 'none' || state === 'armed' || state === 'cleared' ? state : undefined,
    condition: typeof value.condition === 'string' && value.condition.length <= 4096 ? value.condition : undefined,
    session_id: typeof value.session_id === 'string' ? value.session_id : undefined,
  }
}
export function gateUsage(value: Record<string, unknown>): UsageView {
  const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null
  return {
    input_tokens: num(value.input_tokens), output_tokens: num(value.output_tokens),
    cache_read_tokens: num(value.cache_read_tokens), cost_usd: num(value.cost_usd),
    estimated: value.estimated === true, source: typeof value.source === 'string' ? value.source : undefined,
    session_id: typeof value.session_id === 'string' ? value.session_id : undefined,
  }
}

// 用量卡渲染面（纯组件 seam——fetched 形与失败 fallback 形同路渲染，
// 输入恒经 gateUsage；裸 {} 不得崩——live 0.1.51 ④实测课）。
export function UsageFace({ usage }: { usage: UsageView }) {
  return (
    <div data-context-usage>
      <strong>用量</strong>
      <span data-usage-estimated={usage.estimated ? 'true' : 'false'}>
        {usage.estimated ? '估算值' : '未知（不伪造数值）'}
      </span>
      <span data-usage-source={usage.source ?? 'unknown'}>{usage.source ?? '来源未报告'}</span>
      {usage.input_tokens != null && <span data-usage-input>{`输入 ${usage.input_tokens}`}</span>}
      {usage.output_tokens != null && <span data-usage-output>{`输出 ${usage.output_tokens}`}</span>}
      {usage.cost_usd != null && <span data-usage-cost>{`费用约 $${usage.cost_usd.toFixed(4)}`}</span>}
    </div>
  )
}

export function SessionContextPanel({ workspaceId, sessionId, revision }: { workspaceId: string; sessionId: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [goal, setGoal] = useState<GoalView | undefined>()
  const [usage, setUsage] = useState<UsageView | undefined>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    setGoal(undefined); setUsage(undefined); setError(undefined)
    postCli(workspaceId, { domain: 'goal', verb: 'read', sessionId })
      .then(value => { if (!abort.signal.aborted) setGoal(gateGoal(value)) })
      .catch(() => { if (!abort.signal.aborted) setGoal(gateGoal({})) }) // fallback 恒经 gate（live 课：裸形穿守卫崩 slot）
    postCli(workspaceId, { domain: 'usage', verb: 'read', sessionId })
      .then(value => { if (!abort.signal.aborted) setUsage(gateUsage(value)) })
      .catch(() => { if (!abort.signal.aborted) setUsage(gateUsage({})) }) // fallback 恒经 gate（live 课：裸形穿守卫崩 slot）
    return () => abort.abort()
  }, [workspaceId, sessionId, open, revision])
  const goalFace = goal?.state === 'armed' ? '进行中' : goal?.state === 'cleared' ? '已完成' : goal?.state === 'none' ? '无目标' : '未知'
  return (
    <details className='webcode-context-panel' data-exec-context-block onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>会话上下文 · 目标与用量</summary>
      {error !== undefined && <p role='alert' data-context-error>{error}</p>}
      {open && goal !== undefined && (
        <div data-context-goal>
          <strong>目标</strong>
          <span data-goal-state={goal.state ?? 'unknown'}>{goalFace}</span>
          {goal.condition !== undefined && <p data-goal-condition>{goal.condition}</p>}
        </div>
      )}
      {open && usage !== undefined && <UsageFace usage={usage} />}
    </details>
  )
}

// ── CX0b/e：context + plugins/skills/hooks（设置面 tab）────────
export interface ProjectionRow {
  id?: string; display_name?: string; version?: string | null
  source?: string; scope?: string; enabled?: boolean; effective?: boolean
  permissions?: string[]; error?: string | null; description?: string | null
  event?: string; matcher?: string | null; command_kind?: string; command_preview?: string
}
export function gateProjection(value: Record<string, unknown>): { rows: ProjectionRow[]; partial: Array<{ id: string; code: string }> } {
  const rows = Array.isArray(value.items)
    ? value.items.filter((it): it is ProjectionRow => typeof it === 'object' && it !== null && typeof (it as Record<string, unknown>).id === 'string')
    : []
  const partial = Array.isArray(value.partial_errors)
    ? value.partial_errors.filter((p): p is { id: string; code: string } =>
      typeof p === 'object' && p !== null && typeof (p as Record<string, unknown>).id === 'string' && typeof (p as Record<string, unknown>).code === 'string')
    : []
  return { rows, partial }
}
export function gateContextValue(value: Record<string, unknown>): { used: number | null; percent: number | null; estimation: string } {
  const num = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null
  return {
    used: num(value.used_tokens), percent: num(value.percent),
    estimation: typeof value.estimation === 'string' ? value.estimation : 'unavailable',
  }
}

const sourceLabels: Record<string, string> = {
  user: '用户', project: '项目', local: '本地', policy: '策略', plugin: '插件', builtin: '内置', unknown: '未报告',
}

export function ProjectionTable({ title, domain, rows, partial }: { title: string; domain: string; rows: ProjectionRow[]; partial: Array<{ id: string; code: string }> }) {
  return (
    <section data-context-projection={domain}>
      <strong>{title}{partial.length > 0 && <span data-projection-partial>{`（${partial.length} 条局部失败）`}</span>}</strong>
      {rows.length === 0 && partial.length === 0 && <p data-projection-empty>无记录。</p>}
      {rows.length > 0 && <ul data-projection-list>
        {rows.map(row => (
          <li key={row.id} data-projection-row={row.id} data-enabled={row.enabled ? 'true' : 'false'}>
            <span>{row.display_name ?? row.id}</span>
            <small>{[row.version, sourceLabels[row.source ?? ''] ?? row.source, sourceLabels[row.scope ?? ''] ?? row.scope].filter(Boolean).join(' · ')}</small>
            {row.error !== undefined && row.error !== null && <small data-projection-error>{row.error}</small>}
          </li>
        ))}
      </ul>}
      {partial.map(p => <p key={p.id} data-projection-partial-error>{`${p.id}：${p.code}`}</p>)}
    </section>
  )
}

export function ProjectContextPanel({ workspaceId, transport }: { workspaceId: string; transport: Pick<import('../execution/executionController').ExecutionTransport, 'post'> }) {
  const [context, setContext] = useState<{ used: number | null; percent: number | null; estimation: string }>()
  const [projections, setProjections] = useState<Record<string, { rows: ProjectionRow[]; partial: Array<{ id: string; code: string }> }>>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    const abort = new AbortController()
    setError(undefined)
    void transport.post('/execution/projcli', { workspaceId, domain: 'context', verb: 'read' })
      .then(({ status, body }) => { if (!abort.signal.aborted && status === 200 && body) setContext(gateContextValue(body as Record<string, unknown>)) })
      .catch(() => { if (!abort.signal.aborted) setError('项目上下文读取失败。') })
    for (const domain of ['plugins', 'skills', 'hooks'] as const) {
      void transport.post('/execution/projcli', { workspaceId, domain, verb: 'read' })
        .then(({ status, body }) => {
          if (abort.signal.aborted || status !== 200 || !body) return
          setProjections(prev => ({ ...prev, [domain]: gateProjection(body as Record<string, unknown>) }))
        })
        .catch(() => { if (!abort.signal.aborted) setError('能力清单读取失败。') })
    }
    return () => abort.abort()
  }, [workspaceId, transport])
  return (
    <section aria-label='项目上下文' data-context-workspace={workspaceId}>
      {error !== undefined && <p role='alert' data-context-panel-error>{error}</p>}
      <section data-context-runtime>
        <strong>运行上下文</strong>
        {context === undefined
          ? <p data-context-loading>正在读取……</p>
          : <p data-context-tokens data-context-estimation={context.estimation}>
            {context.estimation === 'unavailable' && context.used === null
              ? '用量未知（引擎未报告——不伪造数值）。'
              : `${context.used ?? 0} tokens${context.percent !== null ? ` · ${context.percent}%` : ''}`}
          </p>}
      </section>
      <ProjectionTable title='插件' domain='plugins' rows={projections?.plugins?.rows ?? []} partial={projections?.plugins?.partial ?? []} />
      <ProjectionTable title='技能' domain='skills' rows={projections?.skills?.rows ?? []} partial={projections?.skills?.partial ?? []} />
      <ProjectionTable title='Hooks' domain='hooks' rows={projections?.hooks?.rows ?? []} partial={projections?.hooks?.partial ?? []} />
      <MemoryPanel workspaceId={workspaceId} />
      <p data-context-unsupported>插件安装/市场、goal 变更、Hook 开关：本面板为只读投影，相关操作请使用 AtlasCode CLI。</p>
    </section>
  )
}
