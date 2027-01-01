/**
 * taskWriteModel — 面板任务写状态机纯函数（W-0142 卡 1 W42c；SDD 用户路径
 * 镜像——AskCard buildAskAnswer 同族形：纯函数直测零 React）。
 *
 * - 迁移闭集（SDD 定；CT-08 引擎零强制——宿主 UI 约束承载语义钉形）：
 *   待办→进行中、待办∨进行中→完成、进行中∨已完成→待办。
 * - 完成/重开弹确认（标题、ID、可能触发 Hook 显文——CT-05）；开始直行。
 * - 提交单飞锁（busy 期间零二发）+ seq 迟到过滤（项目、请求序号过滤迟到
 *   响应——SDD W42c）。
 * - conflict 三值（原值=重读列表/当前=currentRevision/我的=draft）+「基于
 *   新版重新编辑」rebase（baseline = 重读后列表 revision——D1 计数器）。
 * - outcome_unknown = 结果未核实：**禁重复提交直到用户看过最新清单**（回读
 *   纪律——dismiss 解除）。
 * - 空 optionals 省略（适配器禁空串 + 禁清空语义——不传 null/默认空串）。
 */

export type ProjectTaskStatus = 'pending' | 'in_progress' | 'completed'
export type TaskAction = 'start' | 'complete' | 'reopen'

/** 宿主帽（subject 帽与面板 label 同源 512；超限明确拒绝）。 */
export const CAPS = { subject: 512, description: 4096, owner: 128 } as const

export function nextStatus(status: ProjectTaskStatus, action: TaskAction): ProjectTaskStatus | null {
  if (action === 'start') return status === 'pending' ? 'in_progress' : null
  if (action === 'complete') return status === 'pending' || status === 'in_progress' ? 'completed' : null
  return status === 'in_progress' || status === 'completed' ? 'pending' : null // reopen
}

export function statusActions(status: ProjectTaskStatus): TaskAction[] {
  if (status === 'pending') return ['start', 'complete']
  if (status === 'in_progress') return ['complete', 'reopen']
  return ['reopen']
}

export function needsConfirm(action: TaskAction): boolean {
  return action !== 'start' // 完成/重开可能触发 Hook（CT-05）——确认；开始直行
}

export interface WriteDraft { subject: string; description: string; owner: string }

/** 非空校验：首个错误字段名（错误聚焦首字段形——键盘可达）or null。 */
export function validateDraft(draft: WriteDraft): 'subject' | 'description' | 'owner' | null {
  if (draft.subject.length < 1 || draft.subject.length > CAPS.subject) return 'subject'
  if (draft.description.length > CAPS.description) return 'description'
  if (draft.owner.length > CAPS.owner) return 'owner'
  return null
}

export type TaskWriteRequest =
  | { verb: 'create'; input: { expectedRevision: number; subject: string; description?: string; owner?: string; blockedBy?: string[] } }
  | { verb: 'update'; input: { expectedRevision: number; taskId: string; patch: { subject?: string; description?: string; owner?: string; status?: string } } }

type ConfirmState = { kind: 'confirm'; action: TaskAction; taskId: string; subject: string; baseline: number }
type DraftState = { kind: 'form'; mode: 'create' | 'edit'; taskId: string | null; draft: WriteDraft; blockedBy: string[]; baseline: number; error?: string }

export type WriteState =
  | { kind: 'idle' }
  | ConfirmState
  | DraftState
  | { kind: 'busy'; seq: number; prev: ConfirmState | DraftState }
  | { kind: 'conflict'; mode: 'create' | 'edit'; taskId: string | null; draft: WriteDraft; blockedBy: string[]; baseline: number; currentRevision: number }
  | { kind: 'unverified' }
  | { kind: 'failed'; code: string; taskId: string | null }

export type WriteOutcome =
  | { state: 'accepted'; taskId: string; revision: number }
  | { state: 'error'; code: 'invalid_request' | 'scope_denied' | 'task_not_found' | 'revision_conflict' | 'hook_rejected' | 'storage_error' | 'unavailable' | 'outcome_unknown'; currentRevision?: number }

export function idleWrite(): WriteState {
  return { kind: 'idle' }
}

const EMPTY_DRAFT: WriteDraft = { subject: '', description: '', owner: '' }

export function openCreate(prev: WriteState, revision: number): DraftState {
  void prev
  return { kind: 'form', mode: 'create', taskId: null, draft: { ...EMPTY_DRAFT }, blockedBy: [], baseline: revision }
}

export function openEdit(prev: WriteState, task: { id: string; subject: string; description: string; owner: string }, revision: number): DraftState {
  void prev
  return { kind: 'form', mode: 'edit', taskId: task.id, draft: { subject: task.subject, description: task.description, owner: task.owner }, blockedBy: [], baseline: revision }
}

export function setField(state: WriteState, field: keyof WriteDraft, value: string): WriteState {
  if (state.kind !== 'form') return state
  return { ...state, error: undefined, draft: { ...state.draft, [field]: value } }
}

export function toggleDep(state: WriteState, id: string): WriteState {
  if (state.kind !== 'form') return state
  const next = state.blockedBy.includes(id) ? state.blockedBy.filter(x => x !== id) : [...state.blockedBy, id] // 去重保序
  return { ...state, blockedBy: next }
}

/** 空 optionals 省略（适配器禁空串 + update 禁清空语义——不传 null/默认空串）。 */
function nonEmptyPatch(draft: WriteDraft): { subject?: string; description?: string; owner?: string } {
  const patch: { subject?: string; description?: string; owner?: string } = {}
  if (draft.subject !== '') patch.subject = draft.subject
  if (draft.description !== '') patch.description = draft.description
  if (draft.owner !== '') patch.owner = draft.owner
  return patch
}

/** 提交（单飞锁 + 校验门）：合法 → busy{seq} + 请求；非法/忙 → 零请求。
 *  confirm 态 = status 迁移请求（baseline = 确认时项目列表 revision）。 */
export function submitWrite(state: WriteState, seq: number): { state: WriteState; request: TaskWriteRequest | null } {
  if (state.kind === 'form') {
    const invalid = validateDraft(state.draft)
    if (invalid !== null) return { state: { ...state, error: invalid }, request: null }
    const next: WriteState = { kind: 'busy', seq, prev: state }
    if (state.mode === 'create') {
      const input: { expectedRevision: number; subject: string; description?: string; owner?: string; blockedBy?: string[] } = { expectedRevision: state.baseline, subject: state.draft.subject }
      if (state.draft.description !== '') input.description = state.draft.description
      if (state.draft.owner !== '') input.owner = state.draft.owner
      if (state.blockedBy.length > 0) input.blockedBy = state.blockedBy
      return { state: next, request: { verb: 'create', input } }
    }
    return { state: next, request: { verb: 'update', input: { expectedRevision: state.baseline, taskId: state.taskId ?? '', patch: nonEmptyPatch(state.draft) } } }
  }
  if (state.kind === 'confirm') {
    const status: ProjectTaskStatus = state.action === 'complete' ? 'completed' : state.action === 'reopen' ? 'pending' : 'in_progress'
    return {
      state: { kind: 'busy', seq, prev: state },
      request: { verb: 'update', input: { expectedRevision: state.baseline, taskId: state.taskId, patch: { status } } },
    }
  }
  return { state, request: null } // busy/unverified/failed/conflict/idle = 单飞锁零二发
}

/** 响应收敛（seq 迟到过滤 + 分态）；refresh = 凡已发起写入都回读（accepted/
 *  outcome_unknown/hook_rejected【CT-05 可能已落盘】）。conflict 不自动回读
 *  （用户先看三值——rebase 显式）。 */
export function resolveWrite(state: WriteState, seq: number, outcome: WriteOutcome): { state: WriteState; refresh: boolean } {
  if (state.kind !== 'busy' || state.seq !== seq) return { state, refresh: false } // 迟到弃置（项目请求序号过滤）
  const prev = state.prev
  if (outcome.state === 'accepted') return { state: idleWrite(), refresh: true }
  const draft = prev.kind === 'form' ? prev.draft : EMPTY_DRAFT
  const blockedBy = prev.kind === 'form' ? prev.blockedBy : []
  const mode = prev.kind === 'form' ? prev.mode : 'create'
  const { taskId, baseline } = prev
  switch (outcome.code) {
    case 'revision_conflict':
      return {
        state: { kind: 'conflict', mode, taskId, draft, blockedBy, baseline, currentRevision: outcome.currentRevision ?? -1 },
        refresh: false,
      }
    case 'outcome_unknown':
      return { state: { kind: 'unverified' }, refresh: true } // 结果未核实——必回读（禁重复提交直到看过最新清单）
    case 'hook_rejected':
      return { state: { kind: 'failed', code: outcome.code, taskId }, refresh: true } // CT-05：可能已落盘——核对实际结果
    default:
      return { state: { kind: 'failed', code: outcome.code, taskId }, refresh: false } // 宿主前置面（未发起/拒绝）
  }
}

/** 「基于新版重新编辑」：conflict → form，baseline = 重读后列表 revision
 *  （D1 计数器——非会话摘要哈希），draft 保留（我的改动不丢）。 */
export function rebaseWrite(state: WriteState, newListRevision: number): WriteState {
  if (state.kind !== 'conflict') return state
  return { kind: 'form', mode: state.mode, taskId: state.taskId, draft: state.draft, blockedBy: state.blockedBy, baseline: newListRevision }
}

/** 收口（用户看过最新清单/放弃表单/关闭确认）。 */
export function dismissWrite(state: WriteState): WriteState {
  void state
  return idleWrite()
}
