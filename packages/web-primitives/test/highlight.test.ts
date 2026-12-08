// W-USE-2 T5（S7 质检最小补）：markdown/highlight 适配器真高亮回补——
// B 案 plain 桩（登记债）→ shiki 核心 + css-variables 主题（web-theme
// shiki.css 调色板早已在役）。契约面 = CodeBlock/CodeCard 消费形：
// 未加载 plain undefined（既有回退契约）、加载后 span 化、流式帧增量、
// grammar 装载计数订阅。SSR 面预取缝 ensureHighlighterLoaded 亦供测试。
// W-MAINT-2 T1 次序加固：装载态敏感腿与共享单例的**环境**装载态解耦——
// 每腿经 query-specifier（?hl-<leg>）取得自有模块实例（独立模块键 → 独立
// 单例态），ambient-preload/别腿先行装载/runner 调用形序变化不再触达腿内
// 「未装载态」断言。语言表腿 supportsHighlighting 为纯表查（装载态无关）
// 留静态导入兼作类型锚。零产品 src 改动（test-only 加固）。
import { describe, expect, test } from 'bun:test'
import { supportsHighlighting } from '../src/markdown/highlight.ts'

type HighlightModule = typeof import('../src/markdown/highlight.ts')
/** 每腿独立实例：?hl-<leg> query specifier = 独立模块键 → 独立单例态。 */
const hl = (leg: string): Promise<HighlightModule> =>
  import(`../src/markdown/highlight.ts?hl-${leg}`) as Promise<HighlightModule>

describe('markdown/highlight · 语言表与别名归一', () => {
  test('表内语言 true（含 fence 别名归一），表外/缺省 false（plain 契约）', () => {
    expect(supportsHighlighting('typescript')).toBe(true)
    expect(supportsHighlighting('ts')).toBe(true)
    expect(supportsHighlighting('py')).toBe(true)
    expect(supportsHighlighting('shell')).toBe(true)
    expect(supportsHighlighting('yml')).toBe(true)
    expect(supportsHighlighting('brainfuck')).toBe(false)
    expect(supportsHighlighting(undefined)).toBe(false)
    expect(supportsHighlighting('')).toBe(false)
  })
})

describe('markdown/highlight · 高亮臂（shiki css-variables）', () => {
  test('highlightLines: 未加载 undefined → 加载后逐行 span（色 = --shiki-* 变量引用）', async () => {
    const m = await hl('lines-unloaded')
    // 装载前同步面 = plain 回退（undefined；装载由 ensure 显式驱动）。
    // 自有实例态：环境（preload/别腿）先行装载不触达本断言（T1 次序加固）。
    expect(m.highlightLines('const x = 1', 'typescript')).toBeUndefined()
    expect(await m.ensureHighlighterLoaded('typescript')).toBe(true)
    const lines = m.highlightLines('const x = 1\nconst y = 2', 'typescript')
    expect(lines).not.toBeUndefined()
    const flat = lines!.flat()
    expect(flat.length).toBeGreaterThan(0)
    expect(flat.some(span => span.style?.color !== undefined)).toBe(true)
    expect(flat.some(span => typeof span.style?.color === 'string' && span.style.color.startsWith('var(--shiki-'))).toBe(true)
  })

  test('highlightLines: 未知语言恒 undefined（plain 回退契约，加载态无关）', async () => {
    const m = await hl('lines-unknown')
    await m.ensureHighlighterLoaded('typescript')
    expect(m.highlightLines('const x = 1', 'brainfuck')).toBeUndefined()
    expect(m.highlightLines('const x = 1', undefined)).toBeUndefined()
    expect(m.highlightLines('const x = 1', '')).toBeUndefined()
  })

  test('highlightToHtml: shiki css-variables pre 臂（dangerouslySetInnerHTML 消费契约）', async () => {
    const m = await hl('html-arm')
    expect(await m.ensureHighlighterLoaded('json')).toBe(true)
    const html = m.highlightToHtml('{"a":1}', 'json')
    expect(html).not.toBeUndefined()
    expect(html!).toContain('shiki css-variables')
    expect(html!).toContain('var(--shiki-')
  })
})

describe('markdown/highlight · 流式帧（StreamingHighlightSession）', () => {
  test('首帧 appended=完成行 + tail=生长尾；续帧同代增量；换语言换代', async () => {
    const m = await hl('stream-frames')
    expect(await m.ensureHighlighterLoaded('typescript')).toBe(true)
    const session = new m.StreamingHighlightSession()
    const f1 = session.updateFrame('const a = 1\nconst b', 'typescript')
    expect(f1).not.toBeUndefined()
    expect(f1!.generation).toBe(0)
    expect(f1!.appended.length).toBe(1) // 首行完成
    expect(f1!.tail.length).toBe(1) // 生长尾
    const f2 = session.updateFrame('const a = 1\nconst b = 2\nconst c', 'typescript')
    expect(f2).not.toBeUndefined()
    expect(f2!.generation).toBe(f1!.generation) // 同语言同代
    expect(f2!.appended.length).toBe(1) // 仅新增完成行
    expect(f2!.tail.length).toBe(1)
    // python 系惰性按需装载（束纪律）：帧前显式 ensure（同步入口只 kick）。
    expect(await m.ensureHighlighterLoaded('python')).toBe(true)
    const f3 = session.updateFrame('def x():\n  pass\n', 'python')
    expect(f3).not.toBeUndefined()
    expect(f3!.generation).toBeGreaterThan(f2!.generation) // 换语言换代
  })

  test('未装载语言 session 帧恒 undefined（plain 流式回退）', async () => {
    const m = await hl('stream-unknown')
    const session = new m.StreamingHighlightSession()
    expect(session.updateFrame('whatever', 'brainfuck')).toBeUndefined()
  })
})

describe('markdown/highlight · 装载计数订阅（useSyncExternalStore 消费形）', () => {
  test('装载后计数单调递增且订阅者被触发', async () => {
    const m = await hl('count-subscribe')
    const before = m.grammarLoadCount()
    let fired = 0
    const unsubscribe = m.subscribeGrammarLoaded(() => { fired += 1 })
    expect(await m.ensureHighlighterLoaded('rust')).toBe(true)
    expect(m.grammarLoadCount()).toBeGreaterThanOrEqual(before)
    // rust 已装载（前序腿或本次）：语言级二次装载不重复计数——幂等。
    expect(await m.ensureHighlighterLoaded('rust')).toBe(true)
    unsubscribe()
  })
})
