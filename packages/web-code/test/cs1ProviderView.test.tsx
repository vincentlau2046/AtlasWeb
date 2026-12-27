// W45 卡 1 T1（工单 docs/2026-12-26-w0146-card1-settings-view-ticket.md v1.0 §1 T1）：
// CS1 view 消费显文契约（纯组件/helper 形——SSR 无 effect，接线归 pw T4 活体）。
// 腿：unavailable 分立显文 / view 投影显文（来源行 + 策略锁定徽记 + 文件异常
// 明文）/ viewDropped 注记 / 旧引擎零 view 块（基座守恒——CS-06）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { ProviderViewSection, providerReadFailureMessage, type Cs1View } from '../src/settings/ProviderSettingsPanel.tsx'

const richView: Cs1View = {
  cwd_realpath: '/home/vince/ws',
  default_model_ref: 'iff/glm-5.3-flash',
  default_model_source: 'user',
  providers: [
    { id: 'iff', origin: 'user', source: 'user', writable_via_cli: true, policy_locked: false, baseUrl: 'http://127.0.0.1:8999/v1', protocol: 'openai-completions', models: ['glm-5.3-flash'], hasKey: true },
    { id: 'qianfan', origin: 'policy', source: 'policy', writable_via_cli: false, policy_locked: true, baseUrl: null, protocol: 'openai-completions', models: ['glm-5.3'], hasKey: false },
  ],
  settings_file_errors: [{ source: 'user', code: 'corrupt' }],
}

describe('W45 卡 1 CS1 view 消费显文契约', () => {
  test('整面不可用 → 分立显文（禁伪空表——裁 A；与接口故障文案分立）', () => {
    expect(providerReadFailureMessage({ status: 'unavailable' })).toContain('设置读取暂不可用')
    expect(providerReadFailureMessage({ status: 'unavailable' })).toContain('重试')
    expect(providerReadFailureMessage({})).toContain('无法读取模型配置')
    expect(providerReadFailureMessage(undefined)).toBeNull()
  })

  test('view 在场 → 默认模型来源行 + 供应商标记行 + 策略锁定显文 + 文件异常明文', () => {
    const html = renderToString(<ProviderViewSection view={richView} viewDropped={false} />)
    expect(html).toContain('data-cs1-view')
    expect(html).toContain('默认模型')
    expect(html).toContain('iff/glm-5.3-flash')
    expect(html).toContain('来源 user')
    expect(html).toContain('data-cs1-provider-origin="user"')
    expect(html).toContain('data-cs1-provider-origin="policy"')
    expect(html).toContain('data-cs1-provider-policy-locked="true"')
    expect(html).toContain('策略锁定')
    expect(html).toContain('配置文件读取异常：user: corrupt')
  })

  test('viewDropped → 宿主校验未过注记（零伪 view）', () => {
    const html = renderToString(<ProviderViewSection view={null} viewDropped={true} />)
    expect(html).toContain('视图数据未通过宿主校验')
    expect(html).not.toContain('默认模型')
  })

  test('旧引擎零 view → 渲染零输出（基座照旧——CS-06 守恒）', () => {
    const html = renderToString(<ProviderViewSection view={null} viewDropped={false} />)
    expect(html).toBe('')
  })
})
