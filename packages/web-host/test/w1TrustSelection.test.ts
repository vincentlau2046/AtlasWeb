import { describe, expect, test } from 'bun:test'
import { mkdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseTrustStatus,
  parseTrustWrite,
  TrustSelections,
  confirmTrustOpen,
  type TrustCli,
  type TrustRead,
  type TrustWriteResult,
} from '../src/trustSelection'

function tmpDir(): string {
  const dir = join(realpathTmp(), `w1trust-${Math.random().toString(36).slice(2)}`)
  mkdirSync(dir, { recursive: true })
  return dir
}
function realpathTmp(): string {
  return realpathSync(tmpdir())
}

/** 假 TrustCli：状态表驱动（grant 行为/冲突次数可编程）。 */
function fakeCli(state: {
  status: TrustRead
  grants?: Array<TrustWriteResult>
  calls?: { grant: string[]; status: number; revoke: number }
}): TrustCli {
  const calls = state.calls ?? { grant: [], status: 0, revoke: 0 }
  let grantIndex = 0
  return {
    async version() { return '0.1.157' },
    async status() {
      calls.status += 1
      return state.status
    },
    async grant(_cwd, input) {
      calls.grant.push(`${input.workspaceId}@${input.expectedRevision}#${input.operationId}`)
      const result = state.grants?.[grantIndex]
      grantIndex += 1
      return result ?? { ok: false, error: 'trust_error' }
    },
    async revoke() {
      calls.revoke += 1
      return { ok: true, workspaceId: 'ws', revision: 3, direct: false, effective: true }
    },
  }
}

const OK_STATUS: TrustRead = {
  trustAvailable: true, workspaceId: 'ws-canonical', revision: 7,
  direct: false, inherited: true, inheritedFrom: '/parent', effective: true, allowedActions: ['open'],
}

describe('TrustSelections 暂存语义（W1 §1：短期单次绑定用户+来源）', () => {
  test('stash → view 非消费（对话框 status 展示可重复读）', () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    expect(stash.view(ref, 'actor-1')).toEqual({ dir: '/tmp/proj-a' })
    expect(stash.view(ref, 'actor-1')).toEqual({ dir: '/tmp/proj-a' })
  })

  test('TTL 过期 → selection_expired（自宿主暂存起算）', () => {
    let now = 1_000
    const stash = new TrustSelections({ ttlMs: 5 * 60_000, now: () => now })
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    now += 4 * 60_000
    expect(stash.view(ref, 'actor-1')).toEqual({ dir: '/tmp/proj-a' })
    now += 2 * 60_000
    expect(stash.view(ref, 'actor-1')).toEqual({ error: 'selection_expired' })
  })

  test('单次消费：成功后异 operationId 再 run = selection_expired', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const first = await stash.run(ref, 'actor-1', 'op-1', async () => ({ response: 'ran', consumed: true }))
    expect(first).toEqual({ consumed: true, response: 'ran' })
    const second = await stash.run(ref, 'actor-1', 'op-2', async () => 'ran-again')
    expect(second).toEqual({ error: 'selection_expired' })
  })

  test('同 operationId 重试 = memo 重放（exec 恰一次——重复确认零二次执行）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    let runs = 0
    await stash.run(ref, 'actor-1', 'op-1', async () => { runs += 1; return { response: 'first', consumed: true } })
    const replay = await stash.run(ref, 'actor-1', 'op-1', async () => { runs += 1; return { response: 'second', consumed: true } })
    expect(runs).toBe(1)
    expect(replay).toEqual({ consumed: true, response: 'first', replayed: true })
  })

  test('exec 失败不消费：ref 保持可再用（改选仅打开路径）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const failed = await stash.run(ref, 'actor-1', 'op-1', async () => { throw new Error('trust failed') })
    expect('error' in failed && failed.error).toBe('exec_failed')
    const retry = await stash.run(ref, 'actor-1', 'op-2', async () => ({ response: 'recovered', consumed: true }))
    expect(retry).toEqual({ consumed: true, response: 'recovered' })
  })

  test('并发同 ref = 单次执行共享（双击零并发双跑）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    let runs = 0
    const [a, b] = await Promise.all([
      stash.run(ref, 'actor-1', 'op-1', async () => { runs += 1; return { response: 'same', consumed: true } }),
      stash.run(ref, 'actor-1', 'op-1', async () => { runs += 1; return { response: 'same', consumed: true } }),
    ])
    expect(runs).toBe(1)
    expect(a).toEqual({ consumed: true, response: 'same' })
    expect(b).toEqual({ consumed: true, response: 'same' })
  })

  test('actor 不绑 → selection_expired（引用绑定签发者）', () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    expect(stash.view(ref, 'actor-2')).toEqual({ error: 'selection_expired' })
  })
})

describe('confirmTrustOpen（W1 §3：信任写 + 幂等 + 分列反馈）', () => {
  test('openOnly：零 grant + 打开 + 消费', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    let switched = ''
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async dir => { switched = dir; return { url: 'http://x/?ws=proj-a' } },
    }, { ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-1' })
    expect(calls.grant).toEqual([])
    expect(switched).toBe('/tmp/proj-a')
    expect(result).toEqual({ trust: undefined, open: { url: 'http://x/?ws=proj-a' } })
  })

  test('trustAndOpen：fresh expectedRevision grant + 信任/打开分列反馈', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls, grants: [{ ok: true, workspaceId: 'ws-canonical', revision: 8, direct: true, effective: true }] }),
      switchProject: async () => ({ url: 'http://x/?ws=proj-a' }),
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(calls.grant).toEqual(['ws-canonical@7#op-1'])
    expect(result).toEqual({
      trust: { ok: true, workspaceId: 'ws-canonical', revision: 8, direct: true, effective: true },
      open: { url: 'http://x/?ws=proj-a' },
    })
  })

  test('revision_conflict → 恰一轮重读再写（同 operationId）→ 成功', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({
        status: OK_STATUS, calls,
        grants: [{ ok: false, error: 'revision_conflict' }, { ok: true, workspaceId: 'ws-canonical', revision: 9, direct: true, effective: true }],
      }),
      switchProject: async () => ({ url: 'http://x/' }),
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(calls.status).toBe(2)
    expect(calls.grant).toEqual(['ws-canonical@7#op-1', 'ws-canonical@7#op-1'])
    expect('trust' in result && result.trust !== undefined && 'ok' in result.trust && result.trust.ok).toBe(true)
  })

  test('二次 conflict = 上浮用户（escalated）+ 不切换 + ref 仍可改选仅打开', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({
        status: OK_STATUS, calls,
        grants: [{ ok: false, error: 'revision_conflict' }, { ok: false, error: 'revision_conflict' }],
      }),
      switchProject: async () => ({ url: 'http://x/' }),
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(calls.grant.length).toBe(2)
    expect(result).toEqual({ trust: { error: 'revision_conflict', escalated: true }, open: { error: 'not_opened' } })
    const openOnly = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async () => ({ url: 'http://x/' }),
    }, { ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-2' })
    expect(openOnly).toEqual({ trust: undefined, open: { url: 'http://x/' } })
  })

  test('trust 不可用（旧引擎）→ 零 grant 零切换 + ref 保持（允许仅打开）+ 版本呈', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    const cli = fakeCli({ status: { trustAvailable: false, reason: 'unavailable', version: '0.1.156' }, calls })
    const result = await confirmTrustOpen({
      stash, cli, switchProject: async () => ({ url: 'http://x/' }),
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(calls.grant).toEqual([])
    expect(result).toEqual({ trust: { error: 'trust_unavailable', version: '0.1.156' }, open: { error: 'not_opened' } })
  })

  test('页面传路径 = 忽略（cwd 一律宿主从暂存引用解析）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    let switched = ''
    await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async dir => { switched = dir; return { url: 'http://x/' } },
    }, { ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-1', path: '/etc/passwd' } as never)
    expect(switched).toBe('/tmp/proj-a')
  })

  test('真实目录重核：realpath 变化（链接换目标/替换）→ 拒开 + 不消费 + dir_changed 显文', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash('/tmp/proj-a', 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    let switched = ''
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async dir => { switched = dir; return { url: 'http://x/' } },
      verifyDir: dir => dir !== '/tmp/proj-a',
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(switched).toBe('')
    expect(calls.grant).toEqual([])
    expect(result).toEqual({ trust: undefined, open: { error: 'dir_changed' } })
    const retry = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async () => ({ url: 'http://x/' }),
      verifyDir: () => true,
    }, { ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-2' })
    expect(retry).toEqual({ trust: undefined, open: { url: 'http://x/' } })
  })
})

describe('A 契约解析（sample-contract 形；A 卡落地后 real-form 重录）', () => {
  test('status 解析：v/workspace_id/revision/direct/inherited/inherited_from/effective/allowed_actions', () => {
    const parsed = parseTrustStatus({
      v: 1, workspace_id: 'ws-canonical', revision: 7, direct: false, inherited: true,
      inherited_from: '/parent', effective: true, allowed_actions: ['open', 'grant', 'revoke'],
    })
    expect(parsed).toEqual({
      trustAvailable: true, workspaceId: 'ws-canonical', revision: 7, direct: false,
      inherited: true, inheritedFrom: '/parent', effective: true, allowedActions: ['open', 'grant', 'revoke'],
    })
  })

  test('status 坏形/缺字段 → trustAvailable:false（零伪造）', () => {
    expect(parseTrustStatus(undefined).trustAvailable).toBe(false)
    expect(parseTrustStatus({ v: 2 }).trustAvailable).toBe(false)
    expect(parseTrustStatus({ v: 1 }).trustAvailable).toBe(false)
  })

  test('write 解析：成功形 / revision_conflict / 其他 error', () => {
    expect(parseTrustWrite({ v: 1, workspace_id: 'ws', revision: 8, direct: true, effective: true }))
      .toEqual({ ok: true, workspaceId: 'ws', revision: 8, direct: true, effective: true })
    expect(parseTrustWrite({ error: { code: 'revision_conflict' } })).toEqual({ ok: false, error: 'revision_conflict' })
    expect(parseTrustWrite({ error: { code: 'storage_corrupt' } })).toEqual({ ok: false, error: 'trust_error' })
    expect(parseTrustWrite(undefined)).toEqual({ ok: false, error: 'trust_unavailable' })
  })
})
