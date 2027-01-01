import { permissionReason, usePermissionMode, type PermissionSelection } from '../execution/permissionMode'
import { useEffect, useState } from 'react'
import { ComposerModel, useModelCatalog } from './ComposerModel'
import { ComposerInput, type AttachmentUploader, type TaskDraft } from './Composer.tsx'

export interface NewSessionPanelProps {
  transport?: Pick<import('../execution/executionController').ExecutionTransport, 'post'>
  draft?: TaskDraft
  upload?: AttachmentUploader
  workspaces: Array<{ workspaceId: string }>
  selectedWorkspaceId: string | null
  /** 创建面拒绝明示（status.error 同族；挂点未装配则组件不在场）。 */
  createError?: { code: string; message: string; httpStatus?: number }
  /** W-DLV-1 T1 派生源（在场 → 复选「从「<title>」派生」；null = 零复选，
   *  现状形零回归）。源 = exec ready ∧ 已 attach 会话 ∧ 列表行 title。 */
  derive?: { sessionId: string; title: string; messageId?: string } | null
  onCreate(workspaceId: string, text: string, forkFromSessionId?: string, attachments?: string[], model?: string, permission?: PermissionSelection, forkAtMessageId?: string): void | Promise<void>
  /** W3 会话级权限受控桥（缺省 = 旧本地形零回归）。 */
  permissionValue?: string
  bypassEnabled?: boolean
  /** T06-B 显示单源化：bind 后引擎回执未达（未确认窗）——低权限呈现 + 明示面。 */
  permissionUnconfirmed?: boolean
  authorizationRevision?: number
  draftKey?: string
  onPermissionSelect?: (mode: string) => void
  onBypassConfirm?: () => void
  onBypassExit?: () => void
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

export function NewSessionPanel({ transport, draft, upload, workspaces, selectedWorkspaceId, createError, derive, onCreate, permissionValue, bypassEnabled, permissionUnconfirmed, authorizationRevision, draftKey, onPermissionSelect, onBypassConfirm, onBypassExit }: NewSessionPanelProps) {
  const [attempt, setAttempt] = useState(0)
  const [health, setHealth] = useState(transport ? 'checking' : '')
  useEffect(() => {
    if (!transport) return
    let active = true
    void transport.post('/execution/cli-health', {}).then(({ status, body }) => {
      if (!active) return
      const { state, version } = (body ?? {}) as { state?: string; version?: string }
      if (status === 200 && state === 'ready') setHealth('')
      else if (state === 'missing') setHealth('未找到 AtlasCode。请在运行 AtlasWeb 的电脑上安装。')
      else if (state === 'old') setHealth(`当前 AtlasCode ${version} 不支持任务审批，请升级。`)
      else setHealth('无法确认 AtlasCode 版本。请在终端运行 atlas --version 并检查连接。')
    }).catch(() => { if (active) setHealth('无法连接服务，请检查连接后重新检测。') })
    return () => { active = false }
  }, [transport, attempt])
  const workspaceId = resolveCreateWorkspace(workspaces, selectedWorkspaceId)
  const permissions = usePermissionMode(transport ? workspaceId ?? undefined : undefined)
  const current = useModelCatalog(transport, workspaceId, attempt)
  const [selection, setSelection] = useState<{ workspaceId: string; ref: string }>()
  const model = selection && selection.workspaceId === workspaceId ? selection.ref : ''
  const modelAvailable = current?.choices?.some(choice => choice.selectable && choice.ref === model)
  const [deriveOn, setDeriveOn] = useState(!!derive?.messageId)
  const [pending, setPending] = useState(false)
  if (!workspaces.length) return null
  return (
    <div className='webcode-new-session' data-new-session-panel>
      {health === 'checking' ? <div role='status'>正在检测 AtlasCode…</div> : health && (
        <div className='webcode-cli-health' role='alert'>
          <div>{health}</div>
          <code>npm install -g @atlaswork/atlascode@latest</code>
          <div>确认终端中的 atlas --version 已更新。若更改了 PATH，请重启 AtlasWeb。</div>
          <button type='button' onClick={() => { setHealth('checking'); setAttempt(n => n + 1) }}>重新检测</button>
        </div>
      )}
      {!health && !pending && createError !== undefined && (
        <div className='webcode-new-session-error' data-new-session-error role='alert'>
          {createError.code === 'forkAnchorUnavailable' || createError.message.endsWith('forkAnchorUnavailable')
            ? '当前引擎无法从历史节点派生。'
            : createError.code === 'invalidForkAnchor' || createError.message.endsWith('invalidForkAnchor')
            ? '原会话或选定回复已不可派生，请返回原文重新选择。'
            : createError.code === 'cancelled' ? '任务已取消。' : createError.message.endsWith('atlasAuthRequired')
            ? '认证失败。请在终端运行 atlas，重新登录或更新模型服务的 API 密钥后再次发送。'
            : ['invalidModel', 'policy_denied', 'unknown_model'].some(code => createError.message.endsWith(code))
            ? '所选模型已不可用，请重新检测后选择，或使用 AtlasCode 默认模型。'
            : createError.message.endsWith('modelQueryFailed')
            ? '无法读取引擎模型配置，请重新检测后重试。'
            : ['atlasModelRequired', 'model_not_configured'].some(code => createError.message.endsWith(code))
            ? '模型尚未配置。请在终端运行 atlas 完成模型设置，确认可以对话后再次发送。'
            : createError.httpStatus === 502
            ? '任务启动失败。请检查 Atlas 的模型配置和登录状态，重启服务后重试。'
            : '未能创建会话，请检查工作区和连接后重试。'}
          <button type='button' onClick={() => setAttempt(n => n + 1)}>刷新模型</button>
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
          <span>{derive.messageId ? `从「${derive.title}」选定的回复派生` : `从「${derive.title}」派生`}</span>
        </label>
      )}
      {current?.state === 'legacy' && <p>此版本 AtlasCode 仅支持跟随引擎默认模型。</p>}
      {current?.state === 'failed' && <p role='alert'>无法读取模型配置。 <button type='button' onClick={() => setAttempt(n => n + 1)}>重新读取</button></p>}
      {current?.state === 'ready' && current.effectiveDefault?.status === 'unavailable' && <p role='status'>当前默认模型不可用，请选择其他模型或检查引擎配置。</p>}
      <ComposerInput
        first
        modelControl={<ComposerModel catalog={current} value={model} disabled={pending || !workspaceId}
          onChange={ref => { if (workspaceId) setSelection({ workspaceId, ref }) }} />}
        autoAvailable={permissions?.auto && (!model || permissions.model === model)}
        autoReason={model && permissions?.model !== model ? '所选模型未经验证' : permissionReason(permissions?.reason)}
        bypassAvailable={permissions?.bypass}
        disabled={workspaceId === null || !!health || Boolean(model && !modelAvailable)}
        draft={draft}
        upload={upload}
        workspaceId={workspaceId ?? undefined}
        permissionValue={permissionValue}
        bypassEnabled={bypassEnabled}
        permissionUnconfirmed={permissionUnconfirmed}
        authorizationRevision={authorizationRevision}
        draftKey={draftKey}
        onPermissionSelect={onPermissionSelect}
        onBypassConfirm={onBypassConfirm}
        onBypassExit={onBypassExit}
        onSubmit={async (text, attachments, permission) => {
          if (workspaceId === null) return
          setPending(true)
          try {
            await onCreate(workspaceId, text, deriveOn ? derive?.sessionId : undefined, attachments, model || undefined, permission, deriveOn ? derive?.messageId : undefined)
          } finally {
            setPending(false)
          }
        }}
      />
    </div>
  )
}
