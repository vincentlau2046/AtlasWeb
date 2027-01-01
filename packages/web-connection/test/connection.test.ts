// T6-A Task 6: web-connection 契约腿（RED 先行）。
// fixture = 真 web-host（seeded transcript + LaunchAuth + HttpHost）+ connect()
// 真 HTTP/SSE 消费。判据 = plan Task 6 Step 1：
//   redeem → list/search/replay/follow 四面全断言；
//   Review Focus 1 = resetRequired 重连收敛腿；
//   Review Focus 4 = 切换 abort 竞态腿；
//   异常断流 = 有界 fail-closed 重连（fetch 注入腿）。
// fixture 经相对路径复用 web-host 包源（workspace 内源级复用，同 Task 2 先例）。
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOST = '127.0.0.1'
// port 0 动态解析（8941 固定值与 staticFace/redeemRoute 三方碰撞：并行排程
// 下双绑 → 互窜连接 ECONNRESET 假红——listen 后由 address() 回填）。
let PORT = 0

interface Fixture {
  base: string
  launchToken: string
  credential: string
  transcript: string
  fireAsk(workspaceId: string, sessionId: string, entry: {
    askId: string
    toolName: string
    questions: ReadonlyArray<Record<string, unknown>>
  }): void
  stop(): Promise<void>
}

// W-0139 卡 2：sessionModel 臂 fixture CLI（uuid → resolved / UUID_GONE →
// session_not_found rc0 形；其余非零退）。
const MODEL_UUID_OK = '11111111-1111-4111-8111-111111111111'
const MODEL_UUID_GONE = '22222222-2222-4222-8222-222222222222'
function writeModelFixtureCli(dir: string): string {
  const { mkdirSync } = require('node:fs') as typeof import('node:fs')
  const cfg = join(dir, 'cfg')
  mkdirSync(join(cfg, 'projects', '-tmp-conn-ws'), { recursive: true })
  // 修形（F4 裁 A）：臂 cwd = 定位工作区——fixture cfg 转录命中 MODEL_UUID_OK
  // （cwd = dir 真存在），MODEL_UUID_GONE 无转录 = 定位 miss 404 同形。
  writeFileSync(join(cfg, 'projects', '-tmp-conn-ws', `${MODEL_UUID_OK}.jsonl`), JSON.stringify({ type: 'user', cwd: dir }) + '\n')
  const fake = join(dir, 'atlas-fixture')
  writeFileSync(fake, `#!/usr/bin/env node
const i = process.argv.indexOf('--session-id');
const id = process.argv[i + 1];
if (id === '${MODEL_UUID_OK}') {
  process.stdout.write(JSON.stringify({ v: 1, session: { model: { status: 'resolved', ref: 'fixture-model', source: 'user' }, permission_mode: null } }));
  process.exit(0);
}
if (id === '${MODEL_UUID_GONE}') {
  process.stdout.write(JSON.stringify({ v: 1, error: 'session_not_found' }));
  process.exit(0);
}
process.exit(2);
`, { mode: 0o700 })
  return fake
}

async function startFixture(): Promise<Fixture> {
  const { createHttpHost } = await import('../../web-host/src/httpHost')
  const { createSessionHost } = await import('../../web-host/src/sessionHost')
  const { createLaunchAuth } = await import('../../web-host/src/auth')
  const dir = mkdtempSync(join(tmpdir(), 'atlasweb-conn-'))
  const transcript = join(dir, 'sess-1.jsonl')
  writeFileSync(transcript, [
    JSON.stringify({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-16T08:00:00.000Z', message: { role: 'user', content: 'hi' } }),
  ].join('\n') + '\n')
  const sessionHost = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }], sessionModel: { cliPath: writeModelFixtureCli(dir), configDir: join(dir, 'cfg') } })
  const auth = createLaunchAuth({ secret: 'connection-test-secret-32-bytes!' })
  const askResults: Array<'settled' | 'alreadyAnswered' | 'unknown'> = ['settled']
  const { createWorkspaceAuthorizer: mkAuth2 } = await import('../../web-host/src/execution/workspaceAuth')
  const wsAuth = mkAuth2()
  wsAuth.grantWorkspace('ws1', dir)
  let fireAsk: ((ws: string, sid: string, entry: { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>> }) => void) | undefined
  const server = createHttpHost({ sessionHost, auth, execution: {
    upstream: {
      onEvent: () => () => {},
      replaySince: () => { throw new Error('Unexpected fixture replay') },
      createSession: async () => { throw new Error('Unexpected fixture session creation') },
      reapAll: async () => {},
      handleCommand: async () => ({ type: 'turn.failed', v: 0, id: 'x', ts: 0, cursor: 'x', bind: { workspaceId: 'ws1', sessionId: 'sess-1' }, payload: { message: 'fixture command failed' } }),
      onAskRequests: (fn: typeof fireAsk) => { fireAsk = fn!; return () => {} },
      answerAsk: () => askResults.shift() ?? 'unknown',
    },
    workspaceAuth: wsAuth,
  } })
  await new Promise<void>(resolve => server.listen(0, HOST, resolve))
  PORT = (server.address() as { port: number }).port
  await sessionHost.start()
  // 双 token 分离：launchToken 留给适配器 redeem 腿（token 单次有效，预 redeem
  // 即重放 401——服务端设计行为）；credential 用独立 token 预换。
  const launchToken = auth.issueLaunchToken()
  const credential = auth.redeemLaunchToken(auth.issueLaunchToken())!
  return {
    base: `http://${HOST}:${PORT}`, launchToken, credential, transcript,
    fireAsk: (ws: string, sid: string, entry: { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>> }) => fireAsk?.(ws, sid, entry),
    async stop() {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await sessionHost.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

async function loadAdapter(): Promise<{ connect: (config: Record<string, unknown>) => Promise<AtlasConnectionStub> }> {
  return await import('../src/index.ts') as never
}

interface FollowHandleStub {
  events: AsyncIterable<{ kind: string }>
  abort(): void
  done: Promise<void>
}

interface AtlasConnectionStub {
  credential?: string
  listSessions(opts?: Record<string, unknown>): Promise<{ sessions: Array<Record<string, unknown>> }>
  searchSessions(query: string, opts?: Record<string, unknown>): Promise<{ results: Array<Record<string, unknown>> }>
  replaySession(sessionId: string, opts?: Record<string, unknown>): Promise<{ projection: Record<string, unknown> }>
  follow(sessionId: string, opts?: Record<string, unknown>): FollowHandleStub
  deleteSession(sessionId: string, opts?: Record<string, unknown>): Promise<void>
  renameSession(sessionId: string, title: string, opts?: Record<string, unknown>): Promise<void>
  close(): Promise<void>
}

/** 超时安全的事件收集：不悬挂（deadline 到即返回已收帧）。 */
async function collectKinds(handle: FollowHandleStub, max: number, ms: number): Promise<string[]> {
  const kinds: string[] = []
  const iter = handle.events[Symbol.asyncIterator]()
  while (kinds.length < max) {
    const r = await Promise.race([iter.next(), new Promise<'timeout'>(r2 => setTimeout(() => r2('timeout'), ms))])
    if (r === 'timeout' || r.done) break
    kinds.push(r.value.kind)
    if (r.value.kind === 'closed') break
  }
  return kinds
}

/** 超时安全的单事件读取（时序腿：追加前先等第一帧，不空等）。 */
async function nextEvent(iter: AsyncIterator<{ kind: string }>, ms: number): Promise<{ kind: string } | 'timeout' | 'done'> {
  const r = await Promise.race([iter.next(), new Promise<'timeout'>(r2 => setTimeout(() => r2('timeout'), ms))])
  if (r === 'timeout') return 'timeout'
  if (r.done) return 'done'
  return r.value
}

describe('web-connection: Atlas transport adapter (fixture host)', () => {
  let fixture: Fixture

  test('setup fixture', async () => {
    fixture = await startFixture()
  })

  test('redeem flow: launchToken → credential → list face returns seeded session', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, launchToken: fixture.launchToken })
    expect(typeof conn.credential).toBe('string')
    expect(conn.credential!.length).toBeGreaterThan(10)
    const list = await conn.listSessions()
    expect(list.sessions.length).toBe(1)
    // 载荷透传形（信封剥离后原样）；messageCount/title 属上游 runtime 数据语义
    // （该 seed 下实测 null，web-host 套件已覆盖）——适配器不虚构。
    expect(list.sessions[0]).toMatchObject({ sessionId: 'sess-1', scopeId: 'main', productId: 'atlascode' })
    await conn.close()
  })

  test('pre-shared credential path (Bearer): list + replay faces', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    const list = await conn.listSessions()
    expect(list.sessions[0]!.sessionId).toBe('sess-1')
    const replay = await conn.replaySession('sess-1')
    expect(replay.projection.semantics).toBe('persisted-effective-conversation')
    expect((replay.projection as { messages: Array<{ blocks: unknown[] }> }).messages[0]!.blocks[0]).toEqual({ kind: 'text', text: 'hi' }) // W-FC-5 注记：unknown 投影面消费侧显式建模
    await conn.close()
  })

  test('search face: hit + invalid query surfaced as AtlasConnectionError(invalidRequest)', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    const search = await conn.searchSessions('hi')
    expect(search.results.length).toBe(1)
    expect(search.results[0]).toMatchObject({ sessionId: 'sess-1', snippet: 'hi' })
    await expect(conn.searchSessions('')).rejects.toMatchObject({ code: 'invalidRequest' })
    await conn.close()
  })

  test('error envelopes surface as typed errors: unknown session replay → notFound', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    await expect(conn.replaySession('no-such-session')).rejects.toMatchObject({ code: 'notFound' })
    await conn.close()
  })

  test('follow face: baseline first, append → replacement convergence, abort releases', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    const handle = conn.follow('sess-1')
    const iter = handle.events[Symbol.asyncIterator]()
    const first = await nextEvent(iter, 5000)
    expect(first !== 'timeout' && first !== 'done' && first.kind).toBe('baseline')
    appendFileSync(fixture.transcript, JSON.stringify({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', timestamp: '2026-11-16T08:00:05.000Z', message: { role: 'assistant', content: 'hello' } }) + '\n')
    const second = await nextEvent(iter, 5000)
    expect(second !== 'timeout' && second !== 'done' && second.kind).toBe('replacement')
    handle.abort()
    await handle.done
    await conn.close()
  })

  test('Review Focus 1: bogus cursor → resetRequired → adapter reopens cursor-less → consumer converges on baseline', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    const handle = conn.follow('sess-1', { resumeCursor: 'bogus-cursor-value' })
    const iter = handle.events[Symbol.asyncIterator]()
    // 收敛形：resetRequired（协议帧，透传消费者）后同流续上 baseline（适配器自动无 cursor 重开）。
    const first = await nextEvent(iter, 5000)
    expect(first !== 'timeout' && first !== 'done' && first.kind).toBe('resetRequired')
    const second = await nextEvent(iter, 5000)
    expect(second !== 'timeout' && second !== 'done' && second.kind).toBe('baseline')
    handle.abort()
    await handle.done
    await conn.close()
  })

  test('Review Focus 4: switch abort race — superseded stream ends promptly, zero stale frames after abort', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    const handleA = conn.follow('sess-1')
    const iterA = handleA.events[Symbol.asyncIterator]()
    const firstA = await nextEvent(iterA, 5000)
    expect(firstA !== 'timeout' && firstA !== 'done' && firstA.kind).toBe('baseline')
    // 追加使一帧在途，随即 abort + 切换 B
    appendFileSync(fixture.transcript, JSON.stringify({ type: 'user', uuid: 'u2', parentUuid: 'a1', timestamp: '2026-11-16T08:00:10.000Z', message: { role: 'user', content: 'switch' } }) + '\n')
    handleA.abort()
    await handleA.done
    const handleB = conn.follow('sess-1')
    const kindsB = await collectKinds(handleB, 1, 5000)
    expect(kindsB).toEqual(['baseline'])
    // A 在 abort+done 之后零帧送达（竞态面：在途帧必须被代次守卫丢弃）——done 后
    // iterator 恒终态，next() 立即 {done:true}。
    const stale = await Promise.race([iterA.next(), new Promise<'none'>(r => setTimeout(() => r('none'), 500))])
    expect(stale === 'none' || stale.done === true).toBe(true)
    handleB.abort()
    await handleB.done
    await conn.close()
  })

  test('abnormal stream end → bounded fail-closed reconnect (fetch injection)', async () => {
    let calls = 0
    const sse = (frames: unknown[]): Response => new Response(
      frames.map(f => `data: ${JSON.stringify(f)}\n\n`).join(''),
      { headers: { 'content-type': 'text/event-stream' } },
    )
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      calls += 1
      if (String(input).includes('/follow')) {
        if (calls === 1) return new Response('data: {"kind":"baseline","baselineId":"x"}\n\ngarbage-end', { headers: { 'content-type': 'text/event-stream' } })
        return sse([{ kind: 'baseline', baselineId: 'y' }, { kind: 'closed' }])
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s')
    // 第一流异常终止（无 closed）→ 重连 → 第二流 baseline + closed 成对终态
    const kinds = await collectKinds(handle, 5, 5000)
    expect(kinds).toEqual(['baseline', 'baseline', 'closed'])
    expect(calls).toBe(2)
    await conn.close()
  })

  test('give-up after budget: synthesized error → closed terminal pair', async () => {
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      if (String(input).includes('/follow')) {
        return new Response('data: {"kind":"baseline","baselineId":"x"}\n\n', { headers: { 'content-type': 'text/event-stream' } })
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5, maxReconnects: 1 })
    const handle = conn.follow('s')
    const kinds = await collectKinds(handle, 5, 5000)
    expect(kinds).toEqual(['baseline', 'baseline', 'error', 'closed'])
    await conn.close()
  })

  test('A4: abnormal reconnect resumes from the last event cursor (有效 cursor 续接)', async () => {
    const urls: string[] = []
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      const url = String(input)
      if (url.includes('/follow')) {
        urls.push(url)
        if (urls.length === 1) {
          // baseline 携 cursor 后流异常终止（无 closed）→ 适配器应持 cursor 续接。
          return new Response('data: {"kind":"baseline","cursor":"c-live-1"}\n\n', { headers: { 'content-type': 'text/event-stream' } })
        }
        return new Response('data: {"kind":"baseline","cursor":"c-live-2"}\n\ndata: {"kind":"closed"}\n\n', { headers: { 'content-type': 'text/event-stream' } })
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s')
    const kinds = await collectKinds(handle, 5, 5000)
    expect(kinds).toEqual(['baseline', 'baseline', 'closed'])
    // 第二次连接必须携带第一流交付的 cursor（增量续接，非无 cursor 全量重放）。
    expect(urls[1]).toContain('cursor=c-live-1')
    await conn.close()
  })

  test('A4: resetRequired clears the captured cursor (失效 cursor 不复用)', async () => {
    const urls: string[] = []
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      const url = String(input)
      if (url.includes('/follow')) {
        urls.push(url)
        if (urls.length === 1) {
          return new Response(
            'data: {"kind":"baseline","cursor":"c-stale"}\n\ndata: {"kind":"resetRequired","reason":"cursor expired"}\n\n',
            { headers: { 'content-type': 'text/event-stream' } },
          )
        }
        return new Response('data: {"kind":"baseline","cursor":"c-fresh"}\n\ndata: {"kind":"closed"}\n\n', { headers: { 'content-type': 'text/event-stream' } })
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s')
    const kinds = await collectKinds(handle, 5, 5000)
    // resetRequired 后立即无 cursor 重开 → 新 baseline → closed。
    expect(kinds).toEqual(['baseline', 'resetRequired', 'baseline', 'closed'])
    expect(urls[1]).not.toContain('cursor=')
    await conn.close()
  })

  test('A4: in-stream re-baseline after resetRequired is drained from the buffered chunk (同帧滞留不悬挂)', async () => {
    // 服务端契约（web-session-runtime issueBaseline）：失效 cursor → resetRequired
    // 后**同一条流**紧跟新 baseline（不结束流、不依赖客户端重开）。当两帧落在
    // 同一 chunk 时，适配器不得把已缓冲的 baseline 滞留到下一次 read（SSE 长连
    // 下一次 read 永不就绪 → 悬挂）。
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const frames = 'data: {"kind":"baseline","cursor":"c-stale"}\n\n'
          + 'data: {"kind":"resetRequired","reason":"cursor expired"}\n\n'
          + 'data: {"kind":"baseline","cursor":"c-fresh"}\n\n'
        controller.enqueue(new TextEncoder().encode(frames))
        // 流保持开放（不 close）——真服务端在 baseline 后继续挂流等新事件。
      },
    })
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      if (String(input).includes('/follow')) {
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s')
    const kinds = await collectKinds(handle, 3, 1500)
    // resetRequired 透传 + 同流新 baseline 直达消费者（无重开请求亦恢复）。
    expect(kinds).toEqual(['baseline', 'resetRequired', 'baseline'])
    handle.abort()
    await handle.done
    await conn.close()
  })

  test('A4: handle exposes a connection state face (connecting/live/reconnecting/ended)', async () => {
    let calls = 0
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      calls += 1
      if (String(input).includes('/follow')) {
        if (calls === 1) return Promise.reject(new Error('boom'))
        return new Response('data: {"kind":"baseline","cursor":"c"}\n\ndata: {"kind":"closed"}\n\n', { headers: { 'content-type': 'text/event-stream' } })
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s') as FollowHandleStub & { state?: { getSnapshot(): string; subscribe(fn: () => void): () => void } }
    expect(handle.state).toBeDefined()
    const seen: string[] = []
    const push = (): void => {
      const s = handle.state!.getSnapshot()
      if (seen[seen.length - 1] !== s) seen.push(s)
    }
    const unsub = handle.state!.subscribe(push)
    push()
    const kinds = await collectKinds(handle, 5, 5000)
    expect(kinds).toEqual(['baseline', 'closed'])
    // 消费侧停在 closed yield 上（generator 未走完 finally）→ abort 驱动终态。
    handle.abort()
    await handle.done
    push()
    unsub()
    // 状态轨迹：connecting（初始）→ reconnecting（首次连接失败重试中）→
    // live（流就绪）→ ended（closed 终态）。
    expect(seen).toEqual(['connecting', 'reconnecting', 'live', 'ended'])
    await conn.close()
  })

  test('A4-final: per-response decoder — 前一响应末尾的截断 UTF-8 不得污染下一响应首帧', async () => {
    // 响应 1 以截断的多字节序列收尾（'你' = E4 BD A0 只给前 2 字节）——
    // decoder 跨响应复用时残留字节进入响应 2 的解码：U+FFFD 前缀与
    // 'data:' 同行 → startsWith('data:') 不中 → replacement 帧被跳过
    // （有效 cursor 续接不保证重发 baseline → 读者停在旧内容上）。
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder()
        controller.enqueue(enc.encode('data: {"kind":"baseline","cursor":"c1"}\n\n'))
        controller.enqueue(new Uint8Array([0xe4, 0xbd]))
        controller.close()
      },
    })
    let calls = 0
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      calls += 1
      if (String(input).includes('/follow')) {
        if (calls === 1) return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
        return new Response(
          'data: {"kind":"replacement","cursor":"c2"}\n\ndata: {"kind":"closed"}\n\n',
          { headers: { 'content-type': 'text/event-stream' } },
        )
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s')
    const kinds = await collectKinds(handle, 5, 5000)
    expect(kinds).toEqual(['baseline', 'replacement', 'closed'])
    expect(calls).toBe(2)
    await conn.close()
  })

  test('A4-final: 开放流内连续 resetRequired 即走有界重连（预算在 EOF 前生效）', async () => {
    // 服务端收敛形失效（reset 后不跟新 baseline 反而再 reset）：同流环路
    // 必须在 EOF 前退出——旧形只写 outcome 继续解析，预算等 EOF 才执行。
    let calls = 0
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(
          'data: {"kind":"baseline","cursor":"c1"}\n\n'
          + 'data: {"kind":"resetRequired","reason":"expired"}\n\n'
          + 'data: {"kind":"resetRequired","reason":"expired again"}\n\n',
        ))
        // 流保持开放——旧形在此悬挂（read 永不就绪，预算永不触达）。
      },
    })
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      calls += 1
      if (String(input).includes('/follow')) {
        if (calls === 1) return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
        return new Response('data: {"kind":"baseline","cursor":"c2"}\n\ndata: {"kind":"closed"}\n\n', { headers: { 'content-type': 'text/event-stream' } })
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s')
    const kinds = await collectKinds(handle, 6, 3000)
    expect(kinds).toEqual(['baseline', 'resetRequired', 'resetRequired', 'baseline', 'closed'])
    expect(calls).toBe(2)
    await conn.close()
  })

  test('A4-final: resetRequired→baseline→EOF 走预算重连（正常帧不得保留免预算重开形）', async () => {
    // 一次合法同流重建（reset→新 baseline）后流 EOF：这是普通异常断流，
    // 必须受重连预算约束——旧形 outcome='reset' 未被正常帧清除，EOF 后
    // 免预算重开（可被 baseline→EOF 服务端行为打穿成无退避死循环）。
    let calls = 0
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      calls += 1
      if (String(input).includes('/follow')) {
        return new Response(
          'data: {"kind":"baseline","cursor":"c-stale"}\n\n'
          + 'data: {"kind":"resetRequired","reason":"expired"}\n\n'
          + 'data: {"kind":"baseline","cursor":"c-fresh"}\n\n',
          { headers: { 'content-type': 'text/event-stream' } },
        )
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5, maxReconnects: 0 })
    const handle = conn.follow('s')
    const kinds = await collectKinds(handle, 6, 3000)
    expect(kinds).toEqual(['baseline', 'resetRequired', 'baseline', 'error', 'closed'])
    expect(calls).toBe(1)
    await conn.close()
  })

  test('A4-final: abort 后缓冲帧不再交付（done 后 iterator 恒终态）', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(
          'data: {"kind":"baseline","cursor":"c1"}\n\ndata: {"kind":"resetRequired","reason":"x"}\n\n',
        ))
      },
    })
    const injectedFetch = (async (input: string | URL | Request): Promise<Response> => {
      if (String(input).includes('/follow')) {
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
      }
      return fetch(input)
    }) as typeof fetch
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: 'http://127.0.0.1:1', credential: 'unused', fetch: injectedFetch, backoffMs: 5 })
    const handle = conn.follow('s')
    // 同一 iterator：collectKinds 内部新建 generator 会绕开悬挂点（每次
    // [Symbol.asyncIterator]() 都是新 generator，aborted 顶检即终态）。
    const iter = handle.events[Symbol.asyncIterator]()
    const first = await nextEvent(iter, 3000)
    expect(first !== 'timeout' && first !== 'done' && first.kind).toBe('baseline')
    handle.abort()
    await handle.done
    // abort + done 之后：同 chunk 已缓冲的 resetRequired 不得再交付
    // （旧形 resetRequired 分支 yield 前无 aborted 检查 → 悬挂恢复后漏帧）。
    const stale = await nextEvent(iter, 500)
    expect(stale === 'done' || stale === 'timeout').toBe(true)
    await conn.close()
  })

  test('no credential source → connect rejects', async () => {
    const { connect } = await loadAdapter()
    await expect(connect({ baseUrl: fixture.base })).rejects.toThrow(/credential/)
  })

  // —— W-USE-2 T2（S2/S3）：deleteSession / renameSession（真 wire 腿）。
  test('renameSession → list 显示新标题；空题 → invalidRequest（先删腿执行）', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    await conn.renameSession('sess-1', '新标题')
    const list = await conn.listSessions()
    expect(list.sessions[0]!.title).toBe('新标题')
    await expect(conn.renameSession('sess-1', '')).rejects.toMatchObject({ code: 'invalidRequest' })
    await conn.close()
  })

  test('deleteSession → list/search 即时消失 + replay 仍可达（数据在，仅列表隐）', async () => {
    const { connect } = await loadAdapter()
    const conn = await connect({ baseUrl: fixture.base, credential: fixture.credential })
    await conn.deleteSession('sess-1')
    const list = await conn.listSessions()
    expect(list.sessions).toHaveLength(0)
    const search = await conn.searchSessions('hi')
    expect(search.results).toHaveLength(0)
    const replay = await conn.replaySession('sess-1')
    expect(replay.projection.semantics).toBe('persisted-effective-conversation')
    await conn.close()
  })

  test('teardown fixture', async () => {
    await fixture.stop()
  })
})

// —— W-SIDE-1 T1：getSidebarState/setPinned（connection 加性方法；URL 携
// scopeId 同形——v1.1 建议 1：`ui/sidebar?scopeId=` / `sessions/<id>/pin?scopeId=`）。
describe('connection sidebar face (W-SIDE-1 T1)', () => {
  test('getSidebarState → {pins,groups} 形；setPinned → host 侧在列（round-trip）', async () => {
    const fixture = await startFixture()
    try {
      const { connect } = await loadAdapter()
      const conn = (await connect({ baseUrl: fixture.base, credential: fixture.credential })) as AtlasConnectionStub & {
        getSidebarState(opts?: Record<string, unknown>): Promise<{ pins: Array<{ sessionId: string; pinnedAt: string }>; groups: unknown[] }>
        setPinned(sessionId: string, pinned: boolean, opts?: Record<string, unknown>): Promise<void>
      }
      const empty = await conn.getSidebarState()
      expect(empty.pins).toEqual([])
      expect(empty.groups).toEqual([])
      await conn.setPinned('sess-1', true)
      const pinned = await conn.getSidebarState()
      expect(pinned.pins.map(p => p.sessionId)).toEqual(['sess-1'])
      expect(Number.isNaN(Date.parse(pinned.pins[0]!.pinnedAt))).toBe(false)
      await conn.setPinned('sess-1', false)
      expect((await conn.getSidebarState()).pins).toEqual([])
    } finally {
      await fixture.stop()
    }
  })
})

// —— W-SIDE-1 T2：createGroup/renameGroup/deleteGroup/setSessionGroup
// （connection 加性 4 法；URL 携 scopeId 同形——v1.1 建议 1）。
describe('connection group face (W-SIDE-1 T2)', () => {
  test('create→set→sidebar groups 在列→rename→set null 移出→delete（round-trip）', async () => {
    const fixture = await startFixture()
    try {
      const { connect } = await loadAdapter()
      const conn = (await connect({ baseUrl: fixture.base, credential: fixture.credential })) as AtlasConnectionStub & {
        getSidebarState(opts?: Record<string, unknown>): Promise<{ pins: unknown[]; groups: Array<{ groupId: string; title: string; members: string[] }> }>
        createGroup(title: string, opts?: Record<string, unknown>): Promise<{ groupId: string }>
        renameGroup(groupId: string, title: string, opts?: Record<string, unknown>): Promise<void>
        deleteGroup(groupId: string, opts?: Record<string, unknown>): Promise<void>
        setSessionGroup(sessionId: string, groupId: string | null, opts?: Record<string, unknown>): Promise<void>
      }
      const { groupId } = await conn.createGroup('项目')
      expect(groupId).toMatch(/^g-\d+-[a-z0-9]{6}$/)
      await conn.setSessionGroup('sess-1', groupId)
      expect((await conn.getSidebarState()).groups[0]!.members).toEqual(['sess-1'])
      await conn.renameGroup(groupId, '新项目')
      expect((await conn.getSidebarState()).groups[0]!.title).toBe('新项目')
      await conn.setSessionGroup('sess-1', null)
      expect((await conn.getSidebarState()).groups[0]!.members).toEqual([])
      await conn.deleteGroup(groupId)
      expect((await conn.getSidebarState()).groups).toEqual([])
    } finally {
      await fixture.stop()
    }
  })
})

// —— W-0139 卡 2：getSessionModel（G2 会话持久态只读投影消费；ready 透传 +
// session_not_found → 404 AtlasConnectionError——跨域并入防存在性探针）。
describe('connection sessionModel face (W-0139 卡 2)', () => {
  test('ready → model 透传（零改写）；session_not_found → AtlasConnectionError 404', async () => {
    const fixture = await startFixture()
    try {
      const { connect } = await loadAdapter()
      const conn = (await connect({ baseUrl: fixture.base, credential: fixture.credential })) as AtlasConnectionStub & {
        getSessionModel(sessionId: string, opts?: Record<string, unknown>): Promise<{
          model: { status: string; ref?: string; source?: string; reasonCode?: string } | null
          session: Record<string, unknown> | null
        }>
      }
      const ok = await conn.getSessionModel(MODEL_UUID_OK)
      expect(ok.model).toEqual({ status: 'resolved', ref: 'fixture-model', source: 'user' })
      let status = 0
      let code = ''
      try { await conn.getSessionModel(MODEL_UUID_GONE) } catch (e) {
        status = (e as { status?: number }).status ?? 0
        code = (e as { code?: string }).code ?? ''
      }
      expect(status).toBe(404)
      expect(code).toBe('sessionNotFound')
    } finally {
      await fixture.stop()
    }
  })
})

// —— W-0140 卡 1：AC-06 答案通道客户端（GET /execution/asks 轮询投影 +
// POST /execution/asks/:askId/answers 提交——裸 JSON 族；分态错误面）。
describe('connection ask face (W-0140 卡 1)', () => {
  test('listPendingAsks 投影 + answerAsk 提交（settled）+ 一次性 409 错误面 + miss 零委派 404', async () => {
    const fixture = await startFixture()
    try {
      const { connect } = await loadAdapter()
      const conn = (await connect({ baseUrl: fixture.base, credential: fixture.credential })) as AtlasConnectionStub & {
        listPendingAsks(workspaceId: string, sessionId: string): Promise<Array<{ askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>> }>>
        answerAsk(workspaceId: string, sessionId: string, askId: string, payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> }): Promise<void>
      }
      expect(await conn.listPendingAsks('ws1', MODEL_UUID_OK)).toEqual([])
      // 域内正道：fire 活 ask（安全修形——miss 不再委派 upstream，分态须活 ask 驱动）。
      fixture.fireAsk('ws1', MODEL_UUID_OK, { askId: 'ask-live', toolName: 'AskUserQuestion', questions: [{ question: 'q', header: 'h', options: [{ label: 'A' }], multiSelect: false }] })
      expect((await conn.listPendingAsks('ws1', MODEL_UUID_OK)).map(a => a.askId)).toEqual(['ask-live'])
      await conn.answerAsk('ws1', MODEL_UUID_OK, 'ask-live', { answers: { q: 'a' } }) // settled
      let status = 0
      let code = ''
      try { await conn.answerAsk('ws1', MODEL_UUID_OK, 'ask-live', { answers: { q: 'b' } }) } catch (e) {
        status = (e as { status?: number }).status ?? 0
        code = (e as { code?: string }).code ?? ''
      }
      expect(status).toBe(409) // tombstone 一次性（routes 层零委派）
      expect(code).toBe('alreadyAnswered')
      try { await conn.answerAsk('ws1', MODEL_UUID_OK, 'ask-never', { answers: { q: 'x' } }) } catch (e) {
        status = (e as { status?: number }).status ?? 0
        code = (e as { code?: string }).code ?? ''
      }
      expect(status).toBe(404) // miss 零委派 unknown（安全 HIGH 修形）
      expect(code).toBe('sessionNotFound')
    } finally { await fixture.stop() }
  })
})
