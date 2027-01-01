// T6-A Task 8: 侧栏导航列视图（纯展示层——SSR 可渲染，props 全量注入；
// 槽位桥在 index.ts 装配）。SessionList + SessionSearch 两面：空仓态
// data-empty-state（RF2）、I/O 错误 data-list-error、搜索命中 snippet。
// W-USE-2 T2（S2/S3）：行级 hover 菜单（删除/重命名）+ 删除确认框
// （role=dialog + aria-modal + Esc + 焦点入框）+ 行内重命名表单——全部
// 受控 props（交互态归装配面 index.tsx），视图零副作用状态。
import { useEffect, useRef, useState } from 'react'
// W-UI1 T2：Phosphor 具名导入（§技能出处表图标行锚——tree-shaking 形，裁 C）。
import { Archive, ArrowUUpLeft, Check, PencilSimple, Star, X } from '@phosphor-icons/react'
import { Input, Pill } from '@atlasweb/web-primitives'
import type { NavSection, OpenTarget, SessionListModel, SearchResultVM, SessionRowVM } from '../controller.ts'

/** Presentation props for the navigation column. */
export interface NavigationColumnViewProps {
  sessions: SessionRowVM[]
  renderProjects?: (children: React.ReactNode) => React.ReactNode
  archived?: SessionRowVM[]
  archivePending?: string
  archiveError?: boolean
  onArchive?: (sessionId: string, archived: boolean) => void
  currentStatus?: string
  /**
   * W-SIDE-1 T3：分节渲染（在场 → 置顶区/组区/rest 分节；缺省 undefined →
   * 现状扁平——零回归判据）。组头折叠 ephemeral v0（视图本地态，不持久化）。
   */
  sections?: NavSection[]
  // —— W-SIDE-1 T4（S7-S12）受控面（全可选：缺省零菜单零回归）——
  /** 菜单「置顶」钮（aria-pressed = 当前态；pinned 判定 = sections 置顶区成员）。 */
  onTogglePin?(sessionId: string, pinned: boolean): void
  /** 「移至分组…」子菜单源（组数组序 = 展示序）。 */
  groupChoices?: Array<{ groupId: string; title: string }>
  /** 子菜单「移至/移出」派发（null = 移出）。 */
  onSetGroup?(sessionId: string, groupId: string | null): void
  /** 子菜单「新建分组并移入」流（题面归装配）。 */
  onCreateGroup?(sessionId: string): void
  /** W-FILE-1 T3：行内「新建分组」输入态（非 null = 该行渲染输入表单；交互态归装配面，setRenamingId 受控先例同族）。 */
  creatingGroupId?: string | null
  onGroupCreateSubmit?(sessionId: string, title: string): void
  onGroupCreateCancel?(): void
  /** 组头重命名（行内表单提交后带新题——renameSession 先例）。 */
  onRenameGroup?(groupId: string, title: string): void
  /** 组头删除（成员回落 rest 区）。 */
  onDeleteGroup?(groupId: string): void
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
  // W-SIDE-1 T4：行菜单延展（pin / 分组子菜单）+ pinned 判定（置顶区成员）。
  const hasGroupMenu = props.onSetGroup !== undefined || props.onCreateGroup !== undefined
    || (props.groupChoices !== undefined && props.groupChoices.length > 0)
  const hasRowMenu = hasSessionActions || props.onTogglePin !== undefined || hasGroupMenu || !!props.onArchive
  const pinnedIds = new Set(props.sections?.find(section => section.kind === 'pinned')?.rows.map(row => row.id) ?? [])
  const deleteDialogRef = useRef<HTMLDivElement | null>(null)
  // W-SIDE-1 T3：组头折叠态（ephemeral v0——不持久化；键盘可达 = 原生 button）。
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(() => new Set<string>())
  // W-SIDE-1 T4：组头行内重命名（renameSession 行内表单先例——视图本地态）。
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null)
  // W-FILE-1 T3：「新建分组」行内输入焦点环——开态捕获触发钮（+ 钮 click
  // 同步捕获，先于 input autoFocus），关闭（提交/Esc/失焦/空 no-op）还原
  // 触发钮 focus（ImageLightbox restoreRef 同族，v1.1 审计建议 2）。
  const groupCreateRestoreRef = useRef<HTMLButtonElement | null>(null)
  const prevCreatingGroupRef = useRef<string | null>(null)
  useEffect(() => {
    const wasOpen = prevCreatingGroupRef.current !== null
    prevCreatingGroupRef.current = props.creatingGroupId ?? null
    if (props.creatingGroupId == null && wasOpen) groupCreateRestoreRef.current?.focus()
  }, [props.creatingGroupId])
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
        className='web-code-nav-main' data-close-sidebar
        onClick={() => { props.onOpenSession({ sessionId: session.id }) }}
      >
        <span className='web-code-nav-title'>{session.title ?? '未命名会话'}</span>
        <span className='web-code-nav-meta'>
          {props.selectedId === session.id && props.currentStatus && <strong>{props.currentStatus} · </strong>}
          {session.messageCount === null ? '' : `${session.messageCount} 条消息`}
          {session.updatedAt.length > 0 ? ` · ${session.updatedAt.slice(0, 10)}` : ''}
        </span>
      </button>
      {hasRowMenu && (
        <span className='web-code-session-menu' data-session-menu>
          {props.onTogglePin !== undefined && (
            <button
              type='button'
              className='web-code-session-action'
              data-session-action='pin'
              aria-pressed={pinnedIds.has(session.id)}
              aria-label={pinnedIds.has(session.id) ? '取消置顶' : '置顶会话'}
              onClick={() => { props.onTogglePin?.(session.id, !pinnedIds.has(session.id)) }}
            >
              <Star size={16} weight={pinnedIds.has(session.id) ? 'fill' : 'regular'} aria-hidden='true' />
            </button>
          )}
          {props.onRequestRename !== undefined && (
            <button
              type='button'
              className='web-code-session-action'
              data-session-action='rename'
              aria-label='重命名会话'
              onClick={() => { props.onRequestRename?.(session.id) }}
            >
              <PencilSimple size={16} aria-hidden='true' />
            </button>
          )}
          {props.onArchive && (
            <button type="button" className="web-code-session-action" data-session-action="archive"
              title="归档会话" aria-label="归档会话" disabled={!!props.archivePending}
              onClick={() => props.onArchive?.(session.id, true)}>
              <Archive size={16} aria-hidden="true" />
            </button>
          )}
          {props.onRequestDelete !== undefined && (
            <button
              type='button'
              className='web-code-session-action'
              data-session-action='delete'
              aria-label='移除会话'
              onClick={() => { props.onRequestDelete?.(session.id) }}
            >
              <X size={16} aria-hidden='true' />
            </button>
          )}
        </span>
      )}
      {hasGroupMenu && (
        <span className='web-code-group-menu' data-session-group-menu>
          {(props.groupChoices ?? []).map(choice => (
            <button
              key={choice.groupId}
              type='button'
              className='web-code-group-choice'
              data-group-choice={choice.groupId}
              aria-label={`移至分组 ${choice.title}`}
              onClick={() => { props.onSetGroup?.(session.id, choice.groupId) }}
            >
              {choice.title}
            </button>
          ))}
          {props.onSetGroup !== undefined && (
            <button
              type='button'
              className='web-code-group-choice'
              data-group-choice=''
              data-group-remove
              aria-label='移出分组'
              onClick={() => { props.onSetGroup?.(session.id, null) }}
            >
              <ArrowUUpLeft size={16} aria-hidden='true' />
            </button>
          )}
          {props.onCreateGroup !== undefined && (
            <button
              type='button'
              className='web-code-group-choice'
              data-group-create
              aria-label='新建分组并移入'
              onClick={event => {
                // W-FILE-1 T3：触发钮同步入焦点环还原槽（activeElement 在
                // input autoFocus 挂载前捕获——effect 时点已晚）。
                groupCreateRestoreRef.current = event.currentTarget
                props.onCreateGroup?.(session.id)
              }}
            >
              +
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
            aria-label='会话标题'
            onKeyDown={event => { if (event.nativeEvent.isComposing) event.preventDefault() }}
          />
          <button type='submit' className='web-code-session-action' data-rename-submit aria-label='保存标题'><Check size={16} aria-hidden='true' /></button>
          <button type='button' className='web-code-session-action' data-rename-cancel aria-label='取消重命名' onClick={() => { props.onRenameCancel?.() }}><X size={16} aria-hidden='true' /></button>
        </form>
      )}
      {/* W-FILE-1 T3：「新建分组并移入」行内输入（window.prompt 拆除形——
          rename 行内编辑同族；Enter 提交 trim 空 no-op 关闭 / Esc 或失焦取消；
          焦点还原归上方焦点环 effect）。单输入无钮面：失焦取消与提交钮点击
          互斥竞态天然消形。 */}
      {props.creatingGroupId === session.id && (
        <form
          className='web-code-rename-form'
          data-group-create-form
          onSubmit={event => {
            event.preventDefault()
            const value = new FormData(event.currentTarget).get('title')
            if (typeof value === 'string' && value.trim().length > 0) props.onGroupCreateSubmit?.(session.id, value.trim())
            else props.onGroupCreateCancel?.()
          }}
        >
          <input
            name='title'
            className='web-code-rename-input'
            data-group-create-input
            aria-label='新分组名称'
            autoFocus
            onBlur={() => { props.onGroupCreateCancel?.() }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) { event.preventDefault(); return }
              if (event.key === 'Escape') { event.preventDefault(); props.onGroupCreateCancel?.() }
            }}
          />
        </form>
      )}
    </div>
  )

  const content = (children: React.ReactNode) => props.renderProjects ? props.renderProjects(children) : children
  return (
    <div className='web-code-nav' data-nav-column>
      <form
        onSubmit={event => {
          event.preventDefault()
          props.onSearch(draft)
        }}
      >
        <Input
          aria-label='搜索会话'
          aria-keyshortcuts="Control+K Meta+K"
          title="搜索会话（Ctrl / ⌘ + K）"
          placeholder='搜索会话…'
          value={draft}
          onChange={event => { setDraft(event.currentTarget.value) }}
        />
      </form>
      {showSearch && (
        <div className='web-code-nav-search' data-search-results>
          {props.searchResults.length === 0
            ? <div data-search-empty>没有匹配的会话</div>
            : props.searchResults.map(result => (
              <button
                key={`${result.sessionId}:${result.messageId}`}
                type='button'
                className='web-code-nav-row'
                data-close-sidebar data-search-hit
                onClick={() => { props.onOpenSession({ sessionId: result.sessionId, messageId: result.messageId }) }}
              >
                <span className='web-code-nav-snippet'>{result.snippet}</span>
                {props.archived?.some(row => row.id === result.sessionId) && <small>已归档</small>}
              </button>
            ))}
        </div>
      )}
      {content(<>
      <div className='web-code-nav-list' data-session-list>
        {props.listStatus === 'error' && (
          <div data-list-error={props.listError?.code ?? 'unknown'} role='alert'>
            <Pill className='web-code-error-pill'>加载失败</Pill>
            {props.listError?.code === 'unauthorized'
              ? (
                <span>
                  会话链接已失效。
                  请在终端重新运行 atlasweb，使用新链接打开工作台。
                </span>
              )
              : <details><summary>无法加载会话列表</summary>{props.listError?.message}</details>}
          </div>
        )}
        {props.listStatus !== 'error' && props.sessions.length === 0 && (
          <div data-empty-state>{props.archived?.length ? '暂无活跃会话' : '暂无会话记录'}</div>
        )}
        {props.sections === undefined
          ? props.sessions.map(renderRow)
          : props.sections.map(section =>
              section.kind === 'group' ? (
                <div key={section.key} className='web-code-nav-section' data-section='group' aria-labelledby={`web-code-group-title-${section.key}`}>
                  <div className='web-code-group-header-row'>
                    <button
                      type='button'
                      className='web-code-group-header'
                      id={`web-code-group-title-${section.key}`}
                      data-group-header={section.key}
                      data-group-toggle
                      aria-expanded={!collapsedGroups.has(section.key)}
                      onClick={() => { toggleGroup(section.key) }}
                    >
                      {section.title}
                    </button>
                    {props.onRenameGroup !== undefined && (
                      <button
                        type='button'
                        className='web-code-session-action'
                        data-group-rename
                        aria-label='重命名分组'
                        onClick={() => { setRenamingGroup(section.key) }}
                      >
                        <PencilSimple size={16} aria-hidden='true' />
                      </button>
                    )}
                    {props.onDeleteGroup !== undefined && (
                      <button
                        type='button'
                        className='web-code-session-action'
                        data-group-delete
                        aria-label='删除分组'
                        onClick={() => { props.onDeleteGroup?.(section.key) }}
                      >
                        <X size={16} aria-hidden='true' />
                      </button>
                    )}
                  </div>
                  {renamingGroup === section.key && (
                    <form
                      className='web-code-rename-form'
                      onSubmit={event => {
                        event.preventDefault()
                        const value = new FormData(event.currentTarget).get('title')
                        if (typeof value === 'string' && value.trim().length > 0) {
                          props.onRenameGroup?.(section.key, value.trim())
                          setRenamingGroup(null)
                        }
                      }}
                    >
                      <input
                        name='title'
                        className='web-code-rename-input'
                        data-group-rename-input
                        defaultValue={section.title ?? ''}
                        aria-label='分组名称'
                        onKeyDown={event => { if (event.nativeEvent.isComposing) event.preventDefault() }}
                      />
                      <button type='submit' className='web-code-session-action' data-group-rename-submit aria-label='保存分组名称'><Check size={16} aria-hidden='true' /></button>
                      <button type='button' className='web-code-session-action' data-group-rename-cancel aria-label='取消分组重命名' onClick={() => { setRenamingGroup(null) }}><X size={16} aria-hidden='true' /></button>
                    </form>
                  )}
                  {collapsedGroups.has(section.key) ? null : section.rows.map(renderRow)}
                  {section.rows.length === 0 && <div className='web-code-group-empty' data-group-empty>此分组暂无会话</div>}
                </div>
              )
              : (
                <div key={section.key} className='web-code-nav-section' data-section={section.kind} aria-labelledby={`web-code-section-${section.kind}`}>
                  <span className='web-code-visually-hidden' id={`web-code-section-${section.kind}`}>{section.kind === 'pinned' ? '已置顶' : '会话'}</span>
                  {section.rows.map(renderRow)}
                </div>
              ),
            )}
      </div>
      {props.archiveError && <div role="alert">会话归档状态未能更新，请重试。</div>}
      {!!props.archived?.length && <details className="web-code-archives" data-session-archive>
        <summary>已归档 · {props.archived.length}</summary>
        {props.archived.map(row => <div key={row.id} data-archived-session={row.id}>
          <button type="button" className="web-code-nav-main" data-close-sidebar
            onClick={() => props.onOpenSession({ sessionId: row.id })}>{row.title ?? '未命名会话'}</button>
          {props.onArchive && <button type="button" className="web-code-session-action" title="恢复会话"
            aria-label="恢复会话" disabled={!!props.archivePending}
            onClick={() => props.onArchive?.(row.id, false)}><ArrowUUpLeft size={16} aria-hidden="true" /></button>}
        </div>)}
      </details>}
      </>)}
      {/* 删除确认框（破坏性动作 = 确认 + role=dialog + aria-modal；文案如实
          ——tombstone 语义：数据保留，仅从列表移除）。 */}
      {props.pendingDeleteId != null && (
        <div className='web-code-dialog-backdrop' data-delete-backdrop>
          <div className='web-code-dialog' ref={deleteDialogRef} role='dialog' aria-modal='true' aria-label='移除会话' data-delete-dialog>
            <p>从列表中移除此会话？会话记录将保留在本地。</p>
            <div className='web-code-dialog-actions'>
              <button type='button' data-cancel-delete onClick={() => { props.onCancelDelete?.() }}>取消</button>
              <button type='button' className='web-code-danger-action' data-confirm-delete onClick={() => { props.onConfirmDelete?.() }}>移除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
