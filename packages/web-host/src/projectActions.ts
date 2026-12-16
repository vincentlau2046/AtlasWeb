import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { desktop, launchTool, pickFolder } from './desktop'
import { available, directory, ProjectRegistry } from './projectRegistry'

function switchProject(open: string) {
  return new Promise<string>((resolve, reject) => {
    const id = randomUUID()
    const timer = setTimeout(() => { process.off('message', receive); reject(new Error('timeout')) }, 35000)
    function receive(msg: {id: string; url?: string}) {
      if (msg.id !== id) return
      clearTimeout(timer)
      process.off('message', receive)
      if (msg.url) resolve(msg.url)
      else reject(new Error('Unavailable'))
    }
    process.on('message', receive)
    process.send!({id, open})
  })
}

let picking = false
export async function projectAction(root: string, input: unknown) {
  const registry = new ProjectRegistry(join(process.env.HOME!, '.atlasweb'))
  const caps = desktop()
  const {action, path, alias} = input as {action: string; path?: string; alias?: string}
  if (action === 'pick') {
    if (picking) throw new Error('Already picking')
    picking = true
    try {
      const selected = await pickFolder(root)
      if (selected) return { url: await switchProject(directory(selected)) }
    } finally { picking = false }
  } else if (action === 'switch' || action === 'remove') {
    if (!path || !registry.read().some(row => row.path === path)) throw new Error('Unknown workspace')
    if (action === 'switch') {
      if (!available(path)) throw new Error('Missing directory')
      return { url: await switchProject(path) }
    }
    registry.update(path, 'remove')
  } else if (action === 'rename' && typeof alias === 'string') {
    registry.update(root, 'rename', alias)
  } else if (action === 'manager' || action === 'terminal' || action === 'vscode') {
    if (!available(root)) throw new Error('Unavailable')
    await launchTool(root, action)
  } else if (action !== 'list') throw new Error('Unknown action')
  return { ...registry.list(root), platform: process.platform,
    picker: !!caps.picker, manager: !!caps.manager, vscode: !!caps.vscode, terminal: !!caps.terminal }
}
