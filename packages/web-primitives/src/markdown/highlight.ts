// Adapted from dsh@dsh-v0.2.2-rc.2 (T6-A Task 5): B 案 plain 桩（回审
// 2026-11-20，登记债）→ W-USE-2 T5（S7 质检最小补）真高亮回补。
// shiki 核心 + JavaScript regex 引擎（零 wasm）+ css-variables 主题工厂
// （v4 移除捆绑主题，createCssVariablesTheme 出同形 var(--shiki-*) 色引用；
// 调色板值 = web-theme styles/shiki.css 早已在役的亮/暗 sheet）。
// 消费契约面（CodeBlock/CodeCard/diff-fence，原形未动）：
// - 同步入口未装载/未知语言 → undefined（plain 回退臂，dsh 既有路径）；
// - 装载异步进行，完成后 grammarLoadCount 单调递增 + 订阅者触发
//   （useSyncExternalStore 消费形 → memo 重算拾取高亮）；
// - HTML 臂出 'shiki css-variables' pre（CodeBlock SHIKI_PRE_PROPS 镜像形）。
// 语法束纪律：会话常用语言有界集——19 语法经 shiki 子径（shiki/langs/*.mjs）
// 静态入主包（dist 单 bundle 契约，apps/atlasweb 烟测以 assets[0] 为 bundle；
// shiki 根入口的 346 全束动态图会炸出数百 chunk——禁用）；registration 仍惰性
// 按需（loadLanguage 在首次消费时才解析记号化器）。fence info 别名归一
//（v4 移除 alias 表，本表承接）。
import {
  createCssVariablesTheme,
  createHighlighterCore,
  type HighlighterCore,
} from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import bashGrammar from 'shiki/langs/bash.mjs'
import cGrammar from 'shiki/langs/c.mjs'
import cppGrammar from 'shiki/langs/cpp.mjs'
import cssGrammar from 'shiki/langs/css.mjs'
import diffGrammar from 'shiki/langs/diff.mjs'
import goGrammar from 'shiki/langs/go.mjs'
import htmlGrammar from 'shiki/langs/html.mjs'
import javaGrammar from 'shiki/langs/java.mjs'
import javascriptGrammar from 'shiki/langs/javascript.mjs'
import jsonGrammar from 'shiki/langs/json.mjs'
import jsxGrammar from 'shiki/langs/jsx.mjs'
import markdownGrammar from 'shiki/langs/markdown.mjs'
import pythonGrammar from 'shiki/langs/python.mjs'
import rustGrammar from 'shiki/langs/rust.mjs'
import sqlGrammar from 'shiki/langs/sql.mjs'
import tsxGrammar from 'shiki/langs/tsx.mjs'
import typescriptGrammar from 'shiki/langs/typescript.mjs'
import xmlGrammar from 'shiki/langs/xml.mjs'
import yamlGrammar from 'shiki/langs/yaml.mjs'

/** One styled token span within a line. */
export interface HighlightSpan {
  text: string
  style?: import('react').CSSProperties | undefined
}

/** One streaming frame: immutable completed lines plus the growing tail. */
export interface StreamingHighlightFrame {
  generation: number
  appended: readonly HighlightSpan[][]
  tail: readonly HighlightSpan[][]
}

/** 会话常用语法束（有界集；registration 惰性按需——首消费才解析记号化器）。 */
const HIGHLIGHT_LANGS: ReadonlySet<string> = new Set([
  'typescript', 'javascript', 'tsx', 'jsx', 'json', 'python', 'bash', 'css',
  'html', 'xml', 'sql', 'rust', 'go', 'java', 'c', 'cpp', 'yaml', 'markdown', 'diff',
])

/** 束内语法注册输入（shiki/langs 子径 default = LanguageRegistration[]，静态入主包）。 */
const GRAMMAR_LANGS: Readonly<Record<string, unknown>> = {
  bash: bashGrammar,
  c: cGrammar,
  cpp: cppGrammar,
  css: cssGrammar,
  diff: diffGrammar,
  go: goGrammar,
  html: htmlGrammar,
  java: javaGrammar,
  javascript: javascriptGrammar,
  json: jsonGrammar,
  jsx: jsxGrammar,
  markdown: markdownGrammar,
  python: pythonGrammar,
  rust: rustGrammar,
  sql: sqlGrammar,
  tsx: tsxGrammar,
  typescript: typescriptGrammar,
  xml: xmlGrammar,
  yaml: yamlGrammar,
}

/** fence info 别名 → 束内规范 id（v4 无 alias 表；text/plain → 无高亮）。 */
const LANG_ALIASES: Readonly<Record<string, string>> = {
  ts: 'typescript',
  js: 'javascript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  yml: 'yaml',
  md: 'markdown',
  golang: 'go',
  rs: 'rust',
  'c++': 'cpp',
  cjs: 'javascript',
  mjs: 'javascript',
  text: '',
  txt: '',
  plain: '',
  plaintext: '',
}

/**
 * Whether a language has a registered grammar (fence aliases normalized).
 * 纯表查（装载态无关）——工具栏语言标签与高亮门的共享判据。
 */
export function supportsHighlighting(lang: string | undefined): boolean {
  return normalizeLanguage(lang) !== null
}

/** fence info → 束内规范 id；null = 无高亮契约（plain 回退）。 */
function normalizeLanguage(lang: string | undefined): string | null {
  if (lang === undefined) return null
  const raw = lang.trim().toLowerCase()
  if (raw.length === 0) return null
  if (raw in LANG_ALIASES) {
    const mapped = LANG_ALIASES[raw]!
    return mapped.length > 0 && HIGHLIGHT_LANGS.has(mapped) ? mapped : null
  }
  return HIGHLIGHT_LANGS.has(raw) ? raw : null
}

// —— 装载态（模块级单例；同步入口查表、异步装载回填）——————
let core: HighlighterCore | null = null
let corePromise: Promise<HighlighterCore> | null = null
let loadCount = 0
const listeners = new Set<() => void>()

function fireLoadCount(): void {
  loadCount += 1
  for (const listener of listeners) listener()
}

function ensureCore(): Promise<HighlighterCore> {
  corePromise ??= createHighlighterCore({
    themes: [createCssVariablesTheme()],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  }).then(highlighter => {
    core = highlighter
    fireLoadCount()
    return highlighter
  })
  return corePromise
}

/**
 * Lazy-grammar load subscription. Fires after core/theme and each grammar
 * lands — the useSyncExternalStore refresh signal for plain→highlight swap.
 */
export function subscribeGrammarLoaded(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Monotonic grammar-load counter. */
export function grammarLoadCount(): number {
  return loadCount
}

/**
 * Ensure the highlighter core (and, when named, the grammar) is loaded.
 * 预取缝：SSR 预热与测试装载共用；生产路径由同步入口惰性触发（highlightLines
 * 内 kick），此处显式等待返回装载结果（未知语言 false，不抛）。
 */
export async function ensureHighlighterLoaded(lang?: string): Promise<boolean> {
  const id = normalizeLanguage(lang)
  if (id === null) return false
  const highlighter = await ensureCore()
  if (highlighter.getLoadedLanguages().includes(id)) return true
  const grammar = GRAMMAR_LANGS[id]
  if (grammar === undefined) return false
  try {
    await highlighter.loadLanguage(grammar as never)
  } catch {
    return false // 语法装载失败 = 该语言恒 plain（不崩消费面）
  }
  fireLoadCount()
  return true
}

/** ThemedToken → span 面（css-variables 色引用直传 style.color）。 */
function toSpanLines(code: string, id: string): HighlightSpan[][] | undefined {
  if (core === null) return undefined
  try {
    const { tokens } = core.codeToTokens(code, { lang: id, theme: 'css-variables' })
    return tokens.map(line => line.map(token => ({
      text: token.content,
      style: tokenStyle(token),
    })))
  } catch {
    return undefined // 记号化失败 = plain 回退（不崩渲染）
  }
}

/** shiki fontStyle 位面 → CSS（1 italic / 2 bold / 4 underline）。 */
function tokenStyle(token: { color?: string; fontStyle?: number }): import('react').CSSProperties {
  const style: import('react').CSSProperties = {}
  if (typeof token.color === 'string') style.color = token.color
  const font = token.fontStyle ?? 0
  if ((font & 1) !== 0) style.fontStyle = 'italic'
  if ((font & 2) !== 0) style.fontWeight = 'bold'
  if ((font & 4) !== 0) style.textDecoration = 'underline'
  return style
}

/** 同步入口装载门：未就绪即 kick 异步装载并回 plain（消费面经计数订阅重拾）。 */
function loadedTokenLines(code: string, lang: string | undefined): HighlightSpan[][] | undefined {
  const id = normalizeLanguage(lang)
  if (id === null) return undefined
  if (core === null || !core.getLoadedLanguages().includes(id)) {
    void ensureHighlighterLoaded(lang)
    return undefined
  }
  return toSpanLines(code, id)
}

/**
 * Highlight one source fragment into one token list per line.
 * 未装载/未知语言/记号化失败 → undefined（plain 回退，dsh 契约）。
 */
export function highlightLines(code: string, lang: string | undefined): HighlightSpan[][] | undefined {
  return loadedTokenLines(code, lang)
}

/**
 * Settled-arm HTML highlight ('shiki css-variables' pre 臂；shiki 自产 span
 * 树内含转义——CodeBlock dangerouslySetInnerHTML 消费即 shiki 文档认可路径）。
 */
export function highlightToHtml(code: string, lang: string | undefined): string | undefined {
  const id = normalizeLanguage(lang)
  if (id === null) return undefined
  if (core === null || !core.getLoadedLanguages().includes(id)) {
    void ensureHighlighterLoaded(lang)
    return undefined
  }
  try {
    return core.codeToHtml(code, { lang: id, theme: 'css-variables' })
  } catch {
    return undefined
  }
}

/**
 * Incremental streaming highlight session. 每帧全量记号化（会话围栏短，
 * O(n²) 可纳——原 dsh 增量记号器源随桩出局，最小回补取全量重算 + 帧契约
 * 增量交付：完成行组不变量由 appended 语义保持，消费侧 DOM 分组零重排）。
 */
export class StreamingHighlightSession {
  private generation = -1
  private language: string | null = null
  private completed = 0

  updateFrame(code: string, lang: string | undefined): StreamingHighlightFrame | undefined {
    const id = normalizeLanguage(lang)
    if (id === null) return undefined
    const lines = loadedTokenLines(code, lang)
    if (lines === undefined) return undefined
    const endsNewline = code.endsWith('\n')
    const completeCount = Math.max(0, endsNewline ? lines.length : lines.length - 1)
    // 换语言或完成行回缩（异常流形）→ 换代全量重建（消费侧 groups 清零）。
    if (this.language !== id || completeCount < this.completed) {
      this.generation += 1
      this.completed = 0
    }
    const frame: StreamingHighlightFrame = {
      generation: this.generation,
      appended: lines.slice(this.completed, completeCount),
      tail: lines.slice(completeCount),
    }
    this.language = id
    this.completed = completeCount
    return frame
  }
}
