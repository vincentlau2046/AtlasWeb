// W-USE-1 格 5（④ 新建会话）—— 会话列新建会话入口（纯投影）。
// gate：probe ≠ ready → 零渲染（Composer 同族：execution off = 零渲染，
// 不是 disabled 占位——工单字面「capability-gated Composer 同族」）；
// workspaces 空 → 零渲染（WorkspaceListPanel fail-closed 同族）。工作区
// 解析：单 workspace 无选择 → auto 唯一项（空实例首屏死端消除）；多
// workspace 无选择 → hint 面 + 提交禁用（不杜撰绑定）。纪律：选择 ≠ 授权
// ——服务端逐命令 workspaceAuth（E1）对表不变；创建错误面 = status.error
// 同族（data-new-session-error 行，input 文本失败保留）。
import { useState } from 'react'
import type { ExecutionPhase } from '../execution/executionController.ts'

export interface NewSessionPanelProps {
  phase: ExecutionPhase
  workspaces: Array<{ workspaceId: string }>
  selectedWorkspaceId: string | null
  /** 创建面拒绝明示（status.error 同族；probe 失败走 phase 零渲染，不可达此处）。 */
  createError?: { code: string; message: string }
  onCreate(workspaceId: string, text: string): void | Promise<void>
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

export function NewSessionPanel({ phase, workspaces, selectedWorkspaceId, createError, onCreate }: NewSessionPanelProps) {
  // probe=off / disabled / error / probing → 零渲染（执行面不存在，非禁用态）。
  if (phase !== 'ready') return null
  // workspaces 空 → 零渲染（无授权工作区 = 无创建目标，fail-closed）。
  if (workspaces.length === 0) return null
  return (
    <NewSessionForm
      workspaces={workspaces}
      selectedWorkspaceId={selectedWorkspaceId}
      createError={createError}
      onCreate={onCreate}
    />
  )
}

function NewSessionForm({ workspaces, selectedWorkspaceId, createError, onCreate }: Omit<NewSessionPanelProps, 'phase'>) {
  const [text, setText] = useState('')
  const workspaceId = resolveCreateWorkspace(workspaces, selectedWorkspaceId)
  const submit = (): void => {
    if (workspaceId === null || text.trim().length === 0) return
    // 成功清输入、失败保留（Composer 同族）；错误面由 status.error 承载
    // （props 回流 data-new-session-error），此处防 unhandled rejection。
    void (async () => {
      await onCreate(workspaceId, text)
      setText('')
    })().catch(() => {})
  }
  return (
    <div className='webcode-new-session' data-new-session-panel>
      <div className='webcode-new-session-title'>新建会话</div>
      {createError !== undefined && (
        <div className='webcode-new-session-error' data-new-session-error role='alert'>{createError.message}</div>
      )}
      {workspaceId === null && (
        <div className='webcode-new-session-hint' data-new-session-hint>请先选择工作区再新建会话</div>
      )}
      <input
        className='webcode-new-session-input'
        data-new-session-input
        type='text'
        placeholder='首条消息…'
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <button
        className='webcode-new-session-submit'
        data-new-session-submit
        type='button'
        disabled={workspaceId === null}
        onClick={submit}
      >新建会话</button>
    </div>
  )
}
