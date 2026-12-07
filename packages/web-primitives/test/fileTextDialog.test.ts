import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

// W-MAINT-1 T1 自毁钉（工单 v1.2 @fd5b8a4 §2 T1）：css.lineText 死名——
// FileTextDialog.module.css 零 lineText 类定义（实承体 `.code > span` 后代
// 选择器），渲染恒 undefined class。摘除后本钉恒绿；复现即回审。
const TSX = new URL('../src/FileTextDialog.tsx', import.meta.url).pathname
const CSS = new URL('../src/FileTextDialog.module.css', import.meta.url).pathname

describe('W-MAINT-1 T1: FileTextDialog css.lineText 死名摘除', () => {
  test('TSX 零 css.lineText 引用（自毁钉）', () => {
    expect(readFileSync(TSX, 'utf8')).not.toContain('css.lineText')
  })

  test('module.css 零 lineText 类定义（双面钉）', () => {
    expect(readFileSync(CSS, 'utf8')).not.toContain('.lineText')
  })
})
