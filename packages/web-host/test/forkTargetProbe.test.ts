import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { djb2Base36, probe, sanitizeWorkspacePath } from '../src/execution/forkTargetProbe'

// W-MAINT-1 T3（工单 v1.3 @d6ad29f §2 T3）：forkFrom workspace 域化探针纯叶。
// probe({storageRoot, workspaceDir, sessionId, deletedIds}): boolean——
// tombstone 否判前置（必改 1 裁定 (a)：UI 列表 = 派生源权威，纯 fs 存在性判
// 会令已删会话 fork 静默 400→200 翻面）→ candidates [realpath 实形, 原始串]
// 依序试 existsSync(join(storageRoot, sanitize(candidate), <id>.jsonl))。
// sanitize = 引擎 shared/path.ts 逐字重实现（非 alnum→'-'；>200 → 截 200 +
// '-' + hash；win32 lowercase 分支不随迁——居引擎 paths.ts getProjectDir 非
// sanitizePath 本体）。djb2 fixture 钉 = 与引擎 shared/hash.ts 字面同值；
// >200 双向量记录：bun→Bun.hash（dev harness）/node→djb2（prod 契约，
// 探针对齐形）；「>200 cwd 形仅 prod（node）契约支持」。
// fail-closed 全向：realpath 抛 / 任何异常 → false（= 400）。

const OVER200_NAME = 'a'.repeat(240) + '/ws-x' // 245 chars（fixture 定串）

describe('sanitizeWorkspacePath · 引擎规则逐字钉（§0#12）', () => {
  test('≤200 形：非 alnum → "-"（live 实形 fixture：runbook SCOPE 叶逐字）', () => {
    expect(sanitizeWorkspacePath('/home/vince/.local/share/atlasweb-live-ws')).toBe('-home-vince--local-share-atlasweb-live-ws')
  })

  test('djb2Base36 fixture 钉（与引擎 shared/hash.ts 字面同值——node 向量）', () => {
    expect(djb2Base36('hello')).toBe('1n1e4y')
    expect(djb2Base36('/home/vince/.local/share/atlasweb-live-ws')).toBe('mc95wo')
    expect(djb2Base36(OVER200_NAME)).toBe('su36a2')
  })

  test('>200 形（bun 运行时向量，dev harness 契约形）：截 200 + "-" + Bun.hash base36 字面', () => {
    // node 向量（prod 契约）字面：'a'.repeat(200) + '-su36a2'（djb2Base36 钉上腿）；
    // 本仓测试运行时 = bun → 引擎同运行时下同形 Bun.hash 向量：
    const expected = 'a'.repeat(200) + '-1c280uw0dfwvh'
    const out = sanitizeWorkspacePath(OVER200_NAME)
    expect(out).toBe(expected)
    expect(out.length).toBe(200 + 1 + '1c280uw0dfwvh'.length)
  })

  test('>200 node 向量记录（prod 契约）：截 200 + "-" + djb2Base36 字面（哈希分支 = 运行时判）', () => {
    // 发布引擎 = node 形（探针 prod 对齐）：目录名 = 'a'.repeat(200) + '-su36a2'。
    // 运行时分支差 = 已知向量（工单 §2 T3 运行时向量注记），dev harness
    // 若 >200 cwd 经 bun 引擎命名 → 探针 miss → 400（fail-closed 方向无损）。
    expect(`a`.repeat(200) + '-' + djb2Base36(OVER200_NAME)).toBe('a'.repeat(200) + '-su36a2')
  })
})

function makeTree(): { root: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'atlasweb-fork-probe-'))
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

/** 真 ws 目录（realpath 可达——probe 契约 realpath 先行，缺席即 fail-closed）。 */
function makeWs(): { ws: string; cleanupWs: (p: string) => void } {
  const ws = mkdtempSync(join(tmpdir(), 'atlasweb-fork-ws-'))
  return { ws, cleanupWs: p => rmSync(p, { recursive: true, force: true }) }
}

const NO_DELETED: ReadonlySet<string> = new Set()

describe('probe · T3 域判纯叶', () => {
  test('in-domain 正形：transcript 在 sanitize(ws) 叶内 → true', () => {
    const { root, cleanup } = makeTree()
    const { ws, cleanupWs } = makeWs()
    try {
      const leaf = sanitizeWorkspacePath(ws)
      mkdirSync(join(root, leaf), { recursive: true })
      writeFileSync(join(root, leaf, 'sess-1.jsonl'), '{}')
      expect(probe({ storageRoot: root, workspaceDir: ws, sessionId: 'sess-1', deletedIds: NO_DELETED })).toBe(true)
    } finally {
      cleanup()
      cleanupWs(ws)
    }
  })

  test('tombstone 否判前置（必改 1 (a) 语义腿）：transcript 在盘 ∧ deletedIds 命中 → false', () => {
    const { root, cleanup } = makeTree()
    const { ws, cleanupWs } = makeWs()
    try {
      const leaf = sanitizeWorkspacePath(ws)
      mkdirSync(join(root, leaf), { recursive: true })
      writeFileSync(join(root, leaf, 'sess-del.jsonl'), '{}')
      expect(probe({ storageRoot: root, workspaceDir: ws, sessionId: 'sess-del', deletedIds: new Set(['sess-del']) })).toBe(false)
    } finally {
      cleanup()
      cleanupWs(ws)
    }
  })

  test('外域负形：transcript 在他叶（sanitize 形不同）→ false（域判决定性）', () => {
    const { root, cleanup } = makeTree()
    const { ws, cleanupWs } = makeWs()
    try {
      mkdirSync(join(root, '-foreign-ws'), { recursive: true })
      writeFileSync(join(root, '-foreign-ws', 'sess-foreign.jsonl'), '{}')
      expect(probe({ storageRoot: root, workspaceDir: ws, sessionId: 'sess-foreign', deletedIds: NO_DELETED })).toBe(false)
    } finally {
      cleanup()
      cleanupWs(ws)
    }
  })

  test('realpath 实形先试：ws 经 symlink 引达真目录，transcript 植 realpath 叶 → true', () => {
    const { root, cleanup } = makeTree()
    try {
      const real = join(root, 'ws-real-dir')
      const link = join(root, 'ws-link')
      mkdirSync(real, { recursive: true })
      symlinkSync(real, link)
      const realLeaf = sanitizeWorkspacePath(realpathSync(real))
      mkdirSync(join(root, realLeaf), { recursive: true })
      writeFileSync(join(root, realLeaf, 'sess-r.jsonl'), '{}')
      expect(probe({ storageRoot: root, workspaceDir: link, sessionId: 'sess-r', deletedIds: NO_DELETED })).toBe(true)
    } finally {
      cleanup()
    }
  })

  test('raw 串兜底候选依序试：transcript 植 raw 形叶（realpath 形缺席）→ true', () => {
    const { root, cleanup } = makeTree()
    try {
      const real = join(root, 'ws-real-dir')
      const link = join(root, 'ws-link')
      mkdirSync(real, { recursive: true })
      symlinkSync(real, link)
      // transcript 植 raw（link 串）叶——realpath 叶空 → 第二候选 raw 命中。
      const rawLeaf = sanitizeWorkspacePath(link)
      mkdirSync(join(root, rawLeaf), { recursive: true })
      writeFileSync(join(root, rawLeaf, 'sess-raw.jsonl'), '{}')
      expect(probe({ storageRoot: root, workspaceDir: link, sessionId: 'sess-raw', deletedIds: NO_DELETED })).toBe(true)
    } finally {
      cleanup()
    }
  })

  test('realpath 抛（ws 不存在）→ false（fail-closed 全向）', () => {
    const { root, cleanup } = makeTree()
    try {
      expect(probe({ storageRoot: root, workspaceDir: join(root, 'no-such-ws'), sessionId: 'sess-1', deletedIds: NO_DELETED })).toBe(false)
    } finally {
      cleanup()
    }
  })

  test('transcript 缺席（storageRoot 在、叶在、零文件）→ false', () => {
    const { root, cleanup } = makeTree()
    const { ws, cleanupWs } = makeWs()
    try {
      mkdirSync(join(root, sanitizeWorkspacePath(ws)), { recursive: true })
      expect(probe({ storageRoot: root, workspaceDir: ws, sessionId: 'sess-missing', deletedIds: NO_DELETED })).toBe(false)
    } finally {
      cleanup()
      cleanupWs(ws)
    }
  })
})
