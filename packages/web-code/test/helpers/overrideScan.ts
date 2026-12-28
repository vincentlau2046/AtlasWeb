// W-UI1 收官勘察扫描器（F4 终裁入仪器册常置腿——docs/2026-12-28-wui1-override-scan.md）：
// token 消费规则的同选择器全变体遮蔽扫描——三形判定（归一恒等/无引号变体/
// 作用域前缀后位）× 属性冲突检测。同根因族三漏网实证（thread-radius/无引号
// 气泡/nav pill——T4/T5 覆盖块勘察不全教训的机械化）。
import { readFileSync } from 'node:fs'

export type OverrideFinding = {
  prop: string
  selector: string
  tokenValue: string
  laterSelector: string
  laterValue: string
}

type Rule = { selector: string; props: Map<string, string>; pos: number }

const TOKEN_PROPS = [
  'background', 'background-color', 'border', 'border-color', 'border-radius',
  'color', 'font-size', 'box-shadow', 'min-height', 'padding',
]

function parseRules(css: string): Rule[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules: Rule[] = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(stripped)) !== null) {
    const selector = m[1]!.trim().split('\n').pop()!.trim()
    if (!selector || selector.startsWith('@')) continue
    const props = new Map<string, string>()
    for (const decl of m[2]!.split(';')) {
      const c = decl.indexOf(':')
      if (c > 0) props.set(decl.slice(0, c).trim().toLowerCase(), decl.slice(c + 1).trim())
    }
    rules.push({ selector, props, pos: m.index })
  }
  return rules
}

const norm = (s: string): string => s.replace(/['"]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()

function sameElement(tn: string, on: string): boolean {
  if (on === tn) return true
  const tcore = tn.split(' ').pop()!
  const ocore = on.split(' ').pop()!
  if (tcore !== ocore) return false
  // 同核心：归一恒等已判；此处 = 作用域前缀变体（.x .y vs .y）或无前缀反向。
  return on.endsWith(' ' + tn) || tn.endsWith(' ' + on)
}

export function scanOverrides(cssPath: string): { findings: OverrideFinding[]; rulesScanned: number; tokenRules: number } {
  const rules = parseRules(readFileSync(cssPath, 'utf8'))
  const tokenRules = rules.filter(r => [...r.props.values()].some(v => v.includes('--atlas-')))
  const findings: OverrideFinding[] = []
  for (const tr of tokenRules) {
    const tn = norm(tr.selector)
    for (const or of rules) {
      if (or.pos <= tr.pos) continue
      if (!sameElement(tn, norm(or.selector))) continue
      for (const prop of TOKEN_PROPS) {
        const tv = tr.props.get(prop)
        const ov = or.props.get(prop)
        if (!tv || !ov) continue
        if (tv.includes('--atlas-') && !ov.includes('--atlas-') && ov !== 'inherit' && ov !== 'none') {
          findings.push({ prop, selector: tr.selector, tokenValue: tv, laterSelector: or.selector, laterValue: ov })
        }
      }
    }
  }
  return { findings, rulesScanned: rules.length, tokenRules: tokenRules.length }
}
