/**
 * 02b 回归腿 harness（W0138 权限链；02 卡故障记录的回归落地件）。
 *
 * 形制（02 复现实测同源；与 installedApp.ts 的 personal 判别件并行不互涉）：
 * - **co-install**：ATLASWEB_TGZ + ATLASCODE_TGZ 同一隔离 tmp `npm install`
 *   （.bin 同槽：atlasweb + atlascode/atlas 别名）——宿主引擎解析面从此
 *   PATH 单段命中，**杜绝全局同名 bin 错配**（02 卡教训：宿主复现环境
 *   必须显式钉引擎，PATH 前插 ≠ 实际命中，须以启动 env 为准绳）。
 * - **显式 flag 宿主**（非 personal bare）：`--port/--secret-file/--scope/
 *   --execution/--workspace/--actor-id`——02 复现同形；scope 目录用
 *   sanitizePathLikeEngine 派生（引擎落盘不变量，禁字面）。
 * - **假模型**：w0138-mock-model.mjs（确定性 Bash 工具调用 + 计数文件 +
 *   /v1/models 恰 [MockModel-1]）——settings 种子 providers.inferfabric
 *   指 mock（用户指定 provider 名形；apiKey 测试占位非真实密钥）。
 * - **占位形**：ATLASCODE_TGZ 缺失 → requireAtlascodeTgz 返回 null，腿侧
 *   test() 打印 skip 通过（v2-gate ATLASWEB_TGZ 条件臂同判例——计数口径
 *   稳定，带件真跑替占位）。
 * - 令牌/密钥不出本模块边界（报告只见 baseUrl/端口/判据形）。
 */
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { sanitizePathLikeEngine } from './sanitizePath.ts'
import { reapChild, registerChild } from './childRegistry'

const REPO_ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '')

function mkdtempSafe(prefix: string): string {
  return mkdtempSync(join(realpathSync(tmpdir()), prefix))
}

/** ATLASCODE_TGZ 预检（软形）：缺失/相对/错 scope → null（腿占位 skip）。 */
export function requireAtlascodeTgz(): string | null {
  const tgz = process.env.ATLASCODE_TGZ
  if (!tgz || !tgz.startsWith('/') || !existsSync(tgz)) return null
  if (!/^atlaswork-atlascode-\d+\.\d+\.\d+(?:-.*)?\.tgz$/.test(tgz.split('/').pop() ?? '')) return null
  return tgz
}

export interface W0138Handle {
  baseUrl: string
  redeemUrl: string
  /** mock 模型调用计数文件（断言「引擎零调用」面用）。 */
  mockCountFile: string
  /** 测试项目目录（marker 文件断言面）。 */
  workspaceDir: string
  /** 隔离 HOME / ATLAS_CONFIG_DIR（w0141 卡 1 起腿侧直用引擎 CLI 写 face——
   *  tasks create/update 同 env 同源；read face 探针由宿主 spawn 自带）。 */
  homeDir: string
  configDir: string
  /** T06 扩展 F 腿分段探针账（trustSeed ∧ autoCapable 同给时在案；review 硬
   *  要求 = 三段证据 fixture 判据，禁「种子未生效但腿静默过」）。 */
  seedProbe?: { stageA?: string; stageB?: string; stageC?: boolean }
  close(): Promise<void>
}

interface W0138Options {
  /** mock 配置模型 id（A/B 默认 MockModel-1 命中；C 腿传列表外 id 触发失败形）。 */
  modelId?: string
  /** 宿主 ATLAS_CONFIG_DIR（腿侧可先写 settings 再起）。 */
  configDir: string
  homeDir: string
  workspaceDir: string
  secretFile: string
  readyTimeoutMs?: number
}

/** settings 种子：providers.inferfabric → mock + 三 role 指定（用户指定 provider 名形）。
 *  modelId '__unset__' = providers 置空 + roles 悬空引用（C 腿「模型尚未配置」构造形——
 *  mock 恒 200 无模型校验，列表外 id 会被引擎 fallback 跑通，故用 provider 悬空形）。
 *  autoCapable = 模型条目 +supportsAutoMode（T06 扩展 F 腿：capabilities auto.available
 *  门二键之二；引擎 zod schema 字段，dist 反编译实证）。 */
export function writeSeedSettings(configDir: string, mockPort: number, modelId: string, autoCapable = false, alternateModelId?: string): void {
  mkdirSync(configDir, { recursive: true })
  const unset = modelId === '__unset__'
  const settings = {
    defaultRole: 'small',
    providers: unset ? {} : {
      inferfabric: {
        baseURL: `http://127.0.0.1:${mockPort}/v1`,
        apiKey: 'e2e-test-placeholder-not-a-real-key',
        api: 'openai-completions',
        models: [{ id: modelId, ...(autoCapable ? { supportsAutoMode: true } : {}) },
          ...(alternateModelId ? [{ id: alternateModelId }] : [])],
      },
    },
    modelRoles: {
      small: { provider: 'inferfabric', models: [{ model: `inferfabric/${modelId}` }] },
      fast: { provider: 'inferfabric', models: [{ model: `inferfabric/${alternateModelId ?? modelId}` }] },
      premium: { provider: 'inferfabric', models: [{ model: `inferfabric/${modelId}` }] },
    },
  }
  writeFileSync(join(configDir, 'settings.json'), JSON.stringify(settings), 'utf8')
}

/**
 * 双 tgz 直置安装（tar 解包 + bin 链接；零 npm——在线依赖树解析实测分钟级，
 * 两包 bundle 自包含故包体即用）：node_modules/@atlaswork/<pkg>/ ← tgz 的
 * package/ 内容；.bin/<name> → ../@atlaswork/<pkg>/<bin 相对路径>（bin 映射
 * 读各包 package.json）。atlas（atlascode 别名）与 atlasweb 同槽 = PATH
 * 单段命中（02 卡教训：引擎显式钉，杜绝全局同名 bin 错配）。
 */
function coInstall(webTgz: string, codeTgz: string): { installDir: string; root: string } {
  const root = mkdtempSafe('atlasweb-w0138-')
  const installDir = join(root, 'install')
  const nm = join(installDir, 'node_modules')
  const binDir = join(nm, '.bin')
  const scopeDir = join(nm, '@atlaswork')
  mkdirSync(binDir, { recursive: true })
  mkdirSync(scopeDir, { recursive: true })
  for (const [tgz, pkg] of [[webTgz, 'atlasweb'], [codeTgz, 'atlascode']] as const) {
    const dest = join(scopeDir, pkg)
    mkdirSync(dest, { recursive: true })
    const res = spawnSync('tar', ['-xzf', tgz, '-C', dest, '--strip-components=1'])
    if (res.status !== 0) {
      process.stderr.write(`fatal: w0138 extract failed for ${pkg}: ${(res.stderr ?? '').toString().slice(-500)}\n`)
      process.exit(1)
    }
    // W-0144 CE2 卡 4（陷阱 0.5 承袭——F4 install 布局铁律）：0.1.170 引擎
    // tasks storage 懒 require 外部 deps——裸解包 = storage_error stderr 空
    // （实勘 docs/2026-12-23-w0144-ce2-shikan-0170.md §3.1）。解包后补装
    // 依赖树（用户真实 npm install 布局；bundle 自包含包快速 no-op 形）。
    const dep = spawnSync('npm', ['install', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], {
      cwd: dest, encoding: 'utf8', timeout: 120_000,
    })
    if (dep.status !== 0) {
      process.stderr.write(`fatal: w0138 dep install failed for ${pkg}: ${(dep.stderr ?? '').toString().slice(-500)}\n`)
      process.exit(1)
    }
    const manifest = JSON.parse(readFileSync(join(dest, 'package.json'), 'utf8')) as { bin?: Record<string, string> }
    for (const [name, rel] of Object.entries(manifest.bin ?? {})) {
      const target = join(dest, rel)
      const link = join(binDir, name)
      try { rmSync(link) } catch { /* 不存在 */ }
      symlinkSync(relative(dirname(link), target), link)
    }
  }
  return { installDir, root }
}

function ephemeralPort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const srv = net.createServer()
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => (port ? resolve(port) : reject(new Error('no port'))))
    })
    srv.on('error', reject)
  })
}

/** 宿主 stdout ready JSON（恰一行形，02 复现同消费）。 */
function waitForReady(child: ReturnType<typeof spawn>, timeoutMs: number): Promise<{ port: number; token: string }> {
  return new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error(`host not ready: ${buf.slice(-400)}`)), timeoutMs)
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (c: string) => {
      buf += c
      const m = buf.match(/\{"ready":true,"port":(\d+),"token":"([^"]+)"/)
      if (m) { clearTimeout(timer); resolve({ port: Number(m[1]), token: m[2] }) }
    })
    child.once('exit', (code, signal) => {
      clearTimeout(timer)
      reject(new Error(`host exited early (code=${code} signal=${signal})`))
    })
  })
}

/**
 * 起一套 02b 腿环境：mock 模型 + co-install 宿主（PATH 钉隔离 bin 段——
 * 引擎/atlasweb/atlascode 全部从本套 tmp 命中）。C 腿坏模型形 = modelId
 * 传列表外 id（mock /v1/models 恒 [MockModel-1]）。
 */
export async function startW0138Env(opts: {
  webTgz: string
  codeTgz: string
  modelId?: string
  alternateModelId?: string
  personal?: boolean
  /** marker 绝对路径（mock touch 目标；腿侧断言存在性）。 */
  markerPath: string
  /** T06 扩展 F 腿：信任种子（`<cfgDir>/.atlas.json` projects[<workspace realpath>].
   *  hasTrustDialogAccepted = 引擎 computeTrustDialogAccepted 读取形，dist 反编译
   *  实证；种子写隔离临时配置，非真实 ~/.atlas——mock 种子纪律同）。 */
  trustSeed?: boolean
  /** T06 扩展 F 腿：settings 模型条目 supportsAutoMode:true（capabilities auto
   *  available 门二键之二）。trustSeed ∧ autoCapable 同给 → 分段探针三段证据
   *  （workspace_untrusted → model_unsupported → available）留 fixture 判据。 */
  autoCapable?: boolean
  readyTimeoutMs?: number
}): Promise<W0138Handle & { installRoot: string; restartHost(): Promise<{ baseUrl: string; redeemUrl: string }> }> {
  const { installDir, root } = coInstall(opts.webTgz, opts.codeTgz)
  const homeDir = join(root, 'home')
  const configDir = join(root, 'cfg')
  const workspaceDir = join(root, 'proj', 'demo')
  mkdirSync(homeDir, { recursive: true })
  mkdirSync(workspaceDir, { recursive: true })

  const countFile = join(root, 'mock-counts.jsonl')
  const mock = spawn(process.execPath, [join(REPO_ROOT, 'e2e', 'fixtures', 'w0138-mock-model.mjs')], {
    env: { ...process.env, MOCK_PORT: '0', MOCK_COUNT_FILE: countFile, MOCK_MARKER: opts.markerPath,
      MOCK_ALTERNATE_MODEL: opts.alternateModelId ?? '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  registerChild(mock, 'w0138 mock model')
  const mockReady = new Promise<number>((resolve, reject) => {
    let buf = ''
    const t = setTimeout(() => reject(new Error('mock model not ready')), 10_000)
    mock.stdout?.setEncoding('utf8')
    mock.stdout?.on('data', (c: string) => {
      buf += c
      const m = buf.match(/\{"ready":true,"port":(\d+)\}/)
      if (m) { clearTimeout(t); resolve(Number(m[1])) }
    })
    mock.once('exit', () => { clearTimeout(t); reject(new Error('mock model exited early')) })
  })
  const mockPort = await mockReady
  const modelId = opts.modelId ?? 'MockModel-1'
  writeSeedSettings(configDir, mockPort, modelId, false, opts.alternateModelId)
  // T06 扩展 F 腿分段探针（review 硬要求）——每段隔离一门，实证定谳：
  // A 无信任种子（有模型）→ workspace_untrusted（信任门）；
  // B +信任种子 +无模型形（'__unset__'，C 腿同款构造）→ model_unsupported
  //   （模型存在性门——实证：有模型条目即 available，supportsAutoMode 非
  //   必需门（缺省即支持），端点健康亦非门（死端口不改判））；
  // C +真 settings（模型在 +supportsAutoMode 显式声明）→ available=true。
  // 任一段不合 = 腿侧 RED 带阶段归因，禁静默空转绿。
  let seedProbe: { stageA?: string; stageB?: string; stageC?: boolean } | undefined
  // W-0144 卡 4：trustSeed 单给即种子（CE2 腿 default 模式执行面——无须
  // autoCapable；分段探针仍限双给三段形）。
  if (opts.trustSeed === true) {
    writeFileSync(join(configDir, '.atlas.json'), JSON.stringify({ projects: { [realpathSync(workspaceDir)]: { hasTrustDialogAccepted: true } } }), 'utf8')
  }
  if (opts.trustSeed === true && opts.autoCapable === true) {
    seedProbe = {}
    // W-0144 卡 4 单给 seed 前置 → stageA「无信任种子」形须复元（分段证据
    // 判据 = 三段各态隔离，前置 seed 污染 = stageA 假过形禁）。
    rmSync(join(configDir, '.atlas.json'), { force: true })
    seedProbe.stageA = (await probeCapabilities(installDir, homeDir, configDir, workspaceDir)).reason
    writeFileSync(join(configDir, '.atlas.json'), JSON.stringify({ projects: { [realpathSync(workspaceDir)]: { hasTrustDialogAccepted: true } } }), 'utf8')
    writeSeedSettings(configDir, mockPort, '__unset__')
    seedProbe.stageB = (await probeCapabilities(installDir, homeDir, configDir, workspaceDir)).reason
    writeSeedSettings(configDir, mockPort, modelId, true)
    seedProbe.stageC = (await probeCapabilities(installDir, homeDir, configDir, workspaceDir)).autoAvailable
  }
  const secretFile = join(root, 'secret-file')
  writeFileSync(secretFile, randomSecret(), { mode: 0o600 })

  const scopeEnc = sanitizePathLikeEngine(workspaceDir)
  const scopeDir = join(configDir, 'projects', scopeEnc)
  mkdirSync(scopeDir, { recursive: true })

  const binDir = join(installDir, 'node_modules', '.bin')
  if (!existsSync(join(binDir, 'atlasweb'))) {
    process.stderr.write('fatal: w0138 install has no .bin/atlasweb\n')
    process.exit(1)
  }
  const pathSegs = (process.env.PATH ?? '').split(':').filter(seg => seg.length > 0 && !seg.includes('bun'))
  const execPath = [binDir, dirname(process.execPath), ...pathSegs].join(':')
  async function startHost() {
    const port = await ephemeralPort()
    const host = spawn(join(binDir, 'atlasweb'), [
      '--port', String(port),
      '--secret-file', secretFile,
      '--scope', `main=${scopeDir}`,
      '--execution',
      '--workspace', `main=${workspaceDir}`,
      '--actor-id', 'e2e-w0138',
      '--session-ttl-ms', '3600000',
    ], {
      cwd: workspaceDir,
      env: { ...process.env, HOME: homeDir, ATLAS_CONFIG_DIR: configDir, PATH: execPath,
        ...(opts.personal ? { ATLASWEB_PERSONAL: '1' } : {}) },
      stdio: opts.personal ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
    })
    registerChild(host, 'w0138 repro host')
    try {
      const ready = await waitForReady(host, opts.readyTimeoutMs ?? 30_000)
      const baseUrl = `http://127.0.0.1:${ready.port}`
      return { host, baseUrl, redeemUrl: `${baseUrl}/?token=${ready.token}` }
    } catch (error) {
      await reapChild(host, { label: 'w0138 host startup' })
      throw error
    }
  }
  let running = await startHost()
  return {
    baseUrl: running.baseUrl,
    redeemUrl: running.redeemUrl,
    mockCountFile: countFile,
    workspaceDir,
    homeDir,
    configDir,
    ...(seedProbe !== undefined ? { seedProbe } : {}),
    installRoot: root,
    async restartHost() {
      if (await reapChild(running.host, { label: 'w0138 host restart' }) === 'unknown') {
        throw new Error('Previous AtlasWeb host did not stop')
      }
      running = await startHost()
      return { baseUrl: running.baseUrl, redeemUrl: running.redeemUrl }
    },
    close: async () => {
      void reapChild(running.host, { label: 'w0138 host' })
      void reapChild(mock, { label: 'w0138 mock' })
      try { rmSync(root, { recursive: true, force: true }) } catch { /* best effort */ }
    },
  }
}

function randomSecret(): string {
  return randomBytes(32).toString('base64url')
}

/** 引擎 CLI capabilities 探针（T06 扩展 F 腿分段证据判据；进程自退零登记）。 */
function probeCapabilities(installDir: string, homeDir: string, configDir: string, workspaceDir: string): Promise<{ autoAvailable: boolean; reason?: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(join(installDir, 'node_modules', '.bin', 'atlas'), ['permissions', 'capabilities', '--json', '--version-contract', '1'], {
      cwd: workspaceDir,
      env: { ...process.env, HOME: homeDir, ATLAS_CONFIG_DIR: configDir },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('capabilities probe timeout')) }, 15_000)
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (c: string) => { out += c })
    child.on('error', (e: Error) => { clearTimeout(timer); reject(e) })
    child.on('exit', (code) => {
      clearTimeout(timer)
      if (code !== 0) { reject(new Error(`capabilities probe exit ${code}`)); return }
      try {
        const parsed = JSON.parse(out.trim().split('\n').pop() ?? '{}') as { modes?: { auto?: { available?: boolean; reason?: string } } }
        resolve({ autoAvailable: parsed.modes?.auto?.available === true, reason: parsed.modes?.auto?.reason })
      } catch (error) { reject(error) }
    })
  })
}
