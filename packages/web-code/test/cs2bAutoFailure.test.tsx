// W45 卡 1 T2（工单 v1.0 §1 T2）：CS2b 读数面显文契约（纯组件形——接线归
// pw T4 活体）。B-form 分立块：与硬拒绝零归因混域；n = a+b+c 恒等口径
// （闭集外条目不入账）；正文零泄露（零 reason 透传——CS-04）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { AutoFailureDiagnosticsEntries } from '../src/views/ApprovalCard.tsx'

describe('W45 卡 1 CS2b Auto 分类器异常显文', () => {
  test('回合聚合一键形：n = a+b+c + 三键逐值（零总数歧义）', () => {
    const html = renderToString(
      <AutoFailureDiagnosticsEntries entries={[
        { turnId: 't-1', counts: { unparseable: 1, timeout: 2, service_error: 0 }, ts: 1700000000000 },
      ]} />,
    )
    expect(html).toContain('data-cs2b-auto-failure')
    expect(html).toContain('Auto 分类器异常 3 次')
    expect(html).toContain('unparseable×1')
    expect(html).toContain('timeout×2')
    expect(html).toContain('service_error×0')
  })

  test('多回合分行 + 零条目零噪音形', () => {
    const html = renderToString(
      <AutoFailureDiagnosticsEntries entries={[
        { turnId: 't-1', counts: { unparseable: 0, timeout: 1, service_error: 0 }, ts: 1700000000000 },
        { turnId: 't-2', counts: { unparseable: 0, timeout: 0, service_error: 2 }, ts: 1700000001000 },
      ]} />,
    )
    expect(html.match(/Auto 分类器异常 \d+ 次/g)?.length).toBe(2)
    const empty = renderToString(<AutoFailureDiagnosticsEntries entries={[]} />)
    expect(empty).toContain('本会话无 Auto 分类器异常记录')
    expect(empty).not.toContain('data-cs2b-auto-failure-entry')
  })
})
