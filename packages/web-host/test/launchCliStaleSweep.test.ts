import { describe, expect, test } from 'bun:test'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// W-MAINT-1 T4（工单 v1.2 @fd5b8a4 §2 T4）：startup stale control.json sweep
// ——control.json 写环前置清障：解析成功 ∧ pid 数值 ∧ pid !== self ∧ 进程已死
// （kill(pid,0) ESRCH）→ unlink best-effort + stderr 单行；EPERM = 活他权不删
// （跨用户 harness 不可测，实现注记钉）；fail-open 任何异常保文件继续启动。
// 观察① (c) 收账面（0.1.13 SRI 观察账：崩溃/强杀后重启滞留形）。

const ENTRY = new URL('../src/launchCli.ts', import.meta.url).pathname
const SECRET = 'launchcli-stale-sweep-test-secret!' // ≥16B（测试专用形）
const SIDECAR = '.atlasweb'
const CONTROL = 'control.json'

interface Started {
  child: ChildProcess
  stderrTail: () => string
  dir: string
  stop: () => Promise<void>
}

async function startChild(dir: string): Promise<Started> {
  const child = spawn(
    process.execPath,
    [ENTRY, '--port', '0', '--secret', SECRET, '--scope', `main=${dir}`],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  const stderr: string[] = []
  child.stderr?.on('data', (c: Buffer) => stderr.push(c.toString()))
  await new Promise<string>((resolve, reject) => {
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
  return {
    child,
    stderrTail: () => stderr.join(''),
    dir,
    stop: () => new Promise<void>(resolve => {
      child.on('exit', () => resolve())
      child.kill('SIGTERM')
    }),
  }
}

function plantControl(dir: string, pid: number): void {
  mkdirSync(join(dir, SIDECAR), { recursive: true })
  writeFileSync(join(dir, SIDECAR, CONTROL), JSON.stringify({
    v: 0, port: 45445, host: '127.0.0.1', controlToken: 'planted-token-value-0123456789ab', pid, startedAt: new Date().toISOString(),
  }), { mode: 0o600 })
}

async function reapedDeadPid(): Promise<number> {
  const gone = spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore' })
  await new Promise<void>(resolve => gone.on('exit', () => resolve()))
  return gone.pid!
}

describe('W-MAINT-1 T4: startup stale control.json sweep', () => {
  test('死 pid 滞留件 → sweep 删除 + stderr 单行 + 写环重写新鲜件（观察① (c) 收账正腿）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-e2e-sweep-dead-'))
    try {
      const deadPid = await reapedDeadPid()
      plantControl(dir, deadPid)
      const host = await startChild(dir)
      try {
        expect(host.stderrTail()).toContain(`controlSidecar: stale control.json removed (scope main, pid ${deadPid})`)
        // 写环重写：pid 自证 = 子进程本体（滞留件已清）。
        const fresh = JSON.parse(readFileSync(join(dir, SIDECAR, CONTROL), 'utf8')) as { pid: number }
        if (host.child.pid === undefined) throw new Error('expected a running child PID')
        expect(fresh.pid).toBe(host.child.pid)
      } finally {
        await host.stop()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('活 pid（他进程）滞留件 → 不删（EPERM 同判形边界）+ stderr 零 sweep 行', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-e2e-sweep-live-'))
    try {
      plantControl(dir, process.pid) // 测试进程存活 = kill(pid,0) 成功 → 活他权不删
      const host = await startChild(dir)
      try {
        expect(host.stderrTail()).not.toContain('stale control.json removed')
        // 写环 v=0 fail-open 可覆写 → 新鲜件照常落。
        const fresh = JSON.parse(readFileSync(join(dir, SIDECAR, CONTROL), 'utf8')) as { pid: number }
        if (host.child.pid === undefined) throw new Error('expected a running child PID')
        expect(fresh.pid).toBe(host.child.pid)
      } finally {
        await host.stop()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('corrupt 滞留件（坏 JSON）→ 解析失败不删不拖启动（fail-open 钉）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-e2e-sweep-bad-'))
    try {
      mkdirSync(join(dir, SIDECAR), { recursive: true })
      writeFileSync(join(dir, SIDECAR, CONTROL), 'not-json{{{', { mode: 0o600 })
      const host = await startChild(dir)
      try {
        expect(host.stderrTail()).not.toContain('stale control.json removed')
      } finally {
        await host.stop()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
