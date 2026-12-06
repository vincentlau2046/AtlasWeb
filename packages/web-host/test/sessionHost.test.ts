import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// G1 host 骨架判据（S0 总约 §4）：
// 1. scopes 必显式注入；缺省/空 → fail-closed（无默认 HOME 回落）；
// 2. scopeId/storageDir 逐项校验（非空 id、绝对路径）；
// 3. 生命周期委托 runtime：start 后可用、close 幂等、close 后拒绝；
// 4. 零全局 env 读取、零产品目录直读（构造期不触 fs 的产品探测面）。
describe('createSessionHost (G1 skeleton)', () => {
  const fakeEngine = {
    loadTranscriptFull: async () => ({ messages: new Map(), leafUuids: new Set() }),
    buildConversationChain: () => [],
  } as unknown as import('@atlaswork/atlascode/web-session-runtime').ReadonlySessionEngine // W-FC-5 注记：fake 宽形收窄（测试零消费实参/元素型宽化），零运行时变更

  test('fails closed on missing/empty scopes without HOME fallback', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    for (const bad of [undefined, []]) {
      let threw = false
      try {
        createSessionHost({ productId: 'atlascode', scopes: bad as never, engine: fakeEngine })
      } catch {
        threw = true
      }
      expect(threw).toBe(true)
    }
  })

  test('rejects invalid scope entries (empty id, relative path)', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const cases = [
      [{ scopeId: '', storageDir: '/tmp/x' }],
      [{ scopeId: 'a', storageDir: 'relative/path' }],
      [{ scopeId: 'a', storageDir: '/tmp/x' }, { scopeId: 'a', storageDir: '/tmp/y' }], // 重复 id
    ]
    for (const scopes of cases) {
      let threw = false
      try {
        createSessionHost({ productId: 'atlascode', scopes, engine: fakeEngine })
      } catch {
        threw = true
      }
      expect(threw).toBe(true)
    }
  })

  test('delegates lifecycle to runtime: start → list OK, close idempotent, post-close reject', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const { mkdtempSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-host-'))
    try {
      const host = createSessionHost({
        productId: 'atlascode',
        scopes: [{ scopeId: 'demo', storageDir: dir }],
        engine: fakeEngine,
      })
      try {
        await host.listSessions({ scopeId: 'demo' })
        throw new Error('pre-start must reject')
      } catch (error) {
        expect(String((error as Error).message)).toContain('not started')
      }
      await host.start()
      const list = await host.listSessions({ scopeId: 'demo' })
      expect(Array.isArray(list.sessions)).toBe(true)
      try {
        await host.listSessions({ scopeId: 'other' })
        throw new Error('unmapped scope must reject')
      } catch (error) {
        expect((error as { code?: string }).code).toBe('scopeDenied')
      }
      await host.close()
      await host.close() // 幂等
      try {
        await host.listSessions({ scopeId: 'demo' })
        throw new Error('post-close must reject')
      } catch (error) {
        expect(String((error as Error).message)).toContain('closed')
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('default engine carrier (0.1.117+): list + real projection replay on seeded data', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-host4-'))
    try {
      writeFileSync(join(dir, 'seed-1.jsonl'), [
        JSON.stringify({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-16T08:00:00.000Z', message: { role: 'user', content: 'hi' } }),
        JSON.stringify({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', timestamp: '2026-11-16T08:00:01.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] } }),
      ].join('\n') + '\n')
      const host = createSessionHost({
        productId: 'atlascode',
        scopes: [{ scopeId: 'seed', storageDir: dir }],
        // 无 engine：走上游默认载体（S0-R2 形 A）
      })
      await host.start()
      try {
        const list = await host.listSessions({ scopeId: 'seed' })
        expect(list.sessions).toHaveLength(1)
        expect(list.sessions[0]!.sessionId).toBe('seed-1')
        const replay = await host.replaySession({ scopeId: 'seed', sessionId: 'seed-1' })
        expect(replay.projection.semantics).toBe('persisted-effective-conversation')
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('exposes resolved limits and epoch from runtime for pairing evidence', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const { mkdtempSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-host2-'))
    try {
      const host = createSessionHost({
        productId: 'atlascode',
        scopes: [{ scopeId: 'demo', storageDir: dir }],
        engine: fakeEngine,
        limits: { pageSize: 7 },
      })
      expect(host.epoch).toBeTruthy()
      expect(host.limits.pageSize).toBe(7)
      await host.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('close during pending startup wins the race; runtime stays terminal', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const { mkdtempSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-host3-'))
    try {
      // 慢启动 runtime：让 close() 有机会落在 start() await 窗口内
      const slowRuntime = {
        epoch: 'slow',
        limits: { pageSize: 1 },
        startStarted: 0,
        start() {
          this.startStarted++
          return new Promise<void>(resolve => setTimeout(resolve, 30))
        },
        listSessions: async () => {
          throw new Error('runtime must not serve after close')
        },
        close: async () => {},
      }
      const host = createSessionHost({
        productId: 'atlascode',
        scopes: [{ scopeId: 'demo', storageDir: dir }],
        engine: fakeEngine,
        runtimeOverride: slowRuntime as never,
      })
      const startPromise = host.start()
      await host.close() // 竞态：启动中关闭
      await startPromise.catch(() => {}) // 启动可能以 closed 拒绝，不崩即可
      let startThrew = false
      try {
        await host.start() // 关闭后重启必须被拒
      } catch {
        startThrew = true
      }
      expect(startThrew).toBe(true)
      let listThrew = false
      try {
        await host.listSessions({ scopeId: 'demo' })
      } catch {
        listThrew = true
      }
      expect(listThrew).toBe(true)
      expect(slowRuntime.startStarted).toBeLessThanOrEqual(1) // 关闭后不得二次 start
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// —— W-USE-2 T2（S2/S3）：delete/rename（sidecar 面）+ list/search 投影过滤。
// 数据主权红线：引擎转录 JSONL 字节零变（F4 v1.1 必改 1 判据）；已删 id 的
// replay 仍可达（数据在，仅列表隐——产品文案「从列表移除」）。
describe('createSessionHost · delete/rename sidecar（W-USE-2 T2）', () => {
  const seedSession = (dir: string, id: string): Buffer => {
    const body = Buffer.from([
      JSON.stringify({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-16T08:00:00.000Z', message: { role: 'user', content: 'hi' } }),
      JSON.stringify({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', timestamp: '2026-11-16T08:00:01.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] } }),
    ].join('\n') + '\n', 'utf8')
    writeFileSync(`${dir}/${id}.jsonl`, body)
    return body
  }

  test('deleteSession：tombstone 落盘 + list/search 即时消失 + 转录字节零变 + replay 仍可达', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-t2-'))
    try {
      const bytes = seedSession(dir, 'del-1')
      seedSession(dir, 'keep-1')
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        await host.deleteSession({ scopeId: 'main', sessionId: 'del-1' })
        const list = await host.listSessions({ scopeId: 'main' })
        expect(list.sessions.map(s => s.sessionId).sort()).toEqual(['keep-1'])
        const search = await host.searchSessions({ scopeId: 'main', query: 'hello' })
        expect(search.results.map(r => r.sessionId)).not.toContain('del-1')
        // 转录字节零变（数据主权判据——sidecar 命名空间外零写）。
        expect(readFileSync(`${dir}/del-1.jsonl`).equals(bytes)).toBe(true)
        // replay 已删 id 仍可达（数据在，仅列表隐）。
        const replay = await host.replaySession({ scopeId: 'main', sessionId: 'del-1' })
        expect(replay.projection.semantics).toBe('persisted-effective-conversation')
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('deleteSession 幂等：已删再删零变；未知 scope → scopeDenied', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-t2b-'))
    try {
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        await host.deleteSession({ scopeId: 'main', sessionId: 'ghost' })
        await host.deleteSession({ scopeId: 'main', sessionId: 'ghost' })
        let threw = false
        try {
          await host.deleteSession({ scopeId: 'nope', sessionId: 'x' })
        } catch (error) {
          threw = true
          expect((error as { code?: string }).code).toBe('scopeDenied')
        }
        expect(threw).toBe(true)
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('renameSession：titles 落盘 + list 投影覆盖显示 + 转录字节零变；空题 fail-closed', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-t2c-'))
    try {
      const bytes = seedSession(dir, 'ren-1')
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        await host.renameSession({ scopeId: 'main', sessionId: 'ren-1', title: '  新标题  ' })
        const list = await host.listSessions({ scopeId: 'main' })
        expect(list.sessions[0]!.title).toBe('新标题')
        // 转录字节零变（v1.1 必改 1：custom-title JSONL 行零触碰）。
        expect(readFileSync(`${dir}/ren-1.jsonl`).equals(bytes)).toBe(true)
        // fail-closed：空/全空白/超 200 码点 → invalidRequest。
        for (const bad of ['', '   ', 'x'.repeat(201)]) {
          let threw = false
          try {
            await host.renameSession({ scopeId: 'main', sessionId: 'ren-1', title: bad })
          } catch (error) {
            threw = true
            expect((error as { code?: string }).code).toBe('invalidRequest')
          }
          expect(threw).toBe(true)
        }
        // 未知 scope → scopeDenied。
        let denied = false
        try {
          await host.renameSession({ scopeId: 'nope', sessionId: 'ren-1', title: 'x' })
        } catch (error) {
          denied = true
          expect((error as { code?: string }).code).toBe('scopeDenied')
        }
        expect(denied).toBe(true)
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// —— W-SIDE-1 T1：sidebarState 投影过滤 + pinSession（host 面）。读时剥除
// 以可见集为权威（外域/已删 id 零渲染零泄漏）；写时级联（deleteSession 清
// pin，幂等重放）；scopeDenied 归既有 error 族。
describe('createSessionHost · sidebar pin（W-SIDE-1 T1）', () => {
  const seedSession = (dir: string, id: string): void => {
    writeFileSync(`${dir}/${id}.jsonl`, [
      JSON.stringify({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-16T08:00:00.000Z', message: { role: 'user', content: 'hi' } }),
      JSON.stringify({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', timestamp: '2026-11-16T08:00:01.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] } }),
    ].join('\n') + '\n')
  }

  test('sidecar 缺席 → sidebarState {pins:[],groups:[]}；pinSession → 在列（pinnedAt ISO）+ unpin 移除', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-side1-'))
    try {
      seedSession(dir, 'sess-1')
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        const empty = await host.sidebarState({ scopeId: 'main' })
        expect(empty.pins).toEqual([])
        expect(empty.groups).toEqual([])
        await host.pinSession({ scopeId: 'main', sessionId: 'sess-1', pinned: true })
        const pinned = await host.sidebarState({ scopeId: 'main' })
        expect(pinned.pins).toHaveLength(1)
        expect(pinned.pins[0]!.sessionId).toBe('sess-1')
        expect(Number.isNaN(Date.parse(pinned.pins[0]!.pinnedAt))).toBe(false)
        await host.pinSession({ scopeId: 'main', sessionId: 'sess-1', pinned: false })
        expect((await host.sidebarState({ scopeId: 'main' })).pins).toEqual([])
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('读时剥除：外域 id（无转录）+ tombstone id 零渲染；写时级联：deleteSession 清 pin（幂等重放）', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const { mkdirSync } = await import('node:fs')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-side2-'))
    try {
      seedSession(dir, 'live-1')
      seedSession(dir, 'tomb-1')
      mkdirSync(join(dir, '.atlasweb'), { recursive: true })
      writeFileSync(join(dir, '.atlasweb', 'pins.json'), JSON.stringify({ v: 0, pins: [
        { sessionId: 'ghost', pinnedAt: '2026-12-06T00:00:00.000Z' },
        { sessionId: 'live-1', pinnedAt: '2026-12-06T00:00:01.000Z' },
        { sessionId: 'tomb-1', pinnedAt: '2026-12-06T00:00:02.000Z' },
      ] }), 'utf8')
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        // tomb-1 先入 tombstone（写路径走 host deleteSession 亦可；此处直写后验读面）。
        await host.deleteSession({ scopeId: 'main', sessionId: 'tomb-1' })
        const state = await host.sidebarState({ scopeId: 'main' })
        expect(state.pins.map(p => p.sessionId)).toEqual(['live-1'])
        // 写时级联：pin live-1 后 deleteSession → pins.json 该 id 消失（幂等重放）。
        await host.pinSession({ scopeId: 'main', sessionId: 'live-1', pinned: true })
        await host.deleteSession({ scopeId: 'main', sessionId: 'live-1' })
        await host.deleteSession({ scopeId: 'main', sessionId: 'live-1' })
        const after = await host.sidebarState({ scopeId: 'main' })
        expect(after.pins).toEqual([])
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('未知 scope → scopeDenied（sidebarState/pinSession 双面）', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-side3-'))
    try {
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        for (const call of [
          () => host.sidebarState({ scopeId: 'nope' }),
          () => host.pinSession({ scopeId: 'nope', sessionId: 'x', pinned: true }),
        ]) {
          let threw = false
          try {
            await call()
          } catch (error) {
            threw = true
            expect((error as { code?: string }).code).toBe('scopeDenied')
          }
          expect(threw).toBe(true)
        }
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// —— W-SIDE-1 T2：分组 host 面（5 方法 + sidebarState groups 投影）。空组
// 保留（管理面可见）；members 外域/陈旧 id 读时剥除；级联 deleteSession 清
// membership（写时）+ 读时剥双保险。
describe('createSessionHost · session groups（W-SIDE-1 T2）', () => {
  const seedSession = (dir: string, id: string): void => {
    writeFileSync(`${dir}/${id}.jsonl`, [
      JSON.stringify({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-16T08:00:00.000Z', message: { role: 'user', content: 'hi' } }),
      JSON.stringify({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', timestamp: '2026-11-16T08:00:01.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] } }),
    ].join('\n') + '\n')
  }

  test('create→rename→set→sidebarState groups 投影：members 外域剥除 + 空组保留 + 删组回落', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-grp1-'))
    try {
      seedSession(dir, 'live-1')
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        const { groupId } = await host.createSessionGroup({ scopeId: 'main', title: '项目' })
        await host.setSessionGroup({ scopeId: 'main', sessionId: 'live-1', groupId })
        // 手写外域 member + 空组直写（fail-open 读面允许）。
        const { mkdirSync, writeFileSync: wf } = await import('node:fs')
        mkdirSync(join(dir, '.atlasweb'), { recursive: true })
        const empty = await host.createSessionGroup({ scopeId: 'main', title: '空组' })
        wf(join(dir, '.atlasweb', 'groups.json'), JSON.stringify({ v: 0, groups: [
          { groupId, title: '项目', members: ['live-1', 'ghost'] },
          { groupId: empty.groupId, title: '空组', members: [] },
        ] }), 'utf8')
        const state = await host.sidebarState({ scopeId: 'main' })
        expect(state.groups).toHaveLength(2)
        const proj = state.groups.find(g => g.groupId === groupId)!
        expect(proj.members).toEqual(['live-1']) // ghost 外域剥除
        expect(state.groups.find(g => g.groupId === empty.groupId)!.members).toEqual([]) // 空组保留
        await host.renameSessionGroup({ scopeId: 'main', groupId, title: '新项目' })
        expect((await host.sidebarState({ scopeId: 'main' })).groups.find(g => g.groupId === groupId)!.title).toBe('新项目')
        await host.deleteSessionGroup({ scopeId: 'main', groupId })
        expect((await host.sidebarState({ scopeId: 'main' })).groups.map(g => g.title)).toEqual(['空组'])
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('缺组：rename/set（串）→ invalidRequest；deleteGroup 幂等 200 形（host 层零抛）', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-grp2-'))
    try {
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        for (const call of [
          () => host.renameSessionGroup({ scopeId: 'main', groupId: 'g-missing-000001', title: 'x' }),
          () => host.setSessionGroup({ scopeId: 'main', sessionId: 's', groupId: 'g-missing-000001' }),
        ]) {
          let threw = false
          try {
            await call()
          } catch (error) {
            threw = true
            expect((error as { code?: string }).code).toBe('invalidRequest')
          }
          expect(threw).toBe(true)
        }
        await host.deleteSessionGroup({ scopeId: 'main', groupId: 'g-missing-000001' }) // 幂等零抛
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('级联：pin + group 双在 → deleteSession 三面同清（pin/group membership/tombstone）幂等重放', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-grp3-'))
    try {
      seedSession(dir, 'doomed-1')
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        const { groupId } = await host.createSessionGroup({ scopeId: 'main', title: '组' })
        await host.setSessionGroup({ scopeId: 'main', sessionId: 'doomed-1', groupId })
        await host.pinSession({ scopeId: 'main', sessionId: 'doomed-1', pinned: true })
        await host.deleteSession({ scopeId: 'main', sessionId: 'doomed-1' })
        await host.deleteSession({ scopeId: 'main', sessionId: 'doomed-1' })
        const state = await host.sidebarState({ scopeId: 'main' })
        expect(state.pins).toEqual([])
        expect(state.groups[0]!.members).toEqual([])
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('未知 scope → scopeDenied（groups 5 法双面抽查）', async () => {
    const { createSessionHost } = await import('../src/sessionHost')
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-grp4-'))
    try {
      const host = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      await host.start()
      try {
        for (const call of [
          () => host.createSessionGroup({ scopeId: 'nope', title: 'x' }),
          () => host.setSessionGroup({ scopeId: 'nope', sessionId: 's', groupId: null }),
        ]) {
          let threw = false
          try {
            await call()
          } catch (error) {
            threw = true
            expect((error as { code?: string }).code).toBe('scopeDenied')
          }
          expect(threw).toBe(true)
        }
      } finally {
        await host.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
