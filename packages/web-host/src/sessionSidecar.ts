/**
 * W-USE-2 T2（S2/S3）：host 自有 sidecar 命名空间——scope 目录内 `.atlasweb/`。
 *
 * - `deleted.json`：会话 tombstone（「从列表移除」语义——list/search 过滤，
 *   引擎转录零触碰，直接 replay 已删 id 仍可达；工单 §3-2）。
 * - `titles.json`：标题 override（list 投影覆盖显示；工单 v1.1 必改 1——
 *   custom-title 系引擎转录元数据行，host 直写违红线，故落自有 sidecar）。
 *
 * 工程钉（工单 v1.1 建议 1）：
 * - 原子写：同目录 `<file>.tmp-<pid>-<ts>-<rand>` + rename（同目录 rename 原子）；
 * - 损坏 fail-open：坏 JSON / 形状越界 → 视为空（越界项忽略），文件存在但
 *   损坏时 stderr 注记（缺席属常态零噪音）；host 零崩。
 * - 零引擎转录触碰：本模块写路径恒在 `.atlasweb/` 内。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SIDECAR_DIR = '.atlasweb'
const DELETED_FILE = 'deleted.json'
const TITLES_FILE = 'titles.json'
const PINS_FILE = 'pins.json'
const PINS_CAP = 500
const GROUPS_FILE = 'groups.json'
const GROUPS_CAP = 50
const GROUP_MEMBERS_CAP = 200
const GROUP_TITLE_MAX_CODEPOINTS = 40

function sidecarPath(scopeDir: string, file: string): string {
  return join(scopeDir, SIDECAR_DIR, file)
}

/** 读 sidecar JSON：缺席 → null（静默）；存在但不可解析 → null + stderr 注记。 */
export function readSidecarJson(scopeDir: string, file: string): unknown {
  let raw: string
  try {
    raw = readFileSync(sidecarPath(scopeDir, file), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      process.stderr.write(`sessionSidecar: ${file} unreadable (${String(error)}); failing open as empty\n`)
    }
    return null
  }
  try {
    return JSON.parse(raw) as unknown
  } catch {
    process.stderr.write(`sessionSidecar: ${file} corrupt (invalid JSON); failing open as empty\n`)
    return null
  }
}

/** tombstone 读面：`{v:0, deleted:[{sessionId, deletedAt}]}` → id 集；越界项忽略。 */
export function readDeletedSessionIds(scopeDir: string): Set<string> {
  const raw = readSidecarJson(scopeDir, DELETED_FILE)
  const out = new Set<string>()
  const deleted = (raw as { deleted?: unknown } | null)?.deleted
  if (Array.isArray(deleted)) {
    for (const entry of deleted) {
      const sessionId = (entry as { sessionId?: unknown } | null)?.sessionId
      if (typeof sessionId === 'string' && sessionId.length > 0) out.add(sessionId)
    }
  }
  return out
}

/** 标题 override 读面：`{v:0, titles:{[sessionId]: title}}` → map；非串值忽略。 */
export function readTitleOverrides(scopeDir: string): Map<string, string> {
  const raw = readSidecarJson(scopeDir, TITLES_FILE)
  const out = new Map<string, string>()
  const titles = (raw as { titles?: unknown } | null)?.titles
  if (typeof titles === 'object' && titles !== null) {
    for (const [sessionId, title] of Object.entries(titles as Record<string, unknown>)) {
      if (typeof title === 'string' && sessionId.length > 0) out.set(sessionId, title)
    }
  }
  return out
}

/** 原子写：同目录 tmp + rename（进程内串行调用面；崩溃窗 ≤ 单文件 rename）。
 * 0600 化 2026-12-07 W-FILE-1 T2——tmp 恒新建（mode 必生效），rename 保持 →
 * 终件 0600；存量 0644 件随下次重写归化，不扫陈件（工单 §2 钉 8 / §5-6）。 */
export function writeSidecarJson(scopeDir: string, file: string, value: unknown): void {
  const dir = join(scopeDir, SIDECAR_DIR)
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  writeFileSync(tmp, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, sidecarPath(scopeDir, file))
}

/** tombstone 增量写：并入既有集（幂等——同 id 零重复行）。 */
export function writeDeletedSessionIds(scopeDir: string, sessionIds: readonly string[]): void {
  const merged = readDeletedSessionIds(scopeDir)
  for (const sessionId of sessionIds) merged.add(sessionId)
  const deletedAt = new Date().toISOString()
  const deleted = [...merged].sort().map(sessionId => ({ sessionId, deletedAt }))
  writeSidecarJson(scopeDir, DELETED_FILE, { v: 0, deleted })
}

export function readArchivedSessions(scopeDir: string): Set<string> {
  const raw = readSidecarJson(scopeDir, 'archived.json') as { sessionIds?: unknown } | null
  return new Set(Array.isArray(raw?.sessionIds) ? raw.sessionIds.filter(id => typeof id === 'string') : [])
}

export function writeArchivedSession(scopeDir: string, sessionId: string, archived: boolean): void {
  const ids = readArchivedSessions(scopeDir)
  if (ids.has(sessionId) === archived) return
  if (archived) ids.add(sessionId)
  else ids.delete(sessionId)
  writeSidecarJson(scopeDir, 'archived.json', { v: 0, sessionIds: [...ids].sort() })
}

/** 标题 override 写：并入既有 map（同 id 覆盖）。 */
export function writeTitleOverride(scopeDir: string, sessionId: string, title: string): void {
  const titles = readTitleOverrides(scopeDir)
  titles.set(sessionId, title)
  writeSidecarJson(scopeDir, TITLES_FILE, { v: 0, titles: Object.fromEntries([...titles.entries()].sort()) })
}

// —— W-SIDE-1 T1：pin 面（pins.json，工单 docs/2026-12-06-sidebar-pin-group-ticket.md
// §2 钉）。帽 fail-closed（400 invalidRequest 由上层映射）；写侧原子同族；
// 读侧 fail-open 同族。

/** sidecar 域 invalidRequest（帽越界面；httpHost 按 code → 400）。 */
function sidecarInvalidRequest(message: string): Error {
  const error = new Error(message)
  ;(error as { code?: string }).code = 'invalidRequest'
  return error
}

/** pin 读面：`{v:0, pins:[{sessionId, pinnedAt}]}` → Map；非形项忽略。 */
export function readPins(scopeDir: string): Map<string, string> {
  const raw = readSidecarJson(scopeDir, PINS_FILE)
  const out = new Map<string, string>()
  const pins = (raw as { pins?: unknown } | null)?.pins
  if (Array.isArray(pins)) {
    for (const entry of pins) {
      const sessionId = (entry as { sessionId?: unknown } | null)?.sessionId
      const pinnedAt = (entry as { pinnedAt?: unknown } | null)?.pinnedAt
      if (typeof sessionId === 'string' && sessionId.length > 0 && typeof pinnedAt === 'string') {
        out.set(sessionId, pinnedAt)
      }
    }
  }
  return out
}

/** pins.json 序列化形（sessionId 字典序稳定写——文件序与展示序解耦）。 */
function serializePins(pins: Map<string, string>): Array<{ sessionId: string; pinnedAt: string }> {
  return [...pins.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([sessionId, pinnedAt]) => ({ sessionId, pinnedAt }))
}

/**
 * pin 写面：幂等——重 pin 刷新 pinnedAt（「最近置顶在上」投影序的时基）；
 * pinned=false 移除（未 pin id = no-op）。帽 500 fail-closed（新增第 501 个
 * 抛 invalidRequest；集内重 pin = 刷新非新增，不触帽）。
 */
export function writePin(scopeDir: string, sessionId: string, pinned: boolean): void {
  const pins = readPins(scopeDir)
  if (!pinned) {
    if (!pins.delete(sessionId)) return // 未 pin id unpin = no-op 零写
    writeSidecarJson(scopeDir, PINS_FILE, { v: 0, pins: serializePins(pins) })
    return
  }
  if (!pins.has(sessionId) && pins.size >= PINS_CAP) {
    throw sidecarInvalidRequest(`pins cap exceeded (${PINS_CAP})`)
  }
  pins.set(sessionId, new Date().toISOString())
  writeSidecarJson(scopeDir, PINS_FILE, { v: 0, pins: serializePins(pins) })
}

// —— W-SIDE-1 T2：分组面（groups.json，工单 §2 钉）。数组序 = 展示序（创建
// 序）；members 序 = 并入序（并入尾部）；单归属强执；deleteGroup 缺组幂等
// 零错（v1.1 必改 1——HTTP DELETE 幂等惯例 + 读后删除竞态 UX）；帽 fail-closed。

export interface GroupEntry {
  groupId: string
  title: string
  members: string[]
}

/** 分组读面：`{v:0, groups:[{groupId,title,members}]}`；非形项忽略（fail-open 同族）。 */
export function readGroups(scopeDir: string): GroupEntry[] {
  const raw = readSidecarJson(scopeDir, GROUPS_FILE)
  const groups = (raw as { groups?: unknown } | null)?.groups
  if (!Array.isArray(groups)) return []
  const out: GroupEntry[] = []
  for (const entry of groups) {
    const groupId = (entry as { groupId?: unknown } | null)?.groupId
    const title = (entry as { title?: unknown } | null)?.title
    const members = (entry as { members?: unknown } | null)?.members
    if (
      typeof groupId === 'string' && groupId.length > 0
      && typeof title === 'string'
      && Array.isArray(members) && members.every(member => typeof member === 'string' && member.length > 0)
    ) {
      out.push({ groupId, title, members })
    }
  }
  return out
}

/** 组标题码点界（1-40，fail-closed）。trim 归 host（renameSession 先例）。 */
function validateGroupTitle(title: string): void {
  const codePoints = [...title].length
  if (codePoints < 1 || codePoints > GROUP_TITLE_MAX_CODEPOINTS) {
    throw sidecarInvalidRequest(`group title must be 1-${GROUP_TITLE_MAX_CODEPOINTS} code points`)
  }
}

/** 建组：groupId = `g-<ts>-<rand6>`；创建序 = 数组序（展示序）。 */
export function createGroup(scopeDir: string, title: string): { groupId: string } {
  validateGroupTitle(title)
  const groups = readGroups(scopeDir)
  if (groups.length >= GROUPS_CAP) {
    throw sidecarInvalidRequest(`groups cap exceeded (${GROUPS_CAP})`)
  }
  const groupId = `g-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  groups.push({ groupId, title, members: [] })
  writeSidecarJson(scopeDir, GROUPS_FILE, { v: 0, groups })
  return { groupId }
}

/** 组重命名：缺组 → invalidRequest。 */
export function renameGroup(scopeDir: string, groupId: string, title: string): void {
  validateGroupTitle(title)
  const groups = readGroups(scopeDir)
  const group = groups.find(entry => entry.groupId === groupId)
  if (group === undefined) throw sidecarInvalidRequest('group not found')
  group.title = title
  writeSidecarJson(scopeDir, GROUPS_FILE, { v: 0, groups })
}

/** 删组：缺组幂等零错；成员随组移除（回落 rest 区 = 渲染面自然结果）。 */
export function deleteGroup(scopeDir: string, groupId: string): void {
  const groups = readGroups(scopeDir)
  const next = groups.filter(entry => entry.groupId !== groupId)
  if (next.length === groups.length) return // 缺组 no-op 零写
  writeSidecarJson(scopeDir, GROUPS_FILE, { v: 0, groups: next })
}

/**
 * 会话归属：单归属强执（并入前自其它组 members 移除）；并入尾部（组内展示
 * 序）；同组重并 = 幂等保位；null = 移出（未归属 id no-op）；缺组 →
 * invalidRequest；帽每组 members ≤ 200 fail-closed。
 */
export function setSessionGroup(scopeDir: string, sessionId: string, groupId: string | null): void {
  const groups = readGroups(scopeDir)
  if (groupId === null) {
    let changed = false
    for (const group of groups) {
      const filtered = group.members.filter(member => member !== sessionId)
      if (filtered.length !== group.members.length) {
        group.members = filtered
        changed = true
      }
    }
    if (changed) writeSidecarJson(scopeDir, GROUPS_FILE, { v: 0, groups })
    return
  }
  const target = groups.find(entry => entry.groupId === groupId)
  if (target === undefined) throw sidecarInvalidRequest('group not found')
  for (const group of groups) {
    if (group.groupId !== groupId) {
      const idx = group.members.indexOf(sessionId)
      if (idx >= 0) group.members.splice(idx, 1)
    }
  }
  if (!target.members.includes(sessionId)) {
    if (target.members.length >= GROUP_MEMBERS_CAP) {
      throw sidecarInvalidRequest(`group members cap exceeded (${GROUP_MEMBERS_CAP})`)
    }
    target.members.push(sessionId)
  }
  writeSidecarJson(scopeDir, GROUPS_FILE, { v: 0, groups })
}
