// W-USE-1 V2 正式 gate · b 层：installed 0.1.6 候选 × seeded 沙箱 --host 八腿
// （F4 2026-12-01 裁定：installed-bin runner **必须**入正式 gate 判据面——
// 源树腿不可代言 bundle 面：--host 判据横跨 bundled entry args 解析、
// node:net 扩单、动态 import 面；源树 bun-spawn 与 npm 制品 dist 是两棵
// 消费树。V1 先例同形：候选腿均对安装件跑，非源树。）
//
// 双层判：本文件 = (b) 层八腿；(a) 层 = packages/web-host/test/launchCli.test.ts
// 源树 31 腿（回归/语义面）。真装 tgz（installTgz：隔离 root + 临时 HOME +
// 空 npm 缓存 + `npm install --offline`，非 npm link/源码直跑）；server 经
// node 直跑**安装件 bundle**（server/atlasweb.js，shebang 面 node 等价）。
//
// 运行形：gate 日 `ATLASWEB_TGZ=<0.1.6 候选 tgz 绝对路径> bun test
// e2e/v2-gate-installed.test.ts`；env 缺席 → 如实 skip（kernelBoundaryRunner
// 前例），全量套件零负担。备判 smoke：ATLASWEB_TGZ 指
// build/atlaswork-atlasweb-0.1.5-v3fixtree-quarantine.tgz（修形批树，feedable
// 已正证）——正式判定件须 0.1.6 名（版本名异即判据面异，F4 顺序钉）。
//
// 八腿（F4 票面逐字）：① ready.host==给值 ② Host=给值:port → redeem→cookie
// →200 全链 ③ Host=集外 → 403 ④ evil Origin → 403 ⑤ Origin↔Host authority
// 全形 → 200 ⑥ 0.0.0.0/:: → 非零退+「请指定具体 IP」⑦ 非 IP hostname → 拒
// ⑧ 畸形形（嵌入端口/空串）→ 非零退零就绪行。
import { afterAll, describe, expect, test } from 'bun:test'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scrubProxyEnv } from '../tests/loopbackNoProxy'
import { installTgz, type InstalledApp } from './fixtures/installedApp.ts'

// 禁代理加固（review 回票第二处，2026-12-21）：③ fence 腿对 extraAuthority
// （127.0.0.2）直连 fetch——ambient 代理劫持面见 tests/loopbackNoProxy.ts 头注。
scrubProxyEnv()

const tgz = process.env.ATLASWEB_TGZ
const gateable = typeof tgz === 'string' && tgz.startsWith('/')

import { extraHost as HOST_GIVEN, extraAuthority } from '../tests/loopbackFixture'

if (!gateable) {
  test('V2 gate installed runner: ATLASWEB_TGZ 缺席 → 如实 skip（gate 日 env 单跑）', () => {
    console.log('skip: ATLASWEB_TGZ absent — gate day: ATLASWEB_TGZ=<0.1.6 tgz abs path> bun test e2e/v2-gate-installed.test.ts')
  })
} else {
  const app: InstalledApp = installTgz(tgz!)

  const serverJs = join(app.installDir, 'node_modules', '@atlaswork', 'atlasweb', 'server', 'atlasweb.js')
  // 制品锚：候选 tgz 字节 sha256（报告只见锚不见路径——installedApp 同纪律）。
  console.log(`gate-artifact: atlaswork-atlasweb manifest ${String(app.manifest.version)} sha256 ${app.artifactSha256.slice(0, 16)}…`)
  afterAll(() => { killServer?.() })

  const spawnExit = async (hostValue: string): Promise<{ code: number; stdout: string; stderr: string }> => {
    const scope = mkdtempSync(join(tmpdir(), 'v2gate-scope-'))
    const child = spawn('node', [serverJs, '--port', '0', '--host', hostValue, '--scope', `main=${scope}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
    const code = await new Promise<number | null>(resolve => child.once('exit', resolve))
    rmSync(scope, { recursive: true, force: true })
    return { code: code ?? -1, stdout, stderr }
  }

  const spawnReady = async (): Promise<{ kill: () => void; ready: Record<string, unknown> }> => {
    const scope = mkdtempSync(join(tmpdir(), 'v2gate-scope-'))
    const child = spawn('node', [serverJs, '--port', '0', '--host', HOST_GIVEN, '--scope', `main=${scope}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
    for (let i = 0; i < 100; i++) {
      const line = stdout.split('\n').find(l => l.trim().startsWith('{'))
      if (line) {
        return {
          kill: () => { child.kill('SIGKILL'); rmSync(scope, { recursive: true, force: true }) },
          ready: JSON.parse(line) as Record<string, unknown>,
        }
      }
      if (child.exitCode !== null) break
      await new Promise(r => setTimeout(r, 100))
    }
    child.kill('SIGKILL')
    rmSync(scope, { recursive: true, force: true })
    throw new Error('no ready line from installed bundle')
  }

  // ①-⑤ 共用一实例（安装件 spawn 秒级；腿判据各自独立断言）。
  let killServer: (() => void) | null = null
  let ready: Record<string, unknown> = {}
  let cookie = ''

  describe('W-USE-1 V2 gate · installed 候选 × --host 八腿（b 层，真装 tgz）', () => {
    test('① ready.host == 给值（安装件 bundle args 解析面）', async () => {
      const h = await spawnReady()
      killServer = h.kill
      ready = h.ready
      expect(ready['ready']).toBe(true)
      expect(ready['host']).toBe(HOST_GIVEN)
      expect(typeof ready['port']).toBe('number')
      expect(typeof ready['token']).toBe('string')
      const port = ready['port'] as number
      // ② 前置：redeem → cookie（Host=给值；全链父进程不直造 cookie）。
      const redeem = await fetch(`http://${extraAuthority}:${port}/auth/redeem?token=${encodeURIComponent(ready['token'] as string)}`, {
        headers: { host: `${extraAuthority}:${port}` },
      })
      expect(redeem.status).toBe(200)
      cookie = /atlas_session=([^;]+)/.exec(redeem.headers.get('set-cookie') ?? '')![1]!
    })

    test('② Host = 给值:port + cookie → 200 全链（fence 过 + auth 过）', async () => {
      const port = ready['port'] as number
      const res = await fetch(`http://${extraAuthority}:${port}/sessions?scopeId=main`, {
        headers: { host: `${extraAuthority}:${port}`, cookie: `atlas_session=${cookie}` },
      })
      expect(res.status).toBe(200)
    })

    test('③ Host = 集外 → 403（fence 扩展集精确值之外）', async () => {
      const port = ready['port'] as number
      const res = await fetch(`http://${extraAuthority}:${port}/sessions`, {
        headers: { host: `127.0.0.9:${port}` },
      })
      expect(res.status).toBe(403)
    })

    test('④ evil Origin → 403（fence 先于 auth 拒）', async () => {
      const port = ready['port'] as number
      const res = await fetch(`http://${extraAuthority}:${port}/sessions`, {
        headers: { host: `${extraAuthority}:${port}`, origin: 'http://evil.example' },
      })
      expect(res.status).toBe(403)
    })

    test('⑤ Origin ↔ Host authority 全形一致 + cookie → 200', async () => {
      const port = ready['port'] as number
      const res = await fetch(`http://${extraAuthority}:${port}/sessions?scopeId=main`, {
        headers: { host: `${extraAuthority}:${port}`, origin: `http://${extraAuthority}:${port}`, cookie: `atlas_session=${cookie}` },
      })
      expect(res.status).toBe(200)
    })

    test('⑥ --host 0.0.0.0 / :: → 非零退 + 「请指定具体 IP」+ 零就绪行', async () => {
      for (const bad of ['0.0.0.0', '::']) {
        const r = await spawnExit(bad)
        expect(r.code, `--host ${bad} must exit non-zero`).not.toBe(0)
        expect(r.stdout).not.toContain('"ready"')
        expect(r.stderr).toContain('请指定具体 IP')
      }
    })

    test('⑦ 非 IP hostname → 拒（DNS rebinding 面销）', async () => {
      const r = await spawnExit('myhost.local')
      expect(r.code).not.toBe(0)
      expect(r.stdout).not.toContain('"ready"')
      expect(r.stderr).toContain('literal IP or localhost')
    })

    test('⑧ 畸形形（嵌入端口/空串）→ 非零退零就绪行（校验先于 listen）', async () => {
      for (const bad of ['127.0.0.2:99', '']) {
        const r = await spawnExit(bad)
        expect(r.code, `--host ${JSON.stringify(bad)} must exit non-zero`).not.toBe(0)
        expect(r.stdout).not.toContain('"ready"')
      }
    })
  })
}
