import { execFile } from 'node:child_process'
export type PermissionMode = 'default' | 'bypassPermissions' | 'auto'

export function verifyPermissionSelection(value: unknown, confirmed: unknown, local: boolean, available: boolean) {
  if (value === undefined || value === 'default') return { mode: 'default' } as const
  if (value === 'auto') return available ? { mode: 'auto' } as const : { error: '当前工作区或模型不支持自动模式。' } as const
  if (value !== 'bypassPermissions') return { error: '无效的权限模式。' } as const
  if (!available) return { error: '当前 AtlasCode 运行环境不支持 Bypass。' } as const
  if (!local || confirmed !== true) return { error: 'Bypass 须在本机工作台确认后提交。' } as const
  return { mode: 'bypassPermissions' } as const
}

export function readPermissionReceipt(line: string): { sessionId: string; mode: string; workspaceId?: string; requested?: string; failed?: string; version?: number } | undefined {
  if (!line.includes('"permission_mode"')) return
  try {
    const event = JSON.parse(line)
    if (event.type === 'system' && event.subtype === 'permission_mode_failed' && event.v === 1 &&
      typeof event.session_id === 'string' && typeof event.workspace_id === 'string' &&
      event.requested === 'auto' && typeof event.reason === 'string' && /^[a-z_]{1,40}$/.test(event.reason)) {
      return { sessionId: event.session_id, workspaceId: event.workspace_id, requested: 'auto',
        failed: event.reason, mode: '', version: 1 }
    }
    if (event.type === 'system'  && event.subtype === 'permission_mode'
      && typeof event.session_id === 'string'
      && ['default', 'acceptEdits', 'plan', 'dontAsk', 'bypassPermissions', 'auto'].includes(event.effective)) {
      return { sessionId: event.session_id, mode: event.effective, workspaceId: event.workspace_id, requested: event.requested, version: event.v }
    }
  } catch { /* Malformed receipts have no effect. */ }
}

export function supportsPermissionRules(version?: string) {
  const parts = version?.split('.').map(Number)
  if (!parts || parts.length !== 3) return false
  const [major = 0, minor = 0, patch = 0] = parts
  return major > 0 || minor > 1 || (minor === 1 && patch >= 156)
}

export function permissionCommand(cli: string, cwd: string, args: string[]): Promise<unknown> {
  return new Promise(resolve => {
    execFile(cli, ['permissions', ...args, '--json', '--version-contract', '1'],
      { cwd, env: { ...process.env }, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 }, (error, stdout) => {
        if (!error) try { resolve(JSON.parse(stdout)); return } catch { /* Malformed wire. */ }
        resolve(undefined)
      }).stdin?.end()
  })
}

export interface PermissionCapabilities {
  workspaceId: string
  model: string | null
  auto: boolean
  reason?: string
  bypass: boolean
  rules: boolean
  /** W45 卡 1 CS2a（0.1.171+ additive）：auto_diagnostic 四键严格投影——
   *  缺席 = 字段缺席（旧引擎 CS-06）；credential_status 闭集外（含冻结保留
   *  位 verified|invalid）或任一键违形 = 整体弃（fail-closed 零部分采信）。 */
  autoDiagnostic?: { configured: boolean; modelRef: string | null; credentialStatus: string; note: string }
}

/** CS2a 四键严格投影（additive 容忍 + fail-closed 整体弃）。 */
function projectAutoDiagnostic(raw: unknown): { configured: boolean; modelRef: string | null; credentialStatus: string; note: string } | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const d = raw as Record<string, unknown>
  if (typeof d.configured !== 'boolean' || !(d.model_ref === null || typeof d.model_ref === 'string')) return undefined
  if (d.credential_status !== 'unverified' && d.credential_status !== 'missing') return undefined
  if (typeof d.note !== 'string') return undefined
  return { configured: d.configured, modelRef: d.model_ref, credentialStatus: d.credential_status, note: d.note }
}

export async function queryPermissionCapabilities(cli: string, cwd: string): Promise<PermissionCapabilities | undefined> {
  const data = await permissionCommand(cli, cwd, ['capabilities']) as {
    v?: unknown; workspace_id?: unknown; session_id?: unknown; model?: unknown
    modes?: { auto?: { available?: unknown; reason?: unknown }; bypassPermissions?: { available?: unknown } }
    rules?: { v?: unknown }
    auto_diagnostic?: unknown
  } | undefined
  if (data?.v !== 1 || data.session_id !== null || typeof data.workspace_id !== 'string') return
  const reason = data.modes?.auto?.reason
  const autoDiagnostic = data.auto_diagnostic === undefined ? undefined : projectAutoDiagnostic(data.auto_diagnostic)
  return { workspaceId: data.workspace_id, model: typeof data.model === 'string' ? data.model : null,
    auto: data.modes?.auto?.available === true, bypass: data.modes?.bypassPermissions?.available === true,
    rules: data.rules?.v === 1,
    ...(typeof reason === 'string' && /^[a-z_]{1,40}$/.test(reason) ? { reason } : {}),
    ...(autoDiagnostic ? { autoDiagnostic } : {}) }
}
