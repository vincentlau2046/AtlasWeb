// W-UI1 T2（工单 v1.0 §实施卡序 T2——§技能出处表图标行锚：Phosphor 库源 +
// 技能正文「No Emoji as Structural Icons / 禁字形」反模式）：
// - 静态扫描腿：触达面组件零字形图标（★✎✕↩⧉⟳＋ 族——反模式直证面）。
// - motion sheet 腿：reduced-motion 守卫落客户端 sheet（T1 Ruling 承接——
//   boot 头排零 media 不变量保）。
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const VIEWS = join(import.meta.dir, '..', 'src')
const TOUCHED = [
  'views/NavigationColumnView.tsx',
  'views/ConversationView.tsx',
  'views/Composer.tsx',
  'views/ProjectMenu.tsx',
  'views/WorkspaceListPanel.tsx',
]
const GLYPHS = ['★', '✎', '✕', '↩', '⧉', '⟳', '＋', '✓']

describe('W-UI1 T2 图标纪律', () => {
  test('触达面组件零字形图标（Phosphor 替换后——反模式清零）', () => {
    for (const f of TOUCHED) {
      const src = readFileSync(join(VIEWS, f), 'utf8')
      for (const g of GLYPHS) {
        expect(src.includes(g), `${f} 含字形 ${g}（须 Phosphor 替换）`).toBe(false)
      }
    }
  })

  test('Phosphor 经命名导入（tree-shaking 形——裁 C bundle 面验收前置）', () => {
    for (const f of TOUCHED) {
      const src = readFileSync(join(VIEWS, f), 'utf8')
      for (const m of src.matchAll(/from '@phosphor-icons\/react'/g)) {
        // 同文件 import 行必须具名（禁 namespace import）。
        const line = src.slice(Math.max(0, m.index - 200), m.index)
        expect(line.includes('import {'), `${f} Phosphor 须具名导入`).toBe(true)
      }
    }
  })

  test('reduced-motion 守卫在客户端 sheet（T1 Ruling 承接——motion tokens 消费）', () => {
    const css = readFileSync(join(VIEWS, '..', '..', 'web-theme', 'src', 'styles', 'motion.css'), 'utf8')
    expect(css).toContain('prefers-reduced-motion')
    expect(css).toContain('var(--atlas-motion-')
  })
})
