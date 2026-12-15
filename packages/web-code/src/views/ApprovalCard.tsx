export type ApprovalCardDecision = 'approved' | 'denied'

export interface ApprovalCardProps {
  approvalId: string
  turnId: string
  /** W-SEARCH-1 T2：工具名（类型守卫后展示值；undefined = 原卡形）。 */
  toolName?: string
  path?: string
  disabled?: boolean
  onDecide: (approvalId: string, decision: ApprovalCardDecision) => void
}

const approvalActions = new Map([
  ['Bash', '执行终端命令'], ['Read', '读取文件'], ['Edit', '编辑文件'],
  ['Write', '写入文件'], ['WebSearch', '搜索网页'],
])

export function ApprovalCard({ approvalId, turnId, toolName, path, disabled, onDecide }: ApprovalCardProps) {
  const named = typeof toolName === 'string' && toolName.length > 0 && toolName !== 'unknown'
  const action = named ? approvalActions.get(toolName) ?? '使用 ' + toolName : '执行操作'
  return (
    <div className='webcode-exec-approval' data-exec-approval={approvalId} data-exec-approval-turn={turnId}>
      <span
        className='webcode-exec-approval-label'
        {...(named ? { 'data-exec-approval-tool': toolName } : {})}
      >
        {'Atlas 请求' + action}
      </span>
      {path && <code className="webcode-approval-path">{path}</code>}
      <button disabled={disabled} type='button' data-exec-approve={approvalId} onClick={() => onDecide(approvalId, 'approved')}>批准</button>
      <button disabled={disabled} type='button' data-exec-deny={approvalId} onClick={() => onDecide(approvalId, 'denied')}>拒绝</button>
    </div>
  )
}
