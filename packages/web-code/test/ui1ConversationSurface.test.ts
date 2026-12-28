// W-UI1 T4（工单 v1.0 §实施卡序 T4 行 3-4/7-8——§技能出处表 composer/对话行锚）：
// 会话头+消息流+Composer 规范 §2 落形静态腿：
// - 输入区 16px 圆角卡 = --atlas-radius-input token 消费（key 原名 composer——
//   只读词表 §1 禁词冲突随波改名 input，值冻结；fallback 保逐面退役——裁 B 形）。
// - 圆形发送钮 = primary 蓝底 + pill 圆 + Phosphor 纸飞机（pw 可达名 '发送' 保形）。
// - 占位文「与 Atlas 协作」形。
// - 访问模式 chip = 权限 select chip 化（pill + interactive 蓝——语义 <select> 保形）。
// - 消息面 token 消费：user 气泡 surface/border 语义色 + meta 12px token。
// 气泡二分/760px 列为既有达标面（data-role 分支 + --reading-column 在役，§现状盘点）。
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const VIEWS = join(import.meta.dir, '..', 'src')
const css = () => readFileSync(join(VIEWS, 'views', 'views.css'), 'utf8')
const composer = () => readFileSync(join(VIEWS, 'views', 'Composer.tsx'), 'utf8')

/** Pull one CSS rule body by selector literal. */
function rule(source: string, selector: string): string {
  const i = source.indexOf(selector)
  expect(i, `selector 在场: ${selector}`).toBeGreaterThanOrEqual(0)
  const open = source.indexOf('{', i)
  const close = source.indexOf('}', open)
  return source.slice(open + 1, close)
}

describe('W-UI1 T4 会话面', () => {
  test('输入区 16px 圆角卡 = --atlas-radius-input token 消费', () => {
    const body = rule(css(), '.webcode-exec-composer-input {')
    expect(body).toContain('var(--atlas-radius-input, 16px)')
  })

  test('圆形发送钮：primary 蓝底 + pill 圆 + Phosphor 纸飞机 + 可达名保形', () => {
    const c = css()
    // 发送钮规则（data-exec-submit 锚）消费 primary + pill token；
    // lastIndexOf 跳过 touch-media 44px 先行块（331 行）取主规则。
    const submitIdx = c.lastIndexOf('button[data-exec-submit] {')
    expect(submitIdx, '发送钮规则在场').toBeGreaterThanOrEqual(0)
    const body = c.slice(c.indexOf('{', submitIdx) + 1, c.indexOf('}', submitIdx))
    expect(body).toContain('var(--atlas-color-primary')
    expect(body).toContain('var(--atlas-radius-pill')
    // 组件面：纸飞机具名导入 + 钮内零文字子（icon-only）+ aria-label 保 pw 可达名。
    const src = composer()
    expect(src).toContain('PaperPlaneRight')
    expect(src).toMatch(/aria-label='发送'/)
    expect(src).not.toMatch(/>\s*发送\s*</)
  })

  test('占位文「与 Atlas 协作」形（首条消息面）', () => {
    expect(composer()).toContain('与 Atlas 协作')
  })

  test('访问模式 chip：权限 select pill 化 + interactive 蓝消费（语义保形）', () => {
    const body = rule(css(), '.webcode-permission-controls select {')
    expect(body).toContain('var(--atlas-radius-pill')
    expect(body).toContain('var(--atlas-color-primary')
  })

  test('消息面 token 消费：user 气泡语义色 + meta 12px token', () => {
    const c = css()
    const userBody = rule(c, ".web-code-message[data-role='user'] {")
    expect(userBody).toContain('var(--atlas-color-muted')
    expect(userBody).toContain('var(--atlas-color-border')
    // meta 双规则块统一 12px token（双源消歧——旧值废除）。
    expect(rule(c, '.web-code-message-meta {')).toContain('var(--atlas-font-size-meta, 12px)')
    expect(c).not.toMatch(/\.web-code-message-meta \{[^}]*11px/)
  })

  test('thread-face composer 卡 token 消费（.atlas-thread 高优先级覆盖随行——④活体漏网修）', () => {
    const c = css()
    const i = c.indexOf('.atlas-thread .webcode-exec-composer-input {')
    expect(i, 'thread-face 覆盖规则在场').toBeGreaterThanOrEqual(0)
    const body = c.slice(c.indexOf('{', i) + 1, c.indexOf('}', i))
    expect(body).toContain('var(--atlas-radius-input')
  })

  test('thread-era 无引号覆盖块 token 消费（④活体二巡漏网第二处——flat 形几何保，muted 填充归一）', () => {
    const c = css()
    const i = c.indexOf('.web-code-message[data-role=user] {')
    expect(i, 'thread-era 覆盖块在场').toBeGreaterThanOrEqual(0)
    const body = c.slice(c.indexOf('{', i) + 1, c.indexOf('}', i))
    expect(body).toContain('var(--atlas-color-muted')
  })

  test('nav 激活 pill thread-era 覆盖块 token 消费（收官勘察 finding——T3 muted pill 审定形归一）', () => {
    const c = css()
    const i = c.indexOf('.web-code-nav-row[data-selected] { background:')
    expect(i, 'thread-era nav 覆盖块在场').toBeGreaterThanOrEqual(0)
    const body = c.slice(c.indexOf('{', i) + 1, c.indexOf('}', i))
    expect(body).toContain('var(--atlas-color-muted')
    // T3 审定形：inset 条弃（pill 形为激活语义）。
    expect(body).not.toContain('inset')
  })
})
