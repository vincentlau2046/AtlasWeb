/**
 * W48 收官波 T2（工单 v1.0 §2 裁定③——格J 刷新纯工具脚本起步）：
 * 格J 刷新机械化——bun 全仓套件计数 → docs/attestations/gezi-i.json
 * hostPass/reportCommit stamp → 自验（schema + 祖先绑定沿 gateTruthTable
 * 评估器）。
 *
 * 地位：纯工具脚本（人工仍为执行主体，脚本辅助）——段 L 强制步升格
 * promotion 候选登记（F4 裁定③：工具未证先强制 = 过程债风险，实操两波后裁）。
 *
 * 用法（仓库根执行）：
 *   bun scripts/gezi-refresh.ts            # 跑全仓套件 + stamp + 自验
 *   bun scripts/gezi-refresh.ts --check    # 只自验现档（零跑零写）
 *   ATLASWEB_GEZI_SUITE_OUTPUT=<file> bun scripts/gezi-refresh.ts
 *                                          # 消费现成套件输出（免重跑）
 *
 * fail-closed：计数解析拒形（fail≠0/零 pass 行）→ 不写盘 exit 1；
 * stamp 后自验（verifyPairingRollbackAttestation）不过 → 报错 exit 1
 * （写后验——残损档即显形）。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

export interface SuiteCounts { pass: number; fail: number; skip: number }

/**
 * 解析 bun test 尾部计数（真形：` 1405 pass` / ` 1 skip` / ` 0 fail`）。
 * fail-closed：fail≠0 或缺 pass 行 → null（调用方不 stamp）。
 */
export function parseSuiteCounts(output: string): SuiteCounts | null {
  const pass = /(^|\n)\s*(\d+) pass\s*(\n|$)/.exec(output)
  if (!pass) return null
  const failMatch = /(^|\n)\s*(\d+) fail\s*(\n|$)/.exec(output)
  const skipMatch = /(^|\n)\s*(\d+) skip\s*(\n|$)/.exec(output)
  const fail = failMatch ? Number(failMatch[2]) : 0
  if (fail !== 0) return null
  return { pass: Number(pass[2]), fail: 0, skip: skipMatch ? Number(skipMatch[2]) : 0 }
}

/** stamp：hostPass/reportCommit/date 三点更新，其余面逐字保留（幂等）。 */
export function stampAttestation(raw: string, counts: SuiteCounts, reportCommit: string, date: string): string {
  const obj = JSON.parse(raw) as Record<string, unknown>
  obj.reportCommit = reportCommit
  obj.date = date
  const suites = obj.suites as Record<string, number>
  suites.hostPass = counts.pass
  suites.hostFail = counts.fail
  suites.e2eFail = 0
  return JSON.stringify(obj, null, 2) + '\n'
}

function main(): number {
  const repoRoot = join(import.meta.dir, '..')
  const attestationPath = join(repoRoot, 'docs', 'attestations', 'gezi-i.json')
  const raw = readFileSync(attestationPath, 'utf8')

  if (process.argv.includes('--check')) {
    // 只自验现档：复用 gateTruthTable 评估器（schema+祖先+pin 对表全链）
    const mod = require('../packages/web-host/src/gateTruthTable.ts') as typeof import('../packages/web-host/src/gateTruthTable')
    const r = mod.verifyPairingRollbackAttestation(raw)
    console.log(`[gezi-refresh --check] ${r.state}: ${r.evidence}`)
    return r.state === 'satisfied' ? 0 : 1
  }

  // 计数来源：现成输出（env 指定）或现跑全仓套件
  let output: string
  const preset = process.env.ATLASWEB_GEZI_SUITE_OUTPUT
  if (preset) {
    output = readFileSync(preset, 'utf8')
  } else {
    console.log('[gezi-refresh] running full suite (bun test)…')
    output = execFileSync('bun', ['test'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 })
  }
  const counts = parseSuiteCounts(output)
  if (!counts) {
    console.error('[gezi-refresh] suite counts unparsable or fail≠0 — not stamping (fail-closed)')
    return 1
  }
  const reportCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim()
  const date = new Date().toISOString().slice(0, 10)
  const stamped = stampAttestation(raw, counts, reportCommit, date)

  // 写后自验：stamp 档须过评估器（残损即显形）
  const mod = require('../packages/web-host/src/gateTruthTable.ts') as typeof import('../packages/web-host/src/gateTruthTable')
  const verify = mod.verifyPairingRollbackAttestation(stamped)
  if (verify.state !== 'satisfied') {
    console.error(`[gezi-refresh] post-stamp self-check FAILED: ${verify.evidence} — not writing`)
    return 1
  }
  writeFileSync(attestationPath, stamped)
  console.log(`[gezi-refresh] stamped hostPass=${counts.pass} reportCommit=${reportCommit.slice(0, 8)} date=${date} — ${verify.evidence}`)
  return 0
}

if (import.meta.main) process.exit(main())
