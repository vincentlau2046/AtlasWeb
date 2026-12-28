// W-UI1 T5（工单 v1.0 §实施卡序 T5——§技能出处表卡片行锚：卡片=§2 圆角表 +
// read-only-distinction / error-clarity / color-not-only 技能规则）：
// - 审批卡 token 消费（W43 语义红线域——纯视觉，契约/语义零变更）。
// - 任务卡 tabular-nums（number-tabular 锚——#id/计数/revision 跳动抑制）。
// - 设置面 read-only 分立（read-only-distinction 锚——视觉分立于可写，语义
//   readOnly 属性既有在位）。
// - MCP 卡列表 + 图标/文本双通道（color-not-only 锚——状态文色不单独承义）。
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const VIEWS = join(import.meta.dir, '..', 'src')
const SETTINGS = join(VIEWS, 'settings')
const css = () => readFileSync(join(VIEWS, 'views', 'views.css'), 'utf8')

function rule(source: string, selector: string): string {
  const i = source.indexOf(selector)
  expect(i, `selector 在场: ${selector}`).toBeGreaterThanOrEqual(0)
  const open = source.indexOf('{', i)
  return source.slice(open + 1, source.indexOf('}', open))
}

describe('W-UI1 T5 卡片面', () => {
  test('审批卡 token 消费：card 圆角 + border 语义色（W43 语义零变更）', () => {
    // lastIndexOf 跳过 1718 行三选择器联合块，取 standalone 审批卡块。
    const body = rule(css().slice(css().lastIndexOf('.webcode-exec-approval {')), '.webcode-exec-approval {')
    expect(body).toContain('var(--atlas-radius-card')
    expect(body).toContain('var(--atlas-color-border')
  })

  test('任务卡 tabular-nums（数字跳动抑制）', () => {
    const body = rule(css(), '.webcode-task-list {')
    expect(body).toContain('font-variant-numeric: tabular-nums')
  })

  test('设置面 read-only 分立（read-only-distinction——视觉异于可写态）', () => {
    const body = rule(css(), '.web-code-provider-settings :is(input, select, textarea):read-only {')
    expect(body).toContain('var(--atlas-color-muted')
  })

  test('MCP 卡列表：card 圆角 + border + 图标/文本双通道', () => {
    const c = css()
    expect(rule(c, '.webcode-mcp-list li {')).toContain('var(--atlas-radius-card')
    const mcp = readFileSync(join(SETTINGS, 'McpPanel.tsx'), 'utf8')
    expect(mcp).toContain("@phosphor-icons/react")
    expect(mcp).toMatch(/aria-hidden='true'/)
    // 文本通道保形（color-not-only——状态文色不单独承义）。
    expect(mcp).toContain('已连接')
    expect(mcp).toContain('已禁用')
  })

  test('设置面三件零字形（纪律扫域随 T5 扩展）', () => {
    const GLYPHS = ['★', '✎', '✕', '↩', '⧉', '⟳', '＋', '✓']
    for (const f of ['McpPanel.tsx', 'ProviderSettingsPanel.tsx', 'settingsPanel.tsx']) {
      const src = readFileSync(join(SETTINGS, f), 'utf8')
      for (const g of GLYPHS) {
        expect(src.includes(g), `${f} 含字形 ${g}`).toBe(false)
      }
    }
  })
})
