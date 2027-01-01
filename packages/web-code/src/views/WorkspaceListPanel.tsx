import { Plus } from '@phosphor-icons/react'
import { ProjectMenu } from './ProjectMenu'
// B3 收尾波工单增量①——workspace 发现列表选择 UI（纯投影）。
// 数据 = 组合根经 discovery 端点（GET /execution/workspaces）预取的已授权集
// （launch 期冻结——workspaceAuth 授权仅在 host 启动参数授予）；空列表零渲染
// fail-closed。纪律：选择 ≠ 授权——选择只改客户端 binding 意图，服务端逐命令
// workspaceAuth（E1）对表不变，未授权 id 全命令 403。
export interface WorkspaceListPanelProps {
  workspaces: Array<{ workspaceId: string }>
  personal?: boolean
  insideProject?: boolean
  selectedId: string | null
  onNew?: () => void
  onSelect(workspaceId: string): void
}

export function WorkspaceListPanel({ workspaces, selectedId, onSelect, onNew, personal, insideProject }: WorkspaceListPanelProps) {
  if (workspaces.length === 0) return null
  if (insideProject) return onNew ? <button type="button" className="project-session-new" data-close-sidebar
    data-new-task onClick={onNew}><Plus size={14} aria-hidden="true" /> 新会话</button> : null
  return (
    <div className='web-code-workspaces' data-workspace-list>
      <div className='web-code-workspaces-title'><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M3 7V5a1 1 0 0 1 1-1h6l3 3h7a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      </svg>工作区</div>
      {personal && workspaces.length === 1 && workspaces[0]?.workspaceId === 'main'
        ? <ProjectMenu onNew={onNew} fallback={<button type="button" className="web-code-workspaces-option" data-close-sidebar data-workspace-option="main" onClick={() => onSelect('main')}>主工作区</button>} />
        : workspaces.map(({ workspaceId }) => (
        <button
          key={workspaceId}
          type='button'
          className='web-code-workspaces-option'
          aria-pressed={selectedId === workspaceId || workspaces.length === 1}
          data-close-sidebar data-workspace-option={workspaceId}
          {...(selectedId === workspaceId ? { 'data-workspace-selected': workspaceId } : {})}
          onClick={() => onSelect(workspaceId)}
        >
          {workspaceId === 'main' ? '主工作区' : workspaceId}
        </button>
      ))}
      {onNew && <button type="button" className="web-code-new-task" data-close-sidebar data-new-task onClick={onNew}>
        <Plus size={14} aria-hidden='true' /> 新会话
      </button>}
    </div>
  )
}
