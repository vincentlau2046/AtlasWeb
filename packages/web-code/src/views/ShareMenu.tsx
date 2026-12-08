// W-SHARE-1 T3: header share 入口（自足零 handler 形——组件内自持
// conversation，非 handler-optional 注入形；与 W-USE-3 差异在案）。弹出
// 菜单两菜单项：导出 HTML 快照（T1 renderSessionSnapshotHtml +
// downloadSnapshot）/ 复制 Markdown（T2 conversationToMarkdown + primitives
// writeClipboard）。a11y（W-USE-2 dialog 语义先例族）：aria-haspopup='menu'
// + aria-expanded 双态 + role=menu/menuitem + Esc/外点收合（browser-only
// effect，SSR 零副作用）。禁用形（诚实显面，工单 §5-3）：空会话 ∥
// paging-walk ∥ replay → disabled + title 提示（部分导出不冒充全量）。
// 词表纪律：data-share-* 选择器零词表字（工单 §0-9 预清）。
import { useCallback, useEffect, useRef, useState } from 'react'
import { writeClipboard } from '@atlasweb/web-primitives'
import type { ConversationModel } from '../projection.ts'
import { conversationToMarkdown } from '../export/conversationMarkdown.ts'
import { downloadSnapshot, renderSessionSnapshotHtml, snapshotFileName } from '../export/sessionSnapshot.tsx'

/** Copy-feedback window (message copy 先例形 2s 窗). */
const COPIED_FEEDBACK_MS = 2000

/**
 * Header share entry: toggle button + popup menu (closed-state menu is not
 * rendered — static export carries zero dead-menu face).
 */
export function ShareMenu({ conversation }: { conversation: ConversationModel }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  const empty = conversation.messages.length === 0
  const disabled = empty || conversation.status === 'paging-walk' || conversation.status === 'replay'
  const disabledTitle = empty
    ? '当前会话还没有可分享的内容'
    : '历史载入完成后才能分享（当前为部分内容）'

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => { setCopied(false) }, COPIED_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [copied])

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
    downloadSnapshot(renderSessionSnapshotHtml(conversation), snapshotFileName(conversation))
    setOpen(false)
  }, [conversation])

  const onCopyMd = useCallback(() => {
    void writeClipboard(conversationToMarkdown(conversation)).then(ok => { if (ok) setCopied(true) })
  }, [conversation])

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
          <button type='button' className='web-code-share-item' data-share-export-html role='menuitem' onClick={onExportHtml}>
            导出 HTML 快照
          </button>
          <button
            type='button'
            className='web-code-share-item'
            data-share-copy-md
            data-copied={copied || undefined}
            role='menuitem'
            onClick={onCopyMd}
          >
            {copied ? '已复制' : '复制 Markdown'}
          </button>
        </div>
      )}
    </div>
  )
}
