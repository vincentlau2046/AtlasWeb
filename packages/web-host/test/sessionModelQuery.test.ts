import { describe, expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { querySessionModel } from '../src/sessionModelQuery'
import type { SpawnSeam } from '../src/execution/upstream'

// W-0139 卡 2：G2 会话持久态只读投影消费臂（0.1.159 起）。
//
// **rc0 wire 实读形（0.1.161 发布件活体探针 @隔离 HOME，非声明）**：
// - session_not_found：stdout `{"v":1,"error":"session_not_found"}` + exit 0
//   （rc0 业务形 = 错误在 JSON error 字段、零非零退；跨域并入防存在性探针）。
// - invalid_request：stdout `{"v":1,"error":"invalid_request"}` + exit 0
//   （uuid 语义违规形，同 rc0）。
// - 成功形：additive `session` 块（`session.model` = 契约 v1 Resolution 逐字
//   `{status:'resolved',ref,source}|{status:'unavailable',reasonCode}`；
//   无 assistant 模型记录 → model null；`session.permission_mode` 恒 null
//   v1 fail-closed）——0.1.159 CHANGELOG 逐字（判定单 > 括注先例）。
// - rc2 语法形 / rc1 内部形 = 非零退（宿主归 unavailable）。
// ListSessionsResult 行形 0.1.158↔0.1.161 逐字同无 model 字段——消费面 =
// 本臂（工单 v0.3 live 校订改订，F4 裁定③列表 v1 不列 model）。

const UUID_OK = '11111111-1111-4111-8111-111111111111'

function seamFrom(stdout: string, code = 0): { calls: Array<{ command: string; args: readonly string[] }>; seam: SpawnSeam } {
  const calls: Array<{ command: string; args: readonly string[] }> = []
  return {
    calls,
    seam: (command, args) => {
      calls.push({ command, args })
      const { EventEmitter } = require('node:events') as typeof import('node:events')
      const child = new EventEmitter() as never as ReturnType<SpawnSeam>
      const stdoutChunks = typeof stdout === 'string' ? [Buffer.from(stdout)] : []
      ;(child as unknown as { stdout: unknown }).stdout = {
        on: (_: string, cb: (c: Buffer) => void) => { for (const c of stdoutChunks) cb(c); return child.stdout },
      }
      ;(child as unknown as { stderr: unknown }).stderr = { on: () => child.stderr }
      ;(child as unknown as { stdin: unknown }).stdin = { end: () => {}, on: () => child.stdin }
      queueMicrotask(() => { (child as unknown as { exited: boolean }).exited = true; child.on = child.on; (child.emit as never)('close', code) })
      return child
    },
  }
}

describe('sessionModelQuery（G2 会话持久态只读投影消费臂）', () => {
  test('成功形：session.model resolved 透传（零改写）+ args 序实读形', async () => {
    const body = JSON.stringify({ v: 1, rules: [], revision: 'r', session: { model: { status: 'resolved', ref: 'glm-5.3-flash', source: 'user' }, permission_mode: null } })
    const { calls, seam } = seamFrom(body)
    const r = await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam })
    expect(r.state).toBe('ready')
    if (r.state === 'ready') {
      expect(r.model).toEqual({ status: 'resolved', ref: 'glm-5.3-flash', source: 'user' })
    }
    expect(calls).toHaveLength(1)
    expect(calls[0]!.command).toBe('atlas')
    expect(calls[0]!.args).toEqual(['permissions', 'capabilities', '--json', '--version-contract', '1', '--session-id', UUID_OK])
  })

  test('成功形：session.model unavailable（披露门拒）与 model null（无记录）均如实透传', async () => {
    const gated = JSON.stringify({ v: 1, session: { model: { status: 'unavailable', reasonCode: 'policy_denied' }, permission_mode: null } })
    const { seam: seam1 } = seamFrom(gated)
    const r1 = await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam1 })
    expect(r1).toMatchObject({ state: 'ready', model: { status: 'unavailable', reasonCode: 'policy_denied' } })

    const noRecord = JSON.stringify({ v: 1, session: { model: null, permission_mode: null } })
    const { seam: seam2 } = seamFrom(noRecord)
    const r2 = await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam2 })
    expect(r2).toMatchObject({ state: 'ready', model: null })
  })

  test('成功形：session 块缺席（旧引擎 additive 前）= model null 零猜测', async () => {
    const legacy = JSON.stringify({ v: 1, rules: [], revision: 'r' })
    const { seam } = seamFrom(legacy)
    const r = await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam })
    expect(r).toMatchObject({ state: 'ready', model: null })
  })

  test('rc0 实读形：session_not_found / invalid_request（exit 0 + JSON error 字段）分态映射', async () => {
    const { seam: seam1 } = seamFrom('{"v":1,"error":"session_not_found"}')
    expect(await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam1 })).toMatchObject({ state: 'session_not_found' })
    const { seam: seam2 } = seamFrom('{"v":1,"error":"invalid_request"}')
    expect(await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam2 })).toMatchObject({ state: 'invalidRequest' })
    const { seam: seam3 } = seamFrom('{"v":1,"error":"read_failed"}')
    expect(await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam3 })).toMatchObject({ state: 'readFailed' })
  })

  test('fail-closed：非零退 / 非 JSON / spawn error → unavailable；坏 uuid 预验零 spawn', async () => {
    const { seam: seam1 } = seamFrom('{"v":1,"error":"session_not_found"}', 2)
    expect(await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam1 })).toMatchObject({ state: 'unavailable' })
    const { seam: seam2 } = seamFrom('not json at all')
    expect(await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: seam2 })).toMatchObject({ state: 'unavailable' })
    const { calls: c3, seam: seam3 } = seamFrom('{"v":1}')
    seam3('atlas', [], { cwd: '/tmp/x' }) && void 0
    const boom = (() => { throw new Error('spawn boom') }) as unknown as SpawnSeam
    expect(await querySessionModel({ cwd: '/tmp/x', sessionId: UUID_OK, spawn: boom })).toMatchObject({ state: 'unavailable' })
    const { calls: c5, seam: seam5 } = seamFrom('{"v":1}')
    expect(await querySessionModel({ cwd: '/tmp/x', sessionId: 'not-a-uuid', spawn: seam5 })).toMatchObject({ state: 'invalidRequest' })
    expect(c5).toHaveLength(0)
  })

  test('真 spawn 体（fake CLI fixture）：stdout 聚合 + args 透传 + close code 语义', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aw39-model-'))
    try {
      const fake = join(dir, 'atlas-fixture')
      writeFileSync(fake, `#!/usr/bin/env node
if (process.argv.includes('--session-id')) {
  const i = process.argv.indexOf('--session-id');
  if (process.argv[i + 1] === '${UUID_OK}') {
    process.stdout.write(JSON.stringify({ v: 1, session: { model: { status: 'resolved', ref: 'fixture-model', source: 'builtin' }, permission_mode: null } }));
    process.exit(0);
  }
  process.stdout.write(JSON.stringify({ v: 1, error: 'session_not_found' }));
  process.exit(0);
}
process.exit(3);
`, { mode: 0o700 })
      chmodSync(fake, 0o700)
      const ok = await querySessionModel({ cliPath: fake, cwd: dir, sessionId: UUID_OK })
      expect(ok).toMatchObject({ state: 'ready', model: { status: 'resolved', ref: 'fixture-model', source: 'builtin' } })
      const miss = await querySessionModel({ cliPath: fake, cwd: dir, sessionId: '22222222-2222-4222-8222-222222222222' })
      expect(miss).toMatchObject({ state: 'session_not_found' })
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
