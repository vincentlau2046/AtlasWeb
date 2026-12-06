import { describe, expect, test } from 'bun:test'
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// W-WEB-1 AW-T1 T2 接线面（工单 v1.2 @efeb238 §1/§2，子进程真形——reapRider
// spawn 先例）：launchCli 启动即写 control.json（每 scope 一份同 token），
// SIGTERM 关停自删（pid 自证），ready 线零 controlToken（never-ready-line 钉
// ——ready 行单次 launch token 已是敏感面，controlToken 再入 = 双凭据同行），
// 复用链端到端：文件 token → POST /auth/launch-token 200 → redeem → cookie
// → GET /sessions 200。
//
// 带序钉：control.json 写毕先于 ready 行——父进程读到 ready 即可消费文件，
// 零额外等待（§2 AC 消费算法前提）。

const ENTRY = new URL('../src/launchCli.ts', import.meta.url).pathname
const SECRET = 'launchcli-control-test-secret-32B!' // ≥16B（测试专用形，/proc 形既设勿生产）

interface Started {
  child: ChildProcess
  ready: { ready: true; port: number; token: string; host: string }
  rawReadyLine: string
  stderrTail: () => string
  dir: string
  stop: () => Promise<void>
}

async function startChild(dir: string, extraArgs: string[] = []): Promise<Started> {
  const child = spawn(
    process.execPath,
    [ENTRY, '--port', '0', '--secret', SECRET, '--scope', `main=${dir}`, ...extraArgs],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  const stderr: string[] = []
  child.stderr?.on('data', (c: Buffer) => stderr.push(c.toString()))
  // 就绪行等待（15s 界——bun 启动 + listen 面零悬挂）。
  const readyLine = await new Promise<string>((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error(`ready line timeout; stderr:\n${stderr.join('')}`)), 15_000)
    child.stdout?.on('data', (c: Buffer) => {
      buf += c.toString()
      const nl = buf.indexOf('\n')
      if (nl >= 0) {
        clearTimeout(timer)
        resolve(buf.slice(0, nl))
      }
    })
    child.on('exit', code => {
      clearTimeout(timer)
      reject(new Error(`child exited ${code} before ready; stderr:\n${stderr.join('')}`))
    })
  })
  const ready = JSON.parse(readyLine) as { ready: true; port: number; token: string; host: string }
  return {
    child,
    ready,
    rawReadyLine: readyLine,
    stderrTail: () => stderr.join('').slice(-2000),
    dir,
    async stop() {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM')
        await new Promise<void>(resolve => child.on('exit', resolve))
      }
    },
  }
}

const controlPath = (dir: string): string => join(dir, '.atlasweb', 'control.json')

interface Stored {
  v: number
  port: number
  host: string
  controlToken: string
  pid: number
  startedAt: string
}

const readStored = (dir: string): Stored => JSON.parse(readFileSync(controlPath(dir), 'utf8')) as Stored

describe('launchCli control 接线（W-WEB-1 AW-T1 T2）', () => {
  test('启动写：control.json 0600 落盘 + pid≡child + port≡ready + ready 线零 controlToken', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-clicontrol-'))
    let ctx: Started | undefined
    try {
      ctx = await startChild(dir)
      expect(existsSync(controlPath(dir)), 'ready 行前文件已毕（带序钉）').toBe(true)
      const mode = statSync(controlPath(dir)).mode & 0o777
      expect(mode, '0600（落盘即凭据）').toBe(0o600)
      const stored = readStored(dir)
      expect(stored.v).toBe(0)
      expect(stored.port, 'port ≡ ready.port').toBe(ctx.ready.port)
      expect(stored.host).toBe('127.0.0.1')
      expect(stored.pid, 'pid ≡ child.pid').toBe(ctx.child.pid)
      expect(Number.isNaN(Date.parse(stored.startedAt)), 'startedAt ISO 可解析').toBe(false)
      expect(stored.controlToken, '32B base64url 形（43 字符）').toMatch(/^[A-Za-z0-9_-]{43}$/)
      expect(ctx.rawReadyLine, 'ready 线零 controlToken（never-ready-line 钉）').not.toContain(stored.controlToken)
    } finally {
      await ctx?.stop()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('复用链端到端：文件 token → mint 200 → redeem → cookie → GET /sessions 200', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-clireuse-'))
    let ctx: Started | undefined
    try {
      ctx = await startChild(dir)
      const base = `http://127.0.0.1:${ctx.ready.port}`
      const headers = { host: `127.0.0.1:${ctx.ready.port}` } as Record<string, string>
      const stored = readStored(dir)
      // ① mint：无 cookie + 文件 controlToken → 200 {token}。
      const mint = await fetch(`${base}/auth/launch-token`, {
        method: 'POST',
        headers: { ...headers, 'x-atlasweb-control': stored.controlToken },
      })
      expect(mint.status, '带位直证：fence 后 auth 前').toBe(200)
      const mintBody = (await mint.json()) as { token?: string }
      expect(typeof mintBody.token).toBe('string')
      // ② redeem：单次兑换 → cookie。
      const redeem = await fetch(`${base}/auth/redeem?token=${encodeURIComponent(mintBody.token!)}`, { headers })
      expect(redeem.status).toBe(200)
      const setCookie = redeem.headers.get('set-cookie') ?? ''
      expect(setCookie).toContain('atlas_session=')
      const cookie = /atlas_session=[^;]+/.exec(setCookie)?.[0]
      expect(cookie, 'cookie 提取').toBeTruthy()
      // ③ 会话面：cookie 鉴权 → 200。
      const sessions = await fetch(`${base}/sessions`, { headers: { ...headers, cookie: cookie! } })
      expect(sessions.status, 'mint 出的 token 全链可达 /sessions').toBe(200)
      // ④ 反面：错值 mint → 401（同形三义合一）。
      const bad = await fetch(`${base}/auth/launch-token`, {
        method: 'POST',
        headers: { ...headers, 'x-atlasweb-control': stored.controlToken.slice(0, -1) + 'A' },
      })
      expect(bad.status).toBe(401)
    } finally {
      await ctx?.stop()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('SIGTERM → exit 0 → control.json 自删（pid 自证路径）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-clishutdown-'))
    let ctx: Started | undefined
    try {
      ctx = await startChild(dir)
      expect(existsSync(controlPath(dir))).toBe(true)
      ctx.child.kill('SIGTERM')
      const code = await new Promise<number | null>(resolve => ctx!.child.on('exit', c => resolve(c)))
      expect(code, '优雅关闭 exit 0').toBe(0)
      expect(existsSync(controlPath(dir)), '关停自删（/webui 下轮走 spawn 分支判据）').toBe(false)
    } finally {
      await ctx?.stop()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
