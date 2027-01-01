/**
 * W-START-1 T1② 个人模式监督器判别件（bun 腿）。
 *
 * 工单 v1.2 §T1 + 审计必改 1/2/4/5/6 的单元判别面；T2③④⑤ 集成腿同文件
 * 追加（§3 文件账 104 预注，ledger Ruling）。判别形：
 * - 合成 argv 与引擎落盘不变量对齐（scope 目录用产品 sanitizePathLikeEngine
 *   派生，禁字面路径——必改 1）；
 * - 自举序 0700/0600/O_EXCL/已存在永不重写/违规不静默修（必改 4）；
 * - 端口 listen-bind 顺延 + 上界耗尽显性报错（v1.2 钉死，listen(0) 不采）；
 * - 自带最小 reap TERM→宽限→KILL + 128+signal 映射（必改 2，宽限可注——
 *   产品默认 10s ≥ launchCli 自收预算 ≈9s）；
 * - ready 协议解析 + 超时 TERM + stderr 尾随（原始 Error 形）；
 * - spawn env 贯通 ATLAS_CONFIG_DIR + 隔离 HOME（必改 1/5）；
 * - T0 触发词面（bare / --no-open / 任一 flag = false）。
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_PERSONAL_PORT_RANGE,
  bootstrapPersonalData,
  engineProbe,
  isBarePersonalMode,
  mapExitToCode,
  personalArgv,
  personalPaths,
  probePort,
  reapChild,
  resolveActorId,
  runPersonalMode,
  waitForReady,
} from '../src/personalMode'
import { sanitizePathLikeEngine } from '../src/sanitizePath'

const FAKE_CHILD = join(import.meta.dir, 'fixtures', 'personalFakeChild.ts')
const bunExec = process.execPath

function tempHome(): string {
  return mkdtempSync(join(tmpdir(), 'atlasweb-personal-'))
}

/** 等假子进程「信号处置已装」同步点（记录文件由处置安装后写出）。 */
async function waitRecord(child: ChildProcess, record: string): Promise<void> {
  const deadline = Date.now() + 5000
  while (!existsSync(record)) {
    if (Date.now() > deadline) throw new Error('fake child never wrote record')
    await Bun.sleep(10)
  }
  await Bun.sleep(20)
}

function childExit(child: ChildProcess): Promise<{ code: number | null; signal: string | null }> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve({ code: child.exitCode, signal: child.signalCode })
      return
    }
    child.once('exit', (code, signal) => resolve({ code, signal }))
  })
}

function captureStream(lines: string[]): { write(s: string): void } {
  return { write: (s: string) => lines.push(s) }
}

describe('T0 触发词面', () => {
  test('bare argv 空 = 个人模式（开浏览器）', () => {
    expect(isBarePersonalMode([])).toEqual({ openBrowser: true })
  })
  test('恰一 --no-open = 个人模式（不开浏览器）', () => {
    expect(isBarePersonalMode(['--no-open'])).toEqual({ openBrowser: false })
  })
  test('任一其它 flag = 现行为（false，--no-open 混搭也不特判）', () => {
    expect(isBarePersonalMode(['--port', '3000'])).toBe(false)
    expect(isBarePersonalMode(['--scope', 'a=b'])).toBe(false)
    expect(isBarePersonalMode(['--no-open', '--port', '3000'])).toBe(false)
  })
})

describe('argv 合成（必改 1 引擎落盘不变量）', () => {
  test('合成序与工单 §T1 逐项一致，TTL=1 年', () => {
    const dataDir = '/tmp/xyz/.atlasweb'
    const paths = personalPaths(dataDir)
    const argv = personalArgv({ dataDir, port: 8942, actorId: 'vince' })
    expect(argv).toEqual([
      '--port',
      '8942',
      '--scope',
      `main=${paths.scopeDir}`,
      '--execution',
      '--workspace',
      `main=${paths.wsDir}`,
      '--actor-id',
      'vince',
      '--secret-file',
      paths.secretPath,
      '--session-ttl-ms',
      '31536000000',
    ])
  })
  test('scope 目录 = cfg/projects/<产品 encode(ws)>，无字面路径', () => {
    const paths = personalPaths('/tmp/xyz/.atlasweb')
    expect(paths.scopeDir).toBe(
      join(paths.cfgDir, 'projects', sanitizePathLikeEngine(paths.wsDir)),
    )
    expect(sanitizePathLikeEngine(paths.wsDir)).not.toContain('/')
  })
})

describe('actor 兜底（必改 6）', () => {
  test('探测形缺席/空 → personal', () => {
    expect(resolveActorId(() => undefined)).toBe('personal')
    expect(resolveActorId(() => '')).toBe('personal')
  })
  test('探测形在场 → 逐字采用', () => {
    expect(resolveActorId(() => 'vince')).toBe('vince')
  })
})

describe('自举序（必改 4）', () => {
  test('mkdir 0700 + ws/cfg/projects/<enc> 全在位', () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{}')
    writeFileSync(join(home, '.atlas', '.credentials.json'), '{}')
    const { warnings } = bootstrapPersonalData(join(home, '.atlasweb'), home)
    expect(warnings).toEqual([])
    const paths = personalPaths(join(home, '.atlasweb'))
    expect((statSync(join(home, '.atlasweb')).mode & 0o777)).toBe(0o700)
    expect(existsSync(paths.wsDir)).toBe(true)
    expect(existsSync(paths.cfgDir)).toBe(true)
    expect(existsSync(paths.scopeDir)).toBe(true)
  })
  test('cfg 自举：~/.atlas settings/.credentials 拷贝入 cfg 0600，per-start 刷新', () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":1}')
    writeFileSync(join(home, '.atlas', '.credentials.json'), '{"c":1}')
    const dataDir = join(home, '.atlasweb')
    bootstrapPersonalData(dataDir, home)
    const paths = personalPaths(dataDir)
    const settings = join(paths.cfgDir, 'settings.json')
    const creds = join(paths.cfgDir, '.credentials.json')
    expect(readFileSync(settings, 'utf8')).toBe('{"v":1}')
    expect(readFileSync(creds, 'utf8')).toBe('{"c":1}')
    expect((statSync(settings).mode & 0o777)).toBe(0o600)
    expect((statSync(creds).mode & 0o777)).toBe(0o600)
    // per-start 刷新：源改 → 再跑 → 拷贝随动
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":2}')
    bootstrapPersonalData(dataDir, home)
    expect(readFileSync(settings, 'utf8')).toBe('{"v":2}')
  })
  test('cfg 自举含信任态：~/.atlas/.atlas.json 随拷 0600（wtrust1 T03 种子传播面）；缺席零告警', () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":1}')
    writeFileSync(join(home, '.atlas', '.atlas.json'), '{"projects":{},"trustRevision":3}')
    const dataDir = join(home, '.atlasweb')
    bootstrapPersonalData(dataDir, home)
    const paths = personalPaths(dataDir)
    const trust = join(paths.cfgDir, '.atlas.json')
    expect(readFileSync(trust, 'utf8')).toBe('{"projects":{},"trustRevision":3}')
    expect((statSync(trust).mode & 0o777)).toBe(0o600)
    // 缺席 = 零基线正常：无告警无文件（信任态可选，settings/credentials 才是必配）。
    const home2 = tempHome()
    mkdirSync(join(home2, '.atlas'), { recursive: true })
    writeFileSync(join(home2, '.atlas', 'settings.json'), '{"v":1}')
    const r2 = bootstrapPersonalData(join(home2, '.atlasweb'), home2)
    expect(r2.warnings.some(w => w.includes('.atlas.json'))).toBe(false)
    expect(existsSync(join(personalPaths(join(home2, '.atlasweb')).cfgDir, '.atlas.json'))).toBe(false)
  })
  test('permission-state.json 不随 bootstrap 拷贝（安全复审③负控：bypass 授权零跨实例传播）', () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":1}')
    // 源侧残留授权态（如全局误置）——新实例 bootstrap 后必须零在场。
    writeFileSync(join(home, '.atlas', 'permission-state.json'), '{"x":1}', { mode: 0o600 })
    bootstrapPersonalData(join(home, '.atlasweb'), home)
    expect(existsSync(join(personalPaths(join(home, '.atlasweb')).cfgDir, 'permission-state.json')),
      'bypass 授权态禁随 bootstrap 传播（跨工作区授权态传播面 = fail-closed 负控）').toBe(false)
  })
  test('cfg 缺席 → 告警行非致命（settings/credentials 逐一点名）', () => {
    const home = tempHome()
    const { warnings } = bootstrapPersonalData(join(home, '.atlasweb'), home)
    expect(warnings.length).toBe(2)
    expect(warnings[0]).toContain('settings.json')
    expect(warnings[1]).toContain('.credentials.json')
  })
  test('secret-file O_EXCL 0600 创建 ≥16B；已存在永不重写', () => {
    const home = tempHome()
    const dataDir = join(home, '.atlasweb')
    bootstrapPersonalData(dataDir, home)
    const secretPath = personalPaths(dataDir).secretPath
    expect((statSync(secretPath).mode & 0o777)).toBe(0o600)
    const first = readFileSync(secretPath, 'utf8')
    expect(first.length).toBeGreaterThanOrEqual(16)
    bootstrapPersonalData(dataDir, home)
    expect(readFileSync(secretPath, 'utf8')).toBe(first)
  })
  test('既有违规权限 secret 不静默修（留给 launchCli 裸错误）', () => {
    const home = tempHome()
    const dataDir = join(home, '.atlasweb')
    mkdirSync(dataDir, { recursive: true })
    const secretPath = personalPaths(dataDir).secretPath
    const fd = openSync(secretPath, 'w', 0o644)
    writeSync(fd, 'x'.repeat(32))
    closeSync(fd)
    bootstrapPersonalData(dataDir, home)
    expect((statSync(secretPath).mode & 0o777)).toBe(0o644)
  })
})

describe('copyPersonalConfig 跳拷 rider（F4 裁定 2026-12-21：镜像覆盖缺陷修——per-file last-writer-wins）', () => {
  test('① 引擎后写保全：dst 新于 src → boot 不打回（凭据回退类丢失消除）', () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":1}')
    writeFileSync(join(home, '.atlas', '.credentials.json'), '{"c":1}')
    const dataDir = join(home, '.atlasweb')
    bootstrapPersonalData(dataDir, home)
    const paths = personalPaths(dataDir)
    const settings = join(paths.cfgDir, 'settings.json')
    // 引擎侧后写（ATLAS_CONFIG_DIR = 引擎正常配置目录：token 刷新/模型变更
    // 落自己的 cfg）→ dst mtime 更新。再 boot：dst 不得被 ~/.atlas 旧镜像打回。
    writeFileSync(settings, '{"v":1,"engineWrite":"token-refreshed"}')
    utimesSync(join(home, '.atlas', 'settings.json'), 1000, 1000) // src 钉旧 mtime（确定性）
    bootstrapPersonalData(dataDir, home)
    expect(readFileSync(settings, 'utf8')).toBe('{"v":1,"engineWrite":"token-refreshed"}')
  })
  test('② src 更新传播：用户改 ~/.atlas（src 新于 dst）→ boot 照常拷贝', () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":1}')
    const dataDir = join(home, '.atlasweb')
    bootstrapPersonalData(dataDir, home)
    const paths = personalPaths(dataDir)
    const settings = join(paths.cfgDir, 'settings.json')
    // 引擎后写在先（dst 新）→ 用户随后改源（src 更新）→ 传播照常。
    writeFileSync(settings, '{"v":1,"engineWrite":"x"}')
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":2,"userEdit":true}')
    utimesSync(join(home, '.atlas', 'settings.json'), 5000, 5000)
    utimesSync(settings, 1000, 1000)
    bootstrapPersonalData(dataDir, home)
    expect(readFileSync(settings, 'utf8')).toBe('{"v":2,"userEdit":true}')
  })
  test('③ byte 等 → 零重写（dst 旧但内容同 src：mtime 不翻，消观察者抖动）', () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"v":1}')
    const dataDir = join(home, '.atlasweb')
    bootstrapPersonalData(dataDir, home)
    const paths = personalPaths(dataDir)
    const settings = join(paths.cfgDir, 'settings.json')
    // dst 与 src 字节相等但 dst mtime 旧（等值回置形）——byte 等跳写生效即零 mtime 翻。
    utimesSync(settings, 1000, 1000)
    utimesSync(join(home, '.atlas', 'settings.json'), 2000, 2000)
    const before = statSync(settings).mtimeMs
    bootstrapPersonalData(dataDir, home)
    expect(statSync(settings).mtimeMs).toBe(before)
    expect(readFileSync(settings, 'utf8')).toBe('{"v":1}')
  })
})

describe('端口 bind 探测（v1.2 钉死形）', () => {
  test('默认域 = [8940, 8949]', () => {
    expect(DEFAULT_PERSONAL_PORT_RANGE).toEqual({ start: 8940, end: 8949 })
  })
  test('占用 → 顺延 +1（listen(目标) 实bind判占）', async () => {
    const first = await probePort(20000, 20100)
    const occupier = spawn(bunExec, ['-e', 'setInterval(()=>{},1000)'])
    await Bun.sleep(50)
    // 占住 first（probePort 返回的端口已释放，重新占住再探测顺延）
    const net = await import('node:net')
    const hold = net.createServer()
    await new Promise<void>((resolve, reject) => {
      hold.once('error', reject)
      hold.listen(first, '127.0.0.1', () => resolve())
    })
    try {
      const next = await probePort(first, first + 5)
      expect(next).toBe(first + 1)
    } finally {
      hold.close()
      occupier.kill('SIGKILL')
    }
  })
  test('域耗尽 → 显性报错点名域', async () => {
    const net = await import('node:net')
    const base = await probePort(21000, 21100)
    const holds: import('node:net').Server[] = []
    for (let p = base; p < base + 3; p++) {
      const hold = net.createServer()
      await new Promise<void>((resolve, reject) => {
        hold.once('error', reject)
        hold.listen(p, '127.0.0.1', () => resolve())
      })
      holds.push(hold)
    }
    try {
      await expect(probePort(base, base + 2)).rejects.toThrow(/\[21000|no free port/)
      await expect(probePort(base, base + 2)).rejects.toThrow(String(base))
    } finally {
      for (const h of holds) h.close()
    }
  })
})

describe('自带最小 reap（必改 2）', () => {
  test('TERM → 子正常退出 → 退出码透传', async () => {
    const record = join(tempHome(), 'record.json')
    const child = spawn(bunExec, [FAKE_CHILD], {
      env: { ...process.env, FAKE_CHILD_RECORD: record, FAKE_CHILD_MODE: 'ready-term0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await waitRecord(child, record)
    const info = await reapChild(child, 2000)
    expect(info).toEqual({ code: 0, signal: null })
    expect(mapExitToCode(info)).toBe(0)
  })
  test('吞 TERM → 宽限到 → KILL → 128+signal 映射显文', async () => {
    const record = join(tempHome(), 'record.json')
    const child = spawn(bunExec, [FAKE_CHILD], {
      env: { ...process.env, FAKE_CHILD_RECORD: record, FAKE_CHILD_MODE: 'ready-ignore-term' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await waitRecord(child, record)
    const info = await reapChild(child, 300)
    expect(info.signal).toBe('SIGKILL')
    expect(mapExitToCode(info)).toBe(137)
  })
  test('映射表：code 逐字 / SIGINT 130 / SIGTERM 143 / SIGKILL 137', () => {
    expect(mapExitToCode({ code: 7, signal: null })).toBe(7)
    expect(mapExitToCode({ code: null, signal: 'SIGINT' })).toBe(130)
    expect(mapExitToCode({ code: null, signal: 'SIGTERM' })).toBe(143)
    expect(mapExitToCode({ code: null, signal: 'SIGKILL' })).toBe(137)
  })
})

describe('ready 协议（30s 族判别面）', () => {
  test('ready 行 JSON 解析出 port/token/host', async () => {
    const record = join(tempHome(), 'record.json')
    const child = spawn(bunExec, [FAKE_CHILD, '--port', '8940'], {
      env: { ...process.env, FAKE_CHILD_RECORD: record, FAKE_CHILD_MODE: 'ready-term0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    try {
      const ready = await waitForReady(child, 5000)
      expect(ready).toEqual({ ready: true, port: expect.any(Number), token: 'fake-token-abc123', host: '127.0.0.1' })
    } finally {
      child.kill('SIGKILL')
      await childExit(child)
    }
  })
  test('子先退（未 ready）→ 原始 Error 形 + stderr 尾随', async () => {
    const record = join(tempHome(), 'record.json')
    const child = spawn(bunExec, [FAKE_CHILD], {
      env: { ...process.env, FAKE_CHILD_RECORD: record, FAKE_CHILD_MODE: 'exit-immediately' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await expect(waitForReady(child, 5000)).rejects.toThrow(/boom: fake child boot failure/)
  })
  test('超时 → 子 TERM 收尾 + 超时 Error 形', async () => {
    const record = join(tempHome(), 'record.json')
    const child = spawn(bunExec, [FAKE_CHILD], {
      env: { ...process.env, FAKE_CHILD_RECORD: record, FAKE_CHILD_MODE: 'no-ready-hold' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    await waitRecord(child, record)
    await expect(waitForReady(child, 300)).rejects.toThrow(/did not become ready/)
    const info = await childExit(child)
    expect(info.code ?? info.signal).not.toBeNull()
  })
})

describe('引擎探测（⑤ 告警臂单元面）', () => {
  test('PATH 含可执行 atlas → found + 路径', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-probe-'))
    const p = join(dir, 'atlas')
    writeFileSync(p, '#!/bin/sh\n')
    const { chmodSync } = require('node:fs') as typeof import('node:fs')
    chmodSync(p, 0o755)
    expect(engineProbe({ PATH: dir })).toEqual({ found: true, path: p })
  })
  test('PATH 空/无 atlas → 未found（告警由调用方出）', () => {
    expect(engineProbe({ PATH: '' }).found).toBe(false)
    expect(engineProbe({ PATH: '/nonexistent-a' }).found).toBe(false)
  })
})

describe('runPersonalMode 端到端（假子注入，产品默认形）', () => {
  test('自举 → 探测 → spawn → ready → 友好链接 → env 贯通 → shutdown 透传', async () => {
    const home = tempHome()
    mkdirSync(join(home, '.atlas'), { recursive: true })
    writeFileSync(join(home, '.atlas', 'settings.json'), '{"seeded":true}')
    writeFileSync(join(home, '.atlas', '.credentials.json'), '{"creds":1}')
    const record = join(home, 'record.json')
    const out: string[] = []
    const err: string[] = []

    const run = await runPersonalMode({
      home,
      entryPath: FAKE_CHILD,
      installSignals: false,
      openBrowser: false,
      readyTimeoutMs: 10_000,
      graceMs: 2000,
      out: captureStream(out),
      err: captureStream(err),
      extraChildEnv: { FAKE_CHILD_RECORD: record },
    })
    try {
      // 端口域断言（v1.2 补）：默认域内
      expect(run.ready.port).toBeGreaterThanOrEqual(DEFAULT_PERSONAL_PORT_RANGE.start)
      expect(run.ready.port).toBeLessThanOrEqual(DEFAULT_PERSONAL_PORT_RANGE.end)
      // 友好链接（token 形）
      const url = `http://127.0.0.1:${run.ready.port}/auth/redeem?token=fake-token-abc123`
      expect(run.url).toBe(url)
      expect(out.join('')).toContain(url)
      // env 贯通（必改 1/5）：ATLAS_CONFIG_DIR + 隔离 HOME 贯通监督器及其子
      const rec = JSON.parse(readFileSync(record, 'utf8')) as {
        argv: string[]
        env: { HOME: string | undefined; ATLAS_CONFIG_DIR: string | undefined }
      }
      const dataDir = join(home, '.atlasweb')
      const paths = personalPaths(dataDir)
      expect(rec.env.HOME).toBe(home)
      expect(rec.env.ATLAS_CONFIG_DIR).toBe(paths.cfgDir)
      // 子收 argv = 合成 argv（同派生函数，禁字面）
      expect(rec.argv).toEqual(personalArgv({ dataDir, port: run.ready.port, actorId: resolveActorId() }))
      // 自举产物在位（0700/0600）
      expect((statSync(dataDir).mode & 0o777)).toBe(0o700)
      expect((statSync(paths.secretPath).mode & 0o777)).toBe(0o600)
      expect(readFileSync(join(paths.cfgDir, 'settings.json'), 'utf8')).toBe('{"seeded":true}')
      expect((statSync(join(paths.cfgDir, '.credentials.json')).mode & 0o777)).toBe(0o600)
      // shutdown = TERM → 子退出码透传
      expect(await run.shutdown()).toBe(0)
    } finally {
      run.child.kill('SIGKILL')
      await childExit(run.child).catch(() => {})
    }
  })
  test('子自行退出 → 退出码逐字透传（exitCode）', async () => {
    const home = tempHome()
    const record = join(home, 'record.json')
    const run = await runPersonalMode({
      home,
      entryPath: FAKE_CHILD,
      installSignals: false,
      openBrowser: false,
      readyTimeoutMs: 10_000,
      graceMs: 2000,
      out: captureStream([]),
      err: captureStream([]),
      extraChildEnv: { FAKE_CHILD_RECORD: record, FAKE_CHILD_MODE: 'ready-exit7' },
    })
    expect(await run.exitPromise()).toBe(7)
  })
  test('cfg 源缺席 → 告警行入 stderr、不致命', async () => {
    const home = tempHome()
    const record = join(home, 'record.json')
    const err: string[] = []
    const run = await runPersonalMode({
      home,
      entryPath: FAKE_CHILD,
      installSignals: false,
      openBrowser: false,
      readyTimeoutMs: 10_000,
      graceMs: 2000,
      out: captureStream([]),
      err: captureStream(err),
      extraChildEnv: { FAKE_CHILD_RECORD: record },
    })
    try {
      expect(err.join('')).toContain('warning')
      expect(err.join('')).toContain('settings.json')
    } finally {
      run.child.kill('SIGKILL')
      await childExit(run.child).catch(() => {})
    }
  })
})

// ---------------------------------------------------------------------------
// T2③④⑤ 集成腿（bun，工单 §T2；真入口子进程形，非注入）。
// ---------------------------------------------------------------------------

const ENTRY = join(import.meta.dir, '..', 'src', 'npmEntry.ts')

// dev 语境无 packages/web-host/dist（包内静态根仅安装包布局存在）——真入口子
// respawn 注入 --static <repo>/packages/web-host/dist → createHttpHost fail-closed
// ENOENT。桩目录自举（dist/ 已 gitignore，不染 tracked 树；既有真 dist 不动）。
const STUB_STATIC_DIR = join(import.meta.dir, '..', 'dist')
let stubCreated = false
function ensureStubStaticDir(): void {
  if (existsSync(STUB_STATIC_DIR)) return
  mkdirSync(STUB_STATIC_DIR, { recursive: true })
  writeFileSync(join(STUB_STATIC_DIR, 'index.html'), '<!doctype html><title>stub</title>\n')
  stubCreated = true
}
afterAll(() => {
  if (stubCreated) rmSync(STUB_STATIC_DIR, { recursive: true, force: true })
})

/** 真入口子进程：隔离 HOME 直注 env（launchInstalledBin 同形——必改 5 管道）。 */
function spawnEntry(home: string, args: string[], extraEnv: Record<string, string> = {}): ChildProcess {
  ensureStubStaticDir()
  return spawn(bunExec, [ENTRY, ...args], {
    env: { ...process.env, HOME: home, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function entryStdout(child: ChildProcess, pattern: RegExp, timeoutMs = 15_000): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error(`stdout never matched ${pattern}: ${buf}`)), timeoutMs)
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      buf += chunk
      if (pattern.test(buf)) {
        clearTimeout(timer)
        resolve(buf)
      }
    })
  })
}

function exited(child: ChildProcess): Promise<{ code: number | null; signal: string | null }> {
  return new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })))
}

/** /proc 邻接观测：直接子 pid 列表（内核事实，无 pgrep 依赖）。 */
function childPids(ppid: number): number[] {
  if (process.platform === 'darwin') {
    const rows = execFileSync('/bin/ps', ['-axo', 'ppid=,pid='], { encoding: 'utf8' })
    return rows.trim().split('\n').map(row => row.trim().split(/\s+/).map(Number))
      .filter(([parent]) => parent === ppid).map(([, pid]) => pid!)
  }
  try {
    const raw = readFileSync(`/proc/${ppid}/task/${ppid}/children`, 'utf8')
    return raw.trim().split(/\s+/).filter(Boolean).map(Number)
  } catch {
    return []
  }
}

describe('T2③ flag 路径负控', () => {
  test('单 --port → :179 裸错误逐字 + exit 1（个人模式不吞显式路径）', async () => {
    const proc = spawnEntry(tempHome(), ['--port', '3000'])
    let stderr = ''
    proc.stderr?.setEncoding('utf8')
    proc.stderr?.on('data', (c: string) => { stderr += c })
    const { code } = await exited(proc)
    expect(code).toBe(1)
    expect(stderr).toContain('fatal: at least one --scope id=dir required')
  })
})

/** 组清形：杀 proc 及其 /proc 直接子（SIGKILL 监督器会孤儿真 launchCli 子——
 *  子仍持端口域；测试残留零容忍，8941-8949 域同 gate 机共享）。 */
function killTree(proc: ChildProcess): void {
  for (const pid of proc.pid === undefined ? [] : childPids(proc.pid)) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // 已退 → 忽略
    }
  }
  try {
    proc.kill('SIGKILL')
  } catch {
    // 已退 → 忽略
  }
}

describe('T2④ 信号臂 + 邻接负控', () => {
  test('SIGINT → 子 TERM（宽限）→ 退出码透传 + 零孤儿子', async () => {
    const home = tempHome()
    const proc = spawnEntry(home, ['--no-open']) // 工单钉形：bare 腿一律 --no-open
    try {
      const pid = proc.pid
      if (pid === undefined) throw new Error('personal mode process did not spawn')
      // resolve 信号 = 末行 Data directory（第二 write）：等它时先写的 redeem
      // 链接行必已在 buf。以 URL 行为信号则两 write 分 chunk 到达时（宿主高
      // 负载实证，mainline 实物核 ⑪）Data directory 落在 resolve 后不进 buf
      // ——捕获窗口竞争，非产品缺陷（personalMode 两行为连续同步 write）。
      const out = await entryStdout(proc, /Data directory:/)
      expect(out).toMatch(/Data directory/)
      expect(out).toMatch(/auth\/redeem\?token=/)
      const kids = childPids(pid)
      expect(kids.length).toBe(1) // 监督器单子（无 detached reaper 形）
      proc.kill('SIGINT')
      const { code } = await exited(proc)
      expect(code).toBe(0) // launchCli 优雅自收 exit 0 → 透传
      await Bun.sleep(50)
      expect(childPids(pid)).toEqual([]) // 零孤儿（reap 等退出后才退）
    } finally {
      killTree(proc)
    }
  }, 20_000)

  test('启动窗内 SIGINT（child 已 spawn、ready 未出）→ reap 收尾 + 零孤儿', async () => {
    const home = tempHome()
    const proc = spawnEntry(home, ['--no-open'])
    try {
      const pid = proc.pid
      if (pid === undefined) throw new Error('personal mode process did not spawn')
      // 瞄准「child 已 spawn」（handler 已装于 runPersonalMode 入口，先于
      // 自举/探测/spawn）；bun 模块加载窗（runPersonalMode 未起）userland
      // 不可覆盖且子尚不存在（默认死零孤儿风险）——非判别对象。
      const deadline = Date.now() + 10_000
      while (childPids(pid).length === 0) {
        if (Date.now() > deadline) throw new Error('child never spawned')
        await Bun.sleep(5)
      }
      proc.kill('SIGINT') // 子自身 boot ~30-80ms → ready 未出窗内送达
      const info = await exited(proc)
      // 受控退：子映射码（0 优雅 / 143 TERM 默认死）或子未 spawn 时自身映射
      // （130 = 128+SIGINT）——零信号裸死
      expect(info.signal).toBeNull()
      expect(info.code).not.toBeNull()
      if (info.code === null) throw new Error('expected a controlled exit code')
      expect([0, 128 + 2, 128 + 15]).toContain(info.code)
      await Bun.sleep(100)
      expect(childPids(pid)).toEqual([]) // 启动窗 reap 亦零孤儿
    } finally {
      killTree(proc)
    }
  }, 20_000)

  test('邻接未注册进程零波及（邻近独立进程存活负控）', async () => {
    const neighbor = spawn(bunExec, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' })
    await Bun.sleep(100)
    const home = tempHome()
    const proc = spawnEntry(home, ['--no-open'])
    try {
      await entryStdout(proc, /auth\/redeem\?token=/)
      proc.kill('SIGINT')
      await exited(proc)
      expect(neighbor.exitCode).toBeNull()
      expect(neighbor.signalCode).toBeNull() // 邻进程未被扫杀
    } finally {
      killTree(proc)
      neighbor.kill('SIGKILL')
    }
  }, 20_000)
})

describe('T2⑤ actor 兜底 + 引擎/cfg 缺席告警臂', () => {
  test('USER 空 env：actor-id 在场生效（os.userInfo 形，launchCli 未 fail-closed）+ 引擎/浏览器缺席零致命', async () => {
    const home = tempHome() // 无 ~/.atlas → cfg 缺席告警变体同臂
    mkdirSync(join(home, '.atlas'), { recursive: true }) // 本腿只验 actor/引擎/浏览器臂，cfg 源给齐
    writeFileSync(join(home, '.atlas', 'settings.json'), '{}')
    writeFileSync(join(home, '.atlas', '.credentials.json'), '{}')
    const proc = spawnEntry(home, ['--no-open'], { USER: '', LOGNAME: '' })
    try {
      const pid = proc.pid
      if (pid === undefined) throw new Error('personal mode process did not spawn')
      const errLines: string[] = []
      proc.stderr?.setEncoding('utf8')
      proc.stderr?.on('data', (c: string) => errLines.push(c))
      // resolve 信号 = 末行 Data directory（第二 write）：等它时先写的 redeem
      // 链接行必已在 buf。以 URL 行为信号则两 write 分 chunk 到达时（宿主高
      // 负载实证，mainline 实物核 ⑪）Data directory 落在 resolve 后不进 buf
      // ——捕获窗口竞争，非产品缺陷（personalMode 两行为连续同步 write）。
      const out = await entryStdout(proc, /Data directory:/)
      expect(out).toMatch(/Data directory/)
      expect(out).toMatch(/auth\/redeem\?token=/)
      // PATH 操纵（去 atlas + 去 xdg-open/open）观测在 env 注入形：监督器已带
      // 净 PATH 消除面 spawn——此处以引擎告警行 + 就绪可达直证缺席非致命。
      const kids = childPids(pid)
      expect(kids.length).toBe(1)
      const cmdline = process.platform === 'darwin'
        ? execFileSync('/bin/ps', ['-ww', '-p', String(kids[0]), '-o', 'command='], { encoding: 'utf8' })
        : readFileSync(`/proc/${kids[0]!}/cmdline`, 'utf8')
      expect(cmdline).toContain('--actor-id')
      expect(cmdline).toContain('--execution')
      // cfg 缺席告警变体：HOME 去 ~/.atlas → settings.json 告警行在场
      const home2 = tempHome()
      const proc2 = spawnEntry(home2, ['--no-open'])
      try {
        proc2.stderr?.setEncoding('utf8')
        const err2: string[] = []
        proc2.stderr?.on('data', (c: string) => err2.push(c))
        await entryStdout(proc2, /auth\/redeem\?token=/)
        expect(err2.join('')).toContain('settings.json not found')
      } finally {
        killTree(proc2)
        await exited(proc2).catch(() => {})
      }
    } finally {
      killTree(proc)
      await exited(proc).catch(() => {})
    }
  }, 25_000)
})
