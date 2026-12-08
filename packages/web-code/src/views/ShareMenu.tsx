// W-SHARE-1 T3: header share 入口（自足零 handler 形——组件内自持
// conversation，非 handler-optional 注入形；与 W-USE-3 差异在案）。弹出
// 菜单两菜单项：导出 HTML 快照（T1 renderSessionSnapshotHtml +
// downloadSnapshot）/ 复制 Markdown（T2 conversationToMarkdown + primitives
// writeClipboard）。a11y（W-USE-2 dialog 语义先例族）：aria-haspopup='menu'
// + aria-expanded 双态 + role=menu/menuitem + Esc/外点收合（browser-only
// effect，SSR 零副作用）。
// 禁用形（诚实显面，工单 §5-3 + F4 回票阻发范围 ②）：空会话 ∥
// paging-walk ∥ replay ∥ paging.complete=false 残账（controller 失败
// spread 保留旧 paging——部分历史不冒充全量）→ disabled + title 提示；
// 并集同时罩 toggle 与两菜单项（disabled 项 + 回调早退双防），且 disable
// 或切会话即收合菜单 + 重置反馈面（开菜单跨会话残留面收口）。
// 复制反馈（F4 回票阻发范围 ①，§5-10）：单 feedback 状态双面——成功
// '已复制' / 失败 '复制失败'（data-copy-error 标记），2s 窗自复位；失败
// 覆盖旧成功（单状态语义，无 stale '已复制' 面）；writeClipboard 恒
// false 返回不 throw，rejection 分支仅纵深兜底。
// 词表纪律：data-share-* 选择器零词表字（工单 §0-9 预清）。
import { useCallback, useEffect, useRef, useState } from 'react'
import { writeClipboard } from '@atlasweb/web-primitives'
import type { ConversationModel } from '../projection.ts'
import { conversationToMarkdown } from '../export/conversationMarkdown.ts'
import { downloadSnapshot, renderSessionSnapshotHtml, snapshotFileName } from '../export/sessionSnapshot.tsx'

/** Copy-feedback window (message copy 先例形 2s 窗). */
const COPIED_FEEDBACK_MS = 2000

/** Copy attempt outcome face: success label, failure label, or neutral. */
type CopyFeedback = 'copied' | 'error' | null

/**
 * Header share entry: toggle button + popup menu (closed-state menu is not
 * rendered — static export carries zero dead-menu face).
 */
export function ShareMenu({ conversation }: { conversation: ConversationModel }) {
  const [open, setOpen] = useState(false)
  const [feedback, setFeedback] = useState<CopyFeedback>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)

  const empty = conversation.messages.length === 0
  // F4 §5-3：paging 对象在场且 complete 非 true 即不完整——含 controller
  // 失败面（error 状态 spread 保留旧 paging{complete:false}）。
  const pagingIncomplete = conversation.paging !== undefined && conversation.paging.complete !== true
  const disabled = empty || conversation.status === 'paging-walk' || conversation.status === 'replay' || pagingIncomplete
  const disabledTitle = empty
    ? '当前会话还没有可分享的内容'
    : '历史载入完成后才能分享（当前为部分内容）'

  useEffect(() => {
    if (feedback === null) return
    const timer = setTimeout(() => { setFeedback(null) }, COPIED_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [feedback])

  // F4 §5-3：禁用（含状态翻转/paging 残账浮现）或切会话即收合菜单 + 重置
  // 反馈——开菜单与 copied/error 面不跨会话/跨禁用沿残留。挂载首跑仅重置
  // 初态（本就 null/false），零可见面。
  useEffect(() => {
    if (disabled) setOpen(false)
    setFeedback(null)
  }, [disabled, conversation.sessionId])

  // Esc / outside-click collapse — browser-only listeners (SSR no-op).
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onPointerDown = (event: MouseEvent) => {
      const root = rootRef.current
      if (root !== null && event.target instanceof Node && !root.contains(event.target)) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open])

  const onExportHtml = useCallback(() => {
    if (disabled) return
    downloadSnapshot(renderSessionSnapshotHtml(conversation), snapshotFileName(conversation))
    setOpen(false)
  }, [conversation, disabled])

  const onCopyMd = useCallback(() => {
    if (disabled) return
    void writeClipboard(conversationToMarkdown(conversation)).then(
      ok => { setFeedback(ok ? 'copied' : 'error') },
      () => { setFeedback('error') },
    )
  }, [conversation, disabled])

  return (
    <div className='web-code-share' ref={rootRef}>
      <button
        type='button'
        className='web-code-share-toggle'
        data-share-toggle
        aria-haspopup='menu'
        aria-expanded={open}
        disabled={disabled || undefined}
        title={disabled ? disabledTitle : '分享'}
        onClick={() => { setOpen(previous => !previous) }}
      >
        分享
      </button>
      {open && (
        <div className='web-code-share-menu' data-share-menu role='menu' aria-label='分享会话'>
          <button
            type='button'
            className='web-code-share-item'
            data-share-export-html
            role='menuitem'
            disabled={disabled || undefined}
            onClick={onExportHtml}
          >
            导出 HTML 快照
          </button>
          <button
            type='button'
            className='web-code-share-item'
            data-share-copy-md
            data-copied={feedback === 'copied' || undefined}
            data-copy-error={feedback === 'error' || undefined}
            role='menuitem'
            disabled={disabled || undefined}
            onClick={onCopyMd}
          >
            {feedback === 'copied' ? '已复制' : feedback === 'error' ? '复制失败' : '复制 Markdown'}
          </button>
        </div>
      )}
    </div>
  )
}
