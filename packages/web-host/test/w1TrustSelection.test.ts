import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createTrustCli,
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

// 身份捕获（dev+ino）要求实存目录——全族用真实临时目录（afterEach 清理）。
let dir: string
beforeEach(() => { dir = tmpDir() })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

/** 假 TrustCli：**real-form 回执形**（A 卡 fcb45dcf 对齐）——grant 成功 = result
 *  形回执 + statusAfterGrant 有状态回读（写回执无 direct/effective——显示态由
 *  回执后 status 取，confirmTrustOpen 流对齐）。 */
function fakeCli(state: {
  status: TrustRead
  statusAfterGrant?: TrustRead
  grants?: Array<TrustWriteResult>
  calls?: { grant: string[]; status: number; revoke: number }
}): TrustCli {
  const calls = state.calls ?? { grant: [], status: 0, revoke: 0 }
  let grantIndex = 0
  let granted = false
  return {
    async version() { return '0.1.157' },
    async status() {
      calls.status += 1
      return granted && state.statusAfterGrant !== undefined ? state.statusAfterGrant : state.status
    },
    async grant(_cwd, input) {
      calls.grant.push(`${input.workspaceId}@${input.expectedRevision}#${input.operationId}`)
      const result = state.grants?.[grantIndex]
      grantIndex += 1
      if (result !== undefined && result.ok) granted = true
      return result ?? { ok: false, error: 'trust_error' }
    },
    async revoke() {
      calls.revoke += 1
      return { ok: true, workspaceId: 'ws-canonical', revision: 3, result: 'revoked' }
    },
  }
}

const OK_STATUS: TrustRead = {
  trustAvailable: true, workspaceId: 'ws-canonical', revision: 7,
  direct: false, inherited: true, inheritedFrom: '/parent', effective: true, allowedActions: ['grant', 'revoke'],
}
const AFTER_GRANT: TrustRead = {
  trustAvailable: true, workspaceId: 'ws-canonical', revision: 8,
  direct: true, inherited: true, inheritedFrom: '/parent', effective: true, allowedActions: ['grant', 'revoke'],
}

describe('TrustSelections 暂存语义（W1 §1：短期单次绑定用户+来源）', () => {
  test('stash → view 非消费（对话框 status 展示可重复读）', () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    expect(stash.view(ref, 'actor-1')).toEqual({ dir })
    expect(stash.view(ref, 'actor-1')).toEqual({ dir })
  })

  test('TTL 过期 → selection_expired（自宿主暂存起算）', () => {
    let now = 1_000
    const stash = new TrustSelections({ ttlMs: 5 * 60_000, now: () => now })
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    now += 4 * 60_000
    expect(stash.view(ref, 'actor-1')).toEqual({ dir })
    now += 2 * 60_000
    expect(stash.view(ref, 'actor-1')).toEqual({ error: 'selection_expired' })
  })

  test('单次消费：成功后异 operationId 再 run = selection_expired', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    const first = await stash.run(ref, 'actor-1', 'op-1', async () => ({ response: 'ran', consumed: true }))
    expect(first).toEqual({ consumed: true, response: 'ran' })
    const second = await stash.run(ref, 'actor-1', 'op-2', async () => ({ response: 'ran-again', consumed: true }))
    expect(second).toEqual({ error: 'selection_expired' })
  })

  test('同 operationId 重试 = memo 重放（exec 恰一次——重复确认零二次执行）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    let runs = 0
    await stash.run(ref, 'actor-1', 'op-1', async () => { runs += 1; return { response: 'first', consumed: true } })
    const replay = await stash.run(ref, 'actor-1', 'op-1', async () => { runs += 1; return { response: 'second', consumed: true } })
    expect(runs).toBe(1)
    expect(replay).toEqual({ consumed: true, response: 'first', replayed: true })
  })

  test('exec 失败不消费：ref 保持可再用（改选仅打开路径）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    const failed = await stash.run(ref, 'actor-1', 'op-1', async () => { throw new Error('trust failed') })
    expect('error' in failed && failed.error).toBe('exec_failed')
    const retry = await stash.run(ref, 'actor-1', 'op-2', async () => ({ response: 'recovered', consumed: true }))
    expect(retry).toEqual({ consumed: true, response: 'recovered' })
  })

  test('并发同 ref = 单次执行共享（双击零并发双跑）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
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
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    expect(stash.view(ref, 'actor-2')).toEqual({ error: 'selection_expired' })
  })
})

describe('confirmTrustOpen（W1 §3：信任写 + 幂等 + 分列反馈；real-form 回执）', () => {
  test('openOnly：零 grant + 打开 + 消费', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    let switched = ''
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async d => { switched = d; return { url: 'http://x/?ws=proj-a' } },
    }, { ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-1' })
    expect(calls.grant).toEqual([])
    expect(switched).toBe(dir)
    expect(result).toEqual({ trust: undefined, open: { url: 'http://x/?ws=proj-a' } })
  })

  test('trustAndOpen：fresh expectedRevision grant + 回执后真实配置根回读 + 信任/打开分列', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, statusAfterGrant: AFTER_GRANT, calls, grants: [{ ok: true, workspaceId: 'ws-canonical', revision: 8, result: 'granted' }] }),
      switchProject: async () => ({ url: 'http://x/?ws=proj-a' }),
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(calls.grant).toEqual(['ws-canonical@7#op-1'])
    expect(calls.status).toBe(2)
    expect(result).toEqual({
      trust: { ok: true, workspaceId: 'ws-canonical', revision: 8, direct: true, effective: true },
      open: { url: 'http://x/?ws=proj-a' },
    })
  })

  test('revision_conflict → 恰一轮重读再写（同 operationId）→ 成功', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({
        status: OK_STATUS, statusAfterGrant: AFTER_GRANT, calls,
        grants: [{ ok: false, error: 'revision_conflict' }, { ok: true, workspaceId: 'ws-canonical', revision: 9, result: 'granted' }],
      }),
      switchProject: async () => ({ url: 'http://x/' }),
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(calls.status).toBe(3)
    expect(calls.grant).toEqual(['ws-canonical@7#op-1', 'ws-canonical@7#op-1'])
    expect('trust' in result && result.trust !== undefined && 'ok' in result.trust && result.trust.ok).toBe(true)
  })

  test('二次 conflict = 上浮用户（escalated）+ 不切换 + ref 仍可改选仅打开', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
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

  test('workspace_mismatch（A-T07 防换目录撞写）= fail-closed 不切换不消费', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    let switched = ''
    const result = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls, grants: [{ ok: false, error: 'workspace_mismatch' }] }),
      switchProject: async d => { switched = d; return { url: 'http://x/' } },
    }, { ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-1' })
    expect(switched).toBe('')
    expect(result).toEqual({ trust: { error: 'workspace_mismatch' }, open: { error: 'not_opened' } })
    const openOnly = await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async () => ({ url: 'http://x/' }),
    }, { ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-2' })
    expect(openOnly).toEqual({ trust: undefined, open: { url: 'http://x/' } })
  })

  test('trust 不可用（旧引擎）→ 零 grant 零切换 + ref 保持（允许仅打开）+ 版本呈', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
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
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    let switched = ''
    await confirmTrustOpen({
      stash, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async d => { switched = d; return { url: 'http://x/' } },
    }, { ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-1', path: '/etc/passwd' } as never)
    expect(switched).toBe(dir)
  })

  test('switchProject IPC 形（裸 URL 字符串）归一 {url}——对话框导航契约（run2 T02-a 实勘）', async () => {
    const calls = { grant: [] as string[], status: 0, revoke: 0 }
    // projectActions.switchProject = IPC Promise<string>（真实形）；confirmTrustOpen
    // 必归一 {url}——否则对话框 value.open?.url 恒 undefined = 零导航静默。
    const stashA = new TrustSelections()
    const result = await confirmTrustOpen({
      stash: stashA, cli: fakeCli({ status: OK_STATUS, calls }),
      switchProject: async () => 'http://127.0.0.1:8942/auth/redeem?token=t' as never,
    }, { ref: stashA.stash(dir, 'pick', 'actor-1').ref, actor: 'actor-1', decision: 'openOnly', operationId: 'op-1' })
    expect(result.open).toEqual({ url: 'http://127.0.0.1:8942/auth/redeem?token=t' })
    const stashB = new TrustSelections()
    const result2 = await confirmTrustOpen({
      stash: stashB, cli: fakeCli({
        status: OK_STATUS, calls,
        statusAfterGrant: { trustAvailable: true, workspaceId: 'ws-canonical', revision: 8, direct: true, inherited: false, effective: true, allowed_actions: ['grant', 'revoke'] },
        grants: [{ ok: true, workspaceId: 'ws-canonical', revision: 8, result: 'granted' }],
      }),
      switchProject: async () => 'http://127.0.0.1:8943/auth/redeem?token=u' as never,
    }, { ref: stashB.stash(dir, 'pick', 'actor-1').ref, actor: 'actor-1', decision: 'trustAndOpen', operationId: 'op-2' })
    expect(result2.open).toEqual({ url: 'http://127.0.0.1:8943/auth/redeem?token=u' })
  })

  test('目录身份重核（dev+ino）：路径同串目录被替换 → selection_expired（身份捕获于暂存时）', async () => {
    const stash = new TrustSelections()
    const { ref } = stash.stash(dir, 'pick', 'actor-1')
    expect(stash.view(ref, 'actor-1')).toEqual({ dir })
    // 同路径换目录（新 inode——链接换目标/替换的单元形）。
    rmSync(dir, { recursive: true })
    mkdirSync(dir, { recursive: true })
    expect(stash.view(ref, 'actor-1')).toEqual({ error: 'selection_expired' })
    const outcome = await stash.run(ref, 'actor-1', 'op-1', async () => ({ response: 'x', consumed: true }))
    expect(outcome).toEqual({ error: 'selection_expired' })
  })
})

describe('A 契约解析（real-form @A 卡 fcb45dcf handler 逐字；判定单 §3 live 形）', () => {
  test('status 解析：v/workspace_id/revision/direct/inherited/inherited_from/effective/allowed_actions', () => {
    const parsed = parseTrustStatus({
      v: 1, workspace_id: 'w-cd6a', revision: 0, direct: false, inherited: false,
      effective: false, allowed_actions: ['grant', 'revoke'],
    })
    expect(parsed).toEqual({
      trustAvailable: true, workspaceId: 'w-cd6a', revision: 0, direct: false,
      inherited: false, effective: false, allowedActions: ['grant', 'revoke'],
    })
    const inherited = parseTrustStatus({
      v: 1, workspace_id: 'w-cd6a', revision: 1, direct: false, inherited: true,
      inherited_from: '/parent-key', effective: true, allowed_actions: ['grant', 'revoke'],
    })
    expect(inherited.trustAvailable && inherited.inheritedFrom).toBe('/parent-key')
  })

  test('status 读失败 = {v,error} 业务形 rc0（裁决③禁 effective/direct）→ reason = error 码', () => {
    expect(parseTrustStatus({ v: 1, error: 'config_corrupted' })).toEqual({ trustAvailable: false, reason: 'config_corrupted' })
    expect(parseTrustStatus({ v: 1, error: 'read_failed' })).toEqual({ trustAvailable: false, reason: 'read_failed' })
    expect(parseTrustStatus(undefined).trustAvailable).toBe(false)
    expect(parseTrustStatus({ v: 2 }).trustAvailable).toBe(false)
    expect(parseTrustStatus({ v: 1 }).trustAvailable).toBe(false)
  })

  test('写回执解析（real-form）：成功 = result 形 + operation_id echo；无 direct/effective 字段', () => {
    expect(parseTrustWrite({ v: 1, workspace_id: 'w-cd6a', revision: 1, result: 'granted', operation_id: 'op-e2e-1' }))
      .toEqual({ ok: true, workspaceId: 'w-cd6a', revision: 1, result: 'granted' })
    expect(parseTrustWrite({ v: 1, workspace_id: 'w-cd6a', revision: 2, result: 'revoked', operation_id: 'op-2' }))
      .toEqual({ ok: true, workspaceId: 'w-cd6a', revision: 2, result: 'revoked' })
  })

  test('写错误解析：revision_conflict（含 current_revision）/ workspace_mismatch / storage_error / CLI 死', () => {
    expect(parseTrustWrite({ v: 1, error: 'revision_conflict', current_revision: 1 })).toEqual({ ok: false, error: 'revision_conflict' })
    expect(parseTrustWrite({ v: 1, error: 'workspace_mismatch' })).toEqual({ ok: false, error: 'workspace_mismatch' })
    expect(parseTrustWrite({ v: 1, error: 'storage_error' })).toEqual({ ok: false, error: 'trust_error' })
    expect(parseTrustWrite({ v: 1, error: 'invalid_request' })).toEqual({ ok: false, error: 'trust_error' })
    expect(parseTrustWrite(undefined)).toEqual({ ok: false, error: 'trust_unavailable' })
    // 旧想象形（direct/effective 成功面）= 非 real-form → trust_error（防误收）。
    expect(parseTrustWrite({ v: 1, workspace_id: 'ws', revision: 8, direct: true, effective: true })).toEqual({ ok: false, error: 'trust_error' })
  })

  test('createTrustCli.status 不可用面挂版本探针（降级显文 = 实际版本非未知）', async () => {
    // 真实 exec 失败面（CLI 死/旧引擎无子命令同形）+ probe 在场 → version 必呈。
    const cli = createTrustCli('/nonexistent-wtrust1-atlas-bin', async () => '0.1.156')
    const read = await cli.status(dir)
    expect(read.trustAvailable).toBe(false)
    expect((read as { version?: string }).version, '降级显文版本 = 探针实值').toBe('0.1.156')
    // probe 缺席 = version 缺省（face 落「未知版本」——容忍形）。
    const bare = createTrustCli('/nonexistent-wtrust1-atlas-bin')
    const bareRead = await bare.status(dir)
    expect(bareRead.trustAvailable).toBe(false)
    expect((bareRead as { version?: string }).version).toBeUndefined()
  })
})
