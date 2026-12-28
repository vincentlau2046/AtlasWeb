// W-UI1 收官勘察常置腿（F4 终裁入仪器册——W-UI1 族回归随附）：
// token 消费规则的同选择器全变体遮蔽扫描（420 规则×三形×九属性——
// 三漏网同根因族：thread-radius/无引号气泡/nav pill）。
// 判据：零遮蔽 finding（flat 几何裁形 border:0 = 已裁 accepted 面记档例外）。
import { describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { scanOverrides } from './helpers/overrideScan'

const VIEWS = join(import.meta.dir, '..', 'src', 'views', 'views.css')

describe('W-UI1 收官勘察常置腿（覆盖块全变体遮蔽扫描）', () => {
  test('views.css 零 token 遮蔽 finding（flat border:0 已裁形除外）', () => {
    const { findings } = scanOverrides(VIEWS)
    const accepted = findings.filter(f => f.prop === 'border' && f.laterValue === '0')
    const real = findings.filter(f => !accepted.includes(f))
    expect(real, `零遮蔽（现存 findings: ${real.map(f => `${f.selector}[${f.prop}]`).join('; ')}）`).toEqual([])
  })
})
