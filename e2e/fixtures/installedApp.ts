/**
 * A0 runner：候选 tgz 安装/启动缝 + 会话 fixture 工厂。
 *
 * 接口（工单 A0，A1–A5 同名沿用）：
 * - `requireCandidateTgz()`：ATLASWEB_TGZ 预检——绝对路径、存在、
 *   文件名属 @atlaswork scope（`atlaswork-atlasweb-<ver>.tgz`）。违规
 *   即 process.exit(1)（fail-closed 非零退出）。
 * - `installTgz(path)`：独立临时安装目录 + 临时 HOME + 空 npm 缓存，
 *   `npm install --offline --ignore-scripts --no-audit --no-fund <tgz>`。
 *   返回 { installDir, manifest }。
 * - `createSessionRoot(dir)`：在测试创建的目录内生成短样本（4 条）、
 *   长样本（360 条，唯一 uuid m001…m360、可变高正文、m180 唯一关键字）、
 *   另一会话与空库 scope。
 * - `launchSourceHostReproduction({ sessionsDir, staticDir })`：受控复现
 *   程序——源码宿主 launchCli.ts 服已安装包的 dist/（仅 0.1.3 对照腿用；
 *   候选腿禁止走此回退）。就绪 JSON 恰一行从 stdout 消费；打开链接
 *   （/auth/redeem?token=…）只在内存构造返回，不写控制台/trace/报告。
 *
 * 令牌与宿主真实目录路径不出本模块边界（测试报告只见 baseUrl 与制品锚）。
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative } from 'node:path'
import { assertContractEngine, contractEngineDir } from './contractEngine.ts'
import { sanitizePathLikeEngine } from './sanitizePath.ts'
import { minimalProfileSettings } from './engineProfile.ts'
import { reapChild, registerChild, sweepRegisteredChildren } from './childRegistry'

export interface InstalledManifest {
  name: string
  version: string
  bin?: Record<string, string>
  files?: string[]
}

export interface InstalledApp {
  installDir: string
  manifest: InstalledManifest
  artifactSha256: string
}

export interface SourceHostHandle {
  baseUrl: string
  /** 打开链接（单次兑换）；只在内存传递，禁入日志/报告。 */
  redeemUrl: string
  sessionsDir: string
  close(): void
}

const REPO_ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '')

/** 候选 tgz 预检：缺失/相对路径/错 scope 一律 exit 1（runner fail-closed）。 */
export function requireCandidateTgz(): string {
  const tgz = process.env.ATLASWEB_TGZ
  if (!tgz || !tgz.startsWith('/')) {
    process.stderr.write('fatal: ATLASWEB_TGZ must be an absolute path to the candidate tgz\n')
    process.exit(1)
  }
  if (!existsSync(tgz)) {
    process.stderr.write(`fatal: ATLASWEB_TGZ not found: (path withheld)\n`)
    process.exit(1)
  }
  // scope 门：仅 @atlaswork 面产物（bun pm pack 形 tarball 名）。
  if (!/^atlaswork-atlasweb-\d+\.\d+\.\d+(?:-.*)?\.tgz$/.test(basename(tgz))) {
    process.stderr.write('fatal: ATLASWEB_TGZ is not an @atlaswork scope artifact (unexpected filename)\n')
    process.exit(1)
  }
  return tgz
}

function tempRoot(): string {
  return mkdtempSafe('atlasweb-e2e-')
}

/** 测试侧临时根（会话 fixture 目录等）。 */
export function mkdtempSafe(prefix: string): string {
  // macOS 的 /var 是别名。测试授权目录与读取文件时的物理路径须一致。
  return mkdtempSync(join(realpathSync(tmpdir()), prefix))
}

/** 尽力清理临时安装根（installTgz 返回值的父目录）。 */
export function cleanupInstalled(app: InstalledApp): void {
  // teardown 加固（F4 修复批 2026-12-22，Mac wweb1-control ENOTEMPTY）：
  // 先 reap 后 rm——注册子全量 TERM 扫杀（存活宿主树 = rm 期间写入源）
  // + 300ms 沉降窗（TERM 后异步写尾随）+ rmSync 重试（macOS fs 尾随
  // 竞态首 rm ENOTEMPTY 面；Linux 历跑幸存）。
  try { sweepRegisteredChildren() } catch { /* best effort */ }
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300) } catch { /* best effort */ }
  try { rmSync(join(app.installDir, '..'), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* best effort */ }
}

/** 离线安装候选 tgz：临时 HOME + 空 npm 缓存，PATH 不做任何假设注入。 */
export function installTgz(tgzPath: string): InstalledApp {
  const root = tempRoot()
  const installDir = join(root, 'install')
  const homeDir = join(root, 'home')
  const cacheDir = join(root, 'npm-cache')
  mkdirSync(installDir, { recursive: true })
  mkdirSync(homeDir, { recursive: true })
  mkdirSync(cacheDir, { recursive: true })
  const artifactSha256 = createHash('sha256').update(readFileSync(tgzPath)).digest('hex')
  const res = spawnSync('npm', [
    'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    tgzPath,
  ], {
    cwd: installDir,
    env: {
      ...process.env,
      HOME: homeDir,
      npm_config_cache: cacheDir,
      npm_config_update_notifier: 'false',
    },
    encoding: 'utf8',
  })
  if (res.status !== 0) {
    process.stderr.write(`fatal: npm install failed (exit ${res.status}):\n${res.stderr}\n`)
    process.exit(1)
  }
  const manifestPath = join(installDir, 'node_modules', '@atlaswork', 'atlasweb', 'package.json')
  if (!existsSync(manifestPath)) {
    process.stderr.write('fatal: installed package manifest missing (@atlaswork/atlasweb)\n')
    process.exit(1)
  }
  // T0-pw 引擎钉（02 卡教训 fixture 化）：ATLASCODE_TGZ 在场 → 同槽 tar 直
  // 置隔离 atlascode（bundle 自包含包体 + bin 映射手链，零 npm）——launcher
  // PATH 首段（installDir/node_modules/.bin）从此命中隔离引擎，杜绝全局同
  // 名 bin 错配（0.1.31+ createSession 前置模型契约面对引擎版本敏感）。缺
  // 省 = 不钉（腿侧按需条件 skip/自担 PATH）。
  const codeTgz = process.env.ATLASCODE_TGZ
  if (codeTgz && codeTgz.startsWith('/') && existsSync(codeTgz)) {
    const scopeDir = join(installDir, 'node_modules', '@atlaswork', 'atlascode')
    const binDir = join(installDir, 'node_modules', '.bin')
    mkdirSync(scopeDir, { recursive: true })
    mkdirSync(binDir, { recursive: true })
    const tar = spawnSync('tar', ['-xzf', codeTgz, '-C', scopeDir, '--strip-components=1'])
    if (tar.status !== 0) {
      process.stderr.write(`fatal: atlascode co-extract failed:\n${tar.stderr}\n`)
      process.exit(1)
    }
    const codeManifest = JSON.parse(readFileSync(join(scopeDir, 'package.json'), 'utf8')) as InstalledManifest
    for (const [name, rel] of Object.entries(codeManifest.bin ?? {})) {
      const target = join(scopeDir, rel)
      const link = join(binDir, name)
      try { rmSync(link) } catch { /* 不存在 */ }
      symlinkSync(relative(dirname(link), target), link)
    }
  }
  return {
    installDir,
    manifest: JSON.parse(readFileSync(manifestPath, 'utf8')) as InstalledManifest,
    artifactSha256,
  }
}

export interface FixtureMessageSpec {
  uuid: string
  role: 'user' | 'assistant'
  text: string
}

/** 单条 AtlasCode 会话 JSONL 行（user/assistant 文本轮 + parentUuid 链）。 */
function sessionLine(entry: Record<string, unknown>): string {
  return `${JSON.stringify(entry)}\n`
}

export function makeMessage(spec: FixtureMessageSpec, parentUuid: string | null, sessionId: string, ts: string): string {
  return sessionLine({
    type: spec.role,
    uuid: spec.uuid,
    parentUuid,
    sessionId,
    timestamp: ts,
    message: { role: spec.role, content: [{ type: 'text', text: spec.text }] },
  })
}

/**
 * 会话 fixture 工厂：只在调用方创建的目录内写文件。
 *
 * - 短样本 short-0001：恰 4 条消息（m001–m004）。
 * - 长样本 long-0360：360 条（m001–m360），可变高正文（含围栏代码块），
 *   m180 含唯一关键字 QUAHOG-MID-NEEDLE（搜索命中锚）。
 * - 另一会话 other-0001：2 条。
 * - 空库 scope：独立目录，零 jsonl。
 */
export function createSessionRoot(baseDir: string): { mainDir: string; emptyDir: string } {
  const mainDir = join(baseDir, 'main')
  const emptyDir = join(baseDir, 'empty')
  mkdirSync(mainDir, { recursive: true })
  mkdirSync(emptyDir, { recursive: true })

  const baseTs = '2026-11-20T10:00:00.000Z'
  const write = (sessionId: string, lines: string[]): void => {
    const p = join(mainDir, `${sessionId}.jsonl`)
    writeFileSync(p, lines.join(''), 'utf8')
    // W-MAINT-2 T3：mtime/atime 钉到内容时基——sidebar updatedAt = 转录文件
    // stat.mtime（sessionStoreAdapter.ts:447 消费形），文件 mtime 不钉 =
    // golden 面单日变漂移真源（契约腿 seedMtime.test.ts）。
    utimesSync(p, new Date(Date.parse(baseTs)), new Date(Date.parse(baseTs)))
  }
  const stamp = (i: number): string => {
    const d = new Date(Date.parse(baseTs) + i * 60_000)
    return d.toISOString()
  }

  // 短样本：4 条。
  const shortLines: string[] = [
    sessionLine({ type: 'custom-title', sessionId: 'short-0001', customTitle: 'Short sample session' }),
  ]
  let parent: string | null = null
  for (let i = 1; i <= 4; i++) {
    const uuid = `m${String(i).padStart(3, '0')}`
    const role = i % 2 === 1 ? 'user' : 'assistant'
    shortLines.push(makeMessage({ uuid, role, text: `Short sample message ${uuid}: fixed four-message opening.` }, parent, 'short-0001', stamp(i)))
    parent = uuid
  }
  write('short-0001', shortLines)

  // 长样本：360 条，可变高。
  const longLines: string[] = [
    sessionLine({ type: 'custom-title', sessionId: 'long-0360', customTitle: 'Long sample session' }),
  ]
  parent = null
  for (let i = 1; i <= 360; i++) {
    const uuid = `m${String(i).padStart(3, '0')}`
    const role = i % 2 === 1 ? 'user' : 'assistant'
    let text: string
    if (uuid === 'm180') {
      text = 'Search needle QUAHOG-MID-NEEDLE: the unique mid-session marker.'
    } else if (uuid === 'm360') {
      text = 'Tail marker m360: final message; a reachable reader shows this.'
    } else {
      // 可变高（轻剖面）：短行为主 + 少量小代码块。真实行高贴近估高
      // 28px 剖面——与 reaudit 复现剖面一致（长段落剖面会使 scrollTop/28
      // 过冲被 clamp 直达尾部，掩盖固定估高的可达性缺口）。
      const line = `Message ${uuid}: one short line of body text.`
      const code = i % 9 === 0 ? `\n\n\`\`\`ts\nconst c${i} = ${i}\n\`\`\`` : ''
      text = line + code
    }
    longLines.push(makeMessage({ uuid, role, text }, parent, 'long-0360', stamp(i)))
    parent = uuid
  }
  write('long-0360', longLines)

  // 另一会话：2 条。
  const otherLines: string[] = [
    sessionLine({ type: 'custom-title', sessionId: 'other-0001', customTitle: 'Other session' }),
  ]
  parent = null
  for (let i = 1; i <= 2; i++) {
    const uuid = `m${String(i).padStart(3, '0')}`
    otherLines.push(makeMessage({ uuid, role: i % 2 === 1 ? 'user' : 'assistant', text: `Other session message ${uuid}.` }, parent, 'other-0001', stamp(i)))
    parent = uuid
  }
  write('other-0001', otherLines)

  return { mainDir, emptyDir }
}

/**
 * W-USE-3 后链 T2 S1（工单 v1.1 判据种子钉）：thinking 合成 seed 工厂——
 * 直写转录（custom-title + parentUuid 链同 createSessionRoot 机制），禁网关
 * 实跑产出做种子（reasoning_content 发射方差 W-PRT-1 禁经种子渗入 replay
 * 判据）。assistant 双块形 = 真实引擎转录同构（thinking+signature 前置、
 * text 后置；preserved exec root 同构）。四会话：
 * - think-0001：正 seed（SIG-CANARY 只入 signature 字段——映射钉 ② 泄漏探针）。
 * - plain-0001：负 seed（纯 text，零 thinking）。
 * - empty-think-0001：空 thinking 串（fail-closed，禁空 panel）。
 * - longthink-0001：200 行长 thinking（展开行高收敛 + tail-pin 腿）。
 */
export function createThinkingSessionRoot(baseDir: string): { mainDir: string } {
  const mainDir = join(baseDir, 'main')
  mkdirSync(mainDir, { recursive: true })
  const baseTs = '2026-11-20T12:00:00.000Z'
  const stamp = (i: number): string => new Date(Date.parse(baseTs) + i * 60_000).toISOString()
  const write = (sessionId: string, lines: string[]): void => {
    const p = join(mainDir, `${sessionId}.jsonl`)
    writeFileSync(p, lines.join(''), 'utf8')
    // W-MAINT-2 T3：同 createSessionRoot——mtime/atime 钉内容时基。
    utimesSync(p, new Date(Date.parse(baseTs)), new Date(Date.parse(baseTs)))
  }
  const title = (sessionId: string, customTitle: string): string =>
    sessionLine({ type: 'custom-title', sessionId, customTitle })
  const assistantBlocks = (sessionId: string, content: Array<Record<string, unknown>>): string =>
    sessionLine({
      type: 'assistant', uuid: 'm002', parentUuid: 'm001', sessionId, timestamp: stamp(2),
      message: { role: 'assistant', content },
    })

  const thinkLines: string[] = [title('think-0001', 'S1 thinking sample')]
  thinkLines.push(makeMessage({ uuid: 'm001', role: 'user', text: 'S1 seed question.' }, null, 'think-0001', stamp(1)))
  thinkLines.push(assistantBlocks('think-0001', [
    { type: 'thinking', thinking: 'QUIETTHINK-BODY-7c41: deliberate quietly before answering.', signature: 'SIG-CANARY-QUIETTHINK-e55d0000' },
    { type: 'text', text: 'QUIETREPLY-VISIBLE-2b90: the visible answer text block.' },
  ]))
  write('think-0001', thinkLines)

  const plainLines: string[] = [title('plain-0001', 'S1 plain sample')]
  plainLines.push(makeMessage({ uuid: 'm001', role: 'user', text: 'S1 plain question.' }, null, 'plain-0001', stamp(1)))
  plainLines.push(assistantBlocks('plain-0001', [
    { type: 'text', text: 'plain visible reply: no thinking block in this session.' },
  ]))
  write('plain-0001', plainLines)

  const emptyLines: string[] = [title('empty-think-0001', 'S1 empty-thinking sample')]
  emptyLines.push(makeMessage({ uuid: 'm001', role: 'user', text: 'S1 empty-thinking question.' }, null, 'empty-think-0001', stamp(1)))
  emptyLines.push(assistantBlocks('empty-think-0001', [
    { type: 'thinking', thinking: '' },
    { type: 'text', text: 'empty-thinking visible reply: block body is empty string.' },
  ]))
  write('empty-think-0001', emptyLines)

  const longBody = Array.from({ length: 200 }, (_, i) => `QUIETTHINK-LONG-${String(i + 1).padStart(4, '0')}: line of deliberation.`).join('\n')
  const longLines: string[] = [title('longthink-0001', 'S1 long thinking sample')]
  longLines.push(makeMessage({ uuid: 'm001', role: 'user', text: 'S1 long-thinking question.' }, null, 'longthink-0001', stamp(1)))
  longLines.push(assistantBlocks('longthink-0001', [
    { type: 'thinking', thinking: longBody, signature: 'SIG-CANARY-QUIETTHINK-e55d0000' },
    { type: 'text', text: 'QUIETREPLY-TAIL-9a17: tail reply after the long thinking block.' },
  ]))
  write('longthink-0001', longLines)

  return { mainDir }
}

/**
 * 受控复现程序（仅 0.1.3 对照腿）：源码宿主 + 已安装包 dist/。
 * 就绪协议 = stdout 恰一行 JSON {ready,port,token}。
 */
export async function launchSourceHostReproduction(opts: { sessionsDir: string; staticDir: string }): Promise<SourceHostHandle> {
  const root = tempRoot()
  const child = spawn('bun', [
    join(REPO_ROOT, 'packages', 'web-host', 'src', 'launchCli.ts'),
    '--port', '0',
    '--scope', `main=${opts.sessionsDir}`,
    '--static', opts.staticDir,
  ], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  registerChild(child, 'source host')
  const ready = await consumeReadyLine(child, 'source host')
  return {
    baseUrl: `http://127.0.0.1:${ready.port}`,
    redeemUrl: `http://127.0.0.1:${ready.port}/auth/redeem?token=${encodeURIComponent(ready.token)}`,
    sessionsDir: opts.sessionsDir,
    close(): void {
      // W-MAINT-3 T1 正常收尾等退出：TERM → 20s 宽限（> launchCli 自收预算
      // ≈9s）→ KILL → 5s 等退出 → 记账；不再 5s 死等形（spawn 即登记在册）。
      void reapChild(child, { label: 'source host close' })
      rmSync(root, { recursive: true, force: true })
    },
  }
}

/** A1 候选腿：启动已安装包的 .bin/atlasweb（Node 运行，PATH 剥 bun 段）。 */
export interface InstalledBinHandle {
  baseUrl: string
  /** 打开链接（单次兑换）；只在内存传递，禁入日志/报告。 */
  redeemUrl: string
  token: string
  /** A4 断线腿：bin 进程号（SIGSTOP/SIGCONT 冻结/恢复服务面）。 */
  pid: number
  close(): void
}

/** 就绪协议消费（stdout 恰一行 JSON {ready,port,token}，30s 超时）。
 *  导出 + timeoutMs 可注入（W-MAINT-3 T1 判别腿用；缺省 30s 零行为变）。 */
export function consumeReadyLine(
  child: ReturnType<typeof spawn>,
  label: string,
  timeoutMs = 30_000,
): Promise<{ ready: true; port: number; token: string }> {
  let stderrBuf = ''
  child.stderr?.on('data', (d: Buffer) => { stderrBuf += d.toString() })
  return new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error(`${label} not ready in ${Math.round(timeoutMs / 1000)}s; stderr: ${stderrBuf.slice(-2000)}`)), timeoutMs)
    child.stdout?.on('data', (d: Buffer) => {
      buf += d.toString()
      const nl = buf.indexOf('\n')
      if (nl >= 0) {
        clearTimeout(timer)
        try {
          resolve(JSON.parse(buf.slice(0, nl)))
        } catch (error) {
          reject(error)
        }
      }
    })
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`${label} exited early (${code}); stderr: ${stderrBuf.slice(-2000)}`)) })
  }).catch(async (error: unknown) => {
    // W-MAINT-3 T1 ready 失败臂：拒绝前收尸（此刻 handle 不存在，调用方无从
    // close()——审计实证①泄漏本相），原始 Error 原样上抛。
    try { await reapChild(child, { graceMs: 10_000, label: `${label} ready 失败` }) } catch { /* 收尸失败不掩盖原错误 */ }
    throw error
  })
}

/**
 * A1 候选腿启动器：直接运行安装包 `.bin/atlasweb`（Node shebang 直跑）。
 * 环境硬约束：PATH 剥除一切含 bun 的段（bin 必须在 Node 下可运行，
 * 启动 PATH 不含 Bun——plan A1 判据原文）；静态根不传（npmEntry 固定包内
 * dist/，即被测行为本体）。
 */
export async function launchInstalledBin(app: InstalledApp, sessionsDir: string): Promise<InstalledBinHandle> {
  const binPath = join(app.installDir, 'node_modules', '.bin', 'atlasweb')
  if (!existsSync(binPath)) {
    process.stderr.write('fatal: installed package has no .bin/atlasweb (A1+ self-contained package shape required)\n')
    process.exit(1)
  }
  // node 自身目录必须留在 PATH（playwright runner 即 node；bin shebang env node）。
  const nodeDir = dirname(process.execPath)
  const bunlessPath = [nodeDir, ...(process.env.PATH ?? '')
    .split(':')
    .filter(seg => seg.length > 0 && !seg.includes('bun'))].join(':')
  const child = spawn(binPath, ['--port', '0', '--scope', `main=${sessionsDir}`], {
    cwd: app.installDir,
    env: { ...process.env, PATH: bunlessPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  registerChild(child, 'installed bin')
  const ready = await consumeReadyLine(child, 'installed bin')
  return {
    baseUrl: `http://127.0.0.1:${ready.port}`,
    redeemUrl: `http://127.0.0.1:${ready.port}/auth/redeem?token=${encodeURIComponent(ready.token)}`,
    token: ready.token,
    pid: child.pid ?? -1,
    close(): void {
      void reapChild(child, { label: 'installed bin close' })
    },
  }
}

// —— W-START-1 T2①② 个人模式腿启动器（工单 v1.2 @2d4fc15；必改 5）——

/** 个人模式腿句柄：监督器（bin 进程）面——子（launchCli host）由监督器持有。 */
export interface PersonalBinHandle {
  baseUrl: string
  /** 友好打印 URL（监督器产物本体——端口域/token 形断言面；单次兑换）。 */
  redeemUrl: string
  /** 每 launch 就绪新 token（run-1/run-2 异 token 断言面）。 */
  token: string
  pid: number
  /** 友好打印 Data directory 行回读（≈ ~/.atlasweb；腿侧再走 personalPaths 派生）。 */
  dataDir: string
  close(): Promise<void>
}

/** /proc 子孙枚举（两级：监督器 → host 子 → 引擎孙；孤儿清扫面）。 */
function descendantPids(pid: number, levels = 2): number[] {
  const out: number[] = []
  let frontier = [pid]
  for (let i = 0; i < levels; i++) {
    const next: number[] = []
    for (const p of frontier) {
      try {
        const raw = readFileSync(`/proc/${p}/task/${p}/children`, 'utf8').trim()
        for (const c of raw.split(/\s+/)) {
          const n = Number(c)
          if (Number.isInteger(n) && n > 0) { out.push(n); next.push(n) }
        }
      } catch { /* 进程已退/无权限：跳过 */ }
    }
    frontier = next
  }
  return out
}

/**
 * 个人模式腿启动器（T2①② 判别件；必改 5 隔离 HOME 管道）：
 * 已安装 bin **bare argv `['--no-open']`**（两 bare 腿一律 --no-open 防真
 * 浏览器弹出）+ `HOME=<隔离 home>` 覆写（直透 process.env 形不支持覆写——
 * 工单 §0.9 勘定缺口，本管道即其补）+ PATH 前置仓内 node_modules/.bin
 * （引擎由 PATH 供给真回合；监督器 engineProbe 同 PATH 满足）。
 *
 * 就绪消费 = 监督器友好打印（非裸 ready JSON）：stdout 出现
 * `  http://127.0.0.1:<port>/auth/redeem?token=…` 与 `Data directory: …`
 * 两行即 resolve；早退/超时 → 先收尸（reapChild + /proc 两级子孙 KILL
 * 清扫——SIGKILL 孤儿持端口污染前科，W-START-1 T2③④⑤ 实勘）再上抛
 * 原始 Error 形 + stderr 尾随。
 *
 * close = 先枚举子孙 → reapChild 监督器（TERM → 监督器自带最小 reap
 * 收其子）→ 残留子孙 KILL 兜底。注册表保证外（runner 硬崩钩子不运行）
 * 与本文件头既注同界，非本管道新缺口。
 */
export async function launchInstalledBinPersonal(
  app: InstalledApp,
  opts: { home: string; readyTimeoutMs?: number; envPath?: string; engineFloor?: string },
): Promise<PersonalBinHandle> {
  // mock 种子（T0-pw 裁定补personal 族，2026-12-21：canon 禁真实 ~/.atlas
  // 读取——原 leg 侧 seedAtlasHome 拷真 ~/.atlas 为该波漏网，真网关不可达
  // 即 502 假红）。mock 端点 = w0138-mock-model.mjs（确定性文本回合）；
  // settings mock form = provider inferfabric → mock（用户指定形），监督器
  // 自举拷贝至 data cfg（bootstrap 拷贝语义不变，腿断言比对 home 种子）。
  const binPath = join(app.installDir, 'node_modules', '.bin', 'atlasweb')
  if (!existsSync(binPath)) {
    process.stderr.write('fatal: installed package has no .bin/atlasweb (A1+ self-contained package shape required)\n')
    process.exit(1)
  }
  const mock = spawn(process.execPath, [join(REPO_ROOT, 'e2e', 'fixtures', 'w0138-mock-model.mjs')], {
    env: { ...process.env, MOCK_PORT: '0', MOCK_COUNT_FILE: join(opts.home, 'mock-counts.jsonl'), MOCK_MARKER: join(opts.home, 'mock-marker.txt') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  registerChild(mock, 'personal mock model')
  const mockPort = await new Promise<number>((resolve, reject) => {
    let buf = ''
    const t = setTimeout(() => reject(new Error('personal mock model not ready')), 10_000)
    mock.stdout?.setEncoding('utf8')
    mock.stdout?.on('data', (c: Buffer) => {
      buf += c.toString()
      const m = buf.match(/\{"ready":true,"port":(\d+)\}/)
      if (m) { clearTimeout(t); resolve(Number(m[1])) }
    })
    mock.once('exit', () => { clearTimeout(t); reject(new Error('personal mock model exited early')) })
  })
  const atlasDir = join(opts.home, '.atlas')
  mkdirSync(atlasDir, { recursive: true })
  writeFileSync(join(atlasDir, 'settings.json'), JSON.stringify({
    defaultRole: 'small',
    providers: { inferfabric: { baseURL: `http://127.0.0.1:${mockPort}/v1`, apiKey: 'e2e-test-placeholder-not-a-real-key', api: 'openai-completions', models: [{ id: 'MockModel-1' }] } },
    modelRoles: {
      small: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
      fast: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
      premium: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
    },
  }), 'utf8')
  writeFileSync(join(atlasDir, '.credentials.json'), '{}', { mode: 0o600 })
  // envPath 可选（wtrust1 DEG-a 旧引擎降级腿专用）：前插隔离 bin 目录——
  // personalMode argv 面严格（任一额外 flag 即非个人模式），--cli-path 不可
  // 走 argv；改 PATH 前插 = 生产缺省 'atlas' 解析面同构（引擎/trust CLI/
  // checkCli 三面同源切换），02 课「前插≠命中」在此由首段位保证。
  // engineFloor（rig fail-closed 修形，F4 2026-12-22）：契约腿（0.1.157+
  // 契约依赖）必设——引擎源 = ATLASCODE_TGZ co-extract 隔离 bin 前插 +
  // 版本地板预检 fail-closed（命中 < 地板 = setup 即败显文）。**仓内 .bin
  // 非契约引擎源**：REPO_ROOT/.bin 第二位 = Mac 0.1.156 残留静默命中面
  // （02 PATH 陷阱变体第二笔）——契约腿 PATH 无条件剔除仓内 .bin；缺省腿
  // （非契约）保留原形 + 此注释即警示。
  const nodeDir = dirname(process.execPath)
  const pathSegs = (process.env.PATH ?? '').split(':').filter(seg => seg.length > 0 && !seg.includes('bun'))
  let execPath: string
  if (opts.engineFloor !== undefined) {
    const codeTgz = process.env.ATLASCODE_TGZ
    if (typeof codeTgz !== 'string' || !codeTgz.startsWith('/')) {
      throw new Error(`contract leg requires ATLASCODE_TGZ (absolute path) — got '${codeTgz ?? 'unset'}'（契约引擎源禁静默落仓内 .bin，rig fail-closed）`)
    }
    const engineBinDir = contractEngineDir(codeTgz)
    assertContractEngine(engineBinDir, opts.engineFloor)
    execPath = [opts.envPath, engineBinDir, nodeDir, ...pathSegs].filter(Boolean).join(':')
  } else {
    execPath = [opts.envPath, join(REPO_ROOT, 'node_modules', '.bin'), nodeDir, ...pathSegs].filter(Boolean).join(':')
  }
  const child = spawn(binPath, ['--no-open'], {
    cwd: app.installDir,
    env: { ...process.env, HOME: opts.home, PATH: execPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  registerChild(child, 'installed bin (personal)')
  const timeoutMs = opts.readyTimeoutMs ?? 40_000
  const killDescendants = (sig: NodeJS.Signals): void => {
    for (const d of descendantPids(child.pid ?? -1)) {
      try { process.kill(d, sig) } catch { /* 已退 */ }
    }
  }
  const info = await new Promise<{ redeemUrl: string; dataDir: string }>((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      reject(new Error(`personal bin not friendly-ready in ${Math.round(timeoutMs / 1000)}s; stderr: ${stderr.slice(-2000)}`))
    }, timeoutMs)
    child.stdout?.on('data', (d: Buffer) => {
      stdout += d.toString()
      const urlLine = stdout.split('\n').find(l => /^ {2}http:\/\/127\.0\.0\.1:\d+\/auth\/redeem\?token=.+$/.test(l))
      const dataLine = stdout.split('\n').find(l => l.startsWith('Data directory: '))
      if (urlLine !== undefined && dataLine !== undefined) {
        clearTimeout(timer)
        resolve({ redeemUrl: urlLine.trim(), dataDir: dataLine.slice('Data directory: '.length).trim() })
      }
    })
    child.stderr?.on('data', (d: Buffer) => { stderr += d.toString() })
    child.on('exit', (code, signal) => {
      clearTimeout(timer)
      reject(new Error(`personal bin exited early (code=${code} signal=${signal}); stderr: ${stderr.slice(-2000)}`))
    })
  }).catch(async (error: unknown) => {
    // 拒绝前收尸（consumeReadyLine 同形）：监督器 TERM + 子孙 KILL 清扫。
    try {
      killDescendants('SIGKILL')
      await reapChild(child, { graceMs: 10_000, label: 'installed bin (personal) ready 失败' })
      killDescendants('SIGKILL')
    } catch { /* 收尸失败不掩盖原错误 */ }
    throw error
  })
  const u = new URL(info.redeemUrl)
  return {
    baseUrl: `${u.protocol}//${u.host}`,
    redeemUrl: info.redeemUrl,
    token: u.searchParams.get('token') ?? '',
    pid: child.pid ?? -1,
    dataDir: info.dataDir,
    async close(): Promise<void> {
      const kids = descendantPids(child.pid ?? -1)
      await reapChild(child, { label: 'installed bin (personal) close' })
      for (const k of kids) {
        try {
          process.kill(k, 0)
          process.kill(k, 'SIGKILL') // 残留兜底（监督器已 TERM 自收其子，正常路径空集）
        } catch { /* 已退：零波及 */ }
      }
    },
  }
}

// —— B 附表 §2/§3 执行腿启动器（B1/B2 e2e pw 腿；R3/R4 裁定）——

/** 执行腿宿主句柄：InstalledBinHandle + 统一目录锚（断言用）。 */
export interface ExecutionHostHandle extends InstalledBinHandle {
  workspaceId: string
  /** 引擎 cwd（授权工作区；磁盘证据断言面）。 */
  workspaceDir: string
  /** host scope 目录 ≡ 引擎落盘 project 目录（R4 统一目录；会话 JSONL 落盘断言面）。 */
  scopeDir: string
  /** 隔离 ATLAS_CONFIG_DIR（引擎 file-history/plans 等副产物隔离面）。 */
  cfgDir: string
}

/**
 * 执行腿启动器：已安装 bin + --execution + 引擎统一目录。
 *
 * - 引擎真体：spawn 按名 `atlas`（生产形）——PATH 前置仓内
 *   `node_modules/.bin`（R3：@atlaswork/atlascode 精确 pin；全局 atlas 版本
 *   陈旧禁用）。安装包零 npm dependencies（自包含 bundle），引擎由运行环境
 *   PATH 供给。
 * - 统一目录（R4，实测定谳 probe 2026-11-25）：host --scope 目录 =
 *   `<cfg>/projects/<encoded-ws>`（引擎落盘 project 目录，cwd 斜杠→短横）；
 *   引擎 `--resume <sessionId>` 直接命中 fixture 预置会话并追加落盘 →
 *   只读投影面（刷新回读）可见。
 * - 引擎配置隔离：ATLAS_CONFIG_DIR = 临时 cfg——settings.json = mock 合成
 *   形（T0-pw 裁定 canon 一律 mock 种子，2026-12-21：provider inferfabric
 *   指 w0138-mock-model.mjs 端点）+ .credentials.json 占位 `{}`；运行时
 *   零真实 ~/.atlas 读取（真网关真回合验证移出 canon，按需活体腿）。
 * - fixture 预置：短样本 short-0001（4 条，makeMessage 形）。
 *
 * 令牌与目录路径不出本模块边界。
 */
export async function launchInstalledBinExecution(app: InstalledApp, opts?: {
  workspaceId?: string
  actorId?: string
  /** W-UPLOAD-1：引擎 shim 注入（--cli-path 绝对路径 = W-WEB-1 T3 放行形）
   *  ——seeded gateway 录 prompt request 侧判据（audit 建 3）。 */
  cliPath?: string
}): Promise<ExecutionHostHandle> {
  const workspaceId = opts?.workspaceId ?? 'ws-exec'
  const actorId = opts?.actorId ?? 'atlasweb-e2e'
  const root = tempRoot()
  const workspaceDir = join(root, 'ws')
  const cfgDir = join(root, 'cfg')
  const scopeDir = join(cfgDir, 'projects', sanitizePathLikeEngine(workspaceDir))
  mkdirSync(workspaceDir, { recursive: true })
  mkdirSync(scopeDir, { recursive: true })
  // 引擎配置种子（T0-pw 裁定：canon 一律 mock 种子——真实 ~/.atlas 读取
  // 禁入 canon，review 硬条件 + F4 裁 ①；判据 = 链路/UI 行为非网关行为）。
  // mock 模型端点 = w0138-mock-model.mjs（确定性 Bash 工具调用 + 计数文
  // 件 + SSE 形），settings.json 指 mock（provider 名 inferfabric，用户指
  // 定形；apiKey 测试占位非真实密钥）；真网关真回合验证移出 canon（活体
  // 腿按需触发，F4 裁 ②）。
  const mock = spawn(process.execPath, [join(REPO_ROOT, 'e2e', 'fixtures', 'w0138-mock-model.mjs')], {
    env: { ...process.env, MOCK_PORT: '0', MOCK_COUNT_FILE: join(root, 'mock-counts.jsonl'), MOCK_MARKER: join(workspaceDir, 'mock-marker.txt') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  registerChild(mock, 'installed-app mock model')
  const mockPort = await new Promise<number>((resolve, reject) => {
    let buf = ''
    const t = setTimeout(() => reject(new Error('mock model not ready')), 10_000)
    mock.stdout?.setEncoding('utf8')
    mock.stdout?.on('data', (c: Buffer) => {
      buf += c.toString()
      const m = buf.match(/\{"ready":true,"port":(\d+)\}/)
      if (m) { clearTimeout(t); resolve(Number(m[1])) }
    })
    mock.once('exit', () => { clearTimeout(t); reject(new Error('mock model exited early')) })
  })
  writeFileSync(join(cfgDir, 'settings.json'), JSON.stringify({
    defaultRole: 'small',
    providers: { inferfabric: { baseURL: `http://127.0.0.1:${mockPort}/v1`, apiKey: 'e2e-test-placeholder-not-a-real-key', api: 'openai-completions', models: [{ id: 'MockModel-1' }] } },
    modelRoles: {
      small: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
      fast: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
      premium: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
    },
  }), 'utf8')
  writeFileSync(join(cfgDir, '.credentials.json'), '{}', 'utf8')
  // 最小剖面 env 门控（F4 2026-12-02 委托单；engineProfile.ts 判别实证）：
  // ATLASWEB_E2E_MINIMAL_PROFILE=1 → settings.json 去 mcpServers。引擎
  // 0.1.131 × 真 mcpServers 剖面 = 回合完成后进程不退悬挂形（result 行
  // 已产出、exit 124 timeout 杀）→ creator close 不 fire → 引擎真跑腿全
  // 环境红（F4 2026-12-01 终判：环境剖面×引擎代差，非制品缺陷）。
  if (process.env.ATLASWEB_E2E_MINIMAL_PROFILE === '1') {
    const settingsPath = join(cfgDir, 'settings.json')
    writeFileSync(settingsPath, minimalProfileSettings(readFileSync(settingsPath, 'utf8')))
    process.stderr.write('engine profile: minimal (mcpServers stripped — ATLASWEB_E2E_MINIMAL_PROFILE=1)\n')
  }
  // fixture 预置会话（短样本 4 条 + custom-title；引擎 --resume 兼容形已实测）。
  const baseTs = '2026-11-20T10:00:00.000Z'
  const lines = [`${JSON.stringify({ type: 'custom-title', sessionId: 'short-0001', customTitle: 'Execution leg session' })}\n`]
  let parent: string | null = null
  for (let i = 1; i <= 4; i++) {
    const uuid = `m${String(i).padStart(3, '0')}`
    const role = i % 2 === 1 ? 'user' : 'assistant'
    lines.push(makeMessage({ uuid, role, text: `Execution leg message ${uuid}: seeded opening.` }, parent, 'short-0001', baseTs))
    parent = uuid
  }
  const seedPath = join(scopeDir, 'short-0001.jsonl')
  writeFileSync(seedPath, lines.join(''), 'utf8')
  // W-MAINT-2 T3：同 createSessionRoot——mtime/atime 钉内容时基。
  utimesSync(seedPath, new Date(Date.parse(baseTs)), new Date(Date.parse(baseTs)))

  const binPath = join(app.installDir, 'node_modules', '.bin', 'atlasweb')
  if (!existsSync(binPath)) {
    process.stderr.write('fatal: installed package has no .bin/atlasweb\n')
    process.exit(1)
  }
  const nodeDir = dirname(process.execPath)
  const pathSegs = (process.env.PATH ?? '').split(':').filter(seg => seg.length > 0 && !seg.includes('bun'))
  const execPath = [join(REPO_ROOT, 'node_modules', '.bin'), nodeDir, ...pathSegs].join(':')
  const child = spawn(binPath, [
    '--port', '0',
    '--scope', `main=${scopeDir}`,
    '--execution',
    '--workspace', `${workspaceId}=${workspaceDir}`,
    '--actor-id', actorId,
    ...(opts?.cliPath === undefined ? [] : ['--cli-path', opts.cliPath]),
  ], {
    cwd: app.installDir,
    env: { ...process.env, PATH: execPath, ATLAS_CONFIG_DIR: cfgDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  registerChild(child, 'installed bin (execution)')
  const ready = await consumeReadyLine(child, 'installed bin (execution)')
  return {
    baseUrl: `http://127.0.0.1:${ready.port}`,
    redeemUrl: `http://127.0.0.1:${ready.port}/auth/redeem?token=${encodeURIComponent(ready.token)}`,
    token: ready.token,
    pid: child.pid ?? -1,
    workspaceId,
    workspaceDir,
    scopeDir,
    cfgDir,
    close(): void {
      void reapChild(child, { label: 'installed bin (execution) close' })
      // 诊断门控（ATLASWEB_EXEC_KEEP_ROOT=1）：保留 root 供引擎侧转录取证
      // （0.1.8 gate r3 后 terminal 面抖动定谳用；默认不变即焚）。
      if (process.env.ATLASWEB_EXEC_KEEP_ROOT) {
        process.stderr.write(`[diag] exec root preserved: ${root}\n`)
        return
      }
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    },
  }
}
