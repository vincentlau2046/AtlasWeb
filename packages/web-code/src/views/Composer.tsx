import { File as FileIcon, PaperPlaneRight, Plus } from '@phosphor-icons/react'
import { PermissionRules } from './PermissionRules'
import type { PermissionSelection } from '../execution/permissionMode'
// B 附表 §3 —— 执行面对话输入区：输入 + 排队区（QueueList）+ 待批卡
// （ApprovalCard）+ settled 展示（actorId 取自 approval.settled 事件）。
// gate：probe ≠ ready 时零渲染（合同 §10：能力关闭 = 纯只读，不是
// disabled 占位）。
// W-UPLOAD-1 T3：附件面——attach 钮（28×28 复制钮家族对齐 + aria-label
// 「附加文件」+ keyboard 可达）→ file picker；paste-image 腿（image blob
// → 上传注入，文本粘贴零截获 §5-10）；chips（图像缩略图 objectURL /
// ext 徽标 + name + size；移除钮 28px 视觉 + padding ≥44px 触点等效
// §5-9）；上传中 spinner + 发送 disabled；错误 chip 内联文案 + 可移除
// 重传。提交 = text + ready rels 随 body，成功 chips 清空（盘面文件保留
// §5-6）。upload 注入缺省 = 附件面零渲染（只读宿主 fail-closed 同族）。
import { useEffect, useId, useRef, useState } from 'react'
import { observeComposition } from '@atlasweb/web-primitives'
import { QueueList } from './QueueList.tsx'
import { ApprovalCard, ApprovalDenials, AutoFailureDiagnostics, type ApprovalCardDecision } from './ApprovalCard.tsx'
import { autoDiagnosticFace, permissionLabels } from '../execution/permissionMode.ts'
import type { ExecutionPhase, ExecutionStatusModel } from '../execution/executionController.ts'

/** 上传注入契约：index.tsx 装配 /api/upload 面（workspace 解析 + cookie 同源）。 */
export interface UploadedAttachment {
  rel: string
  name: string
  size: number
  kind: 'image' | 'text' | 'pdf'
}
export type AttachmentUploader = (file: File) => Promise<UploadedAttachment>

/** chip 状态机：uploading → ready（rel 在手）/ error（内联文案 + 重传）。 */
interface Chip {
  key: string
  name: string
  size: number
  objectUrl?: string
  status: 'uploading' | 'ready' | 'error'
  rel?: string
  errorText?: string
  file?: File
}

export interface TaskDraft {
  references?: string[]
  pendingSteer?: { turnId: string; id: string; text: string }
  text: string
  attachments?: Pick<Chip, "key" | "name" | "size" | "rel">[]
}

export const approvalLabels = {
  approved: '已允许执行', denied: '已拒绝', expired: '已过期', voidedByCancel: '已取消',
} as const

export interface ComposerProps {
  modelControl?: React.ReactNode
  modelUnavailable?: boolean
  draft?: TaskDraft
  phase: ExecutionPhase
  queue: ExecutionStatusModel['queue']
  disconnected?: boolean
  steeringAvailable?: boolean
  autoAvailable?: boolean
  autoReason?: string
  autoDiagnostic?: { configured: boolean; modelRef: string | null; credentialStatus: string }
  bypassAvailable?: boolean
  permissionStatus?: string
  rulesAvailable?: boolean
  approvalScope?: { workspaceId: string; sessionId: string }
  pendingApprovals: ExecutionStatusModel['pendingApprovals']
  settledApprovals: ExecutionStatusModel['settledApprovals']
  /** W43e：计划臂按请求身份归并投影 + 决定在途态（计划卡消费）。 */
  planArms?: ExecutionStatusModel['planArms']
  planDecisions?: ExecutionStatusModel['planDecisions']
  onLoadPlanArm?: (approvalId: string) => void
  /** W43 卡 3：观测权限模式（分界判据显文——非模式名静态推断源）。 */
  modeLabel?: string
  /** 命令面拒绝明示（status.error；probe 失败走 phase='error' 零渲染，不可达此处）。 */
  commandError?: { code: string; message: string }
  hasReview?: boolean
  /**
   * W-USE-3 T4（S4）：编辑预填（代际键控——generation 变更才覆写输入并聚焦；
   * 同代际重渲染不覆写用户编辑）。缺省 = 无预填形。
   */
  prefill?: { text: string; generation: number; revealDraft?: boolean }
  /** W-UPLOAD-1 T3：附件随回合提交（ready rels；无附件 = 二参不传，wire 原形）。 */
  onSubmit: (text: string, attachments?: string[], permission?: PermissionSelection) => void | Promise<void>
  onCancel?: (turnId: string) => void
  onRemove: (turnId: string) => void
  onDecide: (approvalId: string, decision: ApprovalCardDecision) => void
  /** W-UPLOAD-1 T3：上传注入；缺省 = 附件面零渲染（只读宿主）。 */
  upload?: AttachmentUploader
  /** W3 会话级权限受控桥（缺省 = 旧本地形零回归）。 */
  permissionValue?: string
  bypassEnabled?: boolean
  /** T06-B 显示单源化：bind 后引擎回执未达（未确认窗）——按低权限呈现 + 明示面。 */
  permissionUnconfirmed?: boolean
  onPermissionSelect?: (mode: string) => void
  onBypassConfirm?: () => void
  onBypassExit?: () => void
  authorizationRevision?: number
  draftKey?: string
}

/** W4-S2：保存失败前因文案（与执行状态分列的前件）。 */
function saveRuleCause(error?: string): string {
  if (error === 'expired') return '审批已过期，规则未保存。请重新发起请求。'
  if (error === 'stale') return '规则列表已变化，本次操作可能已执行。未保存新规则。'
  if (error === 'already_consumed') return '该审批已处理，请勿重复提交。'
  if (error === undefined) return '连接中断。'
  return '未确认规则保存成功。'
}

/** W4-S2：保存失败与本次执行状态分列（工单 §W4-4——失败反馈恒携执行
 *  状态行；未知 = 明示未知，禁推断模式失效）。 */
const decisionLabels = new Map([
  ['approved', '已允许执行'], ['denied', '已拒绝'], ['expired', '已过期'], ['voidedByCancel', '已取消'],
])

export function saveRuleFailureMessage(error: string | undefined, decision?: string): string {
  const state = decision !== undefined ? decisionLabels.get(decision) ?? '未知' : '未知'
  return `${saveRuleCause(error)}本次执行状态：${state}。`
}

export function Composer({ modelControl, modelUnavailable, draft, phase, queue, disconnected, steeringAvailable, autoAvailable, autoReason, autoDiagnostic, bypassAvailable, permissionStatus, rulesAvailable, approvalScope, pendingApprovals, settledApprovals, planArms, planDecisions, onLoadPlanArm, modeLabel, commandError, hasReview, prefill, onSubmit, onCancel, onRemove, onDecide, upload, permissionValue, bypassEnabled, permissionUnconfirmed, authorizationRevision, draftKey, onPermissionSelect, onBypassConfirm, onBypassExit }: ComposerProps) {
  const [ruleBusy, setRuleBusy] = useState<string>()
  const [ruleMessage, setRuleMessage] = useState('')
  const [ruleRevision, setRuleRevision] = useState(0)

  const workspaceId = approvalScope?.workspaceId
  const sessionId = approvalScope?.sessionId
  const turnId = queue.runningTurnId
  const scopeKey = JSON.stringify([workspaceId, sessionId, turnId])
  const [readySteer, setReadySteer] = useState<string>()
  useEffect(() => {
    if (!steeringAvailable || !workspaceId || !sessionId || !turnId || disconnected) return
    const query = new URLSearchParams({ workspaceId, sessionId, turnId })
    const request = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function check() {
      try {
        const response = await fetch('/execution/steer?' + query, { signal: request.signal })
        const result = response.ok ? await response.json() : undefined
        if (!request.signal.aborted && result?.ready) {
          setReadySteer(scopeKey)
          return
        }
      } catch { /* The execution status displays connection errors. */ }
      if (!request.signal.aborted) timer = setTimeout(check, 500)
    }
    void check()
    return () => { request.abort(); clearTimeout(timer) }
  }, [steeringAvailable, workspaceId, sessionId, turnId, disconnected, scopeKey])

  const steering = steeringAvailable && !disconnected && readySteer === scopeKey && workspaceId && sessionId && turnId
    ? { turnId, send: (text: string, requestId: string, signal: AbortSignal) =>
        steerTurn({ workspaceId, sessionId, turnId, requestId, text }, signal) }
    : undefined

  async function saveRule(approvalId: string, scope: 'session' | 'workspace') {
    if (!approvalScope || ruleBusy) return
    setRuleBusy(approvalId)
    setRuleMessage('')
    try {
      const result = await fetch('/execution/approval-save', { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...approvalScope, approvalId, scope, confirmed: true, workspaceConfirmed: scope === 'workspace' }) })
      const body = await result.json()
      if (body.state === 'committed') { setRuleMessage('规则已保存。'); return }
      // W4-S2：失败面与执行状态分列——本次审批的结算态随行（未知 = 明示）。
      const settled = settledApprovals.find(entry => entry.approvalId === approvalId)
      setRuleMessage(saveRuleFailureMessage(body.error as string | undefined, settled?.decision))
    } catch {
      const settled = settledApprovals.find(entry => entry.approvalId === approvalId)
      setRuleMessage(saveRuleFailureMessage(undefined, settled?.decision))
    }
    finally { setRuleBusy(undefined); setRuleRevision(value => value + 1) }
  }
  // probe=off / disabled / error / probing → 零渲染（执行面不存在，非禁用态）。
  if (phase !== 'ready') return null
  return (
    <div className='webcode-exec-composer' data-exec-composer>
      <QueueList runningTurnId={onCancel ? queue.runningTurnId : null} onCancel={onCancel} queuedTurnIds={queue.queuedTurnIds} scope={approvalScope} disconnected={disconnected} onRemove={onRemove} />
      {pendingApprovals.map(approval => (
        <ApprovalCard key={approval.approvalId} approvalId={approval.approvalId} turnId={approval.turnId} toolName={approval.toolName} path={approval.path} previewUrl={approvalScope && !approval.path ? '/execution/approval-preview?' + new URLSearchParams({ ...approvalScope, approvalId: approval.approvalId }) : undefined} disabled={disconnected} ruleBusy={ruleBusy === approval.approvalId}
          planArm={planArms?.[approval.approvalId]} planDecision={planDecisions?.[approval.approvalId]} onLoadPlanArm={onLoadPlanArm} modeLabel={modeLabel}
          workspaceId={approvalScope?.workspaceId} sessionId={approvalScope?.sessionId}
          settledDecision={settledApprovals.find(entry => entry.approvalId === approval.approvalId && (entry.decision === 'approved' || entry.decision === 'denied'))?.decision as 'approved' | 'denied' | undefined}
          onSaveRule={rulesAvailable ? scope => { void saveRule(approval.approvalId, scope) } : undefined} onDecide={onDecide} />
      ))}
      {(approvalScope || settledApprovals.length > 0) && <details className="session-tools">
        <summary>执行记录{settledApprovals.length > 0 && ` · ${settledApprovals.length} 项审批`}</summary>
        <div className="session-tools-body">
        {approvalScope && <ApprovalDenials workspaceId={approvalScope.workspaceId} sessionId={approvalScope.sessionId} revision={pendingApprovals.length + settledApprovals.length} />}
        {approvalScope && <AutoFailureDiagnostics workspaceId={approvalScope.workspaceId} sessionId={approvalScope.sessionId} revision={pendingApprovals.length + settledApprovals.length} />}
        {settledApprovals.length > 0 && <details className="approval-history">
          <summary>审批记录 · {settledApprovals.length} 项</summary>
          {settledApprovals.map(entry => (
          <div className='webcode-exec-settled' key={entry.approvalId} data-exec-settled={entry.approvalId}>
            {entry.toolName && <>{entry.toolName} · </>}{entry.path && <><code>{entry.path}</code> · </>}
            {approvalLabels[entry.decision]}
            <small> · {entry.actorId} · {new Date(entry.timestamp).toLocaleTimeString()}</small>
          </div>
          ))}
        </details>}
        {rulesAvailable && approvalScope && <PermissionRules workspaceId={approvalScope.workspaceId} revision={ruleRevision}/>}
        </div>
      </details>}
      {commandError !== undefined && (
        <div className='webcode-exec-command-error' data-exec-error role='alert'>
          {commandError.code === 'staleReview' ? '文件版本已改变，请在交付面板重新选行。'
            : commandError.code === 'queueChanged' ? '此消息已离开队列，请查看当前执行状态。'
            : commandError.code === 'reviewUnavailable' ? '此评审意见当前不可提交，请在交付面板查看状态。'
            : <>操作失败，请检查连接后重试。<details><summary>错误详情</summary>{commandError.message}</details></>}
        </div>
      )}
      {ruleMessage && <div role="status">{ruleMessage}</div>}
      <ComposerInput modelControl={modelControl} modelUnavailable={modelUnavailable} autoAvailable={autoAvailable} autoReason={autoReason} autoDiagnostic={autoDiagnostic} bypassAvailable={bypassAvailable} permissionStatus={permissionStatus} disabled={disconnected} draft={draft} hasReview={hasReview} onSubmit={onSubmit} prefill={prefill} upload={upload} workspaceId={approvalScope?.workspaceId} steering={steering} steeringSession={approvalScope?.sessionId}
        permissionValue={permissionValue} bypassEnabled={bypassEnabled} permissionUnconfirmed={permissionUnconfirmed} authorizationRevision={authorizationRevision} draftKey={draftKey} onPermissionSelect={onPermissionSelect} onBypassConfirm={onBypassConfirm} onBypassExit={onBypassExit} />
    </div>
  )
}

type SteeringResult = { state: string; reason?: string }

async function waitForSteer(query: URLSearchParams, signal: AbortSignal, result?: SteeringResult): Promise<SteeringResult> {
  let unavailable = 0
  while (!signal.aborted) {
    if (result?.state && result.state !== 'queued' && result.state !== 'accepted') return result
    await new Promise(resolve => setTimeout(resolve, 500))
    if (signal.aborted) break
    try {
      const response = await fetch('/execution/steer?' + query, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]),
      })
      const receipt = response.ok ? await response.json() : undefined
      if (receipt?.state) {
        result = receipt
        unavailable = 0
        continue
      }
      if (receipt?.ready === false) break
    } catch { /* Keep checking the existing request rather than resending it. */ }
    if (++unavailable >= 8) break
  }
  return { state: 'unknown' }
}

async function steerTurn(request: {
  workspaceId: string; sessionId: string; turnId: string; requestId: string; text: string
}, signal: AbortSignal): Promise<SteeringResult> {
  const { text: _text, ...scope } = request
  const query = new URLSearchParams(scope)
  let result: SteeringResult | undefined
  try {
    const response = await fetch('/execution/steer', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    })
    result = await response.json()
  } catch { /* The response might have been lost after the process received the request. */ }
  return waitForSteer(query, signal, result)
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function extLabel(name: string): string {
  const dot = name.lastIndexOf('.')
  const ext = dot > -1 ? name.slice(dot + 1) : ''
  return (ext.length > 0 ? ext : 'file').toUpperCase().slice(0, 4)
}

export function ComposerInput({ modelControl, modelUnavailable, onSubmit, prefill, upload, workspaceId, steering, steeringSession, first = false, disabled = false, draft, hasReview = false, autoAvailable, autoReason, autoDiagnostic, bypassAvailable, permissionStatus, permissionValue = 'default', bypassEnabled = false, permissionUnconfirmed, authorizationRevision, draftKey, onPermissionSelect, onBypassConfirm, onBypassExit }: {
  modelControl?: React.ReactNode
  modelUnavailable?: boolean
  first?: boolean
  autoAvailable?: boolean
  autoReason?: string
  autoDiagnostic?: { configured: boolean; modelRef: string | null; credentialStatus: string }
  bypassAvailable?: boolean
  permissionStatus?: string
  disabled?: boolean
  draft?: TaskDraft
  onSubmit: (text: string, attachments?: string[], permission?: PermissionSelection) => void | Promise<void>
  prefill?: { text: string; generation: number; revealDraft?: boolean }
  hasReview?: boolean
  upload?: AttachmentUploader
  workspaceId?: string
  steeringSession?: string
  steering?: { turnId: string; send: (text: string, requestId: string, signal: AbortSignal) => Promise<SteeringResult> }
  /** W3 会话级权限选择（受控——宿主态，模型类失败零复位；缺省 = 旧本地形零回归）。 */
  permissionValue?: string
  bypassEnabled?: boolean
  /** T06-B 显示单源化：bind 后引擎回执未达（未确认窗）——低权限呈现 + 明示面。 */
  permissionUnconfirmed?: boolean
  onPermissionSelect?: (mode: string) => void
  onBypassConfirm?: () => void
  onBypassExit?: () => void
  authorizationRevision?: number
  draftKey?: string
}) {
  // 挂载初值 = prefill 本体（SSR renderToString 无 effect 路径——初值形让
  // 预填在首渲染即真）；后续代际由 effect 续写。
  const [text, setText] = useState(prefill?.text ?? draft?.text ?? '')
  const [chips, setChips] = useState<Chip[]>(() => draft?.attachments?.map(item => ({ ...item, status: 'ready' })) ?? [])
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const [pending, setPending] = useState(false)
  const [steerMessage, setSteerMessage] = useState('')
  const [steerSending, setSteerSending] = useState(false)
  const steerRequest = useRef<AbortController>()
  const repeatsSteer = steerSending && draft?.pendingSteer?.text === text
  useEffect(() => {
    const attempt = draft?.pendingSteer
    if (!draft || !attempt || !workspaceId || !steeringSession) {
      setSteerSending(false)
      setSteerMessage('')
      return
    }
    const request = new AbortController()
    setSteerSending(true)
    setSteerMessage('正在等模型接收补充指令…')
    const query = new URLSearchParams({ workspaceId, sessionId: steeringSession,
      turnId: attempt.turnId, requestId: attempt.id })
    void waitForSteer(query, request.signal)
      .then(result => {
        if (request.signal.aborted || draft.pendingSteer?.id !== attempt.id) return
        setSteerSending(false)
        if (result.state === 'applied') {
          draft.pendingSteer = undefined
          if (draft.text === attempt.text) draft.text = ''
          setText(current => current === attempt.text ? '' : current)
          setSteerMessage('模型已接收补充指令')
        } else if (result.state === 'rejected' || result.state === 'not_applied') {
          setSteerMessage('本轮未应用补充指令，草稿已保留。')
        } else setSteerMessage('暂未核实模型是否接收，草稿已保留。')
      })
    return () => request.abort()
  }, [draft, workspaceId, steeringSession])
  useEffect(() => () => steerRequest.current?.abort(), [draft, workspaceId, steeringSession])

  async function sendSteering() {
    if (!steering || !draft || pending || steerSending || !text.trim()) return
    const previous = draft.pendingSteer
    const attempt = previous?.turnId === steering.turnId && previous.text === text
      ? previous : { turnId: steering.turnId, text, id: crypto.randomUUID() }
    draft.pendingSteer = attempt
    const request = new AbortController()
    steerRequest.current = request
    setSteerSending(true)
    setSteerMessage('正在等模型接收补充指令…')
    try {
      const result = await steering.send(text, attempt.id, request.signal)
      if (request.signal.aborted) return
      if (result.state === 'applied') {
        draft.pendingSteer = undefined
        if (draft.text === text) draft.text = ''
        setText(current => current === text ? '' : current)
        setSteerMessage('模型已接收补充指令')
      } else {
        setSteerMessage(result.state === 'unknown' ? '暂未核实模型是否接收，草稿已保留。'
          : result.reason === 'turn_settled' || result.state === 'not_applied'
            ? '本轮未应用补充指令，草稿已保留。'
            : '本轮拒绝了补充指令，草稿已保留。')
      }
    } finally {
      if (steerRequest.current === request) steerRequest.current = undefined
      if (!request.signal.aborted) setSteerSending(false)
    }
  }
  const [mention, setMention] = useState<{ start: number; end: number; query: string }>()
  const [fileResults, setFileResults] = useState<{ query: string; paths: string[]; failed?: boolean }>()
  const [activeFile, setActiveFile] = useState(0)
  const [, refreshReferences] = useState(0)
  const referenceListId = useId()
  const references = draft?.references ?? []
  const mentionQuery = mention?.query
  const paths = mention && fileResults?.query === mention.query
    ? fileResults.paths.filter(path => !references.includes(path)).slice(0, 8) : []

  useEffect(() => {
    if (!workspaceId || mentionQuery === undefined) return
    const request = new AbortController()
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ workspaceId, q: mentionQuery })
      void fetch('/api/workspace/search?' + query, { signal: request.signal })
        .then(async response => {
          if (!response.ok) throw new Error('file search unavailable')
          const { entries } = await response.json() as { entries: { path: string; directory: boolean }[] }
          if (!request.signal.aborted) setFileResults({ query: mentionQuery, paths: entries.filter(entry => !entry.directory).map(entry => entry.path) })
        })
        .catch(() => { if (!request.signal.aborted) setFileResults({ query: mentionQuery, paths: [], failed: true }) })
    }, mentionQuery ? 150 : 0)
    return () => { clearTimeout(timer); request.abort() }
  }, [workspaceId, mentionQuery])

  function readMention(input: HTMLTextAreaElement) {
    const end = input.selectionStart
    const match = input.value.slice(0, end).match(/(?:^|\s)@([^\s@]{0,128})$/)
    if (!workspaceId || !draft || references.length >= 24 || !match || end !== input.selectionEnd) {
      setMention(undefined)
      return
    }
    setActiveFile(0)
    setMention({ start: end - match[1]!.length - 1, end, query: match[1]! })
  }

  function chooseReference(path: string) {
    if (!mention || !draft) return
    draft.references = [...references, path]
    const next = text.slice(0, mention.start) + text.slice(mention.end)
    draft.text = next
    setText(next)
    const position = mention.start
    setMention(undefined)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(position, position)
    })
  }
  // W3 会话级权限受控形：selection/bypassConfirmed 本地态废除（模型类失败
  // 回退重挂即丢 = 02/02b 残留缺陷根）——选择与 Bypass 开启态由宿主持有，
  // 受控桥接（props 缺省 = 旧本地形零回归）。对话框 open 态本地（确认动作
  // 落宿主会话态）。
  const [selectionLocal, selectionSetLocal] = useState('default')
  const [bypassConfirmedLocal, setBypassConfirmedLocal] = useState(false)
  const [bypassDialogOpen, setBypassDialogOpen] = useState(false)
  const bypassDialog = useRef<HTMLDialogElement>(null)
  const bypassCancel = useRef<HTMLButtonElement>(null)
  const permissionSelect = useRef<HTMLSelectElement>(null)
  const bypassTitle = useId()
  useEffect(() => {
    if (!bypassDialogOpen) return
    const dialog = bypassDialog.current
    dialog?.showModal()
    bypassCancel.current?.focus({ preventScroll: true })
    return () => dialog?.close()
  }, [bypassDialogOpen])
  function dismissBypass() {
    bypassDialog.current?.close()
    setBypassDialogOpen(false)
    requestAnimationFrame(() => permissionSelect.current?.focus({ preventScroll: true }))
  }
  const controlled = onPermissionSelect !== undefined
  const selection = controlled ? (bypassEnabled ? 'bypassPermissions' : permissionValue) : selectionLocal
  const bypass = selection === 'bypassPermissions'
  const bypassConfirmed = controlled ? bypassEnabled : bypassConfirmedLocal
  const selectMode = (mode: string) => {
    if (controlled) {
      if (mode === 'bypassPermissions') setBypassDialogOpen(true)
      else onPermissionSelect(mode)
      return
    }
    selectionSetLocal(mode)
  }
  const blockedByPermission = bypass && !bypassConfirmed || selection === 'auto' && !autoAvailable

  const composition = useRef<ReturnType<typeof observeComposition> | null>(null)
  const previews = useRef(new Set<string>())
  useEffect(() => {
    const guard = observeComposition(document)
    composition.current = guard
    const urls = previews.current
    return () => {
      guard.dispose()
      for (const url of urls) URL.revokeObjectURL(url)
      urls.clear()
    }
  }, [])
  useEffect(() => {
    if (!draft) return
    draft.text = text
    draft.attachments = chips.filter(c => c.status === 'ready').map(({key, name, size, rel}) => ({key, name, size, rel}))
  }, [draft, text, chips])
  const fileRef = useRef<HTMLInputElement | null>(null)
  // W-USE-3 T4（S4）：代际键控——仅新 prefill 代际覆写输入 + 聚焦；同代际
  // 重渲染不进本 effect（用户编辑不被无关重渲染抹除）。
  const prefillGeneration = prefill?.generation
  const revealPrefill = useRef<string>()
  useEffect(() => {
    if (prefill === undefined) return
    revealPrefill.current = prefill.revealDraft ? prefill.text : undefined
    setText(prefill.text)
    setMention(undefined)
    inputRef.current?.focus()
  }, [prefillGeneration]) // prefill 本体故意不入 deps——覆写只认代际
  useEffect(() => {
    if (revealPrefill.current !== text) return
    revealPrefill.current = undefined
    const input = inputRef.current
    if (input !== document.activeElement || !input) return
    input.setSelectionRange(text.length, text.length)
    input.scrollTop = input.scrollHeight
  }, [text, prefillGeneration])

  const revokeOf = (chip: Chip) => {
    if (chip.objectUrl && previews.current.delete(chip.objectUrl)) URL.revokeObjectURL(chip.objectUrl)
  }

  /** 上传单件：chip 入列 uploading → ready/error（错误文案内联，file 留重传）。 */
  const runUpload = (file: File) => {
    if (upload === undefined) return
    const key = crypto.randomUUID()
    const isImage = file.type.startsWith('image/')
    const objectUrl = isImage ? URL.createObjectURL(file) : undefined
    if (objectUrl) previews.current.add(objectUrl)
    setChips(cs => [...cs, { key, name: file.name.length > 0 ? file.name : 'paste.png', size: file.size, objectUrl, status: 'uploading', file }])
    void upload(file)
      .then(up => {
        setChips(cs => cs.map(c => (c.key === key ? { ...c, status: 'ready', rel: up.rel, size: up.size } : c)))
      })
      .catch(error => {
        setChips(cs => cs.map(c => (c.key === key ? { ...c, status: 'error', errorText: error instanceof Error ? error.message : String(error) } : c)))
      })
  }

  const retryChip = (key: string) => {
    const target = chips.find(c => c.key === key)
    if (target === undefined || target.file === undefined || upload === undefined) return
    setChips(cs => cs.map(c => (c.key === key ? { ...c, status: 'uploading', errorText: undefined } : c)))
    void upload(target.file)
      .then(up => {
        setChips(cs => cs.map(c => (c.key === key ? { ...c, status: 'ready', rel: up.rel, size: up.size } : c)))
      })
      .catch(error => {
        setChips(cs => cs.map(c => (c.key === key ? { ...c, status: 'error', errorText: error instanceof Error ? error.message : String(error) } : c)))
      })
  }

  const removeChip = (key: string) => {
    setChips(cs => {
      const target = cs.find(c => c.key === key)
      if (target !== undefined) revokeOf(target)
      return cs.filter(c => c.key !== key)
    })
  }

  const clearChips = () => {
    setChips(cs => {
      for (const c of cs) revokeOf(c)
      return []
    })
  }

  // 粘贴面（§5-10）：仅 image blob 截获走上传；文本粘贴零 preventDefault
  // （textarea/输入框原义保真）。
  const onPaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (upload === undefined) return
    const items = event.clipboardData?.items
    if (items === undefined) return
    for (const item of Array.from(items)) {
      if (!item.type.startsWith('image/')) continue
      const blob = item.getAsFile()
      if (blob === null) continue
      event.preventDefault()
      runUpload(new File([blob], blob.name.length > 0 ? blob.name : 'paste.png', { type: blob.type }))
    }
  }

  const uploading = chips.some(c => c.status === 'uploading')
  const readyRels = chips.filter(c => c.status === 'ready' && c.rel !== undefined).map(c => c.rel!)

  return (
    <form
      className={first ? 'webcode-exec-composer-input webcode-new-session-form' : 'webcode-exec-composer-input'}
      data-new-session-form={first || undefined}
      aria-busy={pending || steerSending}
      onDragOver={event => {
        if (!upload || pending || disabled || !event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={event => {
        if (!upload || pending || disabled || !event.dataTransfer.files.length) return
        event.preventDefault()
        for (const file of Array.from(event.dataTransfer.files)) runUpload(file)
      }}
      onSubmit={event => {
        event.preventDefault()
        if (pending || repeatsSteer || disabled || modelUnavailable || blockedByPermission || uploading || chips.some(c => c.status === 'error')) return
        if (!text.trim() && !readyRels.length && !references.length && !hasReview) {
          inputRef.current?.focus()
          return
        }
        setPending(true)
        setMention(undefined)
        void (async () => {
          await onSubmit(text, readyRels.length ? readyRels : undefined,
            bypass && bypassConfirmed && typeof authorizationRevision === 'number' ? { permissionMode: 'bypassPermissions', bypassConfirmed: true, authorizationRevision, ...(first ? { draftKey } : {}) }
              : selection === 'auto' ? { permissionMode: 'auto' } : undefined)
          // W3 会话级权限态：提交后零复位（旧单轮 selectMode('default')/
          // setBypassConfirmed(false) 复位废除——权限选择与 Bypass 开启态
          // 跨失败/跨提交常驻，正交判据本体）。
          if (draft && draft.text === text) { draft.text = ''; draft.attachments = [] }
          setText(current => current === text ? '' : current)
          clearChips()
        })().catch(() => { /* The controller reports the failure. Keep the draft. */ })
          .finally(() => setPending(false))
      }}
    >
      {(chips.length > 0 || references.length > 0) && (
        <div className='webcode-exec-chips' data-exec-chips>
          {references.map(path => <div key={path} className="webcode-exec-chip" data-file-reference={path}>
            <FileIcon size={16} aria-hidden="true" />
            <span className="webcode-exec-chip-name" title={path}>{path}</span>
            <button type="button" className="webcode-exec-chip-remove" aria-label={'移除引用 ' + path}
              disabled={pending} onClick={() => {
                if (draft) draft.references = references.filter(item => item !== path)
                refreshReferences(value => value + 1)
              }}>×</button>
          </div>)}
          {chips.map(chip => (
            <div key={chip.key} className={`webcode-exec-chip webcode-exec-chip-${chip.status}`} data-exec-chip={chip.name}>
              {chip.status === 'uploading'
                ? <span className='webcode-exec-chip-spinner' aria-hidden='true' />
                : chip.objectUrl !== undefined
                  ? <img className='webcode-exec-chip-thumb' src={chip.objectUrl} alt='' />
                  : <span className='webcode-exec-chip-ext' aria-hidden='true'>{extLabel(chip.name)}</span>}
              <span className='webcode-exec-chip-name'>{chip.name}</span>
              <span className='webcode-exec-chip-size'>{formatSize(chip.size)}</span>
              {chip.status === 'error' && (
                <span className='webcode-exec-chip-error' data-exec-chip-error role='alert'>{chip.errorText ?? '上传失败'}</span>
              )}
              {chip.status === 'error' && (
                <button type='button' className='webcode-exec-chip-retry' data-exec-chip-retry onClick={() => retryChip(chip.key)}>重传</button>
              )}
              <button
                type='button'
                disabled={pending}
                className='webcode-exec-chip-remove'
                data-exec-chip-remove
                aria-label={`移除 ${chip.name}`}
                onClick={() => removeChip(chip.key)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <textarea
        ref={inputRef}
        rows={first ? 3 : prefill?.revealDraft ? Math.max(2, Math.min(6, text.split('\n').length)) : 2}
        className={first ? 'webcode-new-session-input' : undefined}
        data-new-session-input={first || undefined}
        data-exec-input={!first || undefined}
        aria-label={first ? '首条消息' : '发送消息'}
        value={text}
        readOnly={pending}
        aria-autocomplete={workspaceId ? 'list' : undefined}
        aria-controls={mention ? referenceListId : undefined}
        aria-activedescendant={paths[activeFile] ? referenceListId + '-' + activeFile : undefined}
        onChange={event => {
          const input = event.currentTarget
          setText(input.value)
          if (draft) draft.text = input.value
          if (!(event.nativeEvent as InputEvent).isComposing) readMention(input)
        }}
        onCompositionEnd={event => readMention(event.currentTarget)}
        onBlur={() => setMention(undefined)}
        onPaste={event => { if (!pending && !disabled) onPaste(event) }}
        onKeyDown={event => {
          if (composition.current?.guards(event.nativeEvent)) {
            if (event.key === 'Enter') event.preventDefault()
            return
          }
          if (mention && !pending && !disabled) {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              setMention(undefined)
              return
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const offset = event.key === 'ArrowDown' ? 1 : -1
              if (paths.length) setActiveFile(current => (current + offset + paths.length) % paths.length)
              return
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              if (!event.repeat && paths[activeFile]) chooseReference(paths[activeFile]!)
              return
            }
          }
          if (event.key !== 'Enter') return
          if (event.shiftKey) return
          event.preventDefault()
          if (!event.repeat) event.currentTarget.form?.requestSubmit()
        }}
        placeholder={first ? '与 Atlas 协作：描述任务，或粘贴代码和日志…' : '继续对话，或补充任务要求…'}
      />
      {mention && !disabled && <div className="webcode-reference-picker">
        <div id={referenceListId} role="listbox" aria-label="工作区文件">
          {paths.map((path, index) => <div key={path} id={referenceListId + '-' + index}
            role="option" aria-selected={index === activeFile}
            onPointerDown={event => event.preventDefault()} onClick={() => chooseReference(path)}>
            <FileIcon size={15} aria-hidden="true" />
            <span>{path}</span>
          </div>)}
        </div>
        {!paths.length && <p role="status">{fileResults?.query !== mention.query ? '正在查找文件…' :
          fileResults?.failed ? '无法搜索工作区文件' : '没有匹配的文件'}</p>}
      </div>}
      {upload !== undefined && (
        <>
          <button
            type='button'
            className='webcode-exec-attach'
            data-exec-attach
            disabled={pending || disabled}
            aria-label='附加文件'
            onClick={() => fileRef.current?.click()}
          >
            <Plus size={16} aria-hidden='true' />
          </button>
          <input
            ref={fileRef}
            className='webcode-exec-file-input'
            data-exec-file-input
            type='file'
            multiple
            onChange={event => {
              for (const file of Array.from(event.target.files ?? [])) runUpload(file)
              event.target.value = ''
            }}
          />
        </>
      )}
      {steerMessage && <span className="webcode-steer-status" role="status" data-steer-status>{steerMessage}</span>}
      <span className='webcode-start-help' role='status'>
        {pending ? (first ? '正在执行首条任务…' : '正在发送…') : uploading ? '正在上传…' : 'Shift + Enter 换行'}
      </span>
      <div className="webcode-permission-controls" data-exec-permission-selected>
        <label>
          会话权限
          <select ref={permissionSelect} aria-label="本轮权限" value={selection} disabled={pending || disabled}
            onChange={event => { selectMode(event.currentTarget.value); if (!controlled) setBypassConfirmedLocal(false) }}>
            <option value="default">{permissionLabels.default}</option>
            <option value="auto" disabled={!autoAvailable}>{permissionLabels.auto}{!autoAvailable && '（' + (autoReason ?? '当前不可用') + '）'}</option>
            <option value="bypassPermissions" disabled={!bypassAvailable || (controlled && bypassEnabled)}>{permissionLabels.bypassPermissions}</option>
          </select>
        </label>
        {(() => { const face = autoDiagnosticFace(autoDiagnostic); return face ? <p data-cs2a-auto-diag role="status">{face}</p> : null })()}
        {permissionUnconfirmed && !permissionStatus?.startsWith('实际生效') && <span className="webcode-permission-unconfirmed" data-exec-permission-unconfirmed role="status">权限未确认 · 按审批呈现</span>}
        {controlled && bypassEnabled && (
          <span className="webcode-bypass-active" data-exec-bypass-active>
            完全权限已开启
            <button type="button" className="webcode-bypass-exit" data-exec-bypass-exit
              disabled={pending || disabled} onClick={() => onBypassExit?.()}>退出</button>
          </span>
        )}
        {permissionStatus && (!permissionUnconfirmed || permissionStatus.startsWith('实际生效')) && <span role="status" data-exec-permission-effective>{permissionStatus}</span>}
        {!controlled && bypass && <label className="webcode-permission-confirm">
          <input type="checkbox" checked={bypassConfirmed} disabled={pending || disabled || !bypassAvailable}
            onChange={event => setBypassConfirmedLocal(event.currentTarget.checked)} />
          我确认本轮跳过工具审批。命令或文件修改可直接执行。
        </label>}
      </div>
      {bypassDialogOpen && (
        <dialog ref={bypassDialog} className="webcode-bypass-dialog" data-exec-bypass-dialog
          aria-labelledby={bypassTitle}
          onCancel={event => { event.preventDefault(); event.stopPropagation(); dismissBypass() }}>
          <h2 id={bypassTitle}>开启完全权限？</h2>
          <p>当前工作区的所有会话都将使用完全权限，命令和文件修改可以直接执行。</p>
          <p>引擎安全检查仍然生效。可随时在输入区退出完全权限。</p>
          <div className="webcode-bypass-dialog-actions">
            <button type="button" ref={bypassCancel} data-exec-bypass-cancel onClick={dismissBypass}>取消</button>
            <button type="button" className="webcode-bypass-confirm" data-exec-bypass-confirm
              onClick={() => { dismissBypass(); onBypassConfirm?.() }}>确认开启</button>
          </div>
        </dialog>
      )}
      {/* W-UI1 T4：圆形发送钮（规范 §2）——Phosphor 纸飞机 icon-only 面；
          aria-label 保 pw 可达名 '发送'（e2e 族零改）。 */}
      <div className='webcode-input-actions'>
        {modelControl}
        {steering && <button type="button" className="webcode-steer-button" data-steer-send
          title="把纯文字补充交给正在执行的回合" onClick={() => { void sendSteering() }}
          disabled={pending || steerSending || disabled || !text.trim() || !!chips.length || !!references.length || hasReview}>
          补充本轮
        </button>}
        <button type='submit' className='webcode-new-session-submit'
          data-new-session-submit={first || undefined} data-exec-submit={!first || undefined}
          aria-label='发送'
          disabled={disabled || modelUnavailable || pending || repeatsSteer || blockedByPermission || uploading || chips.some(c => c.status === 'error')}
        ><PaperPlaneRight size={20} weight='fill' aria-hidden='true' /></button>
      </div>
    </form>
  )
}
