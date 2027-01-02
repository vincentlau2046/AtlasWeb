import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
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
  const menuRef = useRef<HTMLDivElement | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const focusLast = useRef(false)
  const menuId = useId()
  const copyAttempt = useRef(0)
  const copyPending = useRef<number>()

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

  useEffect(() => {
    setOpen(false)
    setFeedback(null)
    copyAttempt.current++
    copyPending.current = undefined
  }, [disabled, conversation.sessionId])

  const closeWithFocus = useCallback(() => {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!open) return
    const choices = menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    if (choices?.length) choices[focusLast.current ? choices.length - 1 : 0]?.focus({ preventScroll: true })
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!open || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeWithFocus()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const choices = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    if (!choices.length) return
    const current = choices.findIndex(choice => choice === event.target)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1
      : event.key === 'ArrowUp' ? (current < 0 ? choices.length - 1 : (current - 1 + choices.length) % choices.length)
      : (current + 1) % choices.length
    event.preventDefault()
    choices[next]?.focus({ preventScroll: true })
  }

  const onExportHtml = useCallback(() => {
    if (disabled) return
    downloadSnapshot(renderSessionSnapshotHtml(conversation), snapshotFileName(conversation))
    closeWithFocus()
  }, [conversation, disabled, closeWithFocus])

  const onCopyMd = useCallback(() => {
    if (disabled) return
    const attempt = ++copyAttempt.current
    copyPending.current = attempt
    function finish(ok: boolean) {
      if (copyAttempt.current !== attempt) return
      copyPending.current = undefined
      setFeedback(ok ? 'copied' : 'error')
      if (document.activeElement === document.body) {
        menuRef.current?.querySelector<HTMLButtonElement>('[data-share-copy-md]')?.focus({ preventScroll: true })
      }
    }
    void writeClipboard(conversationToMarkdown(conversation)).then(finish, () => finish(false))
  }, [conversation, disabled])

  return (
    <div className='web-code-share' ref={rootRef} onKeyDown={moveFocus} onBlur={event => {
      if (copyPending.current === undefined && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <button
        type='button'
        ref={trigger}
        className='web-code-share-toggle'
        data-share-toggle
        aria-haspopup='menu'
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled || undefined}
        title={disabled ? disabledTitle : '分享'}
        onClick={() => { focusLast.current = false; setOpen(previous => !previous) }}
        onKeyDown={event => {
          if (open || event.nativeEvent.isComposing || !['ArrowDown', 'ArrowUp'].includes(event.key)) return
          event.preventDefault()
          focusLast.current = event.key === 'ArrowUp'
          setOpen(true)
        }}
      >
        分享
      </button>
      {open && (
        <div className='web-code-share-menu' id={menuId} ref={menuRef} data-share-menu role='menu' aria-label='分享会话'>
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
            <span aria-live='polite'>{feedback === 'copied' ? '已复制' : feedback === 'error' ? '复制失败' : '复制 Markdown'}</span>
          </button>
        </div>
      )}
    </div>
  )
}
