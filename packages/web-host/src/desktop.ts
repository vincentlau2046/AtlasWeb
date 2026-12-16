import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
export function desktop(platform = process.platform, env = process.env, exists = existsSync) {
  if (env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY || env.ATLASWEB_REMOTE === '1') return {}
  const macApp = (name: string) => ['/Applications', join(env.HOME ?? '', 'Applications')].some(dir => exists(join(dir, name + '.app')))
  if (platform === 'darwin') return {
    picker: '/usr/bin/osascript', manager: '/usr/bin/open', terminal: '/usr/bin/open',
    vscode: macApp('Visual Studio Code') ? '/usr/bin/open' : undefined,
    obsidian: macApp('Obsidian') ? '/usr/bin/open' : undefined,
  }
  if (platform === 'win32' && env.SESSIONNAME !== 'Services') {
    const system = join(env.SystemRoot || 'C:\\Windows', 'System32')
    const code = [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles]
      .map(dir => dir && join(dir, 'Microsoft VS Code', 'Code.exe')).find(file => file && exists(file))
    return { picker: join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      manager: join(system, 'rundll32.exe'), vscode: code, terminal: join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe') }
  }
  if (platform !== 'linux' || !(env.WAYLAND_DISPLAY || env.DISPLAY)) return {}
  return {
    picker: ['/usr/bin/zenity', '/usr/bin/kdialog'].find(exists),
    manager: ['/usr/bin/xdg-open', '/usr/bin/gio'].find(exists),
    terminal: ['/usr/bin/x-terminal-emulator', '/usr/bin/gnome-terminal', '/usr/bin/konsole'].find(exists),
    vscode: ['/usr/bin/code', '/snap/bin/code', '/usr/bin/codium'].find(exists),
    obsidian: ['/usr/bin/obsidian', '/snap/bin/obsidian'].find(exists),
  }
}
export async function pickFolder(initialFolder?: string) {
  const cmd = desktop().picker
  if (!cmd) throw new Error('No picker')
  const args = process.platform === 'darwin' ? ['-e', 'POSIX path of (choose folder with prompt "选择 AtlasWeb 工作区")']
    : process.platform === 'win32' ? ['-NoProfile', '-STA', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.FolderBrowserDialog; if($f.ShowDialog() -eq "OK"){$f.SelectedPath}']
    : cmd.endsWith('zenity') ? ['--file-selection', '--directory', '--title=选择 AtlasWeb 工作区', ...(initialFolder ? ['--filename', initialFolder.replace(/\/$/, '') + '/'] : [])] : ['--getexistingdirectory']
  try {
    const {stdout} = await run(cmd, args, {timeout: 120000})
    return stdout.replace(/\r?\n$/, '')
  } catch (error) {
    const e = error as {code?: number; stderr?: string}
    if (e.code === 1 && (!e.stderr || e.stderr.includes('(-128)'))) return ''
    throw error
  }
}
export async function launchTool(path: string, tool: 'manager' | 'vscode' | 'obsidian' | 'terminal') {
  const cmd = desktop()[tool]
  if (!cmd) throw new Error('Desktop unavailable')
  if (process.platform === 'darwin' && tool !== 'manager') {
    const app = { terminal: 'Terminal', vscode: 'Visual Studio Code', obsidian: 'Obsidian' }[tool]
    await run(cmd, ['-a', app, path], {timeout: 5000})
    return
  }
  if (tool === 'manager') {
    const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', path] : cmd.endsWith('/gio') ? ['open', path] : [path]
    await run(cmd, args, {timeout: 10000})
    return
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(cmd, tool === 'terminal' ? [] : [path], {
      cwd: tool === 'terminal' ? path : undefined, detached: true, stdio: 'ignore',
    })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })
}
