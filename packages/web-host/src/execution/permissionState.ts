// W2-T1 宿主 revision 授权态（04 工单 §W2-1；F4 会签 2026-12-21 四裁定）。
//
// 存储面 = `<cfgDir>/permission-state.json` **独立单主文件**（0600 +
// temp+rename 原子写）。安全复审 2026-12-21 裁定脱离 .atlas.json 共享面：
// 引擎 CLI 同样 RMW .atlas.json（trust 子面）且不守主机锁——共享文件 +
// 原子 rename = 整文件 last-writer-wins（丢对方子面更新，rename 不足）；
// 独立单主文件 = 宿主进程唯一写者（一实例一 cfg 一 host），单线程同步
// RMW = 天然临界区（并发判据②④结构性消除）。同目录同 0600 纪律 =
// 预注册①「同域 sidecar」精神保持（免第二状态域语义不动：仍是宿主侧
// 实例配置根内的宿主自有状态），隔离从逻辑子面升级为文件级。
// 键 = JSON.stringify([actor, workspaceId, sessionKey])（无歧义编码——
// 安全复审①：分隔符拼接对含 ':' 组件有碰撞类）。
// 值 = {mode, revision, bypassAuthorized, confirmedActor, confirmedAt}。
// actor 绑 fail-closed（F4 终裁②）：bypass 授权仅确认 actor 本人可用。
// 损坏文件 = fail-closed 读缺省 + 写面自愈重建（A 卡 fail-open 同族）。
import { randomUUID } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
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

type Face = Record<string, Record<string, unknown>>

const FILE_NAME = 'permission-state.json'

/** 无歧义键编码（安全复审①：分隔符拼接对含 ':' 组件有碰撞类）。 */
export function entryKey(actor: string, workspaceId: string, sessionKey: string): string {
  return JSON.stringify([actor, workspaceId, sessionKey])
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
    this.file = join(cfgDir, FILE_NAME)
  }

  private readFace(): Face {
    try {
      const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
        return parsed as Face
      }
      return {}
    } catch {
      return {}
    }
  }

  private writeFace(face: Face): void {
    const temp = this.file + '.' + randomUUID()
    writeFileSync(temp, JSON.stringify(face), { mode: 0o600, flag: 'wx' })
    renameSync(temp, this.file)
  }

  private mutate(actor: string, workspaceId: string, sessionKey: string, patch: (prev: PermissionRead) => Record<string, unknown>): PermissionEntry {
    // 单主单线程：读-改-写全程同步执行 = 临界区（安全复审②④：无跨进程
    // 写者，无 RMW 竞态；乐观锁校验与变更同段完成）。
    const face = this.readFace()
    const key = entryKey(actor, workspaceId, sessionKey)
    const next = patch(normEntry(face[key]))
    face[key] = next
    this.writeFace(face)
    return next as unknown as PermissionEntry
  }

  get(actor: string, workspaceId: string, sessionKey: string): PermissionRead {
    return normEntry(this.readFace()[entryKey(actor, workspaceId, sessionKey)])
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
    const face = this.readFace()
    const prev = normEntry(face[entryKey(actor, workspaceId, sessionKey)])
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
    const e = (this.readFace()[entryKey(actor, workspaceId, sessionKey)] ?? {}) as Record<string, unknown>
    return e.bypassAuthorized === true && e.confirmedActor === actor
  }
}
