import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { resolve, relative, sep } from 'node:path'
import { readSidecarJson, writeSidecarJson } from '../sessionSidecar'
import { deliveryPath, readTurns, turnSnapshotId, workspaceHead } from './turnDiff'

type Side = 'old' | 'current'
type Status = 'ready' | 'stale' | 'submitted' | 'changed' | 'unchanged' | 'unverified' | 'failed'
export type Review = {
  id: string; snapshotId: string; baseOid: string | null; path: string; side: Side
  first: number; last: number; excerpt: string; note: string; status: Status
  expected: string; excerptDigest: string; turnId?: string; after?: string; resultSnapshotId?: string; instance?: string
}
export const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
const digest = /^[a-f0-9]{64}$/
const reviewError = (code: string) => Object.assign(new Error(code), { code })
const fileLimit = 1024 * 1024
const lineLimit = 2000
const maxReviews = 100

export async function readReviewFile(root: string, path: string) {
  if (!deliveryPath(path) || path.includes('\\') || path.length > 512) return
  const filePath = resolve(root, path)
  if (relative(root, filePath).split(sep).join('/') !== path) return
  try {
    if (await realpath(filePath) !== filePath) return
    const file = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const before = await file.stat()
      if (!before.isFile() || before.size > fileLimit) return
      const buffer = Buffer.alloc(before.size + 1)
      let size = 0
      while (size < buffer.length) {
        const { bytesRead } = await file.read(buffer, size, buffer.length - size, size)
        if (bytesRead === 0) break
        size += bytesRead
      }
      const after = await file.stat()
      if (size !== before.size || before.mtimeMs !== after.mtimeMs ||
          before.ctimeMs !== after.ctimeMs || await realpath(filePath) !== filePath) return
      const bytes = buffer.subarray(0, size)
      const text = bytes.toString()
      if (bytes.includes(0) || !Buffer.from(text).equals(bytes)) return
      return { hash: sha256(bytes), text }
    } finally { await file.close() }
  } catch { return undefined }
}

function linesFromPatch(patch: string, side: Side, first: number, last: number): string[] {
  let old = 0, current = 0
  let inHunk = false
  const picked: string[] = []
  for (const line of patch.split('\n')) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (header) {
      old = Number(header[1]); current = Number(header[2]); inHunk = true
    } else if (inHunk) {
      const oldLine = line.startsWith('-') || line.startsWith(' ') ? old++ : undefined
      const newLine = line.startsWith('+') || line.startsWith(' ') ? current++ : undefined
      const number = side === 'old' ? oldLine : newLine
      if (number !== undefined && number >= first && number <= last) picked.push(line.slice(1))
    }
  }
  return picked
}

function reviewFile(root: string, sessionId: string) {
  return 'reviews-' + sha256(JSON.stringify([root, sessionId])) + '.json'
}

export function createReviewStore(storage: string, instance: string) {
  function rows(root: string, session: string): Review[] {
    const entries = readSidecarJson(storage, reviewFile(root, session))
    return Array.isArray(entries) ? entries : []
  }

  function update(root: string, session: string, transform: (entries: Review[]) => void) {
    const entries = rows(root, session)
    transform(entries)
    writeSidecarJson(storage, reviewFile(root, session), entries)
  }

  const versionMatches = async (root: string, entry: Review) =>
    (await readReviewFile(root, entry.path))?.hash === entry.expected && await workspaceHead(root) === entry.baseOid

  return {
    list(root: string, session: string) {
      return rows(root, session).map(entry =>
        entry.status === 'submitted' && entry.instance !== instance ? { ...entry, status: 'unverified' as const } : entry)
    },
    async source(root: string, session: string, id: string) {
      const entry = rows(root, session).find(row => row.id === id && row.status === 'stale')
      if (!entry) throw reviewError('reviewUnavailable')
      const file = await readReviewFile(root, entry.path)
      if (!file || file.text.length > 128 * 1024) throw reviewError('reviewUnavailable')
      const lines = file.text.replace(/\n$/, '').split('\n')
      if (lines.length > lineLimit) throw reviewError('reviewUnavailable')
      return { path: entry.path, lines, version: file.hash, baseOid: await workspaceHead(root) }
    },
    async save(root: string, session: string, input: Record<string, unknown>) {
      const { path, snapshotId, side, first, last, replaceId, version } = input
      const note = typeof input.note === 'string' ? input.note.trim() : ''
      if (typeof path !== 'string' || (side !== 'old' && side !== 'current') ||
          typeof first !== 'number' || typeof last !== 'number' || !Number.isSafeInteger(first) ||
          !Number.isSafeInteger(last) || first < 1 || last < first || last - first >= 200 ||
          !note || note.length > 2000) throw reviewError('invalidReview')
      const file = await readReviewFile(root, path)
      const baseOid = await workspaceHead(root)
      let lines: string[]
      let snapshot: string
      let expected: string
      let originalBase: string | null
      let status: Status = 'ready'
      if (typeof replaceId === 'string') {
        if (!file || side !== 'current' || version !== file.hash || input.baseOid !== baseOid) throw reviewError('staleReview')
        const old = rows(root, session).find(row => row.id === replaceId && row.path === path && row.status === 'stale')
        if (!old) throw reviewError('reviewUnavailable')
        lines = file.text.replace(/\n$/, '').split('\n').slice(first - 1, last)
        snapshot = randomUUID()
        expected = file.hash
        originalBase = baseOid
      } else {
        if (typeof snapshotId !== 'string') throw reviewError('invalidReview')
        const turn = readTurns(storage, root, session).find(row => row.snapshotId === snapshotId)
        const change = turn?.changes.find(row => row.path === path)
        if (!turn || turn.baseOid === undefined || !change?.patch || !change.afterHash) throw reviewError('reviewUnavailable')
        expected = change.afterHash
        originalBase = turn.baseOid
        if (file?.hash !== expected || originalBase !== baseOid) status = 'stale'
        lines = linesFromPatch(change.patch, side, first, last)
        snapshot = snapshotId
      }
      const excerpt = lines.join('\n')
      if (lines.length !== last - first + 1 || excerpt.length > 6000) throw reviewError('invalidReview')
      const entry: Review = { id: typeof replaceId === 'string' ? replaceId : randomUUID(),
        snapshotId: snapshot, baseOid: originalBase, path, side, first, last, excerpt, note,
        expected, excerptDigest: sha256(excerpt), status }
      update(root, session, entries => {
        if (typeof replaceId === 'string') {
          const index = entries.findIndex(row => row.id === replaceId && row.status === 'stale')
          if (index < 0) throw reviewError('reviewUnavailable')
          entries[index] = entry
        } else {
          if (entries.length >= maxReviews) throw reviewError('reviewLimit')
          entries.push(entry)
        }
      })
      return entry
    },
    async reserve(root: string, session: string, id: string) {
      const entry = rows(root, session).find(row => row.id === id && row.status === 'ready')
      if (!entry) throw reviewError('reviewUnavailable')
      const matches = await versionMatches(root, entry)
      update(root, session, entries => {
        const current = entries.find(row => row.id === id)
        if (current?.status !== 'ready' || current.snapshotId !== entry.snapshotId) throw reviewError('reviewUnavailable')
        current.status = matches ? 'submitted' : 'stale'
        current.instance = instance
      })
      if (!matches) throw reviewError('staleReview')
      return entry
    },
    versionMatches,
    finish(root: string, session: string, entry: Review, status: Status, turnId?: string, after?: string) {
      update(root, session, entries => {
        const current = entries.find(row => row.id === entry.id)
        if (current?.status === 'submitted' && current.instance === instance && current.snapshotId === entry.snapshotId) {
          current.status = status
          current.turnId = turnId
          current.after = after
          if (turnId && status === 'changed') current.resultSnapshotId = turnSnapshotId(instance, turnId)
        }
      })
    },
  }
}

export function supportsReviewReceipt(cli: string, cwd: string) {
  return new Promise<boolean>(resolve => {
    execFile(cli, ['reviews', 'capabilities', '--json'], { cwd, timeout: 5000, maxBuffer: 16 * 1024 }, (error, stdout) => {
      if (!error) {
        try {
          const value = JSON.parse(stdout)
          resolve(value?.v === 1 && value.review_receipt === 1)
          return
        } catch { /* An unrecognized capability grants no option flags. */ }
      }
      resolve(false)
    }).stdin?.end()
  })
}

export function readReviewReceipt(line: string, review: Review, sessionId: string) {
  if (!line.includes('"review_receipt"')) return
  try {
    const event = JSON.parse(line)
    if (event?.type !== 'system' || event.subtype !== 'review_receipt' || event.v !== 1 ||
        event.review_id !== review.id || event.session_id !== sessionId || event.path !== review.path) return
    if (event.status === 'stale') return { status: 'stale' as const }
    if (event.status === 'failed') return { status: 'failed' as const }
    if (event.before_sha256 !== review.expected || typeof event.after_sha256 !== 'string' || !digest.test(event.after_sha256)) return
    const after = event.after_sha256
    if (event.status === 'unchanged' && after === review.expected) return { status: 'unchanged' as const, after }
    if (event.status === 'changed' && after !== review.expected) return { status: 'changed' as const, after }
  } catch { /* A malformed event supplies no evidence. */ }
}
