import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, opendir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { EXT_TEXT } from '../workspaceFile'
import { readSidecarJson, writeSidecarJson } from '../sessionSidecar'
import type { ExecutionTurnRunner } from './upstream'

const execute = promisify(execFile)
const maxPatch = 1024 * 1024
const maxFiles = 4000
const excluded = new Set(['node_modules', 'vendor', 'dist', 'build', 'coverage', '__pycache__'])

export function deliveryPath(path: string) {
  const parts = path.split(/[\\/]/)
  return parts.every(part => part && !part.startsWith('.') && !excluded.has(part))
    && !/[\x00-\x1f]|credential|secret|password|(?:^|[._/-])(?:env|token|private[_-]?key)(?:[._/-]|$)/i.test(path)
    && EXT_TEXT.has(path.split('.').pop()!.toLowerCase())
}

// A user-authored list is explicit. Never infer obligations from arbitrary
// filenames in assistant prose, code samples or tool output.
export function requestedFiles(text: string): string[] {
  const line = /^(?:交付文件|预期文件|Deliverables)[：:][ \t]*([^\r\n]{1,2048})$/im.exec(text)?.[1]
  if (!line) return []
  const files = [...new Set(line.split(/[,，、]/).map(name => name.trim()))]
  return files.length <= 12 && files.every(path => path.length <= 240 &&
    !/[\\:*?"<>|\x00-\x1f]/.test(path) && deliveryPath(path)) ? files : []
}

type Snapshot = { skipped: Set<string>; files: Map<string, Buffer>; limited: boolean; git: boolean }
type Change = { path: string; kind: 'added' | 'deleted' | 'modified'; patch?: string; afterHash?: string }
type Report = { snapshotId?: string; baseOid?: string | null; requested?: string[]; outcome?: 'completed' | 'failed' | 'cancelled'; executionInstance?: string; turnId?: string; started: number; ended: number; changes: Change[]; limited: boolean; unavailable?: boolean }

export async function workspaceHead(root: string): Promise<string | null> {
  try {
    const { stdout } = await execute('git', ['rev-parse', '--verify', 'HEAD'], { cwd: root, timeout: 3000 })
    return /^[a-f0-9]{40,64}$/.test(stdout.trim()) ? stdout.trim() : null
  } catch { return null }
}

async function hasRepository(root: string) {
  for (let dir = root; ; dir = dirname(dir)) {
    try {
      await lstat(join(dir, '.git'))
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    if (dir === dirname(dir)) return false
  }
}

async function candidates(root: string, git: boolean) {
  if (git) {
    const { stdout } = await execute('git', ['-c', 'core.fsmonitor=false', 'ls-files', '-z', '-co', '--exclude-standard', '--', '.'],
      { cwd: root, timeout: 3000, maxBuffer: 2 * maxPatch })
    return new Set(stdout.split('\0').filter(Boolean))
  }
  const paths = new Set<string>()
  let count = 0
  async function visit(dir: string) {
    for await (const item of await opendir(dir)) {
      if (++count > maxFiles) throw new Error('workspace too large')
      if (item.name.startsWith('.') || excluded.has(item.name)) continue
      const path = join(dir, item.name)
      if (item.isDirectory()) await visit(path)
      else paths.add(relative(root, path))
    }
  }
  await visit(root)
  return paths
}

async function snapshot(root: string): Promise<Snapshot> {
  const git = await hasRepository(root)
  const names = await candidates(root, git)
  if (names.size > maxFiles) throw new Error('workspace too large')
  const skipped = new Set<string>()
  if (git) {
    const { stdout } = await execute('git', ['-c', 'core.fsmonitor=false', 'ls-files', '-z', '-oi', '--directory', '--exclude-standard', '--', '.'],
      { cwd: root, timeout: 3000, maxBuffer: 2 * maxPatch })
    for (const path of stdout.split('\0')) if (path) skipped.add(path)
  }
  const files = new Map<string, Buffer>()
  let bytes = 0
  let limited = false
  for (const name of names) {
    if (!deliveryPath(name)) continue
    const path = resolve(root, name)
    if (relative(root, path) !== name.split('/').join(sep)) continue
    skipped.add(name)
    try {
      if (await realpath(path) !== path) continue
      const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      try {
        const stat = await file.stat()
        if (!stat.isFile() || stat.size > maxPatch) {
          limited = true
          continue
        }
        bytes += stat.size
        if (bytes > 24 * maxPatch) throw new Error('workspace too large')
        const data = Buffer.alloc(stat.size)
        if ((await file.read(data, 0, data.length, 0)).bytesRead !== data.length) throw new Error('short read')
        if (data.includes(0) || !Buffer.from(data.toString()).equals(data)) {
          limited = true
          continue
        }
        skipped.delete(name)
        files.set(name, data)
      } finally { await file.close() }
    } catch (error) {
      // Tracked paths remain in the index after a working tree deletion.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      skipped.delete(name)
    }
  }
  return { skipped, files, limited, git }
}

async function patchFor(path: string, before?: Buffer, after?: Buffer) {
  const dir = await mkdtemp(join(tmpdir(), 'atlasweb-diff-'))
  try {
    for (const [prefix, data] of [['a', before], ['b', after]] as const) {
      await mkdir(join(dir, prefix))
      if (data === undefined) continue
      const target = join(dir, prefix, path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, data, { mode: 0o600 })
    }
    // Exit 1 is the documented result for a difference in --no-index mode.
    try {
      await execute('git', ['diff', '--no-index', '--no-prefix', '--no-color', '--no-ext-diff', '--no-textconv', '--', 'a', 'b'],
        { cwd: dir, timeout: 3000, maxBuffer: maxPatch, env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
    } catch (error) {
      const result = error as { code?: number; stdout?: string }
      if (result.code === 1 && result.stdout?.startsWith('diff --git ')) return result.stdout
    }
    return undefined
  } finally { await rm(dir, { recursive: true, force: true }) }
}

async function compare(root: string, before: Snapshot, after: Snapshot, report: Report) {
  if (before.git !== after.git) throw new Error('repository changed')
  report.limited = before.limited || after.limited
  let remaining = maxPatch
  for (const path of new Set([...before.files.keys(), ...after.files.keys()])) {
    const old = before.files.get(path)
    const current = after.files.get(path)
    if (old && current && old.equals(current)) continue
    // A changed ignore rule, oversized replacement or symlink is not a deletion.
    if (!old && (before.skipped.has(path) || path.split('/').some((_, i, parts) =>
      before.skipped.has(parts.slice(0, i + 1).join('/') + '/')))) {
      report.limited = true
      continue
    }
    if (!current) {
      const missing = await lstat(join(root, path)).then(() => false, error => error.code === 'ENOENT')
      if (!missing) { report.limited = true; continue }
    }
    if (report.changes.length >= 80) { report.limited = true; break }
    const kind = !old ? 'added' : !current ? 'deleted' : 'modified'
    const patch = remaining > 0 ? await patchFor(path, old, current) : undefined
    if (patch && Buffer.byteLength(patch) <= remaining) {
      remaining -= Buffer.byteLength(patch)
      report.changes.push({ path, kind, patch,
        afterHash: current && createHash('sha256').update(current).digest('hex') })
    } else {
      report.limited = true
      report.changes.push({ path, kind })
    }
  }
}

function reportName(root: string, id: string) {
  return 'delivery-' + createHash('sha256').update(JSON.stringify([root, id])).digest('hex') + '.json'
}

export function readTurns(storage: string, root: string, id: string): Report[] {
  const rows = readSidecarJson(storage, reportName(root, id))
  return Array.isArray(rows) ? rows.filter(row => row && Array.isArray(row.changes)) : []
}

/** Kernel turn IDs restart at 1. Expose them only for the live instance
 * so an older capture cannot be attributed to a new turn with the same ID. */
export function readDeliveryTurns(storage: string, root: string, id: string, currentInstance?: string) {
  return readTurns(storage, root, id).map(({ executionInstance, turnId, ...record }) =>
    currentInstance && executionInstance === currentInstance ? { ...record, turnId } : record)
}

export function turnSnapshotId(instance: string, turnId: string) {
  return createHash('sha256').update(JSON.stringify([instance, turnId])).digest('hex')
}

export function withTurnDiff(run: ExecutionTurnRunner, storage: string, workspace: (id: string) => string | undefined, executionInstance?: string): ExecutionTurnRunner {
  return async deps => {
    const { workspaceId, sessionId } = deps.bind
    const dir = workspace(workspaceId)
    if (!dir) return run(deps)
    const root = await realpath(dir)
    const [before, baseOid] = await Promise.all([snapshot(root).catch(() => null), workspaceHead(root)])
    if (deps.signal.aborted) return 'cancelled'
    const started = Date.now()
    let outcome: Report['outcome']
    try {
      const result = await run(deps)
      if (result === 'completed' || result === 'cancelled' || result === 'failed') outcome = result
      return result
    } finally {
      const report: Report = { snapshotId: executionInstance ? turnSnapshotId(executionInstance, deps.bind.turnId) : randomUUID(), baseOid, executionInstance, turnId: deps.bind.turnId, started, ended: Date.now(), changes: [], limited: false }
      if (outcome) report.outcome = outcome
      const requested = requestedFiles(deps.text)
      if (requested.length) report.requested = requested
      try {
        if (!before || await realpath(dir) !== root) throw new Error('missing baseline')
        await compare(root, before, await snapshot(root), report)
      } catch {
        report.unavailable = true
        report.changes = []
      }
      try {
        const history = readTurns(storage, root, sessionId)
        writeSidecarJson(storage, reportName(root, sessionId), [report, ...history.slice(0, 4)])
      } catch {
        console.warn('AtlasWeb could not save the workspace diff')
      }
    }
  }
}
