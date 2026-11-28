import { describe, expect, test } from 'bun:test'

// 启动入口 seam（裁定 ③，E2E-01/02 锚定面）：
// spawn `bun packages/web-host/src/launchCli.ts --port 0 --secret … --scope id=dir`
// → stdout 恰一行 JSON {ready:true, port, token} → 该 token 经
// GET /auth/redeem 兑换 cookie → /sessions 200（父进程零直造 cookie）；
// SIGTERM → 优雅退出（exit code 0/143 视关闭竞态，端口释放）。
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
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
})
