import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { lstat, opendir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const excluded = new Set(['node_modules', 'dist', 'build', 'coverage', '__pycache__'])
export const visibleName = (name: string) => !!name && !name.startsWith('.') &&
  !excluded.has(name) && !/[\\:\x00-\x1f]|credential|secret|password|(?:^|[._-])(?:env|token|private[_-]?key)(?:[._-]|$)|\.(?:pem|key|p12|pfx)$/i.test(name)

export async function workspacePath(root: string, path: string) {
  const base = await realpath(root)
  const parts = path ? path.split('/') : []
  if (!parts.every(visibleName)) throw new Error('invalid path')
  const absolute = join(base, ...parts)
  const stat = await lstat(absolute)
  if (await realpath(absolute) !== absolute || (!stat.isFile() && !stat.isDirectory())) throw new Error('invalid file')
  return { absolute, stat }
}

export async function browseWorkspace(root: string, path: string, query: string, offset: number) {
  const { absolute, stat } = await workspacePath(root, path)
  if (!stat.isDirectory()) throw new Error('not a directory')
  const entries: { path: string; name: string; directory: boolean }[] = []
  const pending = [{ absolute, path }]
  let scanned = 0
  while (pending.length && scanned < 20000) {
    const dir = pending.shift()!
    for await (const entry of await opendir(dir.absolute)) {
      if (++scanned > 20000) break
      if (!visibleName(entry.name) || (!entry.isFile() && !entry.isDirectory())) continue
      const relative = dir.path ? dir.path + '/' + entry.name : entry.name
      if (query && entry.isDirectory()) pending.push({ absolute: join(dir.absolute, entry.name), path: relative })
      if (!query || relative.toLowerCase().includes(query)) entries.push({ path: relative, name: entry.name, directory: entry.isDirectory() })
    }
  }
  entries.sort((a, b) => Number(b.directory) - Number(a.directory) || a.path.localeCompare(b.path))
  return { entries: entries.slice(offset, offset + 100), next: entries.length > offset + 100 ? offset + 100 : null, limited: scanned >= 20000 }
}

export async function workspaceGit(root: string) {
  const args = ['--no-pager', '--no-optional-locks', '-C', root]
  const options = { timeout: 5000, maxBuffer: 1024 * 1024, encoding: 'utf8' as const }
  const { stdout } = await run('git', [...args, 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'], options)
  return stdout.split('\0').filter(row => row.length > 3 && row.slice(3).split('/').every(visibleName))
    .slice(0, 500).map(row => ({ status: row.slice(0, 2), path: row.slice(3) }))
}

const apps = { vscode: 'Visual Studio Code', obsidian: 'Obsidian' } as const
export function desktopApps(path: string) {
  if (process.platform === 'darwin') return ['default', ...Object.entries(apps).filter(([id, name]) =>
    (id !== 'obsidian' || /\.md$/i.test(path)) &&
    ['/Applications', join(process.env.HOME ?? '', 'Applications')].some(dir => existsSync(join(dir, name + '.app')))).map(([id]) => id)]
  if (process.platform === 'linux' && (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) && existsSync('/usr/bin/xdg-open')) return ['default']
  return []
}

export async function openWorkspaceFile(root: string, path: string, app: string) {
  // Opening scripts, shortcuts and application bundles can execute them.
  if (!/\.(?:md|markdown|txt|log|json|ya?ml|toml|tsx?|jsx?|py|go|rs|java|css|html|pdf|png|jpe?g|gif|webp|csv|docx?|xlsx?|pptx?)$/i.test(path)) throw new Error('unsupported type')
  const { absolute, stat } = await workspacePath(root, path)
  if (!stat.isFile() || !desktopApps(path).includes(app)) throw new Error('unavailable')
  if (process.platform === 'darwin') {
    const args = app === 'default' ? [absolute] : ['-a', apps[app as keyof typeof apps], absolute]
    await run('/usr/bin/open', args, { timeout: 5000 })
  } else {
    await run('/usr/bin/xdg-open', [absolute], { timeout: 5000 })
  }
}
