import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, lstatSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

export function directory(input: string) {
  if (!input || /[\r\n\0]/.test(input)) throw new Error('Invalid working directory')
  const path = realpathSync(resolve(input))
  if (!statSync(path).isDirectory()) throw new Error('Not a directory: ' + input)
  return path
}

export function projectKey(path: string) {
  return createHash('sha256').update(path).digest('hex')
}

export function available(path: string) {
  try {
    const p = resolve(path)
    // realpath 归一判定（对齐引擎同键判定语义）：别名前缀拼写（macOS /var → /private/var）
    // 经 realpath 落到同一真形目录 = 可用，不做字面等值比较（/var 形假阴修）。
    if (lstatSync(p).isSymbolicLink()) return false
    directory(p)
    return true
  } catch { return false }
}

type Entry = { path: string; alias?: string }
export class ProjectRegistry {
  private file: string
  constructor(data: string) { this.file = join(data, 'workspaces.json') }
  read(): Entry[] {
    try {
      const rows = JSON.parse(readFileSync(this.file, 'utf8'))
      if (Array.isArray(rows) && rows.every(row => typeof row?.path === 'string' &&
        (row.alias === undefined || typeof row.alias === 'string'))) return rows
      throw new Error('Invalid workspace list')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }
  }
  update(path: string, action: 'visit' | 'rename' | 'remove', alias?: string) {
    const rows = this.read()
    const entry = rows.find(item => item.path === path) ?? { path }
    const rest = rows.filter(row => row.path !== path)
    if (action === 'rename') entry.alias = alias?.trim().slice(0, 80)
    const next = action === 'remove' ? rest : action === 'rename' && rows.includes(entry) ? rows : [entry, ...rest]
    const temp = this.file + '.' + randomUUID()
    writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: 'wx' })
    renameSync(temp, this.file)
  }
  list(current: string) {
    const rows = this.read()
    // 当前行保留（F4 UX 裁 2026-12-21）：已打开项目复用同一信任管理入口——
    // recent 含当前行 + isCurrent 标注（UI 标「当前」徽标；re-open 语义不变）。
    const item = ({path, alias}: Entry) => ({ path, name: alias || basename(path) || path, available: available(path), isCurrent: path === current })
    return { current: item(rows.find(row => row.path === current) ?? {path: current}),
      recent: rows.map(item) }
  }
}
