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

function sidecarPath(scopeDir: string, file: string): string {
  return join(scopeDir, SIDECAR_DIR, file)
}

/** 读 sidecar JSON：缺席 → null（静默）；存在但不可解析 → null + stderr 注记。 */
function readSidecarJson(scopeDir: string, file: string): unknown {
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

/** 原子写：同目录 tmp + rename（进程内串行调用面；崩溃窗 ≤ 单文件 rename）。 */
function writeSidecarJson(scopeDir: string, file: string, value: unknown): void {
  const dir = join(scopeDir, SIDECAR_DIR)
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  writeFileSync(tmp, JSON.stringify(value), 'utf8')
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

/** 标题 override 写：并入既有 map（同 id 覆盖）。 */
export function writeTitleOverride(scopeDir: string, sessionId: string, title: string): void {
  const titles = readTitleOverrides(scopeDir)
  titles.set(sessionId, title)
  writeSidecarJson(scopeDir, TITLES_FILE, { v: 0, titles: Object.fromEntries([...titles.entries()].sort()) })
}
