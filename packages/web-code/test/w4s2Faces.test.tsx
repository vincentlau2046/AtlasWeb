// W4-S2 判据：Always 规则面收尾——revoke 四态分列反馈 + 保存失败与执行
// 状态分列 + 0.1.156 陷阱守（default spawn 零 --permission-mode）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { PermissionRules, revokeResultMessage } from '../src/views/PermissionRules.tsx'
import { saveRuleFailureMessage } from '../src/views/Composer.tsx'

describe('W4-S2 revoke 四态分列（撤销前重核 = 服务端 not_found/stale 新鲜对表；撤销后回读 = reload 在案）', () => {
  test('revokeResultMessage 四态人读文案', () => {
    expect(revokeResultMessage({ revoked: true })).toBe('已撤销规则。')
    expect(revokeResultMessage({ error: 'not_found' })).toBe('规则不存在或已被撤销。')
    expect(revokeResultMessage({ error: 'stale' })).toBe('规则列表已变化，撤销未执行。请刷新后重试。')
    expect(revokeResultMessage({ error: 'unavailable' })).toBe('撤销未完成（引擎不可达或拒绝）。请刷新规则列表核对。')
    expect(revokeResultMessage(undefined)).toBe('撤销未完成（引擎不可达或拒绝）。请刷新规则列表核对。')
  })

  test('PermissionRules SSR：details 块在场（开启后拉取——服务端 workspace 强制限定）', () => {
    const html = renderToString(<PermissionRules workspaceId='ws1' revision={0} />)
    expect(html).toContain('授权规则')
  })
})

describe('W4-S2 保存失败与执行状态分列', () => {
  test('saveRuleFailureMessage：失败面恒携执行状态行（已允许/已拒绝/已过期/未知）', () => {
    expect(saveRuleFailureMessage('stale', 'approved')).toContain('本次执行状态：已允许执行')
    expect(saveRuleFailureMessage('expired', 'denied')).toContain('本次执行状态：已拒绝')
    expect(saveRuleFailureMessage('already_consumed', 'expired')).toContain('本次执行状态：已过期')
    expect(saveRuleFailureMessage(undefined, undefined)).toContain('本次执行状态：未知')
    // 各失败原因保留独立前因文案（stale/expired/already_consumed/兜底）
    expect(saveRuleFailureMessage('stale', undefined)).toContain('规则列表已变化')
    expect(saveRuleFailureMessage('expired', undefined)).toContain('审批已过期')
    expect(saveRuleFailureMessage('already_consumed', undefined)).toContain('该审批已处理')
    expect(saveRuleFailureMessage('other', undefined)).toContain('未确认规则保存成功')
  })
})
