import { useEffect, useState } from 'react'

export type ApprovalCardDecision = 'approved' | 'denied'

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
  onDecide: (approvalId: string, decision: ApprovalCardDecision) => void
}

const approvalActions = new Map([
  ['Bash', '执行终端命令'], ['Read', '读取文件'], ['Edit', '编辑文件'],
  ['MultiEdit', '批量编辑文件'], ['Write', '写入文件'], ['WebSearch', '搜索网页'],
])

export function ApprovalCard({ approvalId, turnId, toolName, path, previewUrl, ruleBusy, onSaveRule, disabled, onDecide }: ApprovalCardProps) {
  const named = typeof toolName === 'string' && toolName.length > 0 && toolName !== 'unknown'
  const action = named ? approvalActions.get(toolName) ?? '使用 ' + toolName : '执行操作'
  const [detail, setDetail] = useState<{ url: string; command?: string; target?: string; purpose?: string; canApprove: boolean; offer?: { preview: string; scopes: string[] } }>()
  const [confirmWorkspace, setConfirmWorkspace] = useState(false)
  useEffect(() => {
    setDetail(undefined)
    if (!previewUrl || disabled) return
    const abort = new AbortController()
    void fetch(previewUrl, { signal: abort.signal, cache: 'no-store' })
      .then(async res => {
        if (!res.ok) return
        const data = await res.json()
        if (!abort.signal.aborted) setDetail({
          url: previewUrl,
          command: typeof data.command === 'string' ? data.command : undefined,
          purpose: typeof data.purpose === 'string' ? data.purpose : undefined,
          target: typeof data.target === 'string' ? data.target : undefined,
          offer: data.offer && Array.isArray(data.offer.scopes) && typeof data.offer.preview === 'string' ? data.offer : undefined,
          canApprove: data.canApprove === true && (typeof data.command === 'string' || typeof data.target === 'string'),
        })
      }).catch(() => {})
    return () => abort.abort()
  }, [previewUrl, disabled])
  const preview = !disabled && detail?.url === previewUrl ? detail : undefined
  const canApprove = previewUrl ? preview?.canApprove === true : toolName === 'Read' && !!path
  const explanation = canApprove
    ? toolName === 'Read' ? '仅允许本次读取。' : '仅允许本次执行。'
    : toolName === 'Bash' || toolName === 'PowerShell'
      ? '无法核对完整命令，已禁用批准。请拒绝后让 Atlas 提供可审阅的命令。'
      : '无法核对操作目标，已禁用批准。请拒绝并要求补充操作详情。'
  return (
    <div className='webcode-exec-approval' data-exec-approval={approvalId} data-exec-approval-turn={turnId}>
      <span
        className='webcode-exec-approval-label'
        {...(named ? { 'data-exec-approval-tool': toolName } : {})}
      >
        {'Atlas 请求' + action}
      </span>
      {preview?.target && <code>{preview.target}</code>}
      {preview?.command && <pre className="webcode-approval-command" dir="ltr">{preview.command}</pre>}
      {canApprove && path && <code dir="ltr" className="webcode-approval-path">{path}</code>}
      <div className="webcode-approval-note" role="status">
        <div>{preview?.purpose ? '模型提供的用途（未经验证） · ' + preview.purpose : '申请理由未提供'}</div>
        {explanation}
      </div>
      {preview?.offer && canApprove && onSaveRule && <div className="webcode-rule-choice">
        <p>{preview.offer.preview}。即使规则保存失败，本次操作仍可能执行。</p>
        {preview.offer.scopes.includes('session') &&
          <button type="button" disabled={disabled || ruleBusy} onClick={() => onSaveRule('session')}>本会话始终允许</button>}
        {preview.offer.scopes.includes('workspace') &&
          <button type="button" disabled={disabled || ruleBusy} onClick={() => setConfirmWorkspace(true)}>此工作区始终允许…</button>}
        {confirmWorkspace && <fieldset>
          <legend>确认工作区授权</legend>
          <p>此工作区的新会话和派生会话也可匹配该规则。可在「授权规则」中撤销。</p>
          <button type="button" disabled={disabled || ruleBusy} onClick={() => onSaveRule('workspace')}>批准本次并保存工作区规则</button>
          <button type="button" onClick={() => setConfirmWorkspace(false)}>返回</button>
        </fieldset>}
      </div>}
      <div className="webcode-approval-actions">
        <button disabled={disabled || ruleBusy} type="button" data-exec-deny={approvalId} onClick={() => onDecide(approvalId, 'denied')}>拒绝</button>
        <button disabled={disabled || ruleBusy || !canApprove} type="button" data-exec-approve={approvalId} onClick={() => onDecide(approvalId, 'approved')}>仅允许本次</button>
      </div>
    </div>
  )
}
