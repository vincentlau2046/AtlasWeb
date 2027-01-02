import type { ProjectActivity } from './projectActions'
import { ProjectRegistry, directory, available, projectKey } from './projectRegistry'
/**
 * W-START-1 个人模式监督器——`atlasweb` 裸跑（argv 严格空 / 恰一 --no-open）
 * = 自动装配 + 自动开浏览器（工单 v1.2 @2d4fc15；审计必改 1/2/4/5/6 折入形）。
 *
 * 形：合成 argv → spawn 同包入口子进程（bundle 语境 = server/atlasweb.js 自
 * respawn，子 argv 非空走 npmEntry 既有「--static 注入 + main(argv)」路径，
 * 零 sentinel）→ ready 行解析 → 友好链接打印 + 自动开浏览器 → 信号/退出码
 * 透传。launchCli 内核与就绪协议零改动。
 *
 * 不变量（判别腿共守）：
 * - 引擎落盘：引擎把回合转录写 `<ATLAS_CONFIG_DIR>/projects/<encoded-cwd>`
 *   （installedApp fixture 同形）→ 子 env 必设 `ATLAS_CONFIG_DIR=<data>/cfg`
 *   且合成 `--scope main=<cfg>/projects/<encode(<data>/ws)>`，encode 走产品
 *   副本 sanitizePathLikeEngine（禁字面路径——双源漂移 = 新回合 UI 永不可见）。
 * - 自举序：data 0700 → ws/ → cfg/ → cfg/projects/<enc>/ → cfg 自举
 *   （~/.atlas settings/.credentials per-start 刷新拷贝 0600，缺席告警非致命）
 *   → secret-file O_EXCL 'wx' 0600（已存在永不重写；既有违规权限/长度留给
 *   launchCli 裸错误逐字透传，不静默修）→ 端口 listen-bind 探测（EADDRINUSE
 *   顺延 +1，上界 8940+9 耗尽显性报错；listen(0) 形不采）→ spawn 子。
 * - 收尾：自带最小 reap（TERM → 宽限 10s → KILL → 等退出），退出码/128+signal
 *   映射显文透传；产品零 exit 扫杀、零 detached reaper、零 e2e/ import。
 * - ready 解析限时 30s：超时 → 子 TERM + stderr 尾随出（原始 Error 形）。
 * - 自动开浏览器：xdg-open（linux）/ open（darwin）数组参零 shell 拼接 +
 *   stdio ignore + unref；缺席/失败/--no-open = 仅打印链接非致命。
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { accessSync, chmodSync, closeSync, constants as fsConstants, existsSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, userInfo, constants as osConstants } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizePathLikeEngine } from './sanitizePath'

/** 个人模式端口域（v1.2 钉死：8940 起顺延，上界 +9；listen(0) 不采）。 */
export const DEFAULT_PERSONAL_PORT_RANGE = { start: 8940, end: 8949 } as const

/** 个人模式 session TTL：1 年（工单 §0.7）。 */
const PERSONAL_SESSION_TTL_MS = '31536000000'

/** reap 宽限：≥ launchCli 自收预算 ≈9s（审计必改 2；非 20s 测试默认）。 */
const PERSONAL_REAP_GRACE_MS = 10_000

/** ready 解析限时族（工单 §T1）。 */
const PERSONAL_READY_TIMEOUT_MS = 30_000

/** 个人模式数据根 = ~/.atlasweb（工单 §5 自决：单目录 0700）。 */
export function personalDataDir(home: string): string {
  return join(home, '.atlasweb')
}

/** 数据根内布局单源派生（scope/secret/cfg 全走此函数，禁字面）。 */
export function personalPaths(dataDir: string, workdir?: string): {
  dataDir: string
  wsDir: string
  cfgDir: string
  scopeDir: string
  secretPath: string
} {
  const fallback = join(dataDir, 'ws')
  const wsDir = workdir ?? fallback
  if (wsDir !== fallback) dataDir = join(dataDir, 'roots', projectKey(wsDir))
  const cfgDir = join(dataDir, 'cfg')
  const scopeDir = join(cfgDir, 'projects', sanitizePathLikeEngine(wsDir))
  const secretPath = join(dataDir, 'secret-file')
  return { dataDir, wsDir, cfgDir, scopeDir, secretPath }
}

/** T0 触发词面：argv 严格空 / 恰一 --no-open = 个人模式；任一其它 flag = 现行为。 */
export function isBarePersonalMode(argv: string[]): false | { openBrowser: boolean } {
  if (argv.length === 0) return { openBrowser: true }
  if (argv.length === 1 && argv[0] === '--no-open') return { openBrowser: false }
  return false
}

/** actor 兜底（审计必改 6）：os.userInfo().username || 'personal'（缺席环境 try/catch）。 */
export function resolveActorId(probe: () => string | undefined = defaultUserInfo): string {
  return probe() || 'personal'
}

function defaultUserInfo(): string | undefined {
  try {
    return userInfo().username || undefined
  } catch {
    return undefined
  }
}

/** 合成 argv（工单 §T1 序：port/scope/execution/workspace/actor/secret/ttl；
 *  --static 不在此列——子 respawn 走 npmEntry 既有注入形，单一来源）。 */
export function personalArgv(args: { dataDir: string; port: number; actorId: string; workdir?: string }): string[] {
  const paths = personalPaths(args.dataDir, args.workdir)
  return [
    '--port',
    String(args.port),
    '--scope',
    `main=${paths.scopeDir}`,
    '--execution',
    '--workspace',
    `main=${paths.wsDir}`,
    '--actor-id',
    args.actorId,
    '--secret-file',
    paths.secretPath,
    '--session-ttl-ms',
    PERSONAL_SESSION_TTL_MS,
  ]
}

function copyPersonalConfig(home: string, paths: ReturnType<typeof personalPaths>) {
  const warnings: string[] = []
  const atlasSrc = join(home, '.atlas')
  for (const name of ['settings.json', '.credentials.json']) {
    const src = join(atlasSrc, name)
    const dst = join(paths.cfgDir, name)
    if (existsSync(src)) {
      // 跳拷 rider（F4 裁定 2026-12-21，npmEntryPersonal 三腿）：root cfg =
      // 引擎正常配置目录（ATLAS_CONFIG_DIR）——旧镜像无条件整文件覆盖会把引
      // 擎后写（token 刷新/模型变更）打回 = 凭据回退类数据丢失。per-file
      // last-writer-wins：byte 等跳写（消 mtime 抖动）+ dst 新于 src 跳拷
      // （引擎后写保全）；src 更新（用户改 ~/.atlas）照常传播。
      const data = readFileSync(src)
      if (existsSync(dst)) {
        if (data.equals(readFileSync(dst))) continue
        if (statSync(dst).mtimeMs > statSync(src).mtimeMs) continue
      }
      writeFileSync(dst, data, { mode: 0o600 })
      chmodSync(dst, 0o600) // 既有文件再刷新时 writeFileSync mode 不追改 → 显式钉 0600
    } else {
      warnings.push(
        `${name} not found in ${atlasSrc} — engine turns will fail until AtlasCode is configured (read-only browsing still works)`,
      )
    }
  }
  // W1 信任态随拷（wtrust1 实勘：trust CLI 读 ATLAS_CONFIG_DIR 面——不随拷则
  // 预置/既有信任状态对工作区实例不可见）。缺席 = 零基线正常，零告警。
  const trustSrc = join(atlasSrc, '.atlas.json')
  if (existsSync(trustSrc)) {
    const trustDst = join(paths.cfgDir, '.atlas.json')
    writeFileSync(trustDst, readFileSync(trustSrc), { mode: 0o600 })
    chmodSync(trustDst, 0o600)
  }
  return warnings
}

export function refreshPersonalConfig(workspace: string) {
  const home = process.env.HOME
  if (!home) return
  const paths = personalPaths(personalDataDir(home), workspace)
  if (workspace === paths.wsDir && process.env.ATLAS_CONFIG_DIR === paths.cfgDir) {
    copyPersonalConfig(home, paths)
  }
}

/** 自举序（审计必改 4）。返回告警行（cfg 源缺席非致命）。 */
export function bootstrapPersonalData(
  dataDir: string,
  home: string,
  workdir?: string,
): { warnings: string[]; paths: ReturnType<typeof personalPaths> } {
  const paths = personalPaths(dataDir, workdir)
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  if (!workdir) mkdirSync(paths.wsDir, { recursive: true, mode: 0o700 })
  mkdirSync(join(paths.cfgDir, 'projects', sanitizePathLikeEngine(paths.wsDir)), {
    recursive: true,
    mode: 0o700,
  })
  const warnings = copyPersonalConfig(home, paths)
  // secret-file：O_EXCL 'wx' 0600；已存在永不重写（重写 = 轮换 HMAC 杀并行 cookie）。
  if (!existsSync(paths.secretPath)) {
    const fd = openSync(paths.secretPath, 'wx', 0o600)
    try {
      writeFileSync(fd, randomBytes(32).toString('base64'))
    } finally {
      closeSync(fd)
    }
  }
  return { warnings, paths }
}

/** 端口 bind 探测：listen(目标) 实占判定，EADDRINUSE 顺延 +1，上界耗尽显性报错。 */
export async function probePort(
  start: number = DEFAULT_PERSONAL_PORT_RANGE.start,
  end: number = DEFAULT_PERSONAL_PORT_RANGE.end,
): Promise<number> {
  for (let port = start; port <= end; port++) {
    if (await canBind(port)) return port
  }
  throw new Error(`no free port in [${start}, ${end}] for personal mode — free a port in this range or pass an explicit --port`)
}

function canBind(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    const done = (ok: boolean) => {
      server.close()
      resolve(ok)
    }
    server.once('listening', () => done(true))
    server.once('error', () => done(false))
    server.listen(port, '127.0.0.1')
  })
}

/** 自带最小 reap（审计必改 2）：TERM → 宽限 → KILL → 等退出。零 exit 扫杀、零 detached reaper。 */
export function reapChild(child: ChildProcess, graceMs: number = PERSONAL_REAP_GRACE_MS): Promise<{ code: number | null; signal: string | null }> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve({ code: child.exitCode, signal: child.signalCode })
      return
    }
    const timer = setTimeout(() => child.kill('SIGKILL'), graceMs)
    child.once('exit', (code, signal) => {
      clearTimeout(timer)
      resolve({ code, signal })
    })
    child.kill('SIGTERM')
  })
}

/** 退出码/128+signal 映射显文透传（工单 §T1）。 */
export function mapExitToCode(info: { code: number | null; signal: string | null }): number {
  if (info.signal !== null) {
    return 128 + (osConstants.signals[info.signal as keyof typeof osConstants.signals] ?? 1)
  }
  return info.code ?? 1
}

export interface ReadyInfo {
  ready: true
  port: number
  token: string
  host: string
}

interface Streams {
  out: { write(s: string): void }
  err: { write(s: string): void }
}

/**
 * ready 行解析（就绪协议零改动消费面）：stdout 恰一 JSON 行
 * `{"ready":true,"port","token","host"}`；ready 后 stdout/stderr 逐行转发
 * （管道不积压——W-MAINT-3 drain 家族）；ready 前 stderr 留尾（帽 80 行）。
 * 子先退 → 原始 Error 形 + stderr 尾随；超时 → 子 TERM + 超时 Error 形。
 */
export function waitForReady(
  child: ChildProcess,
  timeoutMs: number = PERSONAL_READY_TIMEOUT_MS,
  streams: Streams = { out: process.stdout, err: process.stderr },
): Promise<ReadyInfo> {
  return new Promise((resolve, reject) => {
    const stderrLines: string[] = []
    let stdoutBuf = ''
    let settled = false
    let readySeen = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const fail = (message: string) => {
      if (settled) return
      settled = true
      if (timer !== null) clearTimeout(timer)
      reject(new Error(message))
    }
    const tail = () => stderrLines.slice(-20).join('\n')

    child.once('exit', (code, signal) => {
      if (readySeen) return
      fail(
        `atlasweb personal mode: server exited before ready (exit code=${code} signal=${signal})\n${tail()}`,
      )
    })

    timer = setTimeout(() => {
      if (settled) return
      child.kill('SIGTERM')
      setTimeout(() => {
        if (!settled && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      }, 2000)
      fail(
        `atlasweb personal mode: server did not become ready within ${timeoutMs}ms\n${tail()}`,
      )
    }, timeoutMs)

    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      stdoutBuf += chunk
      for (;;) {
        const idx = stdoutBuf.indexOf('\n')
        if (idx === -1) break
        const line = stdoutBuf.slice(0, idx)
        stdoutBuf = stdoutBuf.slice(idx + 1)
        if (!readySeen) {
          let parsed: unknown
          try {
            parsed = JSON.parse(line)
          } catch {
            continue // ready 前 stdout 非 JSON 行：drain 不转发（友好输出保持净）
          }
          if (
            parsed !== null &&
            typeof parsed === 'object' &&
            (parsed as { ready?: unknown }).ready === true
          ) {
            readySeen = true
            settled = true
            if (timer !== null) clearTimeout(timer)
            resolve(parsed as ReadyInfo)
            continue
          }
          continue
        }
        streams.out.write(`${line}\n`) // ready 后照转，管道不积压
      }
    })
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => {
      for (const line of chunk.split('\n')) {
        if (line === '') continue
        if (readySeen) streams.err.write(`${line}\n`)
        else if (stderrLines.length < 80) stderrLines.push(line)
      }
    })
  })
}

/** 引擎探测（工单 §T1）：PATH 扫描 `atlas` 可执行（零 shell），缺席告警非致命。 */
export function engineProbe(env: NodeJS.ProcessEnv = process.env): { found: boolean; path?: string } {
  for (const dir of (env.PATH ?? '').split(':')) {
    if (dir === '') continue
    const candidate = join(dir, 'atlas')
    try {
      accessSync(candidate, fsConstants.X_OK)
      return { found: true, path: candidate }
    } catch {
      // 该目录无 atlas → 继续扫
    }
  }
  return { found: false }
}

/** 自动开浏览器：数组参零 shell 拼接 + stdio ignore + unref；失败/缺席非致命。 */
export function openInBrowser(
  url: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (env.SSH_CONNECTION || (platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY)) return
  const cmd = platform === 'darwin' ? 'open' : platform === 'win32' ? 'explorer.exe' : 'xdg-open'
  try {
    const child = spawn(cmd, [url], { stdio: 'ignore', env })
    child.once('error', () => {}) // 缺席 ENOENT：链接已打印，非致命
    child.unref()
  } catch {
    // spawn 同步抛（极端）：链接已打印，非致命
  }
}

export interface PersonalModeOptions {
  /** 隔离 HOME（审计必改 5）：默认 env.HOME → os.homedir()；贯通监督器及其子。 */
  workdir?: string
  supervise?: (path: string) => Promise<string>
  collectActivity?: () => Promise<ProjectActivity[]>
  resumeProject?: (path: string) => Promise<string | undefined>
  home?: string
  /** 子入口（默认本模块文件所在入口 = bundle server/atlasweb.js 自 respawn；测试注假子）。 */
  entryPath?: string
  execPath?: string
  openBrowser?: boolean
  readyTimeoutMs?: number
  graceMs?: number
  /** 产品默认装 SIGINT/SIGTERM 转发；测试进程注入 false（不劫持测试器）。 */
  installSignals?: boolean
  out?: { write(s: string): void }
  err?: { write(s: string): void }
  /** 子 env 直通（包装器/判别件观测面；产品零行为差）。 */
  extraChildEnv?: Record<string, string>
}

export interface PersonalRun {
  child: ChildProcess
  ready: ReadyInfo
  workspaceIdentity: string
  url: string
  dataDir: string
  paths: ReturnType<typeof personalPaths>
  shutdown(): Promise<number>
  exitPromise(): Promise<number>
}

function workspaceIdentity(path: string): string {
  const info = statSync(path, { bigint: true })
  if (!info.isDirectory()) throw new Error('Unavailable')
  return `${info.dev}:${info.ino}`
}

/** 个人模式监督器主流程（§T1 自举序 → spawn → ready → 友好打印 → 开浏览器 → 透传）。 */
export async function runPersonalMode(options: PersonalModeOptions = {}): Promise<PersonalRun> {
  const streams: Streams = { out: options.out ?? process.stdout, err: options.err ?? process.stderr }
  const home = options.home ?? process.env.HOME ?? homedir()
  const dataDir = personalDataDir(home)

  // 信号装挂挂最前（自举/端口探测/spawn 任一窗内 SIGINT/TERM 皆受控退——
  // handler 迟于这些窗 = 默认死 + 孤儿子，判别腿实证）。子未 spawn 时按
  // 自身信号 128+N 映射退；spawn 后 reap 子并透传其映射码。
  let childRef: ChildProcess | null = null
  let signaled = false
  if (options.installSignals !== false) {
    const forward = (signal: NodeJS.Signals) => {
      if (signaled) {
        childRef?.kill('SIGKILL') // 第二击强制
        return
      }
      signaled = true
      const own = 128 + (osConstants.signals[signal as keyof typeof osConstants.signals] ?? 1)
      if (childRef === null) {
        process.exit(own)
      }
      void reapChild(childRef, options.graceMs)
    }
    // bun 语境 process.once 装的处理器不阻默认处置（实测 SIGINT default 仍杀
    // 主进程）→ 必须 on 形；二击强制由 signaled 守卫承担。
    process.on('SIGINT', () => forward('SIGINT'))
    process.on('SIGTERM', () => forward('SIGTERM'))
  }

  const registry = new ProjectRegistry(dataDir)
  const last = registry.read()[0]?.path
  const workdir = options.workdir !== undefined ? directory(options.workdir) : last && available(last) ? last : undefined
  if (!workdir && last) streams.err.write('Previous workspace unavailable: ' + last + '\n')
  const { warnings, paths } = bootstrapPersonalData(dataDir, home, workdir)
  const workspace = directory(paths.wsDir)
  const identity = workspaceIdentity(workspace)
  for (const w of warnings) streams.err.write(`warning: ${w}\n`)

  const port = await probePort()
  const actorId = resolveActorId()
  const argv = personalArgv({ dataDir, port, actorId, workdir })
  // Windows does not support POSIX file modes. Use the host's ephemeral secret.
  if (process.platform === 'win32') argv.splice(argv.indexOf('--secret-file'), 2)

  // 引擎探测：缺席告警指装（非致命）
  if (!engineProbe().found) {
    streams.err.write(
      "warning: engine 'atlas' not found on PATH — install AtlasCode CLI to run turns (web UI browsing still works)\n",
    )
  }

  const child = spawn(options.execPath ?? process.execPath, [options.entryPath ?? entrySelf(), ...argv], {
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: {
      ...process.env,
      HOME: home,
      ATLASWEB_PERSONAL: '1',
      ATLAS_CONFIG_DIR: paths.cfgDir,
      ...(options.extraChildEnv ?? {}),
    },
  })
  childRef = child

  const ready = await waitForReady(child, options.readyTimeoutMs ?? PERSONAL_READY_TIMEOUT_MS, streams).catch(async error => {
    if (signaled) process.exit(mapExitToCode(await reapChild(child, options.graceMs)))
    throw error
  })

  const url = `http://${ready.host}:${ready.port}/auth/redeem?token=${ready.token}`
  try { registry.update(paths.wsDir, 'visit') }
  catch (error) { await reapChild(child, options.graceMs); throw error }
  const projects = new Map<string, PersonalRun>()
  const collectActivity = options.collectActivity ?? (async () => {
    const { recent } = registry.list(paths.wsDir)
    const activity = await Promise.all(recent.filter(project => project.available).map(async ({ path, name }) => {
      const instance = path === workspace ? { child, workspaceIdentity: identity } : projects.get(path)
      if (!instance) return { path, name, sessions: [] }
      let sessions: ProjectActivity['sessions'] | undefined
      try {
        if (workspaceIdentity(path) === instance.workspaceIdentity) sessions = await readActivity(instance.child)
      } catch { /* This project may disappear while its activity is being collected. */ }
      return { path, name, sessions: sessions ?? [], ...(sessions ? {} : { unavailable: true as const }) }
    }))
    return activity.filter(project => 'unavailable' in project || project.sessions.length)
  })
  let opening = false
  async function openRunning(path: string, recentOnly: boolean) {
    const active = path === workspace ? { child, ready, workspaceIdentity: identity } : projects.get(path)
    if (!active) return
    const canResume = () => active.child.connected && available(path) &&
      workspaceIdentity(path) === active.workspaceIdentity &&
      (!recentOnly || registry.read().some(row => row.path === path))
    if (!canResume()) throw new Error('Unavailable')
    const token = await mint(active.child)
    if (!canResume()) throw new Error('Unavailable')
    registry.update(path, 'visit')
    return 'http://127.0.0.1:' + active.ready.port + '/auth/redeem?token=' + token
  }
  const resumeProject = options.resumeProject ?? ((path: string) => openRunning(path, true))
  const supervise: (path: string) => Promise<string> = options.supervise ?? (async path => {
    if (opening || !available(path) || !child.connected) throw new Error('Unavailable')
    opening = true
    try {
      // Explicit folder confirmation also supports a folder removed from recents.
      const url = await openRunning(path, false)
      if (url) return url
      const next = await runPersonalMode({ ...options, workdir: path, supervise, resumeProject, collectActivity, openBrowser: false,
        installSignals: false, out: {write() {}} })
      if (!child.connected) { await next.shutdown(); throw new Error('Closing') }
      projects.set(path, next)
      void next.exitPromise().then(() => projects.delete(path))
      return next.url
    } finally { opening = false }
  })
  child.on('message', (msg: {open?: string; resumeProject?: string; id?: string; activityRequest?: string}) => {
    if (!msg) return
    if (msg.activityRequest) {
      const id = msg.activityRequest
      void collectActivity().then(
        projects => { if (child.connected) child.send({ id, projects }) },
        () => { if (child.connected) child.send({ id }) },
      )
      return
    }
    const reply = (url?: string, unavailable?: true) => {
      if (child.connected) child.send({ id: msg.id, url, unavailable })
    }
    if (msg.resumeProject) void resumeProject(msg.resumeProject).then(reply, () => reply(undefined, true))
    else if (msg.open) void supervise(msg.open).then(reply, () => reply(undefined, true))
  })
  streams.out.write('Workspace: ' + paths.wsDir + '\n')
  streams.out.write(`AtlasWeb is running — open this link to start:\n  ${url}\n`)
  streams.out.write(`Data directory: ${dataDir}\n`)
  if (options.openBrowser !== false) openInBrowser(url)

  const exitCode = new Promise<number>((resolve) => {
    child.once('exit', (code, signal) => {
      void Promise.all([...projects.values()].map(p => p.shutdown())).then(() => resolve(mapExitToCode({ code, signal })))
    })
  })

  return {
    child,
    ready,
    workspaceIdentity: identity,
    url,
    dataDir,
    paths,
    shutdown: async () => { await reapChild(child, options.graceMs); return exitCode },
    exitPromise: () => exitCode,
  }
}

/** 子入口（bundle 语境 = 本文件编译产物自身 → 自 respawn 走既有非 bare 路径）。 */
function entrySelf(): string {
  return fileURLToPath(import.meta.url)
}

function mint(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    const id = randomBytes(16).toString('hex')
    const timer = setTimeout(() => finish(), 5000)
    function finish(token?: string) {
      clearTimeout(timer)
      child.off('message', receive)
      if (token) resolve(token)
      else reject(new Error('Unavailable'))
    }
    function receive(msg: {id: string; token?: string}) {
      if (msg.id !== id) return
      finish(msg.token)
    }
    child.on('message', receive)
    child.send({ mint: id }, error => { if (error) finish() })
  })
}

function readActivity(child: ChildProcess): Promise<ProjectActivity['sessions'] | undefined> {
  if (!child.connected) return Promise.resolve(undefined)
  return new Promise(resolve => {
    const id = randomBytes(16).toString('hex')
    const timer = setTimeout(() => finish(undefined), 1500)
    function finish(sessions: ProjectActivity['sessions'] | undefined) {
      clearTimeout(timer)
      child.off('message', receive)
      resolve(sessions)
    }
    function receive(msg: { id?: string; sessions?: ProjectActivity['sessions'] }) {
      if (msg?.id === id) finish(msg.sessions)
    }
    child.on('message', receive)
    child.send({ readActivity: id }, error => { if (error) finish(undefined) })
  })
}
