// B 附表 §3 —— 队列读投影视图：running/queued 只读展示 + 取消/移除按钮。
// 纯投影零执法：状态机在上游内核，按钮只发命令（cancel/remove → kernel
// 落 cancelled 终态，不静默移除）。空队列零渲染。
export interface QueueListProps {
  progress?: string
  runningTurnId: string | null
  queuedTurnIds: readonly string[]
  onCancel?: (turnId: string) => void
  onRemove?: (turnId: string) => void
}

export function QueueList({ progress, runningTurnId, queuedTurnIds, onCancel, onRemove }: QueueListProps) {
  if (runningTurnId === null && queuedTurnIds.length === 0) return null
  return (
    <div className='webcode-exec-queue' data-exec-queue>
      {runningTurnId !== null && (
        <div className='webcode-exec-queue-running' data-exec-running={runningTurnId}>
          <span role="status">{progress ?? '正在处理本轮请求…'}</span>
          {onCancel !== undefined && (
            <button type='button' data-exec-cancel={runningTurnId} onClick={() => onCancel(runningTurnId)}>停止本轮</button>
          )}
        </div>
      )}
      {queuedTurnIds.map((turnId, index) => (
        <div className='webcode-exec-queue-row' key={turnId} data-exec-queued={turnId}>
          <span>消息排队中 · 第 {index + 1} 项</span>
          {onRemove !== undefined && (
            <button type='button' data-exec-remove={turnId} onClick={() => onRemove(turnId)}>移除</button>
          )}
        </div>
      ))}
    </div>
  )
}
