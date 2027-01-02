import { useEffect, useState } from 'react'

export type ApprovalCardDecision = 'approved' | 'denied'

/** W47 T2：CD0 file_preview 臂卡面视图（宿主 filePreviewArm.ts 契约镜像）。
 *  材料分界同源：不可批形（sensitive/too_large/unavailable/unknown_form）
 *  零内容材料（post/diff 恒 undefined），身份材料 path/pre 保留显文。 */
export interface FilePreviewCardView {
  kind: 'file_preview'
  operation: 'write' | 'edit'
  pathDisplay: string
  preSha256: string
  postSha256?: string
  contentState: 'complete' | 'too_large' | 'sensitive' | 'unavailable' | 'unknown_form'
  diff?: string
  canApprove: boolean
  reason?: string
}

/** 客户端形状门（宿主校验族镜像——违形零渲染 fail-closed）。 */
export function readFilePreviewCardView(value: unknown): FilePreviewCardView | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const rec = value as Record<string, unknown>
  if (rec.kind !== 'file_preview' || (rec.operation !== 'write' && rec.operation !== 'edit')) return undefined
  if (typeof rec.pathDisplay !== 'string' || typeof rec.preSha256 !== 'string') return undefined
  if (!(['complete', 'too_large', 'sensitive', 'unavailable', 'unknown_form'] as const).includes(rec.contentState as never)) return undefined
  const complete = rec.contentState === 'complete' && rec.canApprove === true
  return {
    kind: 'file_preview',
    operation: rec.operation,
    pathDisplay: rec.pathDisplay,
    preSha256: rec.preSha256,
    ...(complete && typeof rec.postSha256 === 'string' ? { postSha256: rec.postSha256 } : {}),
    contentState: rec.contentState as FilePreviewCardView['contentState'],
    ...(complete && typeof rec.diff === 'string' ? { diff: rec.diff } : {}),
    canApprove: complete,
    ...(typeof rec.reason === 'string' ? { reason: rec.reason } : {}),
  }
}

/** 不可批/状态人读显文（宿主 reason 闭集镜像——诚实形，禁杜撰细节）。 */
export function filePreviewStateFace(view: FilePreviewCardView): string {
  switch (view.contentState) {
    case 'complete': return '内容完整可预览'
    case 'too_large': return '文件过大——内容不预览'
    case 'sensitive': return '敏感路径——内容不预览'
    case 'unavailable': return '内容不可用'
    default: return '形态无法核对'
  }
}

/** W43a 校验族视图（宿主 planArm.ts 契约镜像——面板消费面）。 */
export interface PlanCardView {
  kind: 'plan'
  digestState: string
  contentState: 'complete' | 'absent' | 'too_large' | 'unknown_form'
  content?: string
  version?: string
  canApprove: boolean
  reason?: string
}

/** W43e：计划臂状态 + 决定在途态（controller 按请求身份归并投影）。 */
export interface PlanCardArm {
  status: 'loading' | 'ready' | 'unavailable'
  view?: PlanCardView
  approvalChannel?: { kind: string }
}

export interface ApprovalCardProps {
  approvalId: string
  turnId: string
  /** W-SEARCH-1 T2：工具名（类型守卫后展示值；undefined = 原卡形）。 */
  toolName?: string
  path?: string
  previewUrl?: string
  ruleBusy?: boolean
  onSaveRule?: (scope: 'session' | 'workspace') => void
  disabled?: boolean
  /** W43e：计划臂面（toolName=ExitPlanMode 分流计划卡——按请求身份归并）。 */
  planArm?: PlanCardArm
  planDecision?: { state: 'sending' | 'failed' | 'verifying' }
  settledDecision?: 'approved' | 'denied'
  modeLabel?: string
  onLoadPlanArm?: (approvalId: string) => void
  /** W43e：计划卡七要素对象确认（项目/会话——approvalScope 透传）。 */
  workspaceId?: string
  sessionId?: string
  onDecide: (approvalId: string, decision: ApprovalCardDecision) => void
}

export type PlanCardProps = Pick<ApprovalCardProps,
  'approvalId' | 'turnId' | 'planArm' | 'planDecision' | 'settledDecision' | 'modeLabel'
  | 'disabled' | 'onLoadPlanArm' | 'onDecide'> & {
  workspaceId: string
  sessionId: string
  renderMode?: 'raw' | 'safe'
}

const approvalActions = new Map([
  ['Bash', '执行终端命令'], ['Read', '读取文件'], ['Edit', '编辑文件'],
  ['MultiEdit', '批量编辑文件'], ['Write', '写入文件'], ['WebSearch', '搜索网页'],
])

/** W4-S1：B 卡触发原因四值人读文案（0.1.157 wire 在役；缺席/enum 外 =
 *  未报告——禁杜撰，禁推断模式失效）。explicit/safety = 强制徽标（即使
 *  Bypass 也需确认——引擎强制门非策略可绕面）。 */
export function approvalReasonFace(reason?: string): { label: string; forced?: boolean } {
  switch (reason) {
    case 'ordinary_ask': return { label: '普通审批' }
    case 'explicit_ask': return { label: '规则要求确认', forced: true }
    case 'safety_check': return { label: '安全检查拦截', forced: true }
    default: return { label: '未报告' }
  }
}

export function ApprovalReasonLine({ reason }: { reason?: string }) {
  const face = approvalReasonFace(reason)
  return (
    <div data-exec-approval-reason>
      {'触发原因：' + face.label}
      {face.forced && <span className='webcode-approval-forced' data-exec-approval-forced>完全权限下仍需确认</span>}
    </div>
  )
}

export interface ApprovalDenialEntry {
  toolName: string
  reason?: string
  source?: string
  ts: number
}

/** W4-S1：硬拒绝读面（GET /execution/approval-denials——workspace 强制限定
 *  服务端执法；details 开启 + revision 变更拉取；entries 上屏经
 *  ApprovalDenialEntries 展示面）。 */
export function ApprovalDenials({ workspaceId, sessionId, revision }: { workspaceId: string; sessionId: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<ApprovalDenialEntry[]>()
  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    fetch('/execution/approval-denials?' + new URLSearchParams({ workspaceId, sessionId }), { signal: abort.signal, cache: 'no-store' })
      .then(async res => {
        const value = await res.json()
        if (!abort.signal.aborted) setEntries(res.ok && Array.isArray(value.entries) ? value.entries : [])
      }).catch(() => { if (!abort.signal.aborted) setEntries([]) })
    return () => abort.abort()
  }, [workspaceId, sessionId, open, revision])
  return <details onToggle={event => setOpen(event.currentTarget.open)} data-exec-approval-denials-block>
    <summary>硬拒绝 · 引擎强制拦截</summary>
    {entries !== undefined && (entries.length === 0
      ? <p>本会话暂无引擎硬拒绝记录。</p>
      : <ApprovalDenialEntries entries={entries} />)}
  </details>
}

/** W4-S1：引擎硬拒绝分列块（工具 + 原因类 + 来源；与执行结果分列，零批准
 *  钮——不可批准面）。 */
export function ApprovalDenialEntries({ entries }: { entries: ApprovalDenialEntry[] }) {
  return (
    <div className='webcode-approval-denials' data-exec-approval-denials>
      {entries.map((entry, i) => {
        const face = approvalReasonFace(entry.reason)
        return (
          <div key={`${entry.ts}-${i}`} className='webcode-approval-denial' data-exec-approval-denial>
            <span>{entry.toolName}</span>
            <span>{face.label}</span>
            {entry.source && <code dir='ltr'>{entry.source}</code>}
            <small>{new Date(entry.ts).toLocaleTimeString()}</small>
          </div>
        )
      })}
    </div>
  )
}

/** W43 卡 3：不可批原因人读显文（宿主 reason 闭集镜像——缺失/未知 = 通用
 *  无法核对形，禁杜撰细节）。 */
const planReasonFace: Record<string, string> = {
  engine_absent: '无计划正文——引擎未交付计划内容。',
  engine_too_large: '计划正文超限——超出引擎交付上限。',
  missing_plan: '计划形态无法核对（计划块缺席）。',
  bad_plan_version: '计划形态无法核对（版本形不符）。',
  bad_content_state: '计划形态无法核对（状态形不符）。',
  empty_body: '计划正文为空——无法核对。',
  over_limit: '计划正文超限——超出核对上限。',
  version_mismatch: '计划摘要不符——正文与版本指纹不一致，无法核对。',
  bad_digest_state: '计划形态无法核对（通道声明与正文形态矛盾）。',
}

/**
 * W43 卡 3「批准此版」确认框（SDD 页面 4）：确认版本与影响 + 明示工具仍按
 * 原权限策略执行；零 Always/批量/快捷键；确认框默认焦点放取消（键盘可达）。
 */
export function PlanConfirmFace({ shortcode, onApprove, onCancel }: { shortcode: string; onApprove: () => void; onCancel: () => void }) {
  return (
    <div className='webcode-plan-confirm' data-plan-confirm>
      <p>批准此版（摘要短码 <code>{shortcode}</code>）：批准后 Atlas 将退出计划模式并按本计划继续——工具仍按当前原权限策略执行，不新增授权。</p>
      <button type='button' data-exec-approve onClick={onApprove}>批准并退出计划模式</button>
      <button type='button' data-plan-confirm-cancel autoFocus onClick={onCancel}>取消</button>
    </div>
  )
}

/**
 * W43 卡 3 折入（review 必改——unavailable 渲染环收口）：计划臂取回触发守卫
 * ——undefined（未取回/attach 重置后）才触发；loading/ready/unavailable 定形
 * 后零自动重查（unavailable 重查 = 显式重试/attach 重挂承接——404 长挂场景
 * = 裁定②(a) 显文形，守卫拦渲染环级重取风暴）。
 */
export function shouldLoadPlanArm(planArm: PlanCardArm | undefined): boolean {
  return planArm === undefined
}

/**
 * W43 卡 3：计划卡（kind=plan 专用卡面——ApprovalCard 分流）。
 * - 七要素显文（SDD 页面 2 子集 + 漏-A）：项目、会话、提交顺序、摘要短码
 *   （仅供辨识）、完整原文、content_state、是否有额外权限（第二层零能力
 *   协商 = 未报告——直接支撑 P3「未展示的附加授权不可批准」）。
 * - 基点 3 判据显文：观测模式 × approvalChannel 对象在场驱动（禁模式名
 *   静态推断）。
 * - 预注 1 结构性禁形：不可批形/不可用形零 data-exec-approve（safe-deny
 *   only——wire 端 force-deny 背书双重闭合）。
 * - 安全渲染（P3）：原文态 React 文本转义；安全渲染态纯段落文本——零
 *   HTML 执行/远程图/外链/外部网络请求。
 */
export function PlanCard({ approvalId, turnId, workspaceId, sessionId, planArm, planDecision, settledDecision, modeLabel, disabled, renderMode = 'raw', onLoadPlanArm, onDecide }: PlanCardProps) {
  const [mode, setMode] = useState<'raw' | 'safe'>(renderMode)
  const [confirming, setConfirming] = useState<string>()
  useEffect(() => {
    if (shouldLoadPlanArm(planArm)) onLoadPlanArm?.(approvalId)
  }, [approvalId, onLoadPlanArm, planArm])
  const view = planArm?.status === 'ready' ? planArm.view : undefined
  const approvable = view !== undefined && view.canApprove === true && view.contentState === 'complete' && typeof view.content === 'string'
  const versionKey = JSON.stringify([workspaceId, sessionId, turnId, approvalId, view?.version])
  useEffect(() => { setConfirming(undefined) }, [versionKey, disabled, approvable])
  const verifying = planDecision?.state === 'verifying'
  const sending = planDecision?.state === 'sending'
  const statusLine = settledDecision === 'approved' ? '已批准，等待执行'
    : settledDecision === 'denied' ? '已拒绝'
    : planDecision?.state === 'failed' ? '决定失败——决定未送达，可重试'
    : verifying ? '正在核实……'
    : undefined
  const reasonFace = view?.reason !== undefined ? planReasonFace[view.reason] ?? '计划形态无法核对。' : '计划形态无法核对。'
  return (
    <div tabIndex={-1} role='group' aria-label='计划审阅' className='webcode-exec-approval webcode-plan-card' data-exec-approval={approvalId} data-exec-approval-turn={turnId} data-plan-card>
      <span className='webcode-exec-approval-label'>计划审阅</span>
      <p>仅确认当前版本。执行工具时仍按当前权限策略处理。</p>
      {planArm?.approvalChannel !== undefined && (
        <div className='webcode-plan-channel' data-plan-channel={planArm.approvalChannel.kind} data-plan-mode={modeLabel ?? ''}>
          {modeLabel !== undefined && modeLabel !== '' ? `${modeLabel} 模式 · ` : ''}审批通道 {planArm.approvalChannel.kind}
        </div>
      )}
      {statusLine !== undefined && <div className='webcode-plan-status' role='status' data-plan-status>{statusLine}</div>}
      {planArm?.status === 'loading' && <div className='webcode-plan-note' data-plan-loading>正在取回计划正文……</div>}
      {planArm?.status === 'unavailable' && <div className='webcode-plan-note' data-plan-unavailable>计划审阅不可用——计划审阅通道未建立，仅可拒绝。</div>}
      {view !== undefined && !approvable && <div className='webcode-plan-note' data-plan-reason={view.reason ?? ''}>{reasonFace}</div>}
      {view !== undefined && (
        <dl className='webcode-plan-meta'>
          <div><dt>项目</dt><dd><code data-plan-workspace={workspaceId}>{workspaceId}</code></dd></div>
          <div><dt>会话</dt><dd><code data-plan-session={sessionId}>{sessionId}</code></dd></div>
          <div><dt>提交顺序</dt><dd><code data-plan-turn={turnId}>{turnId}</code></dd></div>
          {view.version !== undefined && <div><dt>摘要短码</dt><dd><code data-plan-shortcode={view.version.slice(0, 16)}>{view.version.slice(0, 16)}</code></dd></div>}
          <div><dt>正文状态</dt><dd data-plan-content-state={view.contentState}>{view.contentState}</dd></div>
          <div><dt>额外权限</dt><dd data-plan-extra-perms='unreported'>未报告（未展示的附加授权不可批准）</dd></div>
        </dl>
      )}
      {approvable && view?.content !== undefined && (mode === 'raw'
        ? <pre className='webcode-plan-content' data-plan-content dir='ltr'>{view.content}</pre>
        : <div className='webcode-plan-content webcode-plan-safe' data-plan-content data-plan-safe>
            {view.content.split('\n').map((line, i) => line.trim().length > 0 ? <p key={i}>{line}</p> : null)}
          </div>)}
      {approvable && view?.content !== undefined && (
        <button type='button' className='webcode-plan-render-toggle' data-plan-render-toggle onClick={() => setMode(m => m === 'raw' ? 'safe' : 'raw')}>
          {mode === 'raw' ? '安全渲染' : '查看原文'}
        </button>
      )}
      <div className='webcode-approval-actions'>
        <button disabled={disabled || sending || verifying} type='button' data-exec-deny={approvalId} onClick={() => onDecide(approvalId, 'denied')}>拒绝</button>
        {approvable && !verifying && !settledDecision && (confirming === versionKey && !disabled && !sending
          ? <PlanConfirmFace shortcode={view!.version!.slice(0, 16)} onApprove={() => onDecide(approvalId, 'approved')} onCancel={() => setConfirming(undefined)} />
          : <button disabled={disabled || sending} type='button' data-plan-approve-init onClick={() => setConfirming(versionKey)}>批准此版</button>)}
        {sending && <span data-plan-busy aria-live='polite'>决定提交中……</span>}
      </div>
    </div>
  )
}

type AgentPreview = { type: string; description: string; prompt: string; modelRole: string; modelSource: string }
type ApprovalPreview = {
  command?: string; target?: string; purpose?: string; reason?: string; canApprove: boolean
  offer?: { preview: string; scopes: string[] }; filePreview?: FilePreviewCardView; agent?: AgentPreview
}
type ApprovalPreviewResult = {
  url: string; attempt: number
} & ({ status: 'ready'; preview: ApprovalPreview } | { status: 'unavailable' })

export function ApprovalCard({ approvalId, turnId, toolName, path, previewUrl, ruleBusy, onSaveRule, disabled, planArm, planDecision, settledDecision, modeLabel, onLoadPlanArm, workspaceId, sessionId, onDecide }: ApprovalCardProps) {
  // W43 卡 3：kind=plan 分流计划卡（ExitPlanMode → PlanCard——按请求身份
  // 归并的 planArm/决定状态由 Composer 透传）。
  if (toolName === 'ExitPlanMode') {
    return <PlanCard approvalId={approvalId} turnId={turnId} workspaceId={workspaceId ?? '…'} sessionId={sessionId ?? '…'} planArm={planArm} planDecision={planDecision} settledDecision={settledDecision} modeLabel={modeLabel} disabled={disabled} onLoadPlanArm={onLoadPlanArm} onDecide={onDecide} />
  }
  const inFlight = planDecision?.state === 'sending' || planDecision?.state === 'verifying'
  const named = typeof toolName === 'string' && toolName.length > 0 && toolName !== 'unknown'
  const action = named ? approvalActions.get(toolName) ?? '使用 ' + toolName : '执行操作'
  const [detail, setDetail] = useState<ApprovalPreviewResult>()
  const [previewAttempt, setPreviewAttempt] = useState(0)
  const [confirmWorkspace, setConfirmWorkspace] = useState(false)
  useEffect(() => {
    setDetail(undefined)
    if (!previewUrl || disabled) return
    const abort = new AbortController()
    void fetch(previewUrl, {
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]), cache: 'no-store',
    })
      .then(async res => {
        if (!res.ok) throw new Error('操作详情读取失败')
        const data = await res.json()
        const candidate = data.agent
        const agent: AgentPreview | undefined = toolName === 'Agent' && candidate &&
          typeof candidate.type === 'string' && typeof candidate.description === 'string' &&
          typeof candidate.prompt === 'string' && !!candidate.prompt.trim() &&
          typeof candidate.modelRole === 'string' && ['requested', 'agent_default', 'inherited'].includes(candidate.modelSource)
          ? candidate : undefined
        const filePreview = readFilePreviewCardView(data.filePreview)
        if (!abort.signal.aborted) setDetail({ url: previewUrl, attempt: previewAttempt, status: 'ready', preview: {
          command: typeof data.command === 'string' ? data.command : undefined,
          purpose: typeof data.purpose === 'string' ? data.purpose : undefined,
          // W4-S1：四值 enum-gated（enum 外/缺席 → undefined = 未报告）。
          reason: (['ordinary_ask', 'explicit_ask', 'safety_check', 'unknown'] as const).includes(data.reason) ? data.reason : undefined,
          target: typeof data.target === 'string' ? data.target : undefined,
          offer: data.offer && Array.isArray(data.offer.scopes) && typeof data.offer.preview === 'string' ? data.offer : undefined,
          // W47 T2：CD0 file_preview 臂视图（宿主 readFilePreviewArm 校验族
          // 输出透传——客户端形状门镜像，违形零渲染）。
          filePreview,
          agent,
          canApprove: data.canApprove === true && (typeof data.command === 'string' || typeof data.target === 'string'
            || filePreview?.canApprove === true || agent !== undefined),
        } })
      }).catch(() => {
        if (!abort.signal.aborted) setDetail({ url: previewUrl, attempt: previewAttempt, status: 'unavailable' })
      })
    return () => abort.abort()
  }, [previewUrl, disabled, toolName, previewAttempt])
  const observed = !disabled && detail?.url === previewUrl && detail?.attempt === previewAttempt ? detail : undefined
  const preview = observed?.status === 'ready' ? observed.preview : undefined
  const previewLoading = !!previewUrl && !disabled && observed === undefined
  const previewUnavailable = observed?.status === 'unavailable'
  const canApprove = previewUrl ? preview?.canApprove === true : toolName === 'Read' && !!path
  const explanation = previewLoading ? '正在核对操作详情…'
    : previewUnavailable ? '暂时无法读取操作详情。你可以重新加载或拒绝。'
    : disabled ? '重新连接后可核对这项操作。'
    : canApprove ? toolName === 'Read' ? '仅允许本次读取。' : '仅允许本次执行。'
      : toolName === 'Bash' || toolName === 'PowerShell'
        ? '无法核对完整命令，已禁用批准。请拒绝后让 Atlas 提供可审阅的命令。'
        : '无法核对操作目标，已禁用批准。请拒绝并要求补充操作详情。'
  return (
    <div tabIndex={-1} role='group' aria-label='操作审批' className='webcode-exec-approval' data-exec-approval={approvalId} data-exec-approval-turn={turnId}>
      <span
        className='webcode-exec-approval-label'
        {...(named ? { 'data-exec-approval-tool': toolName } : {})}
      >
        {'Atlas 请求' + action}
      </span>
      {preview?.target && <code>{preview.target}</code>}
      {preview?.command && <pre className="webcode-approval-command" dir="ltr">{preview.command}</pre>}
      {canApprove && path && <code dir="ltr" className="webcode-approval-path">{path}</code>}
      {preview?.filePreview && <FilePreviewSection view={preview.filePreview} />}
      {preview?.agent && <div data-agent-task-preview>
        <strong>{preview.agent.description}</strong>
        <p>后台子代理 · {preview.agent.type} · {preview.agent.modelRole}
          {preview.agent.modelSource === 'inherited' ? '（继承）' : preview.agent.modelSource === 'agent_default' ? '（代理默认）' : '（本次指定）'}</p>
        <pre className="webcode-approval-command">{preview.agent.prompt}</pre>
      </div>}
      <div className="webcode-approval-note" role="status">
        {!previewLoading && !previewUnavailable && !disabled && <>
          {!preview?.agent && <div>{preview?.purpose ? '模型提供的用途（未经验证） · ' + preview.purpose : '申请理由未提供'}</div>}
          <ApprovalReasonLine reason={preview?.reason} />
        </>}
        {explanation}
      </div>
      {inFlight && <p role="status">{planDecision?.state === 'sending' ? '正在提交授权决定…' : '正在核实授权结果，请勿重复提交。'}</p>}
      {preview?.offer && canApprove && onSaveRule && <div className="webcode-rule-choice">
        <p>{preview.offer.preview}。即使规则保存失败，本次操作仍可能执行。</p>
        {preview.offer.scopes.includes('session') &&
          <button type="button" disabled={disabled || inFlight || ruleBusy} onClick={() => onSaveRule('session')}>本会话始终允许</button>}
        {preview.offer.scopes.includes('workspace') &&
          <button type="button" disabled={disabled || inFlight || ruleBusy} onClick={() => setConfirmWorkspace(true)}>此工作区始终允许…</button>}
        {confirmWorkspace && <fieldset>
          <legend>确认工作区授权</legend>
          <p>此工作区的新会话和派生会话也可匹配该规则。可在「授权规则」中撤销。</p>
          <button type="button" disabled={disabled || inFlight || ruleBusy} onClick={() => onSaveRule('workspace')}>批准本次并保存工作区规则</button>
          <button type="button" onClick={() => setConfirmWorkspace(false)}>返回</button>
        </fieldset>}
      </div>}
      <div className="webcode-approval-actions">
        {previewUnavailable && <button type="button" disabled={inFlight || ruleBusy} onClick={event => {
          event.currentTarget.closest<HTMLElement>('[data-exec-approval]')?.focus({ preventScroll: true })
          setPreviewAttempt(attempt => attempt + 1)
        }}>重新加载操作详情</button>}
        <button disabled={disabled || inFlight || ruleBusy} type="button" data-exec-deny={approvalId} onClick={() => onDecide(approvalId, 'denied')}>拒绝</button>
        <button disabled={disabled || inFlight || ruleBusy || !canApprove} type="button" data-exec-approve={approvalId} onClick={() => onDecide(approvalId, 'approved')}>仅允许本次</button>
      </div>
    </div>
  )
}

/** W47 T2：CD0 file_preview 臂区块（planArm 镜像形渲染面）——路径/操作/
 *  content_state 分列如实 + diff 可展开（complete 形）+ 不可批形显文
 *  （sensitive/too_large/unavailable 人读 + 零内容材料）。技能锚：error-clarity
 *  （四态分列如实禁伪造）+ progressive-disclosure（diff 折叠）。 */
export function FilePreviewSection({ view }: { view: FilePreviewCardView }) {
  return (
    <div className='webcode-file-preview' data-file-preview-arm data-file-content-state={view.contentState}>
      <dl className='webcode-file-preview-meta'>
        <div><dt>文件</dt><dd><code dir='ltr' data-file-path={view.pathDisplay}>{view.pathDisplay}</code></dd></div>
        <div><dt>操作</dt><dd>{view.operation === 'write' ? '写入新文件' : '编辑现有文件'}</dd></div>
        <div><dt>内容状态</dt><dd data-file-state-face>{filePreviewStateFace(view)}</dd></div>
        {view.preSha256 !== 'absent' && <div><dt>批准前摘要</dt><dd><code dir='ltr'>{view.preSha256.slice(0, 16)}</code></dd></div>}
        {view.postSha256 !== undefined && <div><dt>批准后摘要</dt><dd><code dir='ltr'>{view.postSha256.slice(0, 16)}</code></dd></div>}
      </dl>
      {view.canApprove && view.diff !== undefined && view.diff.length > 0 && (
        <details className='webcode-file-preview-diff' data-file-diff>
          <summary>查看变更差异</summary>
          <pre dir='ltr'>{view.diff}</pre>
        </details>
      )}
      {!view.canApprove && view.reason !== undefined && (
        <p className='webcode-file-preview-note' data-file-reason={view.reason}>
          {filePreviewStateFace(view)}——批准已禁用，仅可拒绝或要求 Atlas 补充说明。
        </p>
      )}
    </div>
  )
}

/** W45 卡 1 CS2b：自动审批分类器异常读数条目（B-form 分立——与硬拒绝块零归因
 *  混域；n = a+b+c 恒等口径；正文零泄露——零 reason 透传）。 */
export type AutoFailureEntry = { turnId: string; counts: { unparseable: number; timeout: number; service_error: number }; ts: number }

export function AutoFailureDiagnosticsEntries({ entries }: { entries: AutoFailureEntry[] }) {
  if (entries.length === 0) return <p data-cs2b-auto-failure-empty>本会话无 自动审批分类器异常记录。</p>
  return (
    <div className='webcode-approval-denials' data-cs2b-auto-failure>
      {entries.map((entry, i) => {
        const n = entry.counts.unparseable + entry.counts.timeout + entry.counts.service_error
        return (
          <div key={`${entry.ts}-${i}`} data-cs2b-auto-failure-entry>
            <span>{`自动审批分类器异常 ${n} 次（unparseable×${entry.counts.unparseable} · timeout×${entry.counts.timeout} · service_error×${entry.counts.service_error}）`}</span>
            <code dir='ltr'>{`${entry.turnId.slice(0, 8)}`}</code>
            <small>{new Date(entry.ts).toLocaleTimeString()}</small>
          </div>
        )
      })}
    </div>
  )
}

/** W45 卡 1 CS2b：自动审批分类器异常读面块（GET /execution/auto-failure-
 *  diagnostics——workspace 强制限定服务端执法；details 开启拉取，同族
 *  ApprovalDenials 形）。 */
export function AutoFailureDiagnostics({ workspaceId, sessionId, revision }: { workspaceId: string; sessionId: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<AutoFailureEntry[]>()
  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    fetch('/execution/auto-failure-diagnostics?' + new URLSearchParams({ workspaceId, sessionId }), { signal: abort.signal, cache: 'no-store' })
      .then(async res => {
        const value = await res.json()
        if (!abort.signal.aborted) setEntries(res.ok && Array.isArray(value.entries) ? value.entries : [])
      }).catch(() => { if (!abort.signal.aborted) setEntries([]) })
    return () => abort.abort()
  }, [workspaceId, sessionId, open, revision])
  return <details onToggle={event => setOpen(event.currentTarget.open)} data-cs2b-auto-failure-block>
    <summary>自动审批分类器诊断</summary>
    {entries !== undefined && <AutoFailureDiagnosticsEntries entries={entries} />}
  </details>
}
