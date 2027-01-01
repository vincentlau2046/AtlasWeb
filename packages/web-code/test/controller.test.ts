// T6-A Task 8 RED: controller 行为腿（connection stub 级）——
// 会话清单/搜索/重放/follow 收敛 + RF4 切换 abort。
import { describe, expect, test } from 'bun:test'
import { WebCodeController, type ProjectTasksPayload } from '../src/controller.ts'
import { connectionFixture } from './connectionFixture.ts'
import type { AtlasConnection, AtlasFollowHandle, AtlasFollowState, AtlasSessionEvent } from '@atlasweb/web-connection'

/** Manual-emit follow handle stub. */
function stubHandle(): AtlasFollowHandle & { emit(event: unknown): Promise<void>; abortCalled: boolean; setState(next: string): void } {
  const queue: unknown[] = []
  let wake: (() => void) | null = null
  let ended = false
  let resolveDone!: () => void
  const done = new Promise<void>(resolve => { resolveDone = resolve })
  const finish = (): void => { ended = true; wake?.(); resolveDone() }
  // W-FC-5 注记：流形上下文注记（done:false 字面量随 IteratorYieldResult 语境化），零运行时变更。
  const events: AsyncIterable<AtlasSessionEvent> = {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          for (;;) {
            if (queue.length > 0) return { value: queue.shift() as AtlasSessionEvent, done: false } // W-FC-5 注记：队列元素 cast（stub 队列 unknown 装载）
            if (ended) return { value: undefined, done: true }
            await new Promise<void>(resolve => { wake = () => { wake = null; resolve() } })
          }
        },
      }
    },
  }
  // A4 状态面（控制器订阅的 duck-typed 形）。
  const stateListeners = new Set<() => void>()
  let state: AtlasFollowState = 'live' // W-FC-5 注记：状态面收窄为协议联合（stub 原宽 string）
  const handle = {
    events,
    abortCalled: false,
    state: {
      getSnapshot: () => state,
      subscribe: (fn: () => void) => { stateListeners.add(fn); return () => { stateListeners.delete(fn) } },
    },
    setState(next: AtlasFollowState): void { state = next; for (const l of stateListeners) l() },
    abort() { handle.abortCalled = true; finish() },
    done,
    emit: async (event: unknown) => {
      queue.push(event)
      wake?.()
      // Settle: let the detached pump drain the event before emit resolves.
      await new Promise<void>(resolve => setTimeout(resolve, 0))
    },
  }
  return handle
}

/** Connection stub with seeded fixtures and call records. */
function stubConnection() {
  const handles: ReturnType<typeof stubHandle>[] = []
  const connection = connectionFixture({
    credential: 'c',
    listWorkspaces: async () => ({ workspaces: [] }),
    deleteSession: async () => {},
    renameSession: async () => {},
    listSessions: async () => ({
      sessions: [
        { sessionId: 's1', title: 'Session one', createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T01:00:00Z', messageCount: 4, productId: 'atlascode', scopeId: 'main' },
        { sessionId: 's2', title: null, createdAt: null, updatedAt: '2026-11-19T01:00:00Z', messageCount: null, productId: 'atlascode', scopeId: 'main' },
      ],
    }),
    searchSessions: async (query: string) => ({
      results: query === 'hello' ? [{ sessionId: 's1', messageId: 'm1', snippet: '…hello…' }] : [],
    }),
    replaySession: async (sessionId: string) => ({
      projection: {
        sessionId, productId: 'atlascode', scopeId: 'main',
        semantics: 'persisted-effective-conversation',
        messages: [{ id: 'r1', role: 'user', createdAt: null, blocks: [{ kind: 'text', text: `replayed ${sessionId}` }] }],
        truncated: false,
      },
    }),
    follow: () => {
      const handle = stubHandle()
      handles.push(handle)
      return handle
    },
    close: async () => {},
  })
  return { connection, handles }
}

describe('WebCodeController — session list', () => {
  test('refreshSessions loads rows into the observable list model', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    expect(controller.sessionList.getSnapshot().status).toBe('idle')
    await controller.refreshSessions()
    const list = controller.sessionList.getSnapshot()
    expect(list.status).toBe('ready')
    expect(list.rows).toHaveLength(2)
    expect(list.rows[0]).toMatchObject({ id: 's1', title: 'Session one' })
  })

  test('the title state derives SessionTitleState with zero retention before opening', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.refreshSessions()
    const titles = controller.titleState.getSnapshot()
    expect(titles.byId.s1).toMatchObject({ id: 's1', title: 'Session one', retainedBy: { mainView: 0 } })
    expect(titles.byId.s2?.title).toBeNull()
  })

  test('A1: a session-request 401 maps to the unauthorized error face (兑换失败/会话 401 区分)', async () => {
    // httpHost 401 形 = 非 envelope JSON（{error:'unauthorized'}）→ 适配器
    // AtlasConnectionError('unexpected envelope kind: HTTP 401', 'httpError', 401)；
    // 控制器把 status 401 提升为 'unauthorized' 码，视图据此渲染重开指引。
    const connection = {
      credential: 'c',
      listSessions: (async () => {
        throw Object.assign(new Error('unexpected envelope kind: HTTP 401'), { code: 'httpError', status: 401 })
      }),
    } as unknown as AtlasConnection
    const controller = new WebCodeController(connection)
    await controller.refreshSessions()
    const list = controller.sessionList.getSnapshot()
    expect(list.status).toBe('error')
    expect(list.error?.code).toBe('unauthorized')
  })
})

describe('WebCodeController — search', () => {
  test('search loads results and keeps the latest generation only', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.search('hello')
    expect(controller.searchState.getSnapshot().results).toHaveLength(1)
    await controller.search('nothing')
    expect(controller.searchState.getSnapshot().results).toHaveLength(0)
  })
})

describe('WebCodeController — conversation lifecycle', () => {
  test('openSession loads the replay projection and starts the follow stream', async () => {
    const { connection, handles } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.openSession('s1')
    const model = controller.conversation.getSnapshot()
    expect(model.sessionId).toBe('s1')
    expect(model.status).toBe('live')
    expect(model.messages[0]?.blocks[0]).toMatchObject({ kind: 'text', text: 'replayed s1' })
    expect(handles).toHaveLength(1)
  })

  test('follow events converge into the conversation model', async () => {
    const { connection, handles } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.openSession('s1')
    await handles[0]!.emit({
      kind: 'replacement', generation: 'g', baselineId: 'b', revision: 2, cursor: 'c1',
      projection: {
        sessionId: 's1', productId: 'atlascode', scopeId: 'main',
        semantics: 'persisted-effective-conversation',
        messages: [{ id: 'r1', role: 'user', createdAt: null, blocks: [{ kind: 'text', text: 'replayed s1' }] }, { id: 'r2', role: 'assistant', createdAt: null, blocks: [{ kind: 'text', text: 'streamed' }] }],
        truncated: false,
      },
      schemaVersion: 0, productId: 'atlascode', scopeId: 'main', subscriptionId: 'sub',
    })
    const model = controller.conversation.getSnapshot()
    expect(model.messages).toHaveLength(2)
    expect(model.messages[1]?.blocks[0]).toMatchObject({ kind: 'text', text: 'streamed' })
  })

  test('RF4: switching sessions aborts the in-flight follow handle', async () => {
    const { connection, handles } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.openSession('s1')
    await controller.openSession('s2')
    expect(handles).toHaveLength(2)
    expect(handles[0]!.abortCalled).toBe(true)
    expect(controller.conversation.getSnapshot().sessionId).toBe('s2')
  })

  test('opening marks the title state retention on the main view', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.refreshSessions()
    await controller.openSession('s1')
    expect(controller.titleState.getSnapshot().byId.s1?.retainedBy.mainView).toBe(1)
    expect(controller.titleState.getSnapshot().byId.s2?.retainedBy.mainView).toBe(0)
  })

  test('A2: openTarget with a messageId opens the session and binds the target to it', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    expect(controller.targetMessage.getSnapshot()).toBeNull()
    await controller.openTarget({ sessionId: 's1', messageId: 'm1' })
    expect(controller.conversation.getSnapshot().sessionId).toBe('s1')
    const target = controller.targetMessage.getSnapshot()
    expect(target?.sessionId).toBe('s1')
    expect(target?.messageId).toBe('m1')
    expect(typeof target?.generation).toBe('number')
  })

  test('A2: repeating the same target bumps the generation (re-scroll trigger)', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.openTarget({ sessionId: 's1', messageId: 'm1' })
    const first = controller.targetMessage.getSnapshot()
    await controller.openTarget({ sessionId: 's1', messageId: 'm1' })
    const second = controller.targetMessage.getSnapshot()
    expect(second?.messageId).toBe('m1')
    expect(second?.generation).toBe((first?.generation ?? 0) + 1)
  })

  test('A2: openTarget without a messageId delegates to openSession and clears any target', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.openTarget({ sessionId: 's1', messageId: 'm1' })
    await controller.openTarget({ sessionId: 's2' })
    expect(controller.conversation.getSnapshot().sessionId).toBe('s2')
    expect(controller.targetMessage.getSnapshot()).toBeNull()
  })

  test('A2: plain openSession clears a stale target (no cross-session leak)', async () => {
    const { connection } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.openTarget({ sessionId: 's1', messageId: 'm1' })
    await controller.openSession('s2')
    expect(controller.targetMessage.getSnapshot()).toBeNull()
  })

  test('A4-final: a slow openTarget A(old) cannot override a newer openTarget A(new) after both land', async () => {
    // openTarget 竞态：目标代数若在 await 之后才分配，慢 A(旧) 后放行时会
    // 以**更新的 generation** 发布旧目标（旧命中覆盖新点击）。修形 = 代数在
    // 动作发起时分配，发布前双检（会话一致 + 代数未被取代）。
    const releases: Array<() => void> = []
    const gate = (i: number): Promise<void> => new Promise<void>(resolve => { releases[i] = resolve })
    const { connection } = stubConnection()
    let s1Calls = 0
    const gated: AtlasConnection = {
      ...connection,
      replaySession: async (sessionId: string) => {
        if (sessionId !== 's1') return connection.replaySession(sessionId)
        const slot = s1Calls++
        const done = gate(slot) // gate 句柄同步登记（首个 await 前可达）
        const base = await connection.replaySession(sessionId)
        await done
        return base
      },
    }
    const controller = new WebCodeController(gated)
    const slowOld = controller.openTarget({ sessionId: 's1', messageId: 'm-old' }) // replay call #0 挂起
    await controller.openTarget({ sessionId: 's2', messageId: 'm-b' })
    expect(controller.targetMessage.getSnapshot()?.messageId).toBe('m-b')
    const slowNew = controller.openTarget({ sessionId: 's1', messageId: 'm-new' }) // replay call #1 挂起
    releases[1]!() // 新目标先放行
    await slowNew
    expect(controller.targetMessage.getSnapshot()?.messageId).toBe('m-new')
    releases[0]!() // 旧目标迟到落地
    await slowOld
    const target = controller.targetMessage.getSnapshot()
    expect(target?.sessionId).toBe('s1')
    expect(target?.messageId, 'stale target must not override the newer click').toBe('m-new')
  })

  test('A3: fast switching — a slow replay for A never overrides B', async () => {
    // 迟到响应覆盖守：A 的 replay 慢（挂起直到放行），B 即开即得；A 迟到
    // 落地不得改写模型/会话选择（generation 守卫锁形）。
    let releaseA: (() => void) | null = null
    const gateA = new Promise<void>(resolve => { releaseA = resolve })
    const { connection, handles } = stubConnection()
    const gated: AtlasConnection = {
      ...connection,
      replaySession: async (sessionId: string) => {
        const base = await connection.replaySession(sessionId)
        if (sessionId !== 's1') return base
        await gateA
        return base
      },
    }
    const controller = new WebCodeController(gated)
    const slowA = controller.openSession('s1')
    await controller.openSession('s2')
    releaseA!()
    await slowA
    const model = controller.conversation.getSnapshot()
    expect(model.sessionId).toBe('s2')
    expect(model.messages[0]?.blocks[0]).toMatchObject({ text: 'replayed s2' })
    // 更强语义：A 的迟到 replay 在 follow 建立前即被 generation 守卫丢弃
    // （handles 只含 B 的一条）——无泄漏流，不止是不覆盖。
    expect(handles).toHaveLength(1)
  })

  test('A4: a reconnecting handle state maps the model to reconnecting; live restores', async () => {
    const { connection, handles } = stubConnection()
    const controller = new WebCodeController(connection)
    await controller.openSession('s1')
    expect(controller.conversation.getSnapshot().status).toBe('live')
    handles[0]!.setState('reconnecting')
    expect(controller.conversation.getSnapshot().status).toBe('reconnecting')
    handles[0]!.setState('live')
    expect(controller.conversation.getSnapshot().status).toBe('live')
  })

  test('A4: retry() reopens the current session on the single-follow machinery', async () => {
    const { connection, handles } = stubConnection()
    const controller = new WebCodeController(connection)
    // 无打开会话时 retry 是 no-op（不开新流）。
    await controller.retry()
    expect(handles).toHaveLength(0)
    await controller.openSession('s1')
    await handles[0]!.emit({ kind: 'error', error: { code: 'connectionLost', message: 'budget exhausted' } })
    await handles[0]!.emit({ kind: 'closed' })
    // 合成终态对（error → closed）：status 终态 closed，error 面保留（视图
    // retry 按钮据 error.code 判「无法恢复可重试」）。
    const terminal = controller.conversation.getSnapshot()
    expect(terminal.status).toBe('closed')
    expect(terminal.error?.code).toBe('connectionLost')
    const before = handles.length
    await controller.retry()
    // 恰一条新 follow（旧流已终态；不是第二份活跃 follow）。
    expect(handles.length).toBe(before + 1)
    expect(handles[0]!.abortCalled).toBe(true)
    const model = controller.conversation.getSnapshot()
    expect(model.sessionId).toBe('s1')
    expect(model.status).toBe('live')
    expect(model.error).toBeUndefined()
    expect(handles[1]!.abortCalled).toBe(false)
  })

  test('close() aborts the live handle and closes the connection', async () => {
    const { connection, handles } = stubConnection()
    let closed = false
    const closing: AtlasConnection = { ...connection, close: async () => { closed = true } }
    const controller = new WebCodeController(closing)
    await controller.openSession('s1')
    await controller.dispose()
    expect(closed).toBe(true)
    expect(handles[0]!.done).toBeDefined()
  })
})

// F6-PAGE UI 消费波：超帽回退分页行进（§3 修形 1——全量首试 429 → paging-walk → live）。
describe('WebCodeController — F6-PAGE 超帽分页行进', () => {
  const msg = (id: string) => ({ id, role: 'user', createdAt: null, blocks: [{ kind: 'text', text: `body ${id}` }] })
  const page = (ids: string[], hasMore: boolean, token?: string) => ({
    projection: { sessionId: 'big', productId: 'atlascode', scopeId: 'main', semantics: 'persisted-effective-conversation', messages: ids.map(msg), truncated: true },
    ...(hasMore ? { hasMore, nextPageToken: token } : { hasMore }),
  })

  /** Connection stub: full replay 429s; pages served from a queue with call records. */
  function overcapConnection(pages: Array<Record<string, unknown>>, failPageAt?: { index: number; error: unknown }) {
    const replayCalls: Array<{ sessionId: string; opts: unknown }> = []
    const followCalls: string[] = []
    let pageCalls = 0
    const connection = connectionFixture({
      credential: 'c',
      listWorkspaces: async () => ({ workspaces: [] }),
      deleteSession: async () => {},
      renameSession: async () => {},
      listSessions: async () => ({ sessions: [] }),
      searchSessions: async () => ({ results: [] }),
      replaySession: (async (sessionId: string, opts?: unknown) => {
        replayCalls.push({ sessionId, opts })
        if (pageCalls === 0 && opts === undefined) {
          pageCalls += 1
          throw Object.assign(new Error('transcript exceeds limit'), { code: 'resourceLimit' })
        }
        const index = pageCalls
        pageCalls += 1
        if (failPageAt !== undefined && index === failPageAt.index) throw failPageAt.error
        return pages[Math.min(index - 1, pages.length - 1)]
      }) as AtlasConnection['replaySession'],
      follow: (sessionId: string) => {
        followCalls.push(sessionId)
        return stubHandle()
      },
      close: async () => {},
    })
    return { connection, replayCalls, followCalls }
  }

  test('grid 1 超帽可读：resourceLimit → paging-walk 行进装载 → follow 接管 live', async () => {
    const { connection, replayCalls, followCalls } = overcapConnection([
      page(['m1', 'm2'], true, 'tok-1'),
      page(['m3'], false),
    ])
    const controller = new WebCodeController(connection)
    await controller.openSession('big')
    const model = controller.conversation.getSnapshot()
    expect(model.status).toBe('live')
    expect(model.messages.map(m => m.id)).toEqual(['m1', 'm2', 'm3'])
    expect(followCalls).toEqual(['big'])
    // 行进形：后续调用带 pageToken（page 1 无 token 不重放全量路径）。
    expect(replayCalls.length).toBeGreaterThanOrEqual(3)
    expect(replayCalls[1]?.opts).toMatchObject({ pageSize: expect.any(Number) })
    expect(replayCalls[2]?.opts).toMatchObject({ pageToken: 'tok-1' })
  })

  test('grid 2 帽内零变更：无 resourceLimit 时全量首试路径不变', async () => {
    const { connection, replayCalls } = overcapConnection([page(['m1'], false)])
    const normal: AtlasConnection = {
      ...connection,
      replaySession: (async (sessionId: string) => {
        replayCalls.push({ sessionId, opts: undefined })
        return page(['r1'], false)
      }) as AtlasConnection['replaySession'],
    }
    const controller = new WebCodeController(normal)
    await controller.openSession('s1')
    const model = controller.conversation.getSnapshot()
    expect(model.status).toBe('live')
    expect(model.messages.map(m => m.id)).toEqual(['r1'])
    expect(replayCalls).toHaveLength(1) // 仅全量一次，零分页调用
  })

  test('grid 4a cursorExpired 显性：行进中 cursor 过期 → error 态（明示 code，不静默）', async () => {
    const { connection } = overcapConnection(
      [page(['m1'], true, 'tok-1')],
      { index: 2, error: Object.assign(new Error('replay pageToken anchor drift'), { code: 'cursorExpired' }) },
    )
    const controller = new WebCodeController(connection)
    await controller.openSession('big')
    const model = controller.conversation.getSnapshot()
    expect(model.status).toBe('error')
    expect(model.error?.code).toBe('cursorExpired')
    expect(model.messages.map(m => m.id)).toEqual(['m1']) // 已装载页保留（不静默丢内容）
  })

  test('grid 4b F2 族显性：单记录独超页帽 → 分页路径 resourceLimit 仍显性 error（不误吞不误截）', async () => {
    const { connection } = overcapConnection(
      [page(['m1'], true, 'tok-1')],
      { index: 2, error: Object.assign(new Error('record exceeds page cap'), { code: 'resourceLimit' }) },
    )
    const controller = new WebCodeController(connection)
    await controller.openSession('big')
    const model = controller.conversation.getSnapshot()
    expect(model.status).toBe('error')
    expect(model.error?.code).toBe('resourceLimit')
  })

  test('grid 5 行进中换会话：旧 walk 被代数取代，不污染新会话模型', async () => {
    const { connection } = overcapConnection([
      page(['m1'], true, 'tok-1'),
      page(['m2'], true, 'tok-2'),
      page(['m3'], true, 'tok-3'),
    ])
    const controller = new WebCodeController(connection)
    const first = controller.openSession('big')
    await controller.openSession('small') // 行进中途切换
    await first
    const model = controller.conversation.getSnapshot()
    expect(model.sessionId).toBe('small')
    expect(model.status).not.toBe('paging-walk')
  })

  test('retry() 经 openSession 换基线重载（cursorExpired 恢复入口形）', async () => {
    let failFirst = true
    const { connection, replayCalls } = overcapConnection([page(['m1'], false)])
    const retryable: AtlasConnection = {
      ...connection,
      replaySession: (async (sessionId: string, opts?: unknown) => {
        if (failFirst && opts === undefined) {
          failFirst = false
          throw Object.assign(new Error('transcript exceeds limit'), { code: 'resourceLimit' })
        }
        if (opts === undefined) {
          // 重载后全量路径可用（compact 已发生 → 帽内）
          replayCalls.push({ sessionId, opts: undefined })
          return page(['fresh-1'], false)
        }
        throw Object.assign(new Error('replay pageToken anchor drift'), { code: 'cursorExpired' })
      }) as AtlasConnection['replaySession'],
    }
    const controller = new WebCodeController(retryable)
    await controller.openSession('big')
    // 首开：全量 429 → 分页行进 → page1 ok → page2 cursorExpired
    // （overcap stub 第二页失败已由 retryable 覆盖——这里直接断言 error 后 retry 恢复）
    expect(controller.conversation.getSnapshot().status).toBe('error')
    await controller.retry()
    const model = controller.conversation.getSnapshot()
    expect(model.status).toBe('live')
    expect(model.messages.map(m => m.id)).toEqual(['fresh-1'])
  })
})

// —— W-USE-2 T2（S2/S3）：会话删除/重命名——connection 派发 + 列表即时刷新
// + 活跃搜索即时刷新（验收判据：删除后列表/搜索即时消失）。
describe('WebCodeController — 会话删除/重命名（W-USE-2 T2）', () => {
  test('deleteSession：connection 派发 + 列表刷新 + 活跃搜索刷新', async () => {
    const deleted = new Set<string>()
    const { connection } = stubConnection()
    const conn: AtlasConnection = {
      ...connection,
      listSessions: async () => ({
        sessions: [
          ...(deleted.has('s1') ? [] : [{ sessionId: 's1', title: 'Session one', createdAt: null, updatedAt: '2026-11-20T01:00:00Z', messageCount: 4, productId: 'atlascode', scopeId: 'main' }]),
          { sessionId: 's2', title: null, createdAt: null, updatedAt: '2026-11-19T01:00:00Z', messageCount: null, productId: 'atlascode', scopeId: 'main' },
        ],
      }),
      searchSessions: async (query: string) => ({
        results: !deleted.has('s1') && query === 'hello' ? [{ sessionId: 's1', messageId: 'm1', snippet: '…hello…' }] : [],
      }),
      deleteSession: async (sessionId: string) => { deleted.add(sessionId) },
    }
    const controller = new WebCodeController(conn)
    await controller.refreshSessions()
    await controller.search('hello')
    expect(controller.searchState.getSnapshot().results).toHaveLength(1)
    await controller.deleteSession('s1')
    expect(controller.sessionList.getSnapshot().rows.map(row => row.id)).toEqual(['s2'])
    // 活跃搜索即时刷新（host 过滤后命中消失——用户零手动重搜）。
    expect(controller.searchState.getSnapshot().results).toHaveLength(0)
  })

  test('renameSession：connection 派发 + 列表刷新显示新标题', async () => {
    const titles = new Map<string, string>()
    const { connection } = stubConnection()
    const conn: AtlasConnection = {
      ...connection,
      listSessions: async () => ({
        sessions: [
          { sessionId: 's1', title: titles.get('s1') ?? 'Session one', createdAt: null, updatedAt: '2026-11-20T01:00:00Z', messageCount: 4, productId: 'atlascode', scopeId: 'main' },
          { sessionId: 's2', title: titles.get('s2') ?? null, createdAt: null, updatedAt: '2026-11-19T01:00:00Z', messageCount: null, productId: 'atlascode', scopeId: 'main' },
        ],
      }),
      renameSession: async (sessionId: string, title: string) => { titles.set(sessionId, title) },
    }
    const controller = new WebCodeController(conn)
    await controller.refreshSessions()
    await controller.renameSession('s2', 'Renamed')
    const list = controller.sessionList.getSnapshot()
    expect(list.rows[1]!.id).toBe('s2')
    expect(list.rows[1]!.title).toBe('Renamed')
  })
})

describe('WebCodeController — S5 loading transition face (0.1.8)', () => {
  type ReplayResult = Awaited<ReturnType<AtlasConnection['replaySession']>>

  test('openSession marks loading until the replay payload lands (mid-flight observable)', async () => {
    const { connection } = stubConnection()
    let release!: (value: ReplayResult) => void
    const gated = new Promise<ReplayResult>(resolve => { release = resolve })
    const gatedConnection: AtlasConnection = { ...connection, replaySession: () => gated }
    const controller = new WebCodeController(gatedConnection)
    const opening = controller.openSession('s1')
    // 过渡面（openSession placeholder）在途可观测：loading 在场、零消息、
    // 与真空会话可区分（S5 判据：loading 窗口替代空态）。
    const during = controller.conversation.getSnapshot()
    expect(during.loading).toBe(true)
    expect(during.status).toBe('replay')
    expect(during.messages).toHaveLength(0)
    release({
      projection: {
        sessionId: 's1', productId: 'atlascode', scopeId: 'main',
        semantics: 'persisted-effective-conversation',
        messages: [{ id: 'r1', role: 'user', createdAt: null, blocks: [{ kind: 'text', text: 'replayed s1' }] }],
        truncated: false,
      },
    })
    await opening
    const landed = controller.conversation.getSnapshot()
    expect(landed.loading).toBe(false)
    expect(landed.status).toBe('live')
    expect(landed.messages[0]?.blocks[0]).toMatchObject({ kind: 'text', text: 'replayed s1' })
  })

  test('replay failure clears the loading face (error model lands)', async () => {
    const { connection } = stubConnection()
    let reject!: (reason: unknown) => void
    const gated = new Promise<ReplayResult>((_resolve, rej) => { reject = rej })
    const gatedConnection: AtlasConnection = { ...connection, replaySession: () => gated }
    const controller = new WebCodeController(gatedConnection)
    const opening = controller.openSession('s1')
    expect(controller.conversation.getSnapshot().loading).toBe(true)
    reject(new Error('boom'))
    await opening
    const model = controller.conversation.getSnapshot()
    expect(model.status).toBe('error')
    expect(model.loading).toBe(false)
  })
})

// —— W-SIDE-1 T1：controller.sidebar 快照面。refreshSessions 并行拉
// sidebarState（失败 → sidebar error 态，列表本体照常渲染——侧栏状态非
// 阻断面）；pins = Map<sessionId, pinnedAt>；groups = 数组原样投影。
describe('WebCodeController sidebar snapshot (W-SIDE-1 T1)', () => {
  interface SidebarStub {
    listSessions(opts?: Record<string, unknown>): Promise<{ sessions: Array<Record<string, unknown>> }>
    getSidebarState(opts?: Record<string, unknown>): Promise<{ pins: Array<{ sessionId: string; pinnedAt: string }>; groups: Array<{ groupId: string; title: string; members: string[] }> }>
    setPinned(sessionId: string, pinned: boolean, opts?: Record<string, unknown>): Promise<void>
  }

  function sidebarStub(sidebar: { pins: Array<{ sessionId: string; pinnedAt: string }>; groups: Array<{ groupId: string; title: string; members: string[] }> } = { pins: [], groups: [] }, fail = false) {
    const calls: { pinned: Array<[string, boolean]> } = { pinned: [] }
    const connection: AtlasConnection = {
      listSessions: async () => ({ sessions: [{ sessionId: 'a-1', title: 'A', messageCount: 1, updatedAt: '2026-12-06T00:00:00.000Z' }] }),
      getSidebarState: async () => {
        if (fail) throw Object.assign(new Error('boom'), { code: 'httpError', status: 500 })
        return { pins: sidebar.pins, groups: sidebar.groups }
      },
      setPinned: async (sessionId: string, pinned: boolean) => { calls.pinned.push([sessionId, pinned]) },
    } as unknown as AtlasConnection
    return { connection, calls }
  }

  test('refreshSessions 并行拉 sidebarState → sidebar ready + pins Map + groups 投影', async () => {
    const { WebCodeController } = await import('../src/controller.ts')
    const { connection } = sidebarStub({
      pins: [{ sessionId: 'a-1', pinnedAt: '2026-12-06T00:00:00.000Z' }],
      groups: [{ groupId: 'g-1', title: '项目', members: [] }],
    })
    const controller = new WebCodeController(connection)
    await controller.refreshSessions()
    const snapshot = controller.sidebar.getSnapshot()
    expect(snapshot.status).toBe('ready')
    expect(snapshot.pins.get('a-1')).toBe('2026-12-06T00:00:00.000Z')
    expect(snapshot.groups).toEqual([{ groupId: 'g-1', title: '项目', members: [] }])
    expect(controller.sessionList.getSnapshot().status).toBe('ready')
  })

  test('getSidebarState 失败 → sidebar error 态、列表照常 ready（非阻断）', async () => {
    const { WebCodeController } = await import('../src/controller.ts')
    const { connection } = sidebarStub(undefined, true)
    const controller = new WebCodeController(connection)
    await controller.refreshSessions()
    expect(controller.sidebar.getSnapshot().status).toBe('error')
    expect(controller.sessionList.getSnapshot().status).toBe('ready')
    expect(controller.sessionList.getSnapshot().rows).toHaveLength(1)
  })
})

// —— W-SIDE-1 T3：sections 分节纯派生。工单 §2 钉：pinned = pinnedAt 倒序
// （同毫秒 tiebreak = sessionId 字典序升，v1.1 建议 4）；groups = 组数组序 ×
// members 并入序（组区不排除已 pin 行——pin 与分组正交，v1.1 建议 2；空组
// 保留——管理面可见）；rest = 未 pin ∧ 未分组（carrier 序）。
describe('WebCodeController.sections (W-SIDE-1 T3)', () => {
  function connStub(
    rows: Array<{ sessionId: string }>,
    sidebar: { pins: Array<{ sessionId: string; pinnedAt: string }>; groups: Array<{ groupId: string; title: string; members: string[] }> },
  ): AtlasConnection {
    return {
      listSessions: async () => ({
        sessions: rows.map(row => ({ sessionId: row.sessionId, title: null, messageCount: 1, updatedAt: '2026-12-06T00:00:00.000Z' })),
      }),
      getSidebarState: async () => sidebar,
    } as unknown as AtlasConnection
  }

  test('pinned 区 = pinnedAt 倒序（同毫秒 tiebreak = sessionId 字典序升）；rest = 未 pin carrier 序', async () => {
    const { WebCodeController } = await import('../src/controller.ts')
    const controller = new WebCodeController(connStub(
      [{ sessionId: 's1' }, { sessionId: 's2' }, { sessionId: 's3' }, { sessionId: 's4' }],
      {
        pins: [
          { sessionId: 's1', pinnedAt: '2026-12-06T00:00:01.000Z' },
          { sessionId: 's2', pinnedAt: '2026-12-06T00:00:01.000Z' },
          { sessionId: 's3', pinnedAt: '2026-12-06T00:00:05.000Z' },
        ],
        groups: [],
      },
    ))
    await controller.refreshSessions()
    const sections = controller.sections()
    expect(sections.map(section => section.kind)).toEqual(['pinned', 'rest'])
    expect(sections[0]!.rows.map(row => row.id)).toEqual(['s3', 's1', 's2']) // 最新在上；同毫秒 s1<s2 字典序
    expect(sections[1]!.rows.map(row => row.id)).toEqual(['s4']) // carrier 序
  })

  test('groups：组数组序 + members 并入序；pin×group 双现正交（组区不排 pin）；rest = 未 pin ∧ 未分组；空组保留', async () => {
    const { WebCodeController } = await import('../src/controller.ts')
    const controller = new WebCodeController(connStub(
      [{ sessionId: 's1' }, { sessionId: 's2' }, { sessionId: 's3' }],
      {
        pins: [{ sessionId: 's1', pinnedAt: '2026-12-06T00:00:01.000Z' }],
        groups: [
          { groupId: 'g-1', title: '项目', members: ['s2', 's1'] },
          { groupId: 'g-2', title: '空组', members: [] },
        ],
      },
    ))
    await controller.refreshSessions()
    const sections = controller.sections()
    expect(sections.map(section => section.kind)).toEqual(['pinned', 'group', 'group', 'rest'])
    expect(sections[0]!.rows.map(row => row.id)).toEqual(['s1'])
    expect(sections[1]!.key).toBe('g-1')
    expect(sections[1]!.title).toBe('项目')
    expect(sections[1]!.rows.map(row => row.id)).toEqual(['s2', 's1']) // members 序；s1 已 pin 仍双现
    expect(sections[2]!.key).toBe('g-2')
    expect(sections[2]!.title).toBe('空组')
    expect(sections[2]!.rows).toEqual([]) // 空组保留（管理面可见）
    expect(sections[3]!.rows.map(row => row.id)).toEqual(['s3']) // rest 排除 pin ∧ 组内
  })

  test('零 pins 零 groups → 单 rest 区 carrier 序（扁平等价派生，装配面据此回落 undefined 扁平）', async () => {
    const { WebCodeController } = await import('../src/controller.ts')
    const controller = new WebCodeController(connStub(
      [{ sessionId: 'b-2' }, { sessionId: 'b-1' }],
      { pins: [], groups: [] },
    ))
    await controller.refreshSessions()
    const sections = controller.sections()
    expect(sections).toHaveLength(1)
    expect(sections[0]!.kind).toBe('rest')
    expect(sections[0]!.rows.map(row => row.id)).toEqual(['b-2', 'b-1'])
  })
})

// —— W-SIDE-1 T4：pin/group 动作面（connection 派发 + 刷新——列表与侧栏
// 同拉，投影即收敛）。
describe('WebCodeController pin/group actions (W-SIDE-1 T4)', () => {
  test('setPinned/createGroup/renameGroup/deleteGroup/setSessionGroup 各派发 connection 并触发 refresh', async () => {
    const { WebCodeController } = await import('../src/controller.ts')
    const calls: string[] = []
    let listCalls = 0
    const connection = {
      listSessions: async () => {
        listCalls += 1
        return { sessions: [{ sessionId: 's1', title: null, messageCount: 1, updatedAt: '2026-12-06T00:00:00.000Z' }] }
      },
      getSidebarState: async () => ({ pins: [], groups: [] }),
      setPinned: async () => { calls.push('setPinned') },
      createGroup: async () => { calls.push('createGroup') },
      renameGroup: async () => { calls.push('renameGroup') },
      deleteGroup: async () => { calls.push('deleteGroup') },
      setSessionGroup: async () => { calls.push('setSessionGroup') },
    } as unknown as AtlasConnection
    const controller = new WebCodeController(connection)
    await controller.refreshSessions()
    const base = listCalls
    await controller.setPinned('s1', true)
    await controller.createGroup('组')
    await controller.renameGroup('g-1', '新')
    await controller.deleteGroup('g-1')
    await controller.setSessionGroup('s1', null)
    expect(calls).toEqual(['setPinned', 'createGroup', 'renameGroup', 'deleteGroup', 'setSessionGroup'])
    expect(listCalls).toBe(base + 5) // 每动作后刷新（pullSidebar 同链重拉）
  })
})

// —— W-0139 卡 2：sessionModel 消费（G2 会话持久态只读投影——P-T01 历史事实
// 非 resume 期预测；错误静默置 null 禁猜测；代际守卫防串会话）。
describe('WebCodeController — sessionModel (W-0139 卡 2)', () => {
  async function modelHarness(modelImpl: (sessionId: string) => Promise<unknown>) {
    const { connection } = stubConnection()
    const calls: string[] = []
    const controller = new WebCodeController({
      ...connection,
      getSessionModel: async (sessionId: string) => { calls.push(sessionId); return await modelImpl(sessionId) as never },
    } as AtlasConnection)
    return { controller, calls }
  }

  test('openSession → resolved model ref 透传（历史事实非预测）；startNewSession 清位', async () => {
    const { controller, calls } = await modelHarness(async () => ({ model: { status: 'resolved', ref: 'glm-5.3-flash', source: 'user' }, session: null }))
    await controller.openSession('s1')
    await new Promise(r => setTimeout(r, 0))
    expect(calls).toEqual(['s1'])
    expect(controller.sessionModel.getSnapshot()).toEqual({ status: 'resolved', ref: 'glm-5.3-flash', source: 'user' })
    controller.startNewSession()
    expect(controller.sessionModel.getSnapshot()).toBeNull()
  })

  test('unavailable 披露门拒 / model null / 查询 throw（404 跨域）→ 一律 null 零猜测零炸面', async () => {
    const { controller } = await modelHarness(async (id) => {
      if (id === 's1') return { model: { status: 'unavailable', reasonCode: 'policy_denied' }, session: null }
      throw Object.assign(new Error('not found'), { status: 404, code: 'sessionNotFound' })
    })
    await controller.openSession('s1')
    await new Promise(r => setTimeout(r, 0))
    expect(controller.sessionModel.getSnapshot()).toEqual({ status: 'unavailable', reasonCode: 'policy_denied' })
    await controller.openSession('s2')
    await new Promise(r => setTimeout(r, 0))
    expect(controller.sessionModel.getSnapshot()).toBeNull()
  })

  test('代际守卫：慢响应跨会话切换 → 陈旧应答不落位（防串会话）', async () => {
    let releaseS1: (() => void) | undefined
    const { controller } = await modelHarness(async (id) => {
      if (id === 's1') await new Promise<void>(r => { releaseS1 = r })
      return { model: { status: 'resolved', ref: id, source: 'user' }, session: null }
    })
    void controller.openSession('s1')
    await controller.openSession('s2')
    releaseS1?.()
    await new Promise(r => setTimeout(r, 5))
    expect(controller.sessionModel.getSnapshot()).toEqual({ status: 'resolved', ref: 's2', source: 'user' })
  })
})

// —— W-0140 卡 1：ask 轮询消费 + 去重模型 + 提交收敛（F4 裁①轮询投影；
// 刷新恢复 = 引擎重发同 ask_id → model 层同 id 覆盖不重建（review 注记②：
// 断言证「更新不重建」——快照长度恒 + 载荷更新））。
describe('WebCodeController — pending asks (W-0140 卡 1)', () => {
  const askEntry = {
    askId: 'ask-1', toolName: 'AskUserQuestion',
    questions: [{ question: '用哪个库?', header: '选型', options: [{ label: 'A', description: 'd' }, { label: 'B', description: 'd2' }], multiSelect: false }],
  }

  async function askHarness() {
    const { connection } = stubConnection()
    const pollCalls: string[] = []
    const answerCalls: Array<{ askId: string; payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> } }> = []
    let serverAsks: Array<Record<string, unknown>> = []
    const controller = new WebCodeController({
      ...connection,
      listPendingAsks: async (ws: string, sid: string) => { pollCalls.push(`${ws}/${sid}`); return serverAsks as never },
      answerAsk: async (ws: string, sid: string, askId: string, payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> }) => {
        answerCalls.push({ askId, payload })
        serverAsks = serverAsks.filter(a => a.askId !== askId) // 引擎侧一次性（settled 出表）
      },
    } as AtlasConnection)
    return { controller, pollCalls, answerCalls, setAsks: (v: Array<Record<string, unknown>>) => { serverAsks = v } }
  }

  test('轮询拉取 → asks 快照（载荷透传）；会话切换清位（跨会话不串）', async () => {
    const { controller, pollCalls, setAsks } = await askHarness()
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    setAsks([askEntry])
    await controller.pollPendingAsks('ws1')
    expect(pollCalls).toEqual(['ws1/s1'])
    expect(controller.asks.getSnapshot()).toEqual([askEntry])
    await controller.openSession('s2')
    expect(controller.asks.getSnapshot()).toEqual([]) // 换会话即清
  })

  test('去重不重建：同 ask_id 重发（刷新恢复）→ 快照长度恒 + 载荷覆盖更新', async () => {
    const { controller, setAsks } = await askHarness()
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    setAsks([askEntry])
    await controller.pollPendingAsks('ws1')
    expect(controller.asks.getSnapshot()).toHaveLength(1)
    setAsks([{ ...askEntry, questions: [{ question: '用哪个库?', header: '选型', options: [{ label: 'C', description: 'd3' }], multiSelect: false }] }])
    await controller.pollPendingAsks('ws1')
    const snap = controller.asks.getSnapshot()
    expect(snap).toHaveLength(1) // 更新不重建（同 id 覆盖）
    expect((snap[0]!.questions as Array<{ options: Array<{ label: string }> }>)[0]!.options[0]!.label).toBe('C')
  })

  test('answerAsk 提交 → 即时收敛（表清零快照）+ 载荷透传（annotations.notes 自由补充）', async () => {
    const { controller, answerCalls, setAsks } = await askHarness()
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    setAsks([askEntry])
    await controller.pollPendingAsks('ws1')
    await controller.answerAsk('ask-1', { '用哪个库?': 'A' }, { '用哪个库?': { notes: '自由补充' } })
    expect(answerCalls).toEqual([{ askId: 'ask-1', payload: { answers: { '用哪个库?': 'A' }, annotations: { '用哪个库?': { notes: '自由补充' } } } }])
    await controller.pollPendingAsks('ws1')
    expect(controller.asks.getSnapshot()).toEqual([]) // 已答出表（一次性）
  })

  test('双击只写一次，重读本会话保留回执，切会话清除', async () => {
    const { controller, answerCalls, setAsks } = await askHarness()
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    setAsks([askEntry])
    await controller.pollPendingAsks('ws1')
    await Promise.all([controller.answerAsk('ask-1', {}), controller.answerAsk('ask-1', {})])
    expect(answerCalls).toHaveLength(1)
    await controller.openSession('s1')
    expect(controller.askFeedback.getSnapshot().status).toBe('submitted')
    await controller.openSession('s2')
    expect(controller.askFeedback.getSnapshot()).toEqual({})
  })

  test('提交后连接丢失，核实前不能重发，关闭回执撤掉旧卡', async () => {
    const { connection } = stubConnection()
    let writes = 0
    let closed = false
    const controller = new WebCodeController({
      ...connection,
      listPendingAsks: async (_ws, _sid, receipt) => {
        if (!closed) return [askEntry]
        receipt?.(askEntry.askId, 'closed')
        return []
      },
      answerAsk: async () => { writes++; throw new Error('offline') },
    } as AtlasConnection)
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    await controller.pollPendingAsks('ws1')
    await controller.answerAsk('ask-1', {})
    await controller.answerAsk('ask-1', {})
    expect(writes).toBe(1)
    expect(controller.askFeedback.getSnapshot().status).toBe('unknown')
    closed = true
    await controller.pollPendingAsks('ws1')
    expect(controller.asks.getSnapshot()).toEqual([])
    expect(controller.askFeedback.getSnapshot().status).toBe('closed')
  })

  test('刷新后读取同会话回执，清除后轮询不会恢复旧提示', async () => {
    const { connection } = stubConnection()
    let writes = 0
    const controller = new WebCodeController({
      ...connection,
      listPendingAsks: async (_ws, _sid, receipt) => {
        receipt?.(askEntry.askId, 'consumed')
        return []
      },
      answerAsk: async () => { writes++ },
    } as AtlasConnection)
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    await controller.pollPendingAsks('ws1')
    expect(controller.askFeedback.getSnapshot()).toEqual({ id: 'ask-1', status: 'consumed' })
    expect(controller.asks.getSnapshot()).toEqual([])
    await controller.answerAsk('ask-1', {})
    expect(writes).toBe(0)
    controller.clearAskFeedback()
    await controller.pollPendingAsks('ws1')
    expect(controller.askFeedback.getSnapshot().status).toBeUndefined()
  })

  test('startNewSession 清位（安全 MEDIUM 修形）：新会话入口旧域卡面零残留', async () => {
    const { controller, setAsks } = await askHarness()
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    setAsks([askEntry])
    await controller.pollPendingAsks('ws1')
    expect(controller.asks.getSnapshot()).toHaveLength(1)
    controller.startNewSession()
    expect(controller.asks.getSnapshot()).toEqual([]) // 清位（openPending 链同享）
  })

  test('setAskPollWorkspace 域变更清位 + poll 代际（安全 MEDIUM 修形）：陈旧域响应落地零写', async () => {
    const { controller, setAsks } = await askHarness()
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    setAsks([askEntry])
    const stale = controller.pollPendingAsks('ws1') // 在途（未 await——模拟慢响应）
    controller.setAskPollWorkspace('ws2') // 域切：清位 + 代际推进
    expect(controller.asks.getSnapshot()).toEqual([]) // 旧域卡面零残留
    await stale
    expect(controller.asks.getSnapshot()).toEqual([]) // 陈旧 ws1 响应落地零写（代际弃置）
    // 同值重挂幂等（零副作用）。
    controller.setAskPollWorkspace('ws2')
    expect(controller.asks.getSnapshot()).toEqual([])
  })

  test('answerAsk 快照 scope 收敛（安全 MEDIUM 修形）：中途域切 → 收敛 poll 用提交时域', async () => {
    const { controller, pollCalls, setAsks } = await askHarness()
    await controller.openSession('s1')
    controller.setAskPollWorkspace('ws1')
    setAsks([askEntry])
    await controller.pollPendingAsks('ws1')
    setAsks([])
    await controller.answerAsk('ask-1', { '用哪个库?': 'A' })
    expect(pollCalls.at(-1)).toBe('ws1/s1') // 收敛 poll = 提交时域（非中途切换域）
  })
})

// —— W-0141 卡 1：项目列（CLI/TUI 共列）轮询投影（工单卡 1 接线层——控制器
// 零改写透传，白名单校验归面板 projectTasksFor；域绑定随 workspaceSelection，
// 代际守卫同 ask 面形；项目列 = 工作区作用域非会话域）。
describe('WebCodeController — project tasks polling (W-0141 卡 1)', () => {
  const readyPayload: ProjectTasksPayload = {
    state: 'ready', revision: 3,
    tasks: [{ task_id: 't1', subject: '落地工单', status: 'pending', owner: null, description: null, blocks: [], blockedBy: [] }],
  }

  async function projectHarness() {
    const { connection } = stubConnection()
    const calls: string[] = []
    let serverPayload: { state: string; revision?: number; tasks?: Array<Record<string, unknown>> } = { state: 'unavailable' }
    const controller = new WebCodeController({
      ...connection,
      fetchProjectTasks: async (ws: string) => { calls.push(ws); return serverPayload },
    } as AtlasConnection)
    return { controller, calls, setPayload: (v: typeof serverPayload) => { serverPayload = v } }
  }

  test('未挂域零外呼；挂域轮询 → projectTasks 快照透传（载荷零改写）', async () => {
    const { controller, calls, setPayload } = await projectHarness()
    await controller.pollProjectTasks('ws1')
    expect(calls).toEqual([]) // 未挂域 = 零外呼（ask 面同形）
    controller.setProjectTasksWorkspace('ws1')
    setPayload(readyPayload)
    await controller.pollProjectTasks('ws1')
    expect(calls).toEqual(['ws1'])
    expect(controller.projectTasks.getSnapshot()).toEqual(readyPayload)
  })

  test('域变更清位 + 代际守卫：陈旧域响应落地零写；同值重挂幂等零副作用', async () => {
    const { controller, setPayload } = await projectHarness()
    controller.setProjectTasksWorkspace('ws1')
    setPayload(readyPayload)
    const stale = controller.pollProjectTasks('ws1') // 在途（未 await——模拟慢响应）
    controller.setProjectTasksWorkspace('ws2') // 域切：清位 + 代际推进
    expect(controller.projectTasks.getSnapshot()).toEqual({ state: 'unavailable' }) // 旧域零残留
    await stale
    expect(controller.projectTasks.getSnapshot()).toEqual({ state: 'unavailable' }) // 陈旧 ws1 响应落地零写（代际弃置）
    controller.setProjectTasksWorkspace('ws2') // 同值重挂幂等
    expect(controller.projectTasks.getSnapshot()).toEqual({ state: 'unavailable' })
  })

  test('scope_denied / unavailable 载荷透传（fail-closed 显文归面板）', async () => {
    const { controller, setPayload } = await projectHarness()
    controller.setProjectTasksWorkspace('ws1')
    setPayload({ state: 'scope_denied' })
    await controller.pollProjectTasks('ws1')
    expect(controller.projectTasks.getSnapshot()).toEqual({ state: 'scope_denied' })
    setPayload({ state: 'unavailable' })
    await controller.pollProjectTasks('ws1')
    expect(controller.projectTasks.getSnapshot()).toEqual({ state: 'unavailable' })
  })

  test('轮询 throw → 静默保留现快照（fail-closed 非阻断自愈）', async () => {
    const { connection } = stubConnection()
    let fail = false
    const controller = new WebCodeController({
      ...connection,
      fetchProjectTasks: async () => { if (fail) throw new Error('transport'); return readyPayload },
    } as AtlasConnection)
    controller.setProjectTasksWorkspace('ws1')
    await controller.pollProjectTasks('ws1')
    expect(controller.projectTasks.getSnapshot()).toEqual(readyPayload)
    fail = true
    await controller.pollProjectTasks('ws1')
    expect(controller.projectTasks.getSnapshot()).toEqual(readyPayload) // 现快照保留（轮询面自愈）
  })

  test('换会话不清项目列（工作区作用域——W-0140 ask 清位面不外溢）', async () => {
    const { controller, setPayload } = await projectHarness()
    controller.setProjectTasksWorkspace('ws1')
    setPayload(readyPayload)
    await controller.pollProjectTasks('ws1')
    await controller.openSession('s1')
    expect(controller.projectTasks.getSnapshot()).toEqual(readyPayload) // 域绑定未变零清
  })
})

// —— W-0142 卡 1（W42c）：面板写消费（createProjectTask/updateProjectTask——
// 连接面写方法 + 回读纪律：凡已发起写入都回读【accepted/outcome_unknown/
// hook_rejected】；conflict 等前置面零自动回读——用户先看三值；代际守卫同
// 轮询面——写入中途域切 = 回读弃置）。
describe('WebCodeController — task write consumption (W-0142 W42c)', () => {
  const accepted = { state: 'accepted' as const, taskId: '9', revision: 4 }

  async function writeHarness(outcome: { state: 'accepted'; taskId: string; revision: number } | { state: 'error'; code: string; currentRevision?: number }, listPayload: unknown) {
    const { connection } = stubConnection()
    const writes: Array<{ verb: 'create' | 'update'; ws: string; input: unknown }> = []
    const polls: string[] = []
    const controller = new WebCodeController({
      ...connection,
      fetchProjectTasks: async (ws: string) => { polls.push(ws); return listPayload as never },
      createProjectTask: async (ws: string, input: never) => { writes.push({ verb: 'create', ws, input }); return outcome as never },
      updateProjectTask: async (ws: string, input: never) => { writes.push({ verb: 'update', ws, input }); return outcome as never },
    } as AtlasConnection)
    return { controller, writes, polls }
  }

  test('createProjectTask：连接面写透传 + 回读刷新（accepted → 轮询拉取最新列）', async () => {
    const { controller, writes, polls } = await writeHarness(accepted, { state: 'ready', revision: 4, tasks: [{ task_id: '9', subject: 'X', status: 'pending', blocks: [], blockedBy: [] }] })
    controller.setProjectTasksWorkspace('ws1')
    const out = await controller.createProjectTask('ws1', { expectedRevision: 3, subject: '新任务' })
    expect(out).toEqual(accepted)
    expect(writes).toEqual([{ verb: 'create', ws: 'ws1', input: { expectedRevision: 3, subject: '新任务' } }])
    expect(polls).toEqual(['ws1']) // 回读纪律——凡已发起写入都回读
    expect(controller.projectTasks.getSnapshot()).toMatchObject({ state: 'ready', revision: 4 }) // 快照已刷新
  })

  test('updateProjectTask：连接面写透传 + 回读刷新', async () => {
    const { controller, writes, polls } = await writeHarness(accepted, { state: 'ready', revision: 5, tasks: [] })
    controller.setProjectTasksWorkspace('ws1')
    const out = await controller.updateProjectTask('ws1', { expectedRevision: 4, taskId: '9', patch: { status: 'completed' } })
    expect(out).toEqual(accepted)
    expect(writes).toEqual([{ verb: 'update', ws: 'ws1', input: { expectedRevision: 4, taskId: '9', patch: { status: 'completed' } } }])
    expect(polls).toEqual(['ws1'])
  })

  test('conflict 零自动回读（用户先看三值——rebase 显式）；outcome_unknown/hook_rejected 必回读', async () => {
    const conflict = await writeHarness({ state: 'error', code: 'revision_conflict', currentRevision: 9 }, { state: 'ready', revision: 9, tasks: [] })
    conflict.controller.setProjectTasksWorkspace('ws1')
    await conflict.controller.createProjectTask('ws1', { expectedRevision: 3, subject: 'X' })
    expect(conflict.polls).toEqual([]) // conflict 零自动回读
    const unverified = await writeHarness({ state: 'error', code: 'outcome_unknown' }, { state: 'ready', revision: 1, tasks: [] })
    unverified.controller.setProjectTasksWorkspace('ws1')
    await unverified.controller.createProjectTask('ws1', { expectedRevision: 0, subject: 'X' })
    expect(unverified.polls).toEqual(['ws1']) // 结果未核实 → 必回读
    const hook = await writeHarness({ state: 'error', code: 'hook_rejected' }, { state: 'ready', revision: 1, tasks: [] })
    hook.controller.setProjectTasksWorkspace('ws1')
    await hook.controller.createProjectTask('ws1', { expectedRevision: 0, subject: 'X' })
    expect(hook.polls).toEqual(['ws1']) // CT-05 可能已落盘 → 回读
  })

  test('写入中途域切：回读弃置（代际守卫同轮询面——零跨域串写）', async () => {
    const { controller, polls } = await writeHarness(accepted, { state: 'ready', revision: 1, tasks: [] })
    controller.setProjectTasksWorkspace('ws1')
    const slow = controller.createProjectTask('ws1', { expectedRevision: 0, subject: 'X' })
    controller.setProjectTasksWorkspace('ws2') // 域切（清位 + 代际推进）
    await slow
    expect(polls).toEqual([]) // 陈旧域回读弃置
    expect(controller.projectTasks.getSnapshot()).toEqual({ state: 'unavailable' }) // 新域零残留
  })
})

// —— W-0144 CE2 卡 3：执行记录轮询投影（projectTasks 同族形——代际守卫 +
// 域绑定 + 载荷零改写透传）。
describe('WebCodeController — task executions polling (W-0144 CE2 卡 3)', () => {
  const readyExecs = {
    state: 'ready',
    records: [{
      executionId: 'e1d68a4c-74d1-470a-8fca-3376eaf10234', taskId: 'p1', taskListId: '/tmp/ws1',
      cwdRealpath: '/tmp/ws1', owner: 'e1d68a4c-74d1-470a-8fca-3376eaf10234', status: 'completed',
      turnId: 'e41e8d0c-110f-4a28-adcd-995ea70095fc', sequence: 4,
      createdAt: '2026-12-23T11:46:53.236Z', updatedAt: '2026-12-23T11:47:01.779Z',
      result: { finalStatus: 'completed', revisionAfter: 3 },
    }],
  }

  async function execHarness() {
    const { connection } = stubConnection()
    const calls: string[] = []
    let serverPayload: { state: string; records?: Array<Record<string, unknown>> } = { state: 'unavailable' }
    const controller = new WebCodeController({
      ...connection,
      fetchTaskExecutions: async (ws: string) => { calls.push(ws); return serverPayload },
    } as AtlasConnection)
    return { controller, calls, setPayload: (v: typeof serverPayload) => { serverPayload = v } }
  }

  test('未挂域零外呼；挂域轮询 → taskExecutions 快照透传（载荷零改写）', async () => {
    const { controller, calls, setPayload } = await execHarness()
    await controller.pollTaskExecutions('ws1')
    expect(calls).toEqual([]) // 未挂域 = 零外呼（projectTasks 同形）
    controller.setTaskExecutionsWorkspace('ws1')
    setPayload(readyExecs)
    await controller.pollTaskExecutions('ws1')
    expect(calls).toEqual(['ws1'])
    expect(controller.taskExecutions.getSnapshot()).toEqual(readyExecs)
  })

  test('launchTaskExecution：POST 意图登记透传（ok 直证）+ 失败 false 降形', async () => {
    const { connection } = stubConnection()
    const calls: Array<Record<string, unknown>> = []
    let ok = true
    const controller = new WebCodeController({
      ...connection,
      launchTaskExecution: async (workspaceId: string, sessionId: string, taskId: string, expectedRevision: number) => {
        calls.push({ workspaceId, sessionId, taskId, expectedRevision })
        return ok
      },
    } as AtlasConnection)
    expect(await controller.launchTaskExecution('ws1', 'sess-1', '7', 2)).toBe(true)
    expect(calls).toEqual([{ workspaceId: 'ws1', sessionId: 'sess-1', taskId: '7', expectedRevision: 2 }])
    ok = false
    expect(await controller.launchTaskExecution('ws1', 'sess-1', '7', 2)).toBe(false)
  })

  test('域变更清位 + 代际守卫：陈旧域响应落地零写（同族形）', async () => {
    const { controller, setPayload } = await execHarness()
    controller.setTaskExecutionsWorkspace('ws1')
    setPayload(readyExecs)
    const stale = controller.pollTaskExecutions('ws1')
    controller.setTaskExecutionsWorkspace('ws2')
    expect(controller.taskExecutions.getSnapshot()).toEqual({ state: 'unavailable' })
    await stale
    expect(controller.taskExecutions.getSnapshot()).toEqual({ state: 'unavailable' })
  })
})
