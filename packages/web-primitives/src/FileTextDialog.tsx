// W-FILE-1 T1（工单 §2 钉 5-6）：文本文件查看对话框——ImageLightbox 家族镜像
// （body portal / role=dialog + aria-label / close 钮初焦 / Esc 关 / unmount
// 焦点还原 / 遮罩点击关）。内容面：fetch(url)（同源带凭据）→ response.text()
// （UTF-8 有损解码）→ 行号槽 + pre 渲染；line 在场 → 目标行 scrollIntoView +
// 微高亮；HTTP 非 200 / fetch 拒 → failed 标签。显示帽 1 MiB（超帽渲染首
// 1 MiB + truncated 提示行；fetch 仍全量——防 25 MiB 上限件挂死标签页）。
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconCloseOutlineRegular } from './icons/index.tsx'
import css from './FileTextDialog.module.css'

/** Text dialog strings the owner resolves from its own locale namespace. */
export interface FileTextDialogLabels {
  /** Accessible name of the viewer dialog. */
  dialog: string
  /** Accessible label of the close control. */
  close: string
  /** Shown while the file is being fetched. */
  loading: string
  /** Shown when the fetch fails or returns non-200. */
  failed: string
  /** Shown below the content when the display cap truncated it. */
  truncated?: string
}

/** 显示帽 1 MiB（code units；不劈代理对——回退到完整码位边界）。 */
const DISPLAY_CAP_CODE_UNITS = 1024 * 1024

function capText(text: string): { text: string; truncated: boolean } {
  if (text.length <= DISPLAY_CAP_CODE_UNITS) return { text, truncated: false }
  let end = DISPLAY_CAP_CODE_UNITS
  while (end > 0 && text.charCodeAt(end - 1) >= 0xdc00 && text.charCodeAt(end - 1) <= 0xdfff) end -= 1
  return { text: text.slice(0, end), truncated: true }
}

/**
 * Document-level text file viewer opened by clicking a settled file link.
 * Mirrors the ImageLightbox family: closes on Escape, backdrop press, or the
 * close control, and restores focus to the opener on unmount. Rendered
 * through a body portal for the same fixed-backdrop containment reason.
 *
 * @param props.url - same-origin /api/file URL for the file.
 * @param props.path - workspace-relative path (shown as the dialog heading face via aria-label only).
 * @param props.line - optional 1-based line to reveal on open.
 * @param props.labels - dialog, close, loading, failed, and truncated strings.
 * @param props.onClose - dismiss callback owned by the opener.
 * @returns the modal text viewer dialog.
 */
export function FileTextDialog({ url, path, line, labels, onClose }: {
  url: string
  path: string
  line?: number
  labels: FileTextDialogLabels
  onClose: () => void
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'failed' } | { kind: 'text'; text: string; truncated: boolean }>({ kind: 'loading' })

  useEffect(() => {
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      // A portaled image menu owns Escape and Tab until it returns focus.
      if (event.defaultPrevented || document.activeElement?.closest('[role="menu"]')) return
      if (event.key === 'Escape') { event.stopPropagation(); onClose() }
      if (event.key === 'Tab') { event.preventDefault(); closeRef.current?.focus() }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      restoreRef.current?.focus()
    }
  }, [onClose])

  useEffect(() => {
    const controller = new AbortController()
    setState({ kind: 'loading' })
    async function load(): Promise<void> {
      try {
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) {
          setState({ kind: 'failed' })
          return
        }
        const body = await response.text()
        if (controller.signal.aborted) return
        setState({ kind: 'text', ...capText(body) })
      } catch {
        if (!controller.signal.aborted) setState({ kind: 'failed' })
      }
    }
    void load()
    return () => controller.abort()
  }, [url])

  // 行锚：内容落定后目标行 scrollIntoView 居中（line 越界 = 零滚动零高亮）。
  useEffect(() => {
    if (state.kind !== 'text' || line === undefined) return
    scrollRef.current?.querySelector(`[data-line="${CSS.escape(String(line))}"]`)?.scrollIntoView({ block: 'center' })
  }, [state, line])

  const rows = state.kind === 'text' ? state.text.split('\n') : []
  return createPortal(
    <div
      className={css.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label={`${labels.dialog}: ${path}`}
    >
      <div className={css.stage}>
        <div className={css.mask} aria-hidden="true" onMouseDown={onClose} />
        <div className={css.panel}>
          <div className={css.header}>
            <span className={css.path} title={path}>{path}</span>
            <button ref={closeRef} type="button" className={css.close} aria-label={labels.close} onClick={onClose}>
              <IconCloseOutlineRegular size={16} />
            </button>
          </div>
          {state.kind === 'loading' && <div className={css.status}>{labels.loading}</div>}
          {state.kind === 'failed' && <div className={css.status}>{labels.failed}</div>}
          {state.kind === 'text' && (
            <>
              <div className={css.viewport} ref={scrollRef}>
                <pre className={css.code}>{rows.map((row, index) => (
                  <span
                    key={index}
                    className={index + 1 === line ? css.lineTarget : undefined}
                    data-line={index + 1}
                  >
                    <span className={css.lineNo} aria-hidden="true">{index + 1}</span>
                    <span className={css.lineText}>{row.length > 0 ? row : ' '}</span>
                  </span>
                ))}</pre>
              </div>
              {state.truncated && labels.truncated !== undefined && (
                <div className={css.truncated}>{labels.truncated}</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
