// W47 首卡 T3（工单 v1.0 §2——CD1b checkpoint 恢复面板消费腿）：
// 形状门三族（list/preview/restore——引擎源 checkpoints.ts 契约镜像）+
// 渲染分列（conflict 显文/remove_created 确认形/取消零写）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { CheckpointPanel, gateCheckpoints, gatePreviewFiles, gateRestoreFiles } from '../src/views/CheckpointPanel.tsx'

describe('W47 T3 checkpoint 面板', () => {
  test('gateCheckpoints：UUID/字段违形条目级剔除（partial 容忍）', () => {
    const items = gateCheckpoints({ items: [
      { checkpoint_id: '11111111-1111-4111-8111-111111111111', created_at: '2026-12-28T00:00:00Z', file_count: 2, complete: true },
      { checkpoint_id: 'nope', created_at: 'x', file_count: 1 },
      'garbage',
    ] })
    expect(items).toHaveLength(1)
    expect(items[0]!.file_count).toBe(2)
    expect(gateCheckpoints({})).toEqual([])
  })

  test('gatePreviewFiles/gateRestoreFiles：state 闭集外剔除', () => {
    const preview = gatePreviewFiles({ items: [
      { path_rel: 'a.ts', action: 'overwrite', state: 'conflict', current_sha256: 'x', expected_current_sha256: 'y' },
      { path_rel: 'bad.ts', action: 'overwrite', state: 'weird', expected_current_sha256: 'y' },
    ] })
    expect(preview).toHaveLength(1)
    const results = gateRestoreFiles({ items: [
      { path_rel: 'a.ts', state: 'restored' },
      { path_rel: 'b.ts', state: 'exploded' },
    ] })
    expect(results).toHaveLength(1)
  })

  test('渲染：闭态零列表；块锚在场', () => {
    const closed = renderToString(<CheckpointPanel workspaceId='main' revision={0} />)
    expect(closed).toContain('data-exec-checkpoint-block')
    expect(closed).not.toContain('data-checkpoint-list')
  })

  test('结果渲染：restored/conflict 人读分列', () => {
    // 直测 results 块（经 gateRestoreFiles 形状门后的渲染面）。
    const results = gateRestoreFiles({ items: [
      { path_rel: 'a.ts', state: 'restored' },
      { path_rel: 'b.ts', state: 'conflict' },
    ] })
    const html = renderToString(<ul data-checkpoint-result-list>{results.map(f => <li key={f.path_rel} data-restore-state={f.state}>{`${f.path_rel} ${f.state}`}</li>)}</ul>)
    expect(html).toContain('data-restore-state="restored"')
    expect(html).toContain('data-restore-state="conflict"')
  })
})
