// B 附表 §3 —— 待批审批卡：批准/拒绝两按钮。决定经 kernel（approval.decide，
// bind ≡ 归属 turn 由控制器保证）；卡片只发命令，零本地判定。
// W-SEARCH-1 T2 工具名富化：toolName（控制器守卫后展示值）在场 → 卡形
// `待审批 {toolName}（turn {turnId}）` + data-exec-approval-tool 独立标记
// （构建产物逐名核验面）；缺席/unknown/空 → 原卡形零变（双保险守卫同族）。
// 摘要内容本波零渲染（整波数据边界）：卡面无 digest 行、digest 不进
// data-*/title——无 JSON stringify 截断兜底（白名单波另证）。
export type ApprovalCardDecision = 'approved' | 'denied'

export interface ApprovalCardProps {
  approvalId: string
  turnId: string
  /** W-SEARCH-1 T2：工具名（类型守卫后展示值；undefined = 原卡形）。 */
  toolName?: string
  onDecide: (approvalId: string, decision: ApprovalCardDecision) => void
}

export function ApprovalCard({ approvalId, turnId, toolName, onDecide }: ApprovalCardProps) {
  const named = typeof toolName === 'string' && toolName.length > 0 && toolName !== 'unknown'
  return (
    <div className='webcode-exec-approval' data-exec-approval={approvalId} data-exec-approval-turn={turnId}>
      <span
        className='webcode-exec-approval-label'
        {...(named ? { 'data-exec-approval-tool': toolName } : {})}
      >
        {named ? `待审批 ${toolName}（turn ${turnId}）` : `待审批 ${approvalId}（turn ${turnId}）`}
      </span>
      <button type='button' data-exec-approve={approvalId} onClick={() => onDecide(approvalId, 'approved')}>批准</button>
      <button type='button' data-exec-deny={approvalId} onClick={() => onDecide(approvalId, 'denied')}>拒绝</button>
    </div>
  )
}
