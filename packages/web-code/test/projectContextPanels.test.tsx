// W47 首卡 T4（工单 v1.0 §2——CD2 changes + CX0 投影消费腿）：
// 形状门（真实 0.1.181 输出形勘定——items/partial_errors 闭集）+ 渲染
// 分列（双源 color-not-only 双通道/partial 明示/null+unavailable 诚实显文）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import {
  ChangesPanel, SessionContextPanel, ProjectContextPanel,
  gateChanges, gateGoal, gateUsage, gateProjection, gateContextValue, gateMemoryList,
} from '../src/views/ProjectContextPanels.tsx'

describe('W47 T4 changes/CX 投影', () => {
  test('gateChanges：source 闭集双源分列（非 Git error 形零 items）', () => {
    const items = gateChanges({ items: [
      { path: 'a.ts', source: 'tool_checkpoint' },
      { path: 'b.ts', source: 'git_worktree' },
      { path: 'x.ts', source: 'evil' },
    ] })
    expect(items).toHaveLength(2)
    expect(gateChanges({ v: 1, error: 'not_git_repo' })).toEqual([])
  })

  test('gateGoal/gateUsage：enum 门 + null 非 0（CX-06 诚实显文）', () => {
    const goal = gateGoal({ state: 'armed', condition: '修复 lint', session_id: 's' })
    expect(goal.state).toBe('armed')
    expect(gateGoal({ state: 'exploded' }).state).toBeUndefined()
    const usage = gateUsage({ input_tokens: null, estimated: true, source: 'session_costs' })
    expect(usage.input_tokens).toBeNull()
    expect(usage.estimated).toBe(true)
  })

  test('gateProjection：items/partial_errors 分离（CX-03 partial 明示）', () => {
    const { rows, partial } = gateProjection({ items: [
      { id: 'p1', display_name: 'P1', source: 'marketplace', scope: 'user', enabled: false, effective: false, permissions: [], error: null },
      'garbage',
    ], partial_errors: [{ id: 'broken', code: 'manifest_corrupt' }] })
    expect(rows).toHaveLength(1)
    expect(partial).toEqual([{ id: 'broken', code: 'manifest_corrupt' }])
  })

  test('gateContextValue：null+unavailable 透传（禁伪造 0）', () => {
    const c = gateContextValue({ used_tokens: null, budget_tokens: null, percent: null, compacted_count: null, estimation: 'unavailable' })
    expect(c.used).toBeNull()
    expect(c.estimation).toBe('unavailable')
  })

  test('gateMemoryList：sha256 revision 形门（CX0d）', () => {
    const items = gateMemoryList({ items: [
      { path: 'notes/a.md', revision: 'sha256:7ed206808225f02b0d48cb262e375b0eae77d5671c7881ba9c50d218c67f26f8' },
      { path: 'bad.md', revision: 'plain' },
    ] })
    expect(items).toHaveLength(1)
    expect(gateMemoryList({})).toEqual([])
  })

  test('渲染：changes 双源徽标 + context 诚实显文 + 投影表', () => {
    const changes = renderToString(<ChangesPanel workspaceId='main' revision={0} />)
    expect(changes).toContain('data-exec-changes-block')
    const ctx = renderToString(<SessionContextPanel workspaceId='main' sessionId='s' revision={0} />)
    expect(ctx).toContain('data-exec-context-block')
    const panel = renderToString(<ProjectContextPanel workspaceId='main' transport={{ post: async () => ({ status: 200, body: { v: 1, items: [], partial_errors: [] } }) }} />)
    expect(panel).toContain('data-context-projection="plugins"')
    expect(panel).toContain('data-context-unsupported')
  })
})
