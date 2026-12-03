// B 附表 §3 —— 执行面 Composer：输入 + 排队区（QueueList）+ 待批卡
// （ApprovalCard）+ settled 展示（actorId 取自 approval.settled 事件）。
// gate：probe ≠ ready 时零渲染（合同 §10：能力关闭 = 纯只读，不是
// disabled 占位）。
import { useEffect, useRef, useState } from 'react'
import { QueueList } from './QueueList.tsx'
import { ApprovalCard, type ApprovalCardDecision } from './ApprovalCard.tsx'
import type { ExecutionPhase, ExecutionStatusModel } from '../execution/executionController.ts'

export interface ComposerProps {
  phase: ExecutionPhase
  queue: ExecutionStatusModel['queue']
  pendingApprovals: ExecutionStatusModel['pendingApprovals']
  settledApprovals: ExecutionStatusModel['settledApprovals']
  /** 命令面拒绝明示（status.error；probe 失败走 phase='error' 零渲染，不可达此处）。 */
  commandError?: { code: string; message: string }
  /**
   * W-USE-3 T4（S4）：编辑预填（代际键控——generation 变更才覆写输入并聚焦；
   * 同代际重渲染不覆写用户编辑）。缺省 = 无预填形。
   */
  prefill?: { text: string; generation: number }
  onSubmit: (text: string) => void | Promise<void>
  onCancel: (turnId: string) => void
  onRemove: (turnId: string) => void
  onDecide: (approvalId: string, decision: ApprovalCardDecision) => void
}

export function Composer({ phase, queue, pendingApprovals, settledApprovals, commandError, prefill, onSubmit, onCancel, onRemove, onDecide }: ComposerProps) {
  // probe=off / disabled / error / probing → 零渲染（执行面不存在，非禁用态）。
  if (phase !== 'ready') return null
  return (
    <div className='webcode-exec-composer' data-exec-composer>
      <QueueList runningTurnId={queue.runningTurnId} queuedTurnIds={queue.queuedTurnIds} onCancel={onCancel} onRemove={onRemove} />
      {pendingApprovals.map(approval => (
        <ApprovalCard key={approval.approvalId} approvalId={approval.approvalId} turnId={approval.turnId} onDecide={onDecide} />
      ))}
      {settledApprovals.map(entry => (
        <div className='webcode-exec-settled' key={entry.approvalId} data-exec-settled={entry.approvalId}>
          {entry.approvalId} → {entry.decision}（actor {entry.actorId}）
        </div>
      ))}
      {commandError !== undefined && (
        <div className='webcode-exec-command-error' data-exec-error role='alert'>{commandError.message}</div>
      )}
      <ComposerInput onSubmit={onSubmit} prefill={prefill} />
    </div>
  )
}

function ComposerInput({ onSubmit, prefill }: { onSubmit: (text: string) => void | Promise<void>; prefill?: { text: string; generation: number } }) {
  // 挂载初值 = prefill 本体（SSR renderToString 无 effect 路径——初值形让
  // 预填在首渲染即真）；后续代际由 effect 续写。
  const [text, setText] = useState(prefill?.text ?? '')
  const inputRef = useRef<HTMLInputElement | null>(null)
  // W-USE-3 T4（S4）：代际键控——仅新 prefill 代际覆写输入 + 聚焦；同代际
  // 重渲染不进本 effect（用户编辑不被无关重渲染抹除）。
  const prefillGeneration = prefill?.generation
  useEffect(() => {
    if (prefill === undefined) return
    setText(prefill.text)
    inputRef.current?.focus()
  }, [prefillGeneration]) // prefill 本体故意不入 deps——覆写只认代际
  return (
    <form
      className='webcode-exec-composer-input'
      onSubmit={event => {
        event.preventDefault()
        const trimmed = text.trim()
        if (trimmed.length === 0) return
        // 成功清空（仅当提交后未再输入）；失败保留输入——错误面由
        // status.error（data-exec-error）承载，不静默吞文本。
        const submitted = trimmed
        void Promise.resolve(onSubmit(submitted))
          .then(() => { setText(current => (current === submitted ? '' : current)) })
          .catch(() => { /* 拒绝明示面在 status.error；输入保留供修正重发 */ })
      }}
    >
      <input
        ref={inputRef}
        type='text'
        value={text}
        data-exec-input
        onChange={event => { setText(event.target.value) }}
        placeholder='向工作区发送回合…'
      />
      <button type='submit' data-exec-submit>发送</button>
    </form>
  )
}
