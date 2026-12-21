import { describe, expect, test } from 'bun:test'
import { spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sanitizeWorkspacePath } from '../src/execution/forkTargetProbe'

// W-MAINT-1 T3（工单 v1.4 @8a8c9a2 §3 api harness 五腿满矩阵）：forkFrom
// workspace 域化端到端——launchCli 子进程真形（--scope 叶布局 + --execution
// + fake 引擎），POST /execution/sessions forkFromSessionId 全链。
// harness 单 workspace 单 scope（live 同形；v1.2 双 workspace 前提前勘）。
// 布局：root = projects 根；wsReal = granted workspace 目录（realpath 可达）；
// scopeDir = root/sanitize(wsReal)（v1.3 勘正叶形——parity 自证钉锚）；
// storageRoot = dirname(scopeDir) = root（组合点取形）。
//
// 五腿（delta 建议 1 满矩阵）：
//   L1 in-domain 正腿 ⇒ 200（真会话在本 ws 叶内，parity-pass 包含面）
//   L2 外域负腿 ⇒ 400（植物外域叶 projects/-foreign-ws/<id>.jsonl——
//      探针按请求 ws 叶判，外域叶不可见 = 域判排除面决定性腿）
//   L3 tombstoned in-domain ⇒ 400（删后 transcript 在盘 ∧ tombstone 否判，
//      必改 1 语义腿）
//   L4 parity-fail 专项腿 ⇒ 400（scope 叶名 ∉ 候选集——parity 钉拒面显形）
//   L5 探针异常路径 ⇒ 400（--workspace 指非存在目录——realpath 抛 fail-closed）
// 注记（delta 注记 2）：探针按 <sessionId>.jsonl 精确名判，叶内杂件不扰
// （L1 叶内兼植杂件文件佐证）。

const ENTRY = new URL('../src/launchCli.ts', import.meta.url).pathname
const SECRET = 'fork-domain-test-secret-32B!!!'

/** fake 引擎：--version/models resolve 契约应答（0.1.31 模型契约波
 *  createSession 前置 queryModels 必经——旧形一行 echo rig 在 checkCli
 *  state 'unknown' → 503 modelQueryFailed，T0 清账判别）+ 末位 echo
 *  stream-json result（session_id 定值）+ exit 0。 */
function writeFakeEngine(dir: string): string {
  const p = join(dir, 'fake-engine.sh')
  writeFileSync(p, [
    '#!/bin/sh',
    'if [ "$1" = "--version" ]; then echo "0.1.156 (AtlasCode)"; exit 0; fi',
    'if [ "$1" = "models" ]; then',
    '  printf \'{"schemaVersion":1,"effectiveDefault":{"status":"resolved","ref":"inferfabric/fabric-lite","source":"user"},"choices":[]}\'',
    '  exit 0',
    'fi',
    'echo \'{"type":"result","subtype":"success","session_id":"made-in-domain"}\'',
    '',
  ].join('\n'), { mode: 0o755 })
  chmodSync(p, 0o755)
  return p
}

interface Rig {
  child: ChildProcess
  base: string
  headers: Record<string, string>
  cleanup: () => void
}

async function bootHost(opts: { wsDir: string; scopeDir: string; fakeEngine: string }): Promise<Rig> {
  const child = spawn(
    process.execPath,
    [ENTRY, '--port', '0', '--secret', SECRET, '--scope', `main=${opts.scopeDir}`,
      '--execution', '--workspace', `main=${opts.wsDir}`, '--actor-id', 'e2e', '--cli-path', opts.fakeEngine],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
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
  const ready = JSON.parse(readyLine) as { port: number; token: string }
  const base = `http://127.0.0.1:${ready.port}`
  const headers = { host: `127.0.0.1:${ready.port}` }
  const redeem = await fetch(`${base}/auth/redeem?token=${encodeURIComponent(ready.token)}`, { headers, signal: AbortSignal.timeout(10_000) })
  expect(redeem.status).toBe(200)
  const cookie = /atlas_session=[^;]+/.exec(redeem.headers.get('set-cookie') ?? '')?.[0]
  return {
    child,
    base,
    headers: { ...headers, cookie: cookie! },
    cleanup: () => child.kill('SIGKILL'),
  }
}

async function forkSession(rig: Rig, forkFromSessionId: string): Promise<{ status: number; body: { sessionId?: string; code?: string; message?: string } }> {
  const r = await fetch(`${rig.base}/execution/sessions`, {
    method: 'POST',
    headers: { ...rig.headers, 'content-type': 'application/json' },
    body: JSON.stringify({ workspaceId: 'main', text: 'hi', forkFromSessionId }),
    signal: AbortSignal.timeout(10_000),
  })
  return { status: r.status, body: await r.json() as { sessionId?: string; code?: string; message?: string } }
}

/** 标准五腿布局：root（projects 根）+ 真 ws 目录 + 叶形 scopeDir。 */
function makeLayout(): { root: string; wsReal: string; scopeDir: string; fakeEngine: string; scratch: string; cleanup: () => void } {
  const scratch = mkdtempSync(join(tmpdir(), 'atlasweb-fork-domain-'))
  const root = join(scratch, 'projects')
  mkdirSync(root, { recursive: true })
  const wsReal = mkdtempSync(join(scratch, 'ws-real-'))
  const scopeDir = join(root, sanitizeWorkspacePath(wsReal))
  mkdirSync(scopeDir, { recursive: true })
  const fakeEngine = writeFakeEngine(scratch)
  return {
    root, wsReal, scopeDir, fakeEngine, scratch,
    cleanup: () => { rmSync(scratch, { recursive: true, force: true }) },
  }
}

describe('W-MAINT-1 T3: forkFrom workspace 域化（v1.4 五腿满矩阵）', () => {
  test('L1 in-domain 正腿 ⇒ 200（真会话在本 ws 叶内；parity-pass 包含面；修形 A 0.1.158 = kernel 预派 uuid 形）', async () => {
    const layout = makeLayout()
    let rig: Rig | undefined
    try {
      const leaf = sanitizeWorkspacePath(layout.wsReal)
      writeFileSync(join(layout.scopeDir, 'sess-indomain-1.jsonl'), '{}')
      writeFileSync(join(layout.scopeDir, '杂件-not-a-session.txt'), 'x') // 精确名判佐证（delta 注记 2）
      rig = await bootHost({ wsDir: layout.wsReal, scopeDir: layout.scopeDir, fakeEngine: layout.fakeEngine })
      const out = await forkSession(rig, 'sess-indomain-1')
      expect(out.status).toBe(200)
      expect(out.body.sessionId, 'kernel 预派 uuid（startSession 全链——审批卡接通）').toMatch(/^[0-9a-f-]{36}$/)
      void leaf
    } finally {
      rig?.cleanup()
      layout.cleanup()
    }
  })

  test('L2 外域负腿 ⇒ 400（植物外域叶——域判排除面决定性）', async () => {
    const layout = makeLayout()
    let rig: Rig | undefined
    try {
      mkdirSync(join(layout.root, '-foreign-ws'), { recursive: true })
      writeFileSync(join(layout.root, '-foreign-ws', 'sess-foreign-9.jsonl'), '{}')
      rig = await bootHost({ wsDir: layout.wsReal, scopeDir: layout.scopeDir, fakeEngine: layout.fakeEngine })
      const out = await forkSession(rig, 'sess-foreign-9')
      expect(out.status).toBe(400)
      expect(out.body.code).toBe('invalidRequest')
    } finally {
      rig?.cleanup()
      layout.cleanup()
    }
  })

  test('L3 tombstoned in-domain ⇒ 400（transcript 在盘 ∧ tombstone 否判——必改 1 语义腿）', async () => {
    const layout = makeLayout()
    let rig: Rig | undefined
    try {
      writeFileSync(join(layout.scopeDir, 'sess-tomb-1.jsonl'), '{}')
      mkdirSync(join(layout.scopeDir, '.atlasweb'), { recursive: true })
      writeFileSync(join(layout.scopeDir, '.atlasweb', 'deleted.json'), JSON.stringify({
        v: 0,
        deleted: [{ sessionId: 'sess-tomb-1', deletedAt: new Date().toISOString() }],
      }))
      rig = await bootHost({ wsDir: layout.wsReal, scopeDir: layout.scopeDir, fakeEngine: layout.fakeEngine })
      const out = await forkSession(rig, 'sess-tomb-1')
      expect(out.status).toBe(400)
      expect(out.body.code).toBe('invalidRequest')
    } finally {
      rig?.cleanup()
      layout.cleanup()
    }
  })

  test('L4 parity-fail 专项腿 ⇒ 400（scope 叶名 ∉ 候选集——parity 钉拒面显形）', async () => {
    const layout = makeLayout()
    let rig: Rig | undefined
    try {
      // 叶名形漂移：scopeDir basename 与 sanitize(realpath/raw ws) 候选集皆不符；
      // transcript 在盘（纯 fs 探针会 200——parity 钉为本腿唯一拒面）。
      const driftedScope = join(layout.root, '-mismatched-leaf')
      mkdirSync(driftedScope, { recursive: true })
      writeFileSync(join(driftedScope, 'sess-parity-1.jsonl'), '{}')
      rig = await bootHost({ wsDir: layout.wsReal, scopeDir: driftedScope, fakeEngine: layout.fakeEngine })
      const out = await forkSession(rig, 'sess-parity-1')
      expect(out.status).toBe(400)
      expect(out.body.code).toBe('invalidRequest')
    } finally {
      rig?.cleanup()
      layout.cleanup()
    }
  })

  test('L5 探针异常路径 ⇒ 400（boot 后 ws 目录移除——请求期 realpath 抛 fail-closed）', async () => {
    const layout = makeLayout()
    let rig: Rig | undefined
    try {
      writeFileSync(join(layout.scopeDir, 'sess-present-1.jsonl'), '{}')
      rig = await bootHost({ wsDir: layout.wsReal, scopeDir: layout.scopeDir, fakeEngine: layout.fakeEngine })
      // ws 目录 boot 后移除（启动期存在性校验已过——异常收敛在探针请求期
      // realpath 抛 → false，非 CLI 参数校验面）。
      rmSync(layout.wsReal, { recursive: true, force: true })
      const out = await forkSession(rig, 'sess-present-1')
      expect(out.status).toBe(400)
      expect(out.body.code).toBe('invalidRequest')
    } finally {
      rig?.cleanup()
      layout.cleanup()
    }
  })
})
