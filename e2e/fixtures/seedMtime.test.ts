import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSessionRoot, createThinkingSessionRoot } from './installedApp'

// W-MAINT-2 T3：种子 mtime 钉死契约——sidebar updatedAt = 转录文件
// stat.mtime（sessionStoreAdapter.ts:447 消费形），内容 ISO 字面早已钉死
// 而文件 mtime = 写入时刻 ⇒ golden 面单日变漂移（工单 M3 判据）。种子工厂
// 必须把每份 jsonl 的 mtime/atime 用 utimesSync 钉到内容时基，使任意日
// 采集的面像素恒定（重采 raw=0 判别面）。

const SESSION_ROOT_TS = '2026-11-20T10:00:00.000Z'
const THINKING_ROOT_TS = '2026-11-20T12:00:00.000Z'

describe('W-MAINT-2 T3：种子 mtime 钉死（漂移真源收口）', () => {
  test('createSessionRoot 三种子 mtime/atime = 内容时基（非写入时刻）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-seedmtime-a-'))
    try {
      createSessionRoot(dir)
      for (const id of ['short-0001', 'long-0360', 'other-0001']) {
        const st = statSync(join(dir, 'main', `${id}.jsonl`))
        expect(st.mtime.toISOString(), `${id}.jsonl mtime`).toBe(SESSION_ROOT_TS)
        expect(st.atime.toISOString(), `${id}.jsonl atime`).toBe(SESSION_ROOT_TS)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('createThinkingSessionRoot 四种子 mtime/atime = 内容时基（非写入时刻）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlasweb-seedmtime-b-'))
    try {
      createThinkingSessionRoot(dir)
      for (const id of ['think-0001', 'plain-0001', 'empty-think-0001', 'longthink-0001']) {
        const st = statSync(join(dir, 'main', `${id}.jsonl`))
        expect(st.mtime.toISOString(), `${id}.jsonl mtime`).toBe(THINKING_ROOT_TS)
        expect(st.atime.toISOString(), `${id}.jsonl atime`).toBe(THINKING_ROOT_TS)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
