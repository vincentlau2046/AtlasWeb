import type { ProjectSessionActivity } from './execution/executionRoutes'
import { randomUUID } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { desktop, launchTool, pickFolder } from './desktop'
import { available, directory, ProjectRegistry } from './projectRegistry'
import { confirmTrustOpen, type TrustSurface } from './trustSelection'
import { personalPaths } from './personalMode'
import { createSessionHost } from './sessionHost'
import { readArchivedSessions } from './sessionSidecar'

export type ProjectActivity = {
  path: string
  name: string
  sessions: ProjectSessionActivity[]
  unavailable?: true
}

function readProjectActivity(): Promise<{ projects: ProjectActivity[] }> {
  return new Promise((resolve, reject) => {
    const id = randomUUID()
    const timer = setTimeout(() => {
      process.off('message', receive)
      reject(new Error('Project activity unavailable'))
    }, 3000)
    function receive(msg: { id?: string; projects?: ProjectActivity[] }) {
      if (msg.id !== id) return
      clearTimeout(timer)
      process.off('message', receive)
      if (msg.projects) resolve({ projects: msg.projects })
      else reject(new Error('Project activity unavailable'))
    }
    if (!process.connected || !process.send) {
      clearTimeout(timer)
      reject(new Error('Project activity unavailable'))
      return
    }
    process.on('message', receive)
    process.send({ activityRequest: id }, error => {
      if (!error) return
      clearTimeout(timer)
      process.off('message', receive)
      reject(error)
    })
  })
}

function openProject(path: string, existingOnly: boolean) {
  return new Promise<string | undefined>((resolve, reject) => {
    const id = randomUUID()
    const timer = setTimeout(() => finish(undefined, new Error('Timeout opening workspace')), existingOnly ? 6000 : 35000)
    function finish(url?: string, error?: Error) {
      clearTimeout(timer)
      process.off('message', receive)
      if (error) reject(error)
      else resolve(url)
    }
    function receive(msg: {id: string; url?: string; unavailable?: true}) {
      if (msg.id === id) finish(msg.url, msg.unavailable ? new Error('Unavailable') : undefined)
    }
    if (!process.connected || !process.send) {
      finish(undefined, new Error('Unavailable'))
      return
    }
    process.on('message', receive)
    process.send(existingOnly ? { id, resumeProject: path } : { id, open: path }, error => {
      if (error) finish(undefined, error)
    })
  })
}

async function switchProject(path: string) {
  const url = await openProject(path, false)
  if (!url) throw new Error('Unavailable')
  return url
}

let picking = false
/** W1 两步拆分（04 工单 v1.3）：pick/switch 不再直切——宿主暂存候选目录 + 身份
 *  发短期单次选择引用；确认（trustView/confirm/revoke）经引用消费。trust 面由
 *  launchCli 装配（stash 恒在；cli 缺接口 = 降级显文，零伪造写入）。actor = 服务
 *  端派生（httpHost 从认证 cookie 指纹——安全复审核 1：客户端自报身份不作绑定
 *  依据，body 内 actor 字段一律忽略）。 */
export async function projectAction(root: string, input: unknown, trust?: TrustSurface, actor?: string) {
  const registry = new ProjectRegistry(join(process.env.HOME!, '.atlasweb'))
  const caps = desktop()
  const {action, path, alias} = input as {action: string; path?: string; alias?: string}
  const requireTrust = (): TrustSurface => {
    if (trust === undefined) throw new Error('trust surface unavailable')
    return trust
  }
  const requireActor = (): string => {
    if (typeof actor !== 'string' || actor.length === 0) throw new Error('actor required')
    return actor
  }
  if (action === 'sessions') {
    requireActor()
    if (!path || !registry.read().some(row => row.path === path) || !available(path)) throw new Error('Unknown workspace')
    const canonical = directory(path)
    const dataRoot = realpathSync(join(process.env.HOME!, '.atlasweb'))
    const scopeDir = personalPaths(dataRoot, canonical).scopeDir
    if (!existsSync(scopeDir)) return { sessions: [] }
    const storageDir = realpathSync(scopeDir)
    if (storageDir !== scopeDir) throw new Error('Invalid project storage')
    const sessions = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir }] })
    try {
      await sessions.start()
      const { sessions: rows } = await sessions.listSessions({ scopeId: 'main' })
      const archived = readArchivedSessions(storageDir)
      return { sessions: rows.filter(row => !archived.has(row.sessionId)).slice(0, 12)
        .map(({ sessionId, title }) => ({ sessionId, title })) }
    } finally {
      await sessions.close()
    }
  }
  if (action === 'pick') {
    if (picking) throw new Error('Already picking')
    picking = true
    try {
      const selected = await pickFolder(root)
      if (selected) {
        // W1 两步：候选暂存发引用，零切换零记最近。
        const surface = requireTrust()
        const dir = realpathSync(directory(selected))
        const actorId = requireActor()
        const { ref, candidate } = surface.stash.stash(dir, 'pick', actorId)
        return { ...registry.list(root), platform: process.platform,
          picker: !!caps.picker, manager: !!caps.manager, vscode: !!caps.vscode, terminal: !!caps.terminal,
          selectionRef: ref, candidate }
      }
    } finally { picking = false }
  } else if (action === 'activity') {
    requireActor()
    return readProjectActivity()
  } else if (action === 'switch' || action === 'resumeSession' || action === 'remove') {
    if (!path || !registry.read().some(row => row.path === path)) throw new Error('Unknown workspace')
    if (action !== 'remove') {
      if (!available(path)) throw new Error('Missing directory')
      // W1 两步：最近项选择同样走引用（确认对话框决策信任）。
      const surface = requireTrust()
      const dir = realpathSync(path)
      const actorId = requireActor()
      if (action === 'resumeSession') {
        const url = await openProject(dir, true)
        if (url) return { url }
      }
      const { ref, candidate } = surface.stash.stash(dir, 'recent', actorId)
      return { ...registry.list(root), platform: process.platform,
        picker: !!caps.picker, manager: !!caps.manager, vscode: !!caps.vscode, terminal: !!caps.terminal,
        selectionRef: ref, candidate }
    }
    registry.update(path, 'remove')
  } else if (action === 'trustView') {
    // 对话框展示面（非消费）：规范化路径 + 来源（直接/继承 + inherited_from）。
    const surface = requireTrust()
    const actorId = requireActor()
    const { ref } = input as { ref?: string }
    if (typeof ref !== 'string') throw new Error('ref required')
    const view = surface.stash.view(ref, actorId)
    if ('error' in view) return { selectionExpired: true }
    return { candidate: view.dir, trust: await surface.cli.status(view.dir) }
  } else if (action === 'confirm') {
    // 确认消费：信任写与打开分列反馈；页面零路径入参（cwd 宿主解析）。
    const surface = requireTrust()
    const actorId = requireActor()
    const body = input as { ref?: string; decision?: string; operationId?: string }
    if (typeof body.ref !== 'string' || typeof body.operationId !== 'string' ||
        (body.decision !== 'openOnly' && body.decision !== 'trustAndOpen')) throw new Error('invalid confirm')
    return await confirmTrustOpen({
      stash: surface.stash, cli: surface.cli, switchProject,
    }, { ref: body.ref, actor: actorId, decision: body.decision, operationId: body.operationId })
  } else if (action === 'revoke') {
    // 撤销：仅当前目录直接授权（CLI 语义）；非消费（对话框可持续操作）；身份重
    // 核（view 内 dev+ino 比对）+ 回读实际状态。
    const surface = requireTrust()
    const actorId = requireActor()
    const body = input as { ref?: string; operationId?: string }
    if (typeof body.ref !== 'string' || typeof body.operationId !== 'string') throw new Error('invalid revoke')
    const view = surface.stash.view(body.ref, actorId)
    if ('error' in view) return { selectionExpired: true }
    const before = await surface.cli.status(view.dir)
    if (!before.trustAvailable) return { trust: before }
    const revoke = await surface.cli.revoke(view.dir, { workspaceId: before.workspaceId, expectedRevision: before.revision, operationId: body.operationId })
    const after = await surface.cli.status(view.dir)
    return { revoke, trust: after }
  } else if (action === 'rename' && typeof alias === 'string') {
    registry.update(root, 'rename', alias)
  } else if (action === 'manager' || action === 'terminal' || action === 'vscode') {
    if (!available(root)) throw new Error('Unavailable')
    await launchTool(root, action)
  } else if (action !== 'list') throw new Error('Unknown action')
  return { ...registry.list(root), platform: process.platform,
    picker: !!caps.picker, manager: !!caps.manager, vscode: !!caps.vscode, terminal: !!caps.terminal }
}
