// W2-T1 宿主 revision 授权态（04 工单 §W2-1；F4 会签 2026-12-21 四裁定）。
//
// 存储面 = `<cfgDir>/.atlas.json` 同域 sidecar 顶层 `permissionState` 子面
//（0600 + temp+rename 原子写——projectRegistry 同形）。**命名空间隔离硬要求
//（review，会签判据）**：permission 子面 revision 与 trustRevision 分命名
// 空间各计——本面写 = 读全文件 → 仅并 `permissionState` 键 → 原子写回（未知
// 顶层键原样保留），信任面（A 卡 CLI 写 projects/trustRevision）零顶掉。
// 键 = `<actor>:<workspaceId>:<sessionKey>`；值 = {mode, revision,
// bypassAuthorized, confirmedActor, confirmedAt}。actor 绑 fail-closed
//（F4 终裁②）：bypass 授权仅确认 actor 本人可用，他 actor = 未确认拒绝面。
// 损坏根 = fail-closed 读缺省 + 写面自愈重建子面（A 卡 fail-open 同族）。
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface PermissionEntry {
  mode: 'default' | 'auto' | 'bypassPermissions'
  revision: number
  bypassAuthorized: boolean
  confirmedActor?: string
  confirmedAt?: number
}

export interface PermissionRead {
  mode: 'default' | 'auto' | 'bypassPermissions'
  revision: number
  bypassAuthorized: boolean
}

type Root = Record<string, unknown>

const STATE_KEY = 'permissionState'

function entryKey(actor: string, workspaceId: string, sessionKey: string): string {
  return `${actor}:${workspaceId}:${sessionKey}`
}

function normEntry(raw: unknown): PermissionRead {
  const e = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const mode = e.mode === 'auto' || e.mode === 'bypassPermissions' ? e.mode : 'default'
  return {
    mode,
    revision: typeof e.revision === 'number' && Number.isFinite(e.revision) ? e.revision : 0,
    bypassAuthorized: e.bypassAuthorized === true,
  }
}

export class PermissionStateStore {
  private readonly file: string

  constructor(cfgDir: string) {
    this.file = join(cfgDir, '.atlas.json')
  }

  private readRoot(): { root: Root; healthy: boolean } {
    try {
      const raw = readFileSync(this.file, 'utf8')
      const parsed = JSON.parse(raw) as unknown
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return { root: parsed as Root, healthy: true }
      }
      return { root: {}, healthy: false }
    } catch {
      return { root: {}, healthy: false }
    }
  }

  private writeRoot(root: Root): void {
    // 0600 + temp+rename 原子写（projectRegistry 同形；坏根自愈 = 子面重建）。
    const temp = this.file + '.' + randomUUID()
    writeFileSync(temp, JSON.stringify(root), { mode: 0o600, flag: 'wx' })
    renameSync(temp, this.file)
  }

  private mutate(actor: string, workspaceId: string, sessionKey: string, patch: (entry: Record<string, unknown>) => Record<string, unknown>): PermissionEntry {
    const { root } = this.readRoot()
    const face = (typeof root[STATE_KEY] === 'object' && root[STATE_KEY] !== null && !Array.isArray(root[STATE_KEY])
      ? root[STATE_KEY] : {}) as Record<string, Record<string, unknown>>
    const key = entryKey(actor, workspaceId, sessionKey)
    const prev = normEntry(face[key])
    const next = patch({ mode: prev.mode, revision: prev.revision, bypassAuthorized: prev.bypassAuthorized })
    face[key] = next
    root[STATE_KEY] = face
    this.writeRoot(root)
    return next as unknown as PermissionEntry
  }

  get(actor: string, workspaceId: string, sessionKey: string): PermissionRead {
    const { root } = this.readRoot()
    const face = root[STATE_KEY]
    const raw = typeof face === 'object' && face !== null ? (face as Record<string, unknown>)[entryKey(actor, workspaceId, sessionKey)] : undefined
    return normEntry(raw)
  }

  /** Bypass 确认（绑定确认 actor——F4 终裁②）；revision 单调递增。 */
  confirmBypass(actor: string, workspaceId: string, sessionKey: string): PermissionEntry {
    return this.mutate(actor, workspaceId, sessionKey, prev => ({
      mode: 'bypassPermissions',
      revision: prev.revision + 1,
      bypassAuthorized: true,
      confirmedActor: actor,
      confirmedAt: Date.now(),
    }))
  }

  /** 模式设定（expectedRevision 在场 = 乐观锁——陈旧写入 fail-closed）。 */
  setMode(actor: string, workspaceId: string, sessionKey: string, mode: PermissionEntry['mode'], opts?: { expectedRevision?: number }): PermissionEntry {
    const { root } = this.readRoot()
    const face = (typeof root[STATE_KEY] === 'object' && root[STATE_KEY] !== null && !Array.isArray(root[STATE_KEY])
      ? root[STATE_KEY] : {}) as Record<string, Record<string, unknown>>
    const key = entryKey(actor, workspaceId, sessionKey)
    const prev = normEntry(face[key])
    if (opts?.expectedRevision !== undefined && opts.expectedRevision !== prev.revision) {
      throw new Error(`stale permission state write (expected revision ${opts.expectedRevision}, current ${prev.revision})`)
    }
    return this.mutate(actor, workspaceId, sessionKey, p => ({
      mode,
      revision: p.revision + 1,
      bypassAuthorized: mode === 'bypassPermissions' ? p.bypassAuthorized : false,
    }))
  }

  /** Bypass 可用判（actor 绑 fail-closed：仅确认 actor 本人 = true）。 */
  bypassAuthorizedFor(actor: string, workspaceId: string, sessionKey: string): boolean {
    const { root } = this.readRoot()
    const face = root[STATE_KEY]
    const raw = typeof face === 'object' && face !== null ? (face as Record<string, unknown>)[entryKey(actor, workspaceId, sessionKey)] : undefined
    const e = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
    return e.bypassAuthorized === true && e.confirmedActor === actor
  }
}

// 0600 面断言辅助（判据用；生产零消费）。
export function permissionFileMode(cfgDir: string): number {
  try { return statSync(join(cfgDir, '.atlas.json')).mode & 0o777 } catch { return 0 }
}
