import { describe, expect, test } from 'bun:test'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// W-WEB-1 AW-T1 T3（工单 v1.2 @efeb238 §1 ③）：--version 与 --cli-path 旗。
//
// --version 语义钉：stdout 恰一行 semver + 退 0。判定点 = main 顶（parseArgs
// 之前）——npmEntry 面追加 `--static <dist>` 后 argv[0] 仍为 --version，版本
// 查询必须先于一切参数校验（否则安装面 --version 永不可达）。版本真源 =
// import.meta.url 邻接 package.json（打包面 = 发布 manifest；dev = 包
// manifest 0.0.0——gate 断言形状不断言值）。
//
// --cli-path 纵深防钉：引擎 CLI 路径要么裸名（PATH 查找，缺省 'atlas' 同族）
// 要么绝对路径；「含分隔符 ∧ 非绝对」= PATH 混淆/相对逃逸面 → 硬错非零退。
// 透传钉（createExecutionUpstream cliPath → runner/creator 双 spawn 面）：
// --cli-path /nonexistent → createSession 非 200（若接线断，spawn 落缺省
// 'atlas' 真引擎 → 200 = RED 判别面）；--cli-path /bin/true → 非 200
// （路径真被执行、无 session JSON 产出——双腿合钉「路径确实进 spawn」）。

const ENTRY = new URL('../src/launchCli.ts', import.meta.url).pathname

async function runChild(args: string[], timeoutMs = 15_000): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return await new Promise((resolve) => {
    const child = spawn(process.execPath, [ENTRY, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve({ code: null, stdout, stderr: `${stderr}\n[test-timeout]` })
    }, timeoutMs)
    child.stdout?.on('data', (c: Buffer) => { stdout += c.toString() })
    child.stderr?.on('data', (c: Buffer) => { stderr += c.toString() })
    child.on('close', code => {
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
  })
}

describe('--version（W-WEB-1 AW-T1 T3）', () => {
  test('in-process：main([--version]) → stdout 恰一行 semver + 零服务启动', async () => {
    const { main } = await import('../src/launchCli')
    const chunks: string[] = []
    const orig = process.stdout.write.bind(process.stdout)
    process.stdout.write = ((c: string | Uint8Array): boolean => { chunks.push(String(c)); return true }) as typeof process.stdout.write
    try {
      await main(['--version'])
    } finally {
      process.stdout.write = orig
    }
    expect(chunks.join(''), '恰一行（\\n 收尾零余行）').toMatch(/^\d+\.\d+\.\d+\n$/)
  })

  test('npmEntry 形：argv0=--version 后跟 --static → 版本面仍可达（main 顶判定先于 parseArgs）', async () => {
    const { main } = await import('../src/launchCli')
    const chunks: string[] = []
    const orig = process.stdout.write.bind(process.stdout)
    process.stdout.write = ((c: string | Uint8Array): boolean => { chunks.push(String(c)); return true }) as typeof process.stdout.write
    try {
      await main(['--version', '--static', '/nonexistent-dist'])
    } finally {
      process.stdout.write = orig
    }
    expect(chunks.join(''), 'npmEntry 追加 --static 后版本查询不受参数校验拦').toMatch(/^\d+\.\d+\.\d+\n$/)
  })

  test('子进程真形：--version → exit 0 + stdout 恰一行 semver', async () => {
    const { code, stdout, stderr } = await runChild(['--version'])
    expect(code, `exit 0（stderr: ${stderr.slice(0, 200)}）`).toBe(0)
    expect(stdout).toMatch(/^\d+\.\d+\.\d+\n$/)
  })
})

describe('--cli-path（W-WEB-1 AW-T1 T3）', () => {
  test('纵深防：含分隔符非绝对（foo/bar）→ 非零退 + stderr absolute 面显文', async () => {
    const { code, stderr } = await runChild(['--port', '0', '--secret', 'meta-test-secret-32B!!!', '--scope', 'main=/tmp', '--cli-path', 'foo/bar'])
    expect(code, '硬错非零退').not.toBe(0)
    expect(stderr).toContain('absolute')
  })

  test('裸名放行：--cli-path atlas（PATH 查找族，缺省同形）→ 正常 boot ready', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-clipath-ok-'))
    // boot 成功 = 常驻服务器——读首行 ready 即 SIGKILL（runChild 等 close 形不适用）。
    const child = spawn(process.execPath, [ENTRY, '--port', '0', '--secret', 'meta-test-secret-32B!!!', '--scope', `main=${dir}`, '--cli-path', 'atlas'], { stdio: ['ignore', 'pipe', 'pipe'] })
    try {
      const readyLine = await new Promise<string>((resolve, reject) => {
        let buf = ''
        const timer = setTimeout(() => reject(new Error('ready timeout')), 15_000)
        child.stdout?.on('data', (c: Buffer) => {
          buf += c.toString()
          const nl = buf.indexOf('\n')
          if (nl >= 0) { clearTimeout(timer); resolve(buf.slice(0, nl)) }
        })
        child.on('close', code => { clearTimeout(timer); reject(new Error(`exited ${code} before ready`)) })
      })
      expect(readyLine.startsWith('{"ready"'), '裸名 boot 达 ready（非参数错早退）').toBe(true)
    } finally {
      child.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('透传 ENOENT 腿：--cli-path /nonexistent → createSession 非 200（接线断则真引擎 200 = RED 判别）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-clipath-enoent-'))
    const ws = mkdtempSync(join(tmpdir(), 'atlasweb-clipath-ws-'))
    let child: ReturnType<typeof spawn> | undefined
    try {
      child = spawn(
        process.execPath,
        [ENTRY, '--port', '0', '--secret', 'meta-test-secret-32B!!!', '--scope', `main=${dir}`,
          '--execution', '--workspace', `main=${ws}`, '--actor-id', 'e2e', '--cli-path', '/nonexistent/atlas-enoent'],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      )
      const readyLine = await new Promise<string>((resolve, reject) => {
        let buf = ''
        const timer = setTimeout(() => reject(new Error('ready timeout')), 15_000)
        child!.stdout?.on('data', (c: Buffer) => {
          buf += c.toString()
          const nl = buf.indexOf('\n')
          if (nl >= 0) { clearTimeout(timer); resolve(buf.slice(0, nl)) }
        })
      })
      const ready = JSON.parse(readyLine) as { port: number; token: string }
      const base = `http://127.0.0.1:${ready.port}`
      const headers = { host: `127.0.0.1:${ready.port}` }
      const redeem = await fetch(`${base}/auth/redeem?token=${encodeURIComponent(ready.token)}`, { headers, signal: AbortSignal.timeout(10_000) })
      expect(redeem.status).toBe(200)
      const cookie = /atlas_session=[^;]+/.exec(redeem.headers.get('set-cookie') ?? '')?.[0]
      const created = await fetch(`${base}/execution/sessions`, {
        method: 'POST',
        headers: { ...headers, cookie: cookie! },
        body: JSON.stringify({ workspaceId: 'main', text: 'hi' }),
        signal: AbortSignal.timeout(10_000),
      })
      expect(created.status, '自定义路径进 spawn → ENOENT 非 200（缺省真引擎会 200）').not.toBe(200)
    } finally {
      child?.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
      rmSync(ws, { recursive: true, force: true })
    }
  })

  test('透传执行腿：--cli-path /bin/true → createSession 非 200（路径真被执行、零 session 产出）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-clipath-true-'))
    const ws = mkdtempSync(join(tmpdir(), 'atlasweb-clipath-ws2-'))
    let child: ReturnType<typeof spawn> | undefined
    try {
      child = spawn(
        process.execPath,
        [ENTRY, '--port', '0', '--secret', 'meta-test-secret-32B!!!', '--scope', `main=${dir}`,
          '--execution', '--workspace', `main=${ws}`, '--actor-id', 'e2e', '--cli-path', '/bin/true'],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      )
      const readyLine = await new Promise<string>((resolve, reject) => {
        let buf = ''
        const timer = setTimeout(() => reject(new Error('ready timeout')), 15_000)
        child!.stdout?.on('data', (c: Buffer) => {
          buf += c.toString()
          const nl = buf.indexOf('\n')
          if (nl >= 0) { clearTimeout(timer); resolve(buf.slice(0, nl)) }
        })
      })
      const ready = JSON.parse(readyLine) as { port: number; token: string }
      const base = `http://127.0.0.1:${ready.port}`
      const headers = { host: `127.0.0.1:${ready.port}` }
      const redeem = await fetch(`${base}/auth/redeem?token=${encodeURIComponent(ready.token)}`, { headers, signal: AbortSignal.timeout(10_000) })
      expect(redeem.status).toBe(200)
      const cookie = /atlas_session=[^;]+/.exec(redeem.headers.get('set-cookie') ?? '')?.[0]
      const created = await fetch(`${base}/execution/sessions`, {
        method: 'POST',
        headers: { ...headers, cookie: cookie! },
        body: JSON.stringify({ workspaceId: 'main', text: 'hi' }),
        signal: AbortSignal.timeout(10_000),
      })
      expect(created.status, '/bin/true 执行毕零 stream-json → 非 200（路径确用）').not.toBe(200)
    } finally {
      child?.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
      rmSync(ws, { recursive: true, force: true })
    }
  })
})
