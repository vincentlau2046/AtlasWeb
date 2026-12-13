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
import { describe, expect, test } from 'bun:test'
import { spawn, type ChildProcess } from 'node:child_process'
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  statSync,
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
