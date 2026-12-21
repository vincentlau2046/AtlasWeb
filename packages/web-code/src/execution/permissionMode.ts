import { useEffect, useState } from 'react'

export type PermissionSelection = { permissionMode: 'auto' }
  // W2-T7：bypass 提交必携宿主授权版本（fail-closed 面）+ 草稿引用键
  //（settle 窗携带——已确认 Bypass 随键 + 版本校验，建会话单次转移）。
  | { permissionMode: 'bypassPermissions'; bypassConfirmed: true; authorizationRevision: number; draftKey?: string }
export const permissionLabels: Record<string, string> = {
  default: '审批', bypassPermissions: 'Bypass', auto: '自动',
  acceptEdits: '自动接受编辑', dontAsk: '拒绝需审批操作', plan: '计划',
}

export function usePermissionMode(workspaceId?: string, sessionId?: string | null, turnId?: string | null, running = false) {
  const key = JSON.stringify([workspaceId, sessionId, turnId])
  const [state, setState] = useState<{ key: string; bypass: boolean; auto?: boolean; reason?: string; model?: string; rules?: boolean; effective?: string; failure?: string; revision?: number; bypassAuthorized?: boolean }>()
  useEffect(() => {
    if (!workspaceId) return
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const params = new URLSearchParams({ workspaceId })
    if (sessionId) params.set('sessionId', sessionId)
    if (turnId) params.set('turnId', turnId)
    async function read() {
      try {
        const res = await fetch('/execution/permission-mode?' + params, { signal: abort.signal, cache: 'no-store' })
        if (!res.ok) throw Error('permission mode unavailable')
        const value = await res.json()
        if (!abort.signal.aborted) setState({ key, bypass: value.bypass === true,
          auto: value.auto === true, rules: value.rules === true,
          reason: typeof value.reason === 'string' ? value.reason : undefined,
          model: typeof value.model === 'string' ? value.model : undefined,
          failure: typeof value.failure === 'string' ? value.failure : undefined,
          effective: typeof value.effective === 'string' ? value.effective : undefined,
          // W2-T7：宿主授权态字段（hydrate 版本柄——刷新续接后 bypass 提交
          // 仍携版本；零授权态字段缺席 = undefined → 载荷 fail-closed）。
          revision: typeof value.revision === 'number' ? value.revision : undefined,
          bypassAuthorized: value.bypassAuthorized === true })
      } catch {
        if (!abort.signal.aborted) setState({ key, bypass: false })
      } finally {
        if (running && !abort.signal.aborted) timer = setTimeout(read, 1000)
      }
    }
    void read()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [key, workspaceId, sessionId, turnId, running])
  return state?.key === key ? state : undefined
}

export function permissionReason(code?: string) {
  switch (code) {
    case 'workspace_untrusted': return '工作区未在 AtlasCode 信任'
    case 'model_unsupported': return '模型不支持'
    case 'classifier_unavailable': return '分类器不可用'
    case 'policy_denied': return '策略要求人工审批'
    case 'scope_denied': return '权限范围不可用'
    default: return '当前不可用'
  }
}
