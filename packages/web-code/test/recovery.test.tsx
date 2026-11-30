// W-USE-1 格 3（②b 未授权恢复屏）SSR 腿（DOM-free，views.test.tsx 同形）：
// 人读恢复面契约——说明（detail 在场）+ launch token 输入 + Redeem 提交 +
// 获取新链接指引（重启实例/向运营方索取 = token 面唯一正解路径显文——
// token 系进程生命周期内存 Set（auth.ts:65/:74），重启必作废，复活形不存
// 在）+ role=alert/AtlasWeb 词汇族连续（A1 'expired link explains recovery'
// 腿兼容）。交互行为（redeem fetch/reload）= browser 级（pw 候选腿）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { LaunchRecoveryScreen } from '../src/recovery.tsx'

describe('LaunchRecoveryScreen (W-USE-1 格 3)', () => {
  const html = renderToString(<LaunchRecoveryScreen detail='HTTP 401 unauthorized' redeem={async () => true} />)

  test('role=alert + AtlasWeb 词汇族（recovery notice 词族连续，A1 腿兼容）', () => {
    expect(html).toContain('role="alert"')
    expect(html).toContain('AtlasWeb')
    expect(html).toContain('data-recovery-notice')
  })

  test('说明面：boot 失败 detail 在场 + 单次性解释 + 零自动授权显文', () => {
    expect(html).toContain('HTTP 401 unauthorized')
    expect(html).toContain('single-use')
    expect(html).toContain('No automatic authorization')
  })

  test('token 输入 + Redeem 提交面在场（role/aria 锚）', () => {
    expect(html).toContain('aria-label="Launch token"')
    expect(html).toContain('data-recovery-token-input')
    expect(html).toContain('data-recovery-redeem')
    expect(html).toContain('>Redeem<')
  })

  test('获取新链接指引：重启实例/向运营方索取（token 面唯一正解路径显文）', () => {
    expect(html).toContain('restart the instance')
    expect(html).toContain('operator')
  })

  test('小写 atlasweb 命令词在场（A1 既有腿 :85 toContainText 大小写敏感兼容钉——终审 Critical 1）', () => {
    expect(html).toContain('atlasweb')
  })

  test('invalid 态初始不在场（交互态归 browser 腿；SSR 初始无）', () => {
    expect(html).not.toContain('data-recovery-invalid')
  })
})
