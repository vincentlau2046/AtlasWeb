// T6-A Task 8: 侧栏导航列视图（纯展示层——SSR 可渲染，props 全量注入；
// 槽位桥在 index.ts 装配）。SessionList + SessionSearch 两面：空仓态
// data-empty-state（RF2）、I/O 错误 data-list-error、搜索命中 snippet。
// W-USE-2 T2（S2/S3）：行级 hover 菜单（删除/重命名）+ 删除确认框
// （role=dialog + aria-modal + Esc + 焦点入框）+ 行内重命名表单——全部
// 受控 props（交互态归装配面 index.tsx），视图零副作用状态。
import { useEffect, useRef, useState } from 'react'
import { Input, Pill } from '@atlasweb/web-primitives'
import type { NavSection, OpenTarget, SessionListModel, SearchResultVM, SessionRowVM } from '../controller.ts'

/** Presentation props for the navigation column. */
export interface NavigationColumnViewProps {
  sessions: SessionRowVM[]
  /**
   * W-SIDE-1 T3：分节渲染（在场 → 置顶区/组区/rest 分节；缺省 undefined →
   * 现状扁平——零回归判据）。组头折叠 ephemeral v0（视图本地态，不持久化）。
   */
  sections?: NavSection[]
  listStatus: SessionListModel['status']
  listError?: { code: string; message: string }
  searchResults: SearchResultVM[]
  searchQuery: string
  /** Currently open session id (row highlight; null = none selected). */
  selectedId?: string | null
  /** A2：会话行发 {sessionId}；搜索命中再带 messageId（定位锚）。 */
  onOpenSession(target: OpenTarget): void
  onSearch(query: string): void
  // —— W-USE-2 T2（S2/S3）受控面（全可选：只读宿主零菜单零回归）——
  /** 菜单「删除」→ 装配面置 pendingDeleteId（确认框开启）。 */
  onRequestDelete?(sessionId: string): void
  /** 在场（非 null）= 渲染删除确认框（破坏性动作 = 确认 + 焦点入框）。 */
  pendingDeleteId?: string | null
  onConfirmDelete?(): void
  onCancelDelete?(): void
  /** 菜单「重命名」→ 装配面置 renamingId（行内编辑开启）。 */
  onRequestRename?(sessionId: string): void
  /** 在场（非 null）= 该行渲染行内重命名表单。 */
  renamingId?: string | null
  onRenameSubmit?(sessionId: string, title: string): void
  onRenameCancel?(): void
}

/**
 * The sidebar column: search box over hit rows, then the session list.
 * @param props - injected model slices + actions.
 * @returns the column markup.
 */
export function NavigationColumnView(props: NavigationColumnViewProps) {
  const [draft, setDraft] = useState(props.searchQuery)
  const showSearch = props.searchQuery.length > 0
  const hasSessionActions = props.onRequestDelete !== undefined || props.onRequestRename !== undefined
  const deleteDialogRef = useRef<HTMLDivElement | null>(null)
  // W-SIDE-1 T3：组头折叠态（ephemeral v0——不持久化；键盘可达 = 原生 button）。
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(() => new Set<string>())
  const toggleGroup = (groupId: string): void => {
    setCollapsedGroups(current => {
      const next = new Set(current)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  // §2 a11y：确认框开启 → Esc 取消 + 焦点入框（焦点管理归浏览器面，SSR 零效）。
  useEffect(() => {
    if (props.pendingDeleteId == null) return
    const onCancel = props.onCancelDelete
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onCancel?.()
    }
    document.addEventListener('keydown', onKey)
    deleteDialogRef.current?.querySelector<HTMLButtonElement>('[data-cancel-delete]')?.focus()
    return () => { document.removeEventListener('keydown', onKey) }
  }, [props.pendingDeleteId, props.onCancelDelete])

  // W-SIDE-1 T3：行渲染统一面（扁平/分节两支共用——分节仅重组容器，行 DOM
  // 逐字不变 = 零回归判据）。
  const renderRow = (session: SessionRowVM) => (
    <div
      key={session.id}
      className='web-code-nav-row'
      data-session-id={session.id}
      data-selected={session.id === props.selectedId || undefined}
    >
      <button
        type='button'
        className='web-code-nav-main'
        onClick={() => { props.onOpenSession({ sessionId: session.id }) }}
      >
        <span className='web-code-nav-title'>{session.title ?? '(untitled)'}</span>
        <span className='web-code-nav-meta'>
          {session.messageCount === null ? '' : `${session.messageCount} msgs`}
          {session.updatedAt.length > 0 ? ` · ${session.updatedAt.slice(0, 10)}` : ''}
        </span>
      </button>
      {hasSessionActions && (
        <span className='web-code-session-menu' data-session-menu>
          {props.onRequestRename !== undefined && (
            <button
              type='button'
              className='web-code-session-action'
              data-session-action='rename'
              aria-label='Rename session'
              onClick={() => { props.onRequestRename?.(session.id) }}
            >
              ✎
            </button>
          )}
          {props.onRequestDelete !== undefined && (
            <button
              type='button'
              className='web-code-session-action'
              data-session-action='delete'
              aria-label='Delete session'
              onClick={() => { props.onRequestDelete?.(session.id) }}
            >
              ✕
            </button>
          )}
        </span>
      )}
      {props.renamingId === session.id && (
        <form
          className='web-code-rename-form'
          onSubmit={event => {
            event.preventDefault()
            const value = new FormData(event.currentTarget).get('title')
            if (typeof value === 'string' && value.trim().length > 0) props.onRenameSubmit?.(session.id, value.trim())
          }}
        >
          {/* IME 防误发：composition 期间 Enter 不提交（中文输入法主用户群）。 */}
          <input
            name='title'
            className='web-code-rename-input'
            data-rename-input
            defaultValue={session.title ?? ''}
            aria-label='Session title'
            onKeyDown={event => { if (event.nativeEvent.isComposing) event.preventDefault() }}
          />
          <button type='submit' className='web-code-session-action' data-rename-submit aria-label='Save title'>✓</button>
          <button type='button' className='web-code-session-action' data-rename-cancel aria-label='Cancel rename' onClick={() => { props.onRenameCancel?.() }}>✕</button>
        </form>
      )}
    </div>
  )

  return (
    <div className='web-code-nav' data-nav-column>
      <form
        onSubmit={event => {
          event.preventDefault()
          props.onSearch(draft)
        }}
      >
        <Input
          aria-label='Search sessions'
          placeholder='Search sessions…'
          value={draft}
          onChange={event => { setDraft(event.currentTarget.value) }}
        />
      </form>
      {showSearch && (
        <div className='web-code-nav-search' data-search-results>
          {props.searchResults.length === 0
            ? <div data-search-empty>No matches.</div>
            : props.searchResults.map(result => (
              <button
                key={`${result.sessionId}:${result.messageId}`}
                type='button'
                className='web-code-nav-row'
                data-search-hit
                onClick={() => { props.onOpenSession({ sessionId: result.sessionId, messageId: result.messageId }) }}
              >
                <span className='web-code-nav-snippet'>{result.snippet}</span>
              </button>
            ))}
        </div>
      )}
      <div className='web-code-nav-list' data-session-list>
        {props.listStatus === 'error' && (
          <div data-list-error role='alert'>
            <Pill className='web-code-error-pill'>{props.listError?.code ?? 'error'}</Pill>
            {props.listError?.code === 'unauthorized'
              ? (
                <span>
                  Session access unauthorized — your open link has expired or the session cookie is gone.
                  Re-run the atlasweb command to get a fresh open link.
                </span>
              )
              : <span>{props.listError?.message ?? 'session list failed'}</span>}
          </div>
        )}
        {props.listStatus !== 'error' && props.sessions.length === 0 && (
          <div data-empty-state>No sessions yet. Open Atlas to start its first conversation.</div>
        )}
        {props.sections === undefined
          ? props.sessions.map(renderRow)
          : props.sections.map(section =>
              section.kind === 'group' ? (
                <div key={section.key} className='web-code-nav-section' data-section='group'>
                  <button
                    type='button'
                    className='web-code-group-header'
                    data-group-header={section.key}
                    data-group-toggle
                    aria-expanded={!collapsedGroups.has(section.key)}
                    onClick={() => { toggleGroup(section.key) }}
                  >
                    {section.title}
                  </button>
                  {collapsedGroups.has(section.key) ? null : section.rows.map(renderRow)}
                </div>
              )
              : (
                <div key={section.key} className='web-code-nav-section' data-section={section.kind}>
                  {section.rows.map(renderRow)}
                </div>
              ),
            )}
      </div>
      {/* 删除确认框（破坏性动作 = 确认 + role=dialog + aria-modal；文案如实
          ——tombstone 语义：数据保留，仅从列表移除）。 */}
      {props.pendingDeleteId != null && (
        <div className='web-code-dialog-backdrop' data-delete-backdrop>
          <div className='web-code-dialog' ref={deleteDialogRef} role='dialog' aria-modal='true' aria-label='Delete session' data-delete-dialog>
            <p>Remove this session from the list? Its transcript data is kept on disk.</p>
            <div className='web-code-dialog-actions'>
              <button type='button' data-cancel-delete onClick={() => { props.onCancelDelete?.() }}>Cancel</button>
              <button type='button' className='web-code-danger-action' data-confirm-delete onClick={() => { props.onConfirmDelete?.() }}>Remove</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
