// W-0142 卡 1（W42c）：web-connection 项目任务写 face——createProjectTask /
// updateProjectTask 双方法（POST /execution/tasks-create|tasks-update）。
// 判别类型 TaskWriteOutcome（accepted / error+code+currentRevision?）；
// **写安全降形**：transport 失败/非 JSON/形缺 → outcome_unknown（已发起不确
// 定——禁视作未写，SDD 回读纪律；与读面 unavailable 降形分立）。
import { describe, expect, test } from 'bun:test'
import { connect, type TaskWriteOutcome } from '../src/index'

function fetchStub(routes: Array<{ match: (url: string, init?: RequestInit) => boolean; respond: (url: string, init?: RequestInit) => Response }>): typeof fetch {
  return (async (input: unknown, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    const hit = routes.find(r => r.match(url, init))
    if (hit === undefined) throw new Error(`unexpected fetch: ${url}`)
    return hit.respond(url, init)
  }) as typeof fetch
}

const accepted: TaskWriteOutcome = { state: 'accepted', taskId: '7', revision: 4 }

describe('connection task write face (W-0142 W42c)', () => {
  test('createProjectTask：POST /execution/tasks-create body 透传 + 200 accepted 形', async () => {
    let seen: { url: string; init?: RequestInit } | null = null
    const conn = await connect({
      baseUrl: 'http://stub', credential: 'x',
      fetch: fetchStub([{
        match: u => u.includes('/execution/tasks-create'),
        respond: (url, init) => { seen = { url, init }; return Response.json(accepted) },
      }]),
    })
    const out = await conn.createProjectTask('ws-a', { expectedRevision: 0, subject: '补充空态', blockedBy: ['1', '2'] })
    expect(out).toEqual(accepted)
    const url = seen!.url; const init = seen!.init
    expect(url).toContain('/execution/tasks-create')
    expect((init as { method?: string }).method).toBe('POST')
    expect(JSON.parse((init as { body?: string }).body ?? '{}')).toEqual({ workspaceId: 'ws-a', expectedRevision: 0, subject: '补充空态', blockedBy: ['1', '2'] })
    expect((init as { headers?: Record<string, string> }).headers?.['content-type']).toBe('application/json')
  })

  test('updateProjectTask：POST /execution/tasks-update patch 透传 + 200 accepted 形', async () => {
    let seenBody = ''
    const conn = await connect({
      baseUrl: 'http://stub', credential: 'x',
      fetch: fetchStub([{
        match: u => u.includes('/execution/tasks-update'),
        respond: (_url, init) => { seenBody = (init as { body?: string }).body ?? ''; return Response.json({ state: 'accepted', taskId: '7', revision: 5 }) },
      }]),
    })
    const out = await conn.updateProjectTask('ws-a', { expectedRevision: 4, taskId: '7', patch: { status: 'completed' } })
    expect(out).toEqual({ state: 'accepted', taskId: '7', revision: 5 })
    expect(JSON.parse(seenBody)).toEqual({ workspaceId: 'ws-a', expectedRevision: 4, taskId: '7', patch: { status: 'completed' } })
  })

  test('失败体分态透传（409 conflict + currentRevision / 404 / 403 / 503 / 502）', async () => {
    for (const [status, body, expected] of [
      [409, { state: 'error', code: 'revision_conflict', currentRevision: 9 }, { state: 'error', code: 'revision_conflict', currentRevision: 9 }],
      [409, { state: 'error', code: 'hook_rejected' }, { state: 'error', code: 'hook_rejected' }],
      [404, { state: 'error', code: 'task_not_found' }, { state: 'error', code: 'task_not_found' }],
      [403, { state: 'error', code: 'scope_denied' }, { state: 'error', code: 'scope_denied' }],
      [503, { state: 'error', code: 'storage_error' }, { state: 'error', code: 'storage_error' }],
      [503, { state: 'error', code: 'unavailable' }, { state: 'error', code: 'unavailable' }],
      [502, { state: 'error', code: 'outcome_unknown' }, { state: 'error', code: 'outcome_unknown' }],
      [400, { state: 'error', code: 'invalid_request' }, { state: 'error', code: 'invalid_request' }],
    ] satisfies Array<[number, unknown, TaskWriteOutcome]>) {
      const conn = await connect({
        baseUrl: 'http://stub', credential: 'x',
        fetch: fetchStub([{ match: u => u.includes('/execution/tasks-create'), respond: () => Response.json(body as Record<string, unknown>, { status }) }]),
      })
      const out = await conn.createProjectTask('ws-a', { expectedRevision: 0, subject: 's' })
      expect(out, JSON.stringify(body)).toEqual(expected)
    }
  })

  test('写安全降形族：transport throw / 非 JSON / 形缺 / 未知错码 → outcome_unknown（禁视作未写）', async () => {
    const thrower = async (): Promise<Response> => { throw new Error('network down') }
    const connThrow = await connect({ baseUrl: 'http://stub', credential: 'x', fetch: thrower as unknown as typeof fetch })
    expect(await connThrow.createProjectTask('ws-a', { expectedRevision: 0, subject: 's' })).toEqual({ state: 'error', code: 'outcome_unknown' })
    for (const [status, body] of [
      [200, 'not json'], [200, { nope: 1 }], [200, { state: 'accepted' }], // 200 缺 taskId
      [500, 'garbage'], [409, { state: 'error', code: 'mystery' }], // 未知错码 fail-closed
    ] as Array<[number, unknown]>) {
      const conn = await connect({
        baseUrl: 'http://stub', credential: 'x',
        fetch: fetchStub([{ match: u => u.includes('/execution/tasks-create'), respond: () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }) }]),
      })
      expect(await conn.createProjectTask('ws-a', { expectedRevision: 0, subject: 's' }), JSON.stringify(body)).toEqual({ state: 'error', code: 'outcome_unknown' })
    }
  })

  test('接口形：双方法在 AtlasConnection 面（消费面编译锚）', async () => {
    const conn = await connect({ baseUrl: 'http://stub', credential: 'x', fetch: fetchStub([{ match: () => true, respond: () => Response.json(accepted) }]) })
    expect(typeof conn.createProjectTask).toBe('function')
    expect(typeof conn.updateProjectTask).toBe('function')
  })
})
