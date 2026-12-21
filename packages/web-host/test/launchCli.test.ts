import { extraHost, extraAuthority } from '../../../tests/loopbackFixture'
import { describe, expect, test } from 'bun:test'

// launchCli seam 禁代理加固（F4 rider 2026-12-21，W5-b 判定单 §3 勘正条实证）：
// 本文件 spawn 真 CLI 子进程 + 对 127.0.0.2 authority 直连 fetch——Bun fetch 遵从
// ambient 代理（http_proxy 等），而 no_proxy 豁免表通常只列 127.0.0.1 不含
// 127.0.0.2（loopback 族）→ fence 拒绝腿经代理收 502 假红（环境翻转因子，
// 不该在 gate 恒红集）。进程级卸载代理变量：spawn 子进程继承 + 本进程 fetch
// 双面同收；服务端 seam 测试零出网需求，卸载零副作用。
for (const k of ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy']) delete process.env[k]

// 启动入口 seam（裁定 ③，E2E-01/02 锚定面）：
// spawn `bun packages/web-host/src/launchCli.ts --port 0 --secret … --scope id=dir`
// → stdout 恰一行 JSON {ready:true, port, token} → 该 token 经
// GET /auth/redeem 兑换 cookie → /sessions 200（父进程零直造 cookie）；
// SIGTERM → 优雅退出（exit code 0/143 视关闭竞态，端口释放）。
import { spawn, type ChildProcessByStdio } from 'node:child_process'
import type { Readable } from 'node:stream'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CLI = join(import.meta.dir, '..', 'src', 'launchCli.ts')

describe('launchCli seam (E2E-01/02 anchor)', () => {
  test('spawn → ready line {ready,port,token} → redeem chain → SIGTERM graceful', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-cli-'))
    writeFileSync(join(dir, 's1.jsonl'), JSON.stringify({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-16T08:00:00.000Z', message: { role: 'user', content: 'cli smoke' } }) + '\n')
    const child = spawn('bun', [CLI, '--port', '0', '--secret', 'launch-cli-smoke-secret-32-bytes!!!', '--scope', `main=${dir}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
    try {
      // ready 行（单行 JSON）
      const readyLine = await (async (): Promise<Record<string, unknown>> => {
        for (let i = 0; i < 100; i++) {
          const line = stdout.split('\n').find(l => l.trim().startsWith('{'))
          if (line) return JSON.parse(line) as Record<string, unknown>
          await new Promise(r => setTimeout(r, 100))
        }
        throw new Error(`no ready line; stdout=${stdout} stderr=${stderr}`)
      })()
      expect(readyLine['ready']).toBe(true)
      expect(typeof readyLine['port']).toBe('number')
      expect(typeof readyLine['token']).toBe('string')
      const port = readyLine['port'] as number
      const base = `http://127.0.0.1:${port}`
      // token→cookie 全链（父进程不直造 cookie）
      const redeem = await fetch(`${base}/auth/redeem?token=${encodeURIComponent(readyLine['token'] as string)}`, { headers: { host: `127.0.0.1:${port}` } })
      expect(redeem.status).toBe(200)
      const cookie = /atlas_session=([^;]+)/.exec(redeem.headers.get('set-cookie') ?? '')![1]!
      const list = await fetch(`${base}/sessions?scopeId=main`, { headers: { host: `127.0.0.1:${port}`, cookie: `atlas_session=${cookie}` } })
      expect(list.status).toBe(200)
      const listBody = await list.json() as { sessions: Array<{ sessionId: string }> }
      expect(listBody.sessions.map(s => s.sessionId)).toContain('s1')
      // SIGTERM 优雅退出 + 端口释放
      const exited = new Promise<number>(resolve => child.once('exit', code => resolve(code ?? -1)))
      child.kill('SIGTERM')
      const code = await Promise.race([exited, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('no exit after SIGTERM')), 5000))])
      expect([0, 143]).toContain(code)
    } finally {
      child.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('CWE-214: no --secret → ephemeral in-process secret, zero argv exposure', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-cli2-'))
    const child = spawn('bun', [CLI, '--port', '0', '--scope', `main=${dir}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
    try {
      const readyLine = await (async (): Promise<Record<string, unknown>> => {
        for (let i = 0; i < 100; i++) {
          const line = stdout.split('\n').find(l => l.trim().startsWith('{'))
          if (line) return JSON.parse(line) as Record<string, unknown>
          await new Promise(r => setTimeout(r, 100))
        }
        throw new Error(`no ready line; stdout=${stdout} stderr=${stderr}`)
      })()
      expect(readyLine['ready']).toBe(true)
      const port = readyLine['port'] as number
      // token→cookie 全链照常（secret 对客户端永不可见）
      const redeem = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${encodeURIComponent(readyLine['token'] as string)}`, { headers: { host: `127.0.0.1:${port}` } })
      expect(redeem.status).toBe(200)
    } finally {
      child.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('④ fail-closed: non-numeric numeric params → non-zero exit, zero ready line (ttl + slow-consumer)', async () => {
    for (const bad of [['--session-ttl-ms', 'abc'], ['--follow-slow-consumer-ms', 'abc']]) {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-cli4-'))
      const child = spawn('bun', [CLI, '--port', '0', ...bad, '--scope', `main=${dir}`], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
      const code = await new Promise<number>(resolve => child.once('exit', c => resolve(c ?? -1)))
      expect(code, `${bad.join('=')} should exit non-zero`).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // W-FC-2 修形 1（格 1/2/3，判据八格预注册）：--workspace dir 存在性
  // fail-closed——缺席/file 形启动期显性 throw（message 显性 id=dir 逐字、
  // 非零退出、零 ready 行）；symlink 指向存在目录合法入（格 1 零回归）；
  // :87 「--execution requires at least one --workspace id=dir」先报错面
  // 逐字保持（格 3，空 workspaces 先触发、与校验置位无关）。
  describe('W-FC-2 修形 1: --workspace dir fail-closed', () => {
    /**
     * Spawn helper: run the CLI with a mandatory scope, collect stdout/stderr.
     * Resolves on process exit (fail-closed legs) or on the ready line
     * (happy-path legs, code=null — the process keeps serving until killed).
     */
    const runCli = async (scopeDir: string, extraArgs: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> => {
      const child = spawn('bun', [CLI, '--port', '0', '--scope', `main=${scopeDir}`, ...extraArgs], { stdio: ['ignore', 'pipe', 'pipe'] })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
      const code = await Promise.race([
        new Promise<number | null>(resolve => child.once('exit', c => resolve(c))),
        new Promise<null>(resolve => {
          const t = setInterval(() => {
            if (stdout.includes('"ready"')) { clearInterval(t); resolve(null) }
          }, 50)
        }),
      ])
      child.kill('SIGKILL')
      return { code, stdout, stderr }
    }

    test('格 1 零回归: existing dir → ready line; symlink to existing dir → ready line', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-wfc2ok-'))
      const link = join(dir, 'link-target')
      symlinkSync(dir, link)
      for (const ws of [`main=${dir}`, `alt=${link}`]) {
        const { code, stdout } = await runCli(dir, ['--execution', '--workspace', ws, '--actor-id', 'tester'])
        expect(code, `workspace ${ws} should start`).toBeNull()
        expect(stdout).toContain('"ready"')
      }
      rmSync(dir, { recursive: true, force: true })
    })

    test('格 2 缺席: missing dir → non-zero exit, zero ready, message carries id+dir verbatim', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-wfc2a-'))
      const missing = join(dir, 'no-such-workspace')
      const { code, stdout, stderr } = await runCli(dir, ['--execution', '--workspace', `main=${missing}`, '--actor-id', 'tester'])
      expect(code).not.toBeNull()
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('main')
      expect(stderr).toContain(missing)
      rmSync(dir, { recursive: true, force: true })
    })

    test('格 2 file 形: existing but not a directory → non-zero exit, id+dir verbatim', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-wfc2b-'))
      const filePath = join(dir, 'plain-file')
      writeFileSync(filePath, 'not a dir\n')
      const { code, stdout, stderr } = await runCli(dir, ['--execution', '--workspace', `ws1=${filePath}`, '--actor-id', 'tester'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('ws1')
      expect(stderr).toContain(filePath)
      rmSync(dir, { recursive: true, force: true })
    })

    test('格 2 多 workspace 混合（一正一缺）: first error thrown, process stops', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-wfc2c-'))
      const missing = join(dir, 'absent')
      const { code, stdout, stderr } = await runCli(dir, [
        '--execution', '--workspace', `ok=${dir}`, '--workspace', `bad=${missing}`, '--actor-id', 'tester',
      ])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('bad')
      expect(stderr).toContain(missing)
      rmSync(dir, { recursive: true, force: true })
    })

    test('格 3: --execution without --workspace keeps the :87 message verbatim (先报错面)', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-wfc2d-'))
      const { code, stdout, stderr } = await runCli(dir, ['--execution', '--actor-id', 'tester'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('--execution requires at least one --workspace id=dir')
      rmSync(dir, { recursive: true, force: true })
    })
  })

  test('--session-ttl-ms: short ttl → cookie expires → 401 (E2E-02 过期腿 seam)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-cli3-'))
    const child = spawn('bun', [CLI, '--port', '0', '--session-ttl-ms', '150', '--scope', `main=${dir}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
    try {
      const readyLine = await (async (): Promise<Record<string, unknown>> => {
        for (let i = 0; i < 100; i++) {
          const line = stdout.split('\n').find(l => l.trim().startsWith('{'))
          if (line) return JSON.parse(line) as Record<string, unknown>
          await new Promise(r => setTimeout(r, 100))
        }
        throw new Error(`no ready line; stdout=${stdout} stderr=${stderr}`)
      })()
      const port = readyLine['port'] as number
      const redeem = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${encodeURIComponent(readyLine['token'] as string)}`, { headers: { host: `127.0.0.1:${port}` } })
      expect(redeem.status).toBe(200)
      const cookie = /atlas_session=([^;]+)/.exec(redeem.headers.get('set-cookie') ?? '')![1]!
      // ttl 内有效
      const fresh = await fetch(`http://127.0.0.1:${port}/sessions`, { headers: { host: `127.0.0.1:${port}`, cookie: `atlas_session=${cookie}` } })
      expect(fresh.status).toBe(200)
      // 过期后 → 401
      await new Promise(r => setTimeout(r, 400))
      const expired = await fetch(`http://127.0.0.1:${port}/sessions`, { headers: { host: `127.0.0.1:${port}`, cookie: `atlas_session=${cookie}` } })
      expect(expired.status).toBe(401)
    } finally {
      child.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // W-USE-1 格 2（②a 持久 secret 选项）：--secret-file <path> = HMAC 密钥
  // 持久化（cookie 跨重启存活）；token 面不动（auth.ts 内存 Set 进程生命
  // 周期 = 单次性诚实直证，重启必作废、与 secret 持久无关）；缺省即弃
  // randomBytes 形零变。fail-closed 家族：与 --secret 互斥 / 存在 + regular
  // file / 0600 校验 / 内容 ≥16 判据（16 字符 ⇒ ≥16B 满足向，与 auth.ts:61
  // 同判据防双错误面）。转办腿（e2e lane r-20261130-wuse1-red-sanitizepath
  // 附记 → 内部闭环）：① 旧 cookie 通 ∥ ② 旧未兑换 token redeem 仍 401
  // （负对照）③ 未配 --secret-file 重启 cookie 失效维持。单实例恰一 ready
  // token（launchCli issueLaunchToken 恒一次）→ ①/②/③ 各独立链
  // （spawn→redeem 或不兑换→SIGTERM→respawn→断言）。
  describe('W-USE-1 格 2: --secret-file (cookie 跨重启, token 进程生命周期不动)', () => {
    const SECRET = 'wuse1-persistent-secret-32bytes!!'

    const mkSecretFile = (dir: string, content: string, mode: number): string => {
      const p = join(dir, 'launch-secret')
      writeFileSync(p, content, 'utf8')
      chmodSync(p, mode)
      return p
    }

    const spawnCli = (args: string[]): ChildProcessByStdio<null, Readable, Readable> =>
      spawn('bun', [CLI, '--port', '0', ...args], { stdio: ['ignore', 'pipe', 'pipe'] })

    /** spawn → stdout 恰一行 ready JSON（提前退出即 fail-fast）。 */
    const spawnReady = async (args: string[]): Promise<{ child: ChildProcessByStdio<null, Readable, Readable>; port: number; token: string; stderr: string }> => {
      const child = spawnCli(args)
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
      for (let i = 0; i < 300; i++) {
        const line = stdout.split('\n').find(l => l.trim().startsWith('{'))
        if (line) {
          const ready = JSON.parse(line) as { ready: boolean; port: number; token: string }
          return { child, port: ready.port, token: ready.token, stderr }
        }
        if (child.exitCode !== null) break
        await new Promise(r => setTimeout(r, 100))
      }
      child.kill('SIGKILL')
      throw new Error(`no ready line; stderr=${stderr.slice(-500)}`)
    }

    /** fail-closed 腿：等进程退出收三流。 */
    const runCliExit = async (args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> => {
      const child = spawnCli(args)
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
      const code = await new Promise<number | null>(resolve => child.once('exit', c => resolve(c)))
      return { code, stdout, stderr }
    }

    const redeem = async (port: number, token: string): Promise<{ status: number; cookie: string | null }> => {
      const res = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${encodeURIComponent(token)}`, { headers: { host: `127.0.0.1:${port}` } })
      const m = /atlas_session=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')
      return { status: res.status, cookie: m?.[1] ?? null }
    }

    const listStatus = async (port: number, cookie: string): Promise<number> =>
      (await fetch(`http://127.0.0.1:${port}/sessions?scopeId=main`, { headers: { host: `127.0.0.1:${port}`, cookie: `atlas_session=${cookie}` } })).status

    const waitExit = (child: ChildProcessByStdio<null, Readable, Readable>): Promise<void> =>
      new Promise(resolve => { if (child.exitCode !== null) resolve(); else child.once('exit', () => resolve()) })

    test('happy path: 0600 + ≥16 → ready + redeem 链照常', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1h-'))
      const secretFile = mkSecretFile(dir, SECRET, 0o600)
      const { child, port, token } = await spawnReady(['--secret-file', secretFile, '--scope', `main=${dir}`])
      try {
        const r = await redeem(port, token)
        expect(r.status).toBe(200)
        expect(r.cookie).toBeTruthy()
        expect(await listStatus(port, r.cookie!)).toBe(200)
      } finally {
        child.kill('SIGKILL')
        rmSync(dir, { recursive: true, force: true })
      }
    }, 20_000)

    test('① 旧 cookie 通：--secret-file 同形重启后已兑换 cookie 仍有效', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1a-'))
      const secretFile = mkSecretFile(dir, SECRET, 0o600)
      const one = await spawnReady(['--secret-file', secretFile, '--scope', `main=${dir}`])
      const r1 = await redeem(one.port, one.token)
      expect(r1.status).toBe(200)
      expect(r1.cookie).toBeTruthy()
      one.child.kill('SIGTERM')
      await waitExit(one.child)
      const two = await spawnReady(['--secret-file', secretFile, '--scope', `main=${dir}`])
      try {
        expect(await listStatus(two.port, r1.cookie!)).toBe(200)
      } finally {
        two.child.kill('SIGKILL')
        rmSync(dir, { recursive: true, force: true })
      }
    }, 20_000)

    test('② 旧未兑换 token：重启（同 --secret-file）后 redeem 仍 401（token 进程生命周期直证）', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1b-'))
      const secretFile = mkSecretFile(dir, SECRET, 0o600)
      const one = await spawnReady(['--secret-file', secretFile, '--scope', `main=${dir}`])
      const staleToken = one.token // 不兑换即弃进程
      one.child.kill('SIGTERM')
      await waitExit(one.child)
      const two = await spawnReady(['--secret-file', secretFile, '--scope', `main=${dir}`])
      try {
        expect((await redeem(two.port, staleToken)).status).toBe(401)
        // 同进程新 token 兑换照常（对照：401 系 token 进程生命周期语义，非 redeem 面坏）
        expect((await redeem(two.port, two.token)).status).toBe(200)
      } finally {
        two.child.kill('SIGKILL')
        rmSync(dir, { recursive: true, force: true })
      }
    }, 20_000)

    test('③ 负对照：缺省即弃形（无 --secret-file/--secret）重启后旧 cookie 失效维持', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1c-'))
      const one = await spawnReady(['--scope', `main=${dir}`])
      const r1 = await redeem(one.port, one.token)
      expect(r1.status).toBe(200)
      one.child.kill('SIGTERM')
      await waitExit(one.child)
      const two = await spawnReady(['--scope', `main=${dir}`])
      try {
        expect(await listStatus(two.port, r1.cookie!)).toBe(401)
      } finally {
        two.child.kill('SIGKILL')
        rmSync(dir, { recursive: true, force: true })
      }
    }, 20_000)

    test('fail-closed: 文件缺席 → 非零退出零 ready，message 显性', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1d-'))
      const { code, stdout, stderr } = await runCliExit(['--secret-file', join(dir, 'absent'), '--scope', `main=${dir}`])
      expect(code).not.toBe(0)
      expect(code).not.toBeNull()
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('--secret-file')
      expect(stderr).toContain('does not exist')
      rmSync(dir, { recursive: true, force: true })
    })

    test('fail-closed: 权限非 0600（0644）→ 非零退出，message 显性 0600', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1e-'))
      const secretFile = mkSecretFile(dir, SECRET, 0o644)
      const { code, stdout, stderr } = await runCliExit(['--secret-file', secretFile, '--scope', `main=${dir}`])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('0600')
      rmSync(dir, { recursive: true, force: true })
    })

    test('fail-closed: 内容 <16 → 非零退出', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1f-'))
      const secretFile = mkSecretFile(dir, 'short-secret', 0o600)
      const { code, stdout, stderr } = await runCliExit(['--secret-file', secretFile, '--scope', `main=${dir}`])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('16')
      rmSync(dir, { recursive: true, force: true })
    })

    test('fail-closed: --secret 与 --secret-file 同给 → 互斥非零退出', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1g-'))
      const secretFile = mkSecretFile(dir, SECRET, 0o600)
      const { code, stdout, stderr } = await runCliExit(['--secret', 'another-secret-32-bytes!!!', '--secret-file', secretFile, '--scope', `main=${dir}`])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('mutually exclusive')
      rmSync(dir, { recursive: true, force: true })
    })

    test('fail-closed: 目录形路径 → 非零退出（regular file 校验）', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-use1i-'))
      mkdirSync(join(dir, 'adir'))
      const { code, stdout, stderr } = await runCliExit(['--secret-file', join(dir, 'adir'), '--scope', `main=${dir}`])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('not a regular file')
      rmSync(dir, { recursive: true, force: true })
    })
  })

  // W-USE-1 格 4（① --host，工单 §1-V2）：--host <addr> 绑定 + fence 允许
  // 集扩展 {loopback 族, args.host 精确值}（显式配置才扩，未配置逐字零变；
  // 双段比较与 IPv6 双形归一的单测面在 security.test.ts 格 4 describe）。
  // fail-closed 三则：非 IP 形主机名拒（防 DNS rebinding 面扩大）；unspecified
  // （0.0.0.0/::）拒（bind 成功但 Host 头永不等于 0.0.0.0 → 全 403 新死路；
  // 报错提示「请指定具体 IP」）；非法形零部分启动。就绪 JSON + host 字段
  // （additive）。测试绑定制经验：127.0.0.2 = loopback /8 内可绑定字面量且
  // 不在 LOOPBACK_HOSTS 集 → 理想载体（可绑定、非 localhost 串、确定性）。
  describe('W-USE-1 格 4: --host (bind + ready host 字段 + fail-closed 三则)', () => {
    const spawnReadyG4 = async (extraArgs: string[]): Promise<{ child: ReturnType<typeof spawn>; ready: Record<string, unknown> }> => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-cli4-'))
      const child = spawn('bun', [CLI, '--port', '0', ...extraArgs, '--scope', `main=${dir}`], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
      for (let i = 0; i < 100; i++) {
        const line = stdout.split('\n').find(l => l.trim().startsWith('{'))
        if (line) return { child, ready: JSON.parse(line) as Record<string, unknown> }
        if (child.exitCode !== null) break
        await new Promise(r => setTimeout(r, 100))
      }
      child.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
      throw new Error(`no ready line; stderr=${stderr.slice(-500)}`)
    }

    const runExitG4 = async (extraArgs: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> => {
      const dir = mkdtempSync(join(tmpdir(), 'atlasweb-cli4x-'))
      const child = spawn('bun', [CLI, '--port', '0', ...extraArgs, '--scope', `main=${dir}`], {
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
      child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
      const code = await new Promise<number | null>(resolve => child.once('exit', resolve))
      rmSync(dir, { recursive: true, force: true })
      return { code: code ?? -1, stdout, stderr }
    }

    test('fail-closed: --host 0.0.0.0 → 非零退出 + 请指定具体 IP + 零就绪行（unspecified 新死路面销）', async () => {
      const { code, stdout, stderr } = await runExitG4(['--host', '0.0.0.0'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('请指定具体 IP')
    })

    test('fail-closed: --host :: → 同形（unspecified v6）', async () => {
      const { code, stdout, stderr } = await runExitG4(['--host', '::'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('请指定具体 IP')
    })

    // F4 审视发现 1 折入（V2 尾）：unspecified 拒收若为字面等值（'0.0.0.0'/'::'）
    // 则被非规范拼写绕过——0:0:0:0:0:0:0:0 isIP=6 且 ≠'::' → 过门 → bind 全
    // 接口 + Host 永不匹配 = 规则本要拦的新死路；::ffff:0.0.0.0（dotted）与
    // 0:0:0:0:0:ffff:0:0（hex）同族。实测 WHATWG 规范形：长形全零/::0.0.0.0 →
    // '::'；::ffff:0.0.0.0 与 hex 形同坍缩为 '::ffff:0:0'（非 dotted）。
    test('fail-closed: --host 0:0:0:0:0:0:0:0（长形全零 v6）→ 非零退出 + 请指定具体 IP（字面等值绕过面销）', async () => {
      const { code, stdout, stderr } = await runExitG4(['--host', '0:0:0:0:0:0:0:0'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('请指定具体 IP')
    })

    test('fail-closed: --host ::ffff:0.0.0.0（IPv4-mapped 全零 dotted）→ 非零退出 + 请指定具体 IP', async () => {
      const { code, stdout, stderr } = await runExitG4(['--host', '::ffff:0.0.0.0'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('请指定具体 IP')
    })

    test('fail-closed: --host 0:0:0:0:0:ffff:0:0（同族 hex 形，规范化坍缩）→ 非零退出 + 请指定具体 IP', async () => {
      const { code, stdout, stderr } = await runExitG4(['--host', '0:0:0:0:0:ffff:0:0'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('请指定具体 IP')
    })

    test('happy: --host 0:0:0:0:0:0:0:1（长形合法 v6）→ 规范化 ready.host=::1 + fence 放行（长形/浏览器规范形死路面销）', async () => {
      const { child, ready } = await spawnReadyG4(['--host', '0:0:0:0:0:0:0:1'])
      try {
        // 规范形：浏览器 Host 恒为规范压缩形（[::1]:port），配置侧长形不归一
        // = fence 字面不等全 403 死路。
        expect(ready['host']).toBe('::1')
        const port = ready['port'] as number
        const allowed = await fetch(`http://[::1]:${port}/sessions`, { headers: { host: `[::1]:${port}` } })
        expect(allowed.status).toBe(401)
      } finally {
        child.kill('SIGKILL')
      }
    })

    test('fail-closed: --host myhost.local（非 IP 字面量）→ 非零退出 + literal IP or localhost（DNS rebinding 面）', async () => {
      const { code, stdout, stderr } = await runExitG4(['--host', 'myhost.local'])
      expect(code).not.toBe(0)
      expect(stdout).not.toContain('"ready"')
      expect(stderr).toContain('literal IP or localhost')
    })

    test('happy: --host extraHost → ready.host 字段 + fence 扩展放行/集外仍拒 + Origin 全形精确', async () => {
      const { child, ready } = await spawnReadyG4(['--host', extraHost])
      try {
        expect(ready['host']).toBe(extraHost)
        const port = ready['port'] as number
        // fence 过（扩展集内）→ auth 层（无 cookie 401，非 403）。
        const allowed = await fetch(`http://${extraAuthority}:${port}/sessions`, { headers: { host: `${extraAuthority}:${port}` } })
        expect(allowed.status).toBe(401)
        // 扩展集精确值之外仍拒（127.0.0.9 ∉ {loopback 族, 127.0.0.2}）。
        const denied = await fetch(`http://${extraAuthority}:${port}/sessions`, { headers: { host: `127.0.0.9:${port}` } })
        expect(denied.status).toBe(403)
        // ②段：Origin authority 全形精确——同形通、错端口拒。
        const sameOrigin = await fetch(`http://${extraAuthority}:${port}/sessions`, { headers: { host: `${extraAuthority}:${port}`, origin: `http://${extraAuthority}:${port}` } })
        expect(sameOrigin.status).toBe(401)
        const wrongPort = await fetch(`http://${extraAuthority}:${port}/sessions`, { headers: { host: `${extraAuthority}:${port}`, origin: `http://${extraAuthority}:9999` } })
        expect(wrongPort.status).toBe(403)
      } finally {
        child.kill('SIGKILL')
      }
    })

    test('zero-drift: 缺省无 --host → ready.host=127.0.0.1 + 未配置 fence 逐字零变（Host 127.0.0.2 仍 403）', async () => {
      const { child, ready } = await spawnReadyG4([])
      try {
        expect(ready['host']).toBe('127.0.0.1')
        const port = ready['port'] as number
        const extra = await fetch(`http://127.0.0.1:${port}/sessions`, { headers: { host: `${extraAuthority}:${port}` } })
        expect(extra.status).toBe(403)
        const loopback = await fetch(`http://127.0.0.1:${port}/sessions`, { headers: { host: `127.0.0.1:${port}` } })
        expect(loopback.status).toBe(401)
      } finally {
        child.kill('SIGKILL')
      }
    })

    // —— V2 gate 安装面通腿的源树形（F4 2026-12-01 §2 通腿映射残面 Δ；
    // gate 日对 0.1.6 候选制品复跑同面）——
    test('gate ②⑤ 200 形：--host extraHost → redeem → cookie → Host/Origin authority 全形 → 200（fence 过 + 鉴权过全链）', async () => {
      const { child, ready } = await spawnReadyG4(['--host', extraHost])
      try {
        expect(ready['host']).toBe(extraHost)
        const port = ready['port'] as number
        const base = `http://${extraAuthority}:${port}`
        const redeem = await fetch(`${base}/auth/redeem?token=${encodeURIComponent(ready['token'] as string)}`, { headers: { host: `${extraAuthority}:${port}` } })
        expect(redeem.status).toBe(200)
        const cookie = /atlas_session=([^;]+)/.exec(redeem.headers.get('set-cookie') ?? '')![1]!
        // ②：Host = 配置值 + cookie → 200（非 401——auth 链全过）。
        const withHost = await fetch(`${base}/sessions?scopeId=main`, { headers: { host: `${extraAuthority}:${port}`, cookie: `atlas_session=${cookie}` } })
        expect(withHost.status).toBe(200)
        // ⑤：Origin ↔ Host authority 全形一致 + cookie → 200。
        const withOrigin = await fetch(`${base}/sessions?scopeId=main`, { headers: { host: `${extraAuthority}:${port}`, origin: `http://${extraAuthority}:${port}`, cookie: `atlas_session=${cookie}` } })
        expect(withOrigin.status).toBe(200)
      } finally {
        child.kill('SIGKILL')
      }
    })

    test('gate ④ 跨源真 HTTP：--host extraHost → Origin http://evil.example → 403（fence 先于 auth 拒）', async () => {
      const { child, ready } = await spawnReadyG4(['--host', extraHost])
      try {
        const port = ready['port'] as number
        const cross = await fetch(`http://${extraAuthority}:${port}/sessions`, { headers: { host: `${extraAuthority}:${port}`, origin: 'http://evil.example' } })
        expect(cross.status).toBe(403)
      } finally {
        child.kill('SIGKILL')
      }
    })

    test('gate ⑧ 畸形形漏斗：嵌入端口 / 空串 → 非零退 + 零就绪行（非 IP throw 同通路，校验先于 listen）', async () => {
      const embedded = await runExitG4(['--host', '127.0.0.2:99'])
      expect(embedded.code).not.toBe(0)
      expect(embedded.stdout).not.toContain('"ready"')
      const empty = await runExitG4(['--host', ''])
      expect(empty.code).not.toBe(0)
      expect(empty.stdout).not.toContain('"ready"')
    })

    test('安全显文义务：README 与 launchCli 头注含非 loopback 明文嗅探警示 + SSH 隧道/反代 TLS 指引', () => {
      // README = 英文语域（repo 架构文档）；头注 = 中文语域。断言各随其语域。
      const readme = readFileSync(join(import.meta.dir, '..', '..', '..', 'README.md'), 'utf8')
      expect(readme).toContain('SSH tunnel')
      expect(readme).toContain('plaintext')
      const head = readFileSync(join(import.meta.dir, '..', 'src', 'launchCli.ts'), 'utf8')
      expect(head).toContain('SSH 隧道')
    })
  })
})
