import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'
import { readSidecarJson, writeSidecarJson } from './sessionSidecar'
import { workspacePath } from './workspaceBrowse'
import { kindForExt } from './uploadRoute'

type FileRecord = { path: string; name: string; size: number; sha256: string }
type TurnRecord = { id: string; files: FileRecord[] }
const safeId = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const recordName = (root: string, session: string) =>
  'attachments-' + createHash('sha256').update(JSON.stringify([resolve(root), session])).digest('hex') + '.json'

async function describe(root: string, path: string): Promise<FileRecord> {
  if (!/^uploads\/[^/]+$/.test(path) || !kindForExt(extname(path).slice(1).toLowerCase())) throw new Error('invalid attachment')
  const { absolute, stat } = await workspacePath(root, path)
  if (!stat.isFile() || stat.size > 8 * 1024 * 1024) throw new Error('invalid attachment')
  return { path, name: basename(path), size: stat.size, sha256: createHash('sha256').update(await readFile(absolute)).digest('hex') }
}

function records(storage: string, root: string, session: string): TurnRecord[] {
  const saved = readSidecarJson(storage, recordName(root, session))
  return Array.isArray(saved) ? saved : []
}

export async function captureAttachments(root: string, attachments: unknown) {
  if (!Array.isArray(attachments)) return []
  return (await Promise.all(attachments.slice(0, 24).map(path => describe(root, path).catch(() => null))))
    .filter((file): file is FileRecord => file !== null)
}

export function saveAttachments(storage: string | undefined, root: string, session: string, id: string, files: FileRecord[]) {
  if (!storage || !files.length || !safeId.test(session)) return
  try {
    const previous = records(storage, root, session)
    if (previous.some(turn => turn.id === id)) return
    writeSidecarJson(storage, recordName(root, session), [...previous, { id, files }].slice(-50))
  } catch {
    process.stderr.write('AtlasWeb: attachment metadata could not be saved\n')
  }
}

export async function readAttachments(storage: string, root: string, session: string) {
  const result = []
  for (const turn of records(storage, root, session).slice(-50)) {
    const files = []
    for (const file of turn.files) {
      const current = await describe(root, file.path).catch(() => null)
      files.push({ path: file.path, name: file.name, size: file.size,
        state: !current ? 'missing' : current.sha256 === file.sha256 ? 'available' : 'changed' })
    }
    result.push({ id: turn.id, files })
  }
  return result.reverse()
}

export async function referencePrompt(root: string, value: unknown) {
  if (!Array.isArray(value) || value.length > 24) throw new Error('invalid references')
  const paths = [...new Set(value)]
  for (const path of paths) {
    if (typeof path !== 'string' || path.length > 1024 || !(await workspacePath(root, path)).stat.isFile()) throw new Error('invalid reference')
  }
  return paths.length ? '\n\n请读取以下工作区文件作为上下文：\n' + paths.map(path => '- ' + JSON.stringify(path)).join('\n') : ''
}
