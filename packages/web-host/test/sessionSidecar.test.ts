import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGroup, deleteGroup, readDeletedSessionIds, readGroups, readPins, readTitleOverrides, renameGroup, setSessionGroup, writeDeletedSessionIds, writePin, writeTitleOverride } from '../src/sessionSidecar.ts'

// W-USE-2 T2（S2/S3，工单 v1.1 必改 1 + 建议 1）：host 自有 sidecar 命名
// 空间 `.atlasweb/`——tombstone deleted.json + titles override titles.json。
// 引擎转录 JSONL 零触碰（数据主权 + --resume 兼容红线延伸到「不毁」）。
// 工程钉：原子写（同目录 tmp+rename）/损坏 fail-open（视为空 + stderr）。
describe('sessionSidecar（W-USE-2 T2）', () => {
  const makeDir = (): string => mkdtempSync(join(tmpdir(), 'atlasweb-sidecar-'))
  const sidecarDir = (root: string): string => join(root, '.atlasweb')

  test('writeTitleOverride → titles.json 落盘；readTitleOverrides round-trip', () => {
    const dir = makeDir()
    try {
      writeTitleOverride(dir, 'sess-1', '自定义标题')
      const stored = JSON.parse(readFileSync(join(sidecarDir(dir), 'titles.json'), 'utf8')) as { titles: Record<string, string> }
      expect(stored.titles['sess-1']).toBe('自定义标题')
      expect(readTitleOverrides(dir).get('sess-1')).toBe('自定义标题')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('writeTitleOverride 幂等覆盖 + 多会话共存', () => {
    const dir = makeDir()
    try {
      writeTitleOverride(dir, 's1', 'A')
      writeTitleOverride(dir, 's2', 'B')
      writeTitleOverride(dir, 's1', 'A2')
      const titles = readTitleOverrides(dir)
      expect(titles.get('s1')).toBe('A2')
      expect(titles.get('s2')).toBe('B')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('原子写：写后目录零 .tmp 残留（同目录 tmp+rename）', () => {
    const dir = makeDir()
    try {
      writeTitleOverride(dir, 's1', 'T')
      writeDeletedSessionIds(dir, ['x1'])
      const leftovers = readdirSync(sidecarDir(dir)).filter(name => name.includes('.tmp'))
      expect(leftovers).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('writeDeletedSessionIds → deleted.json 落盘；readDeletedSessionIds round-trip + 增量合并', () => {
    const dir = makeDir()
    try {
      writeDeletedSessionIds(dir, ['a1'])
      writeDeletedSessionIds(dir, ['a2'])
      const stored = JSON.parse(readFileSync(join(sidecarDir(dir), 'deleted.json'), 'utf8')) as { deleted: Array<{ sessionId: string }> }
      expect(stored.deleted.map(d => d.sessionId).sort()).toEqual(['a1', 'a2'])
      const ids = readDeletedSessionIds(dir)
      expect(ids.has('a1')).toBe(true)
      expect(ids.has('a2')).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('缺席文件 → 空面（无 throw）：未删零 tombstone / 无 override 零改题', () => {
    const dir = makeDir()
    try {
      expect(readDeletedSessionIds(dir).size).toBe(0)
      expect(readTitleOverrides(dir).size).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('损坏 fail-open：坏 JSON → 空面 + 不 throw（stderr 注记，零 host 崩）', () => {
    const dir = makeDir()
    try {
      mkdirSync(sidecarDir(dir), { recursive: true })
      writeFileSync(join(sidecarDir(dir), 'titles.json'), '{not json', 'utf8')
      writeFileSync(join(sidecarDir(dir), 'deleted.json'), '[[[', 'utf8')
      expect(readTitleOverrides(dir).size).toBe(0)
      expect(readDeletedSessionIds(dir).size).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('形状越界 fail-open：titles 值非串 / deleted 项非形 → 忽略越界项', () => {
    const dir = makeDir()
    try {
      mkdirSync(sidecarDir(dir), { recursive: true })
      writeFileSync(join(sidecarDir(dir), 'titles.json'), JSON.stringify({ titles: { good: 'ok', bad: 42, worse: null } }), 'utf8')
      writeFileSync(join(sidecarDir(dir), 'deleted.json'), JSON.stringify({ deleted: [{ sessionId: 'ok' }, { nope: 1 }, 'junk'] }), 'utf8')
      const titles = readTitleOverrides(dir)
      expect(titles.size).toBe(1)
      expect(titles.get('good')).toBe('ok')
      const ids = readDeletedSessionIds(dir)
      expect(ids.size).toBe(1)
      expect(ids.has('ok')).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// —— W-SIDE-1 T1：pin 面（pins.json）。§2 钉：{v:0, pins:[{sessionId, pinnedAt}]}
// （pinnedAt = ISO 串）；writePin 幂等（重 pin 刷新 pinnedAt = 「最近置顶在上」
// 心智；pinned=false 移除；未 pin id false = no-op）；损坏 fail-open；帽 500
// fail-closed invalidRequest；原子写同族（tmp+rename 零残留）。
describe('sessionSidecar pins（W-SIDE-1 T1）', () => {
  const makeDir = (): string => mkdtempSync(join(tmpdir(), 'atlasweb-pins-'))
  const sidecarDir = (root: string): string => join(root, '.atlasweb')

  test('writePin → pins.json 落盘 {v:0,pins:[…]}；readPins round-trip（pinnedAt ISO 串原样）', () => {
    const dir = makeDir()
    try {
      writePin(dir, 's1', true)
      const stored = JSON.parse(readFileSync(join(sidecarDir(dir), 'pins.json'), 'utf8')) as { v: number; pins: Array<{ sessionId: string; pinnedAt: string }> }
      expect(stored.v).toBe(0)
      expect(stored.pins).toHaveLength(1)
      expect(stored.pins[0]!.sessionId).toBe('s1')
      expect(Number.isNaN(Date.parse(stored.pins[0]!.pinnedAt))).toBe(false)
      const pins = readPins(dir)
      expect(pins.get('s1')).toBe(stored.pins[0]!.pinnedAt)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('重 pin 刷新 pinnedAt（最近置顶在上）+ 单行幂等；unpin 移除；未 pin id false = no-op', async () => {
    const dir = makeDir()
    try {
      writePin(dir, 's1', true)
      const first = readPins(dir).get('s1')!
      await Bun.sleep(2)
      writePin(dir, 's2', true)
      await Bun.sleep(2)
      writePin(dir, 's1', true)
      const pins = readPins(dir)
      expect(pins.size).toBe(2)
      expect(pins.get('s1')! > first).toBe(true)
      expect(pins.get('s1')! > pins.get('s2')!).toBe(true)
      writePin(dir, 's1', false)
      expect(readPins(dir).has('s1')).toBe(false)
      expect(readPins(dir).get('s2')).toBeTruthy()
      writePin(dir, 'ghost', false)
      expect(readPins(dir).size).toBe(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('损坏 fail-open：坏 JSON → 空面 + 不 throw（stderr 注记零 host 崩）', () => {
    const dir = makeDir()
    try {
      mkdirSync(sidecarDir(dir), { recursive: true })
      writeFileSync(join(sidecarDir(dir), 'pins.json'), '{not json', 'utf8')
      expect(readPins(dir).size).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('形状越界 fail-open：pins 项非形/非串值 → 忽略越界项', () => {
    const dir = makeDir()
    try {
      mkdirSync(sidecarDir(dir), { recursive: true })
      writeFileSync(join(sidecarDir(dir), 'pins.json'), JSON.stringify({ v: 0, pins: [{ sessionId: 'ok', pinnedAt: '2026-12-06T00:00:00.000Z' }, { nope: 1 }, 'junk', { sessionId: 'badtime', pinnedAt: 42 }] }), 'utf8')
      const pins = readPins(dir)
      expect(pins.size).toBe(1)
      expect(pins.get('ok')).toBe('2026-12-06T00:00:00.000Z')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('帽 500 fail-closed：第 501 个新 pin → invalidRequest；集内 id 重 pin 不触帽', () => {
    const dir = makeDir()
    try {
      mkdirSync(sidecarDir(dir), { recursive: true })
      const pins = Array.from({ length: 500 }, (_, i) => ({ sessionId: `p${i}`, pinnedAt: '2026-12-06T00:00:00.000Z' }))
      writeFileSync(join(sidecarDir(dir), 'pins.json'), JSON.stringify({ v: 0, pins }), 'utf8')
      let threw = false
      try {
        writePin(dir, 'overflow', true)
      } catch (error) {
        threw = true
        expect((error as { code?: string }).code).toBe('invalidRequest')
      }
      expect(threw).toBe(true)
      writePin(dir, 'p0', true) // 集内重 pin = 刷新，非新增 → 不触帽
      expect(readPins(dir).size).toBe(500)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('原子写：pin 写后目录零 .tmp 残留（同族 tmp+rename 收口）', () => {
    const dir = makeDir()
    try {
      writePin(dir, 's1', true)
      writePin(dir, 's1', false)
      const leftovers = readdirSync(sidecarDir(dir)).filter(name => name.includes('.tmp'))
      expect(leftovers).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// —— W-SIDE-1 T2：分组面（groups.json）。§2 钉：{v:0, groups:[{groupId, title,
// members:[…]}]}（数组序 = 展示序 = 创建序；members 序 = 并入序——并入尾部）；
// groupId = `g-${Date.now()}-${rand6}`；单归属强执（并入前自其它组移除）；
// deleteGroup 缺组幂等零错（v1.1 必改 1）；帽 groups ≤ 50 / members ≤ 200 /
// 标题 1-40 码点 fail-closed；损坏 fail-open 同族。
describe('sessionSidecar groups（W-SIDE-1 T2）', () => {
  const makeDir = (): string => mkdtempSync(join(tmpdir(), 'atlasweb-groups-'))
  const sidecarDir = (root: string): string => join(root, '.atlasweb')

  test('create→read→rename→delete round-trip：创建序 = 数组序；groupId 形 g-<ts>-<rand6>', () => {
    const dir = makeDir()
    try {
      const a = createGroup(dir, '项目')
      const b = createGroup(dir, '档案')
      expect(a.groupId).toMatch(/^g-\d+-[a-z0-9]{6}$/)
      expect(b.groupId).toMatch(/^g-\d+-[a-z0-9]{6}$/)
      expect(a.groupId).not.toBe(b.groupId)
      expect(readGroups(dir).map(g => g.title)).toEqual(['项目', '档案'])
      renameGroup(dir, a.groupId, '新项目')
      expect(readGroups(dir).map(g => g.title)).toEqual(['新项目', '档案'])
      deleteGroup(dir, b.groupId)
      expect(readGroups(dir).map(g => g.title)).toEqual(['新项目'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('members 单归属强执：并入 B 组 → A 组自动移除；并入尾部序；同组重并 = 幂等保位', () => {
    const dir = makeDir()
    try {
      const a = createGroup(dir, 'A')
      const b = createGroup(dir, 'B')
      setSessionGroup(dir, 's1', a.groupId)
      setSessionGroup(dir, 's2', a.groupId)
      expect(readGroups(dir)[0]!.members).toEqual(['s1', 's2'])
      setSessionGroup(dir, 's1', b.groupId)
      const groups = readGroups(dir)
      expect(groups.find(g => g.groupId === a.groupId)!.members).toEqual(['s2'])
      expect(groups.find(g => g.groupId === b.groupId)!.members).toEqual(['s1'])
      setSessionGroup(dir, 's1', b.groupId) // 同组重并
      expect(groups.find(g => g.groupId === b.groupId)!.members).toEqual(['s1'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('null 移出：全组移除；未归属 id = no-op 幂等', () => {
    const dir = makeDir()
    try {
      const a = createGroup(dir, 'A')
      setSessionGroup(dir, 's1', a.groupId)
      setSessionGroup(dir, 's1', null)
      expect(readGroups(dir)[0]!.members).toEqual([])
      setSessionGroup(dir, 'ghost', null)
      expect(readGroups(dir)[0]!.members).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('缺组：renameGroup/setSessionGroup（串 groupId）→ invalidRequest；deleteGroup 缺组幂等零错（v1.1 必改 1）', () => {
    const dir = makeDir()
    try {
      for (const call of [
        () => renameGroup(dir, 'g-missing-000001', 'x'),
        () => setSessionGroup(dir, 's1', 'g-missing-000001'),
      ]) {
        let threw = false
        try {
          call()
        } catch (error) {
          threw = true
          expect((error as { code?: string }).code).toBe('invalidRequest')
        }
        expect(threw).toBe(true)
      }
      deleteGroup(dir, 'g-missing-000001') // 幂等零错不抛
      expect(readGroups(dir)).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('帽 fail-closed：groups ≤ 50 / 每组 members ≤ 200 / 标题 1-40 码点 → invalidRequest', () => {
    const dir = makeDir()
    try {
      let last = { groupId: '' }
      for (let i = 0; i < 50; i++) last = createGroup(dir, `组${i}`)
      expect(readGroups(dir)).toHaveLength(50)
      let threw = false
      try {
        createGroup(dir, '第 51 组')
      } catch (error) {
        threw = true
        expect((error as { code?: string }).code).toBe('invalidRequest')
      }
      expect(threw).toBe(true)
      for (let i = 0; i < 200; i++) setSessionGroup(dir, `m${i}`, last.groupId)
      threw = false
      try {
        setSessionGroup(dir, 'm200', last.groupId)
      } catch (error) {
        threw = true
        expect((error as { code?: string }).code).toBe('invalidRequest')
      }
      expect(threw).toBe(true)
      const ok = createGroup(dir + 'x', 'x'.repeat(40))
      expect(ok.groupId).toBeTruthy()
      for (const badTitle of ['', 'x'.repeat(41)]) {
        threw = false
        try {
          createGroup(dir + 'x', badTitle)
        } catch (error) {
          threw = true
          expect((error as { code?: string }).code).toBe('invalidRequest')
        }
        expect(threw).toBe(true)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(dir + 'x', { recursive: true, force: true })
    }
  })

  test('损坏 fail-open：坏 JSON → 空数组；原子写零 tmp 残留；转录零写断言（jsonl sha 恒等）', () => {
    const dir = makeDir()
    try {
      mkdirSync(sidecarDir(dir), { recursive: true })
      writeFileSync(join(sidecarDir(dir), 'groups.json'), '[[[', 'utf8')
      expect(readGroups(dir)).toEqual([])
      const transcript = join(dir, 'sess-1.jsonl')
      writeFileSync(transcript, '{"type":"user"}\n', 'utf8')
      const sha = (data: string): string => new Bun.CryptoHasher('sha256').update(data).digest('hex')
      const before = sha(readFileSync(transcript, 'utf8'))
      const g = createGroup(dir, '组')
      setSessionGroup(dir, 'sess-1', g.groupId)
      renameGroup(dir, g.groupId, '组二')
      setSessionGroup(dir, 'sess-1', null)
      deleteGroup(dir, g.groupId)
      const after = sha(readFileSync(transcript, 'utf8'))
      expect(after).toBe(before)
      const leftovers = readdirSync(sidecarDir(dir)).filter(name => name.includes('.tmp'))
      expect(leftovers).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// —— W-FILE-1 T2（R2）：sidecar 0600 化——writeFileSync 显式 mode 0o600（tmp
// 恒新建必生效；rename 保持 → 终件 0600）；存量 0644 件随下次重写归化，
// 不扫陈件（工单 §2 钉 8 / §5-6）。control.json 0600 面（W-WEB-1 T1）同族。
describe('sessionSidecar 0600（W-FILE-1 T2 / R2）', () => {
  const makeDir = (): string => mkdtempSync(join(tmpdir(), 'atlasweb-sidecar-0600-'))
  const sidecarDir = (root: string): string => join(root, '.atlasweb')

  test('R2-1 pin 写后终件 mode 0600（umask 无关）', () => {
    const dir = makeDir()
    try {
      writePin(dir, 'sess-1', true)
      const mode = statSync(join(sidecarDir(dir), 'pins.json')).mode & 0o777
      expect(mode).toBe(0o600)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('R2-2 存量 0644 件重写归化 0600（不扫陈件，写即归化）', () => {
    const dir = makeDir()
    try {
      // 造存量 0644 件（前波形——0.1.13 及此前默认 umask 产物）。
      mkdirSync(sidecarDir(dir), { recursive: true })
      writeFileSync(join(sidecarDir(dir), 'pins.json'), JSON.stringify({ v: 0, pins: [{ sessionId: 'old', pinnedAt: '2026-12-06T00:00:00.000Z' }] }), { mode: 0o644 })
      expect(statSync(join(sidecarDir(dir), 'pins.json')).mode & 0o777).toBe(0o644)
      writePin(dir, 'sess-2', true) // 重写（并入 sess-2）
      const mode = statSync(join(sidecarDir(dir), 'pins.json')).mode & 0o777
      expect(mode).toBe(0o600)
      const pins = readPins(dir)
      expect(pins.has('old')).toBe(true)
      expect(pins.has('sess-2')).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
