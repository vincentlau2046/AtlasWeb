import { useState } from 'react'
import { ComposerInput, type AttachmentUploader, type TaskDraft } from './Composer.tsx'

export interface NewSessionPanelProps {
  draft?: TaskDraft
  upload?: AttachmentUploader
  workspaces: Array<{ workspaceId: string }>
  selectedWorkspaceId: string | null
  /** 创建面拒绝明示（status.error 同族；挂点未装配则组件不在场）。 */
  createError?: { code: string; message: string; httpStatus?: number }
  /** W-DLV-1 T1 派生源（在场 → 复选「从「<title>」派生」；null = 零复选，
   *  现状形零回归）。源 = exec ready ∧ 已 attach 会话 ∧ 列表行 title。 */
  derive?: { sessionId: string; title: string } | null
  onCreate(workspaceId: string, text: string, forkFromSessionId?: string, attachments?: string[]): void | Promise<void>
}

/** 工作区解析（单 auto / 多需选择 / 空或选择不在列表内不杜撰 → null）。 */
export function resolveCreateWorkspace(
  workspaces: Array<{ workspaceId: string }>,
  selectedId: string | null,
): string | null {
  if (workspaces.length === 1) return workspaces[0]!.workspaceId
  if (selectedId !== null && workspaces.some(w => w.workspaceId === selectedId)) return selectedId
  return null
}

export function NewSessionPanel({ draft, upload, workspaces, selectedWorkspaceId, createError, derive, onCreate }: NewSessionPanelProps) {
  const [deriveOn, setDeriveOn] = useState(false)
  const [pending, setPending] = useState(false)
  const workspaceId = resolveCreateWorkspace(workspaces, selectedWorkspaceId)
  if (!workspaces.length) return null
  return (
    <div className='webcode-new-session' data-new-session-panel>
      {!pending && createError !== undefined && (
        <div className='webcode-new-session-error' data-new-session-error role='alert'>
          {createError.httpStatus === 502
            ? '任务启动失败。请检查 Atlas 的模型配置和登录状态，重启服务后重试。'
            : '未能创建会话，请检查工作区和连接后重试。'}
          <details><summary>查看错误详情</summary>{createError.message}</details>
        </div>
      )}
      {workspaceId === null && (
        <div className='webcode-new-session-hint' data-new-session-hint>请先选择工作区再新建会话</div>
      )}
      {/* W-DLV-1 T1 派生复选：在场才渲染（derive null/缺省 = 零复选，现状形
          零回归）；勾选 = 创建回合携 --resume <源> --fork-session（引擎保留
          新 id，父转录零改写）。 */}
      {derive !== null && derive !== undefined && (
        <label className='webcode-new-session-derive' data-new-session-derive>
          <input
            type='checkbox'
            data-new-session-derive-check
            checked={deriveOn}
            disabled={pending}
            onChange={e => setDeriveOn(e.target.checked)}
          />
          <span>从「{derive.title}」派生</span>
        </label>
      )}
      <ComposerInput
        first
        disabled={workspaceId === null}
        draft={draft}
        upload={upload}
        onSubmit={async (text, attachments) => {
          if (workspaceId === null) return
          setPending(true)
          try {
            await onCreate(workspaceId, text, deriveOn ? derive?.sessionId : undefined, attachments)
          } finally {
            setPending(false)
          }
        }}
      />
    </div>
  )
}
