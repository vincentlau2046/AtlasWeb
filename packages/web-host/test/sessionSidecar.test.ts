import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readDeletedSessionIds, readTitleOverrides, writeDeletedSessionIds, writeTitleOverride } from '../src/sessionSidecar.ts'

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
