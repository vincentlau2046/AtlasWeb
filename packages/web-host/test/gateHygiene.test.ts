// W48 收官波 T2（工单 v1.0 §2——G 卫生机械化三件）：
//   H1 安装品 cli.js sha256 重算腿（gateTruthTable.ts:8-10 登记债销项）：
//      node_modules 安装品 dist/cli.js 重算 sha256 ≡ gezi-i.json 载体锚前缀
//      （install ≡ attestation 链 fail-closed——安装漂移/陈旧即 RED）。
//   H2 EXPECTED 单源化腿（裁定②——pin bump 双源改单源）：gateTruthTable
//      upgradeVersion 期望值派生自 repo pin（carrierPin()），attestation
//      对表语义不变（staleness 检查本体——attestation 文件对 repo 现值）。
//   H3 gezi-refresh 纯函数腿（裁定③——纯工具脚本起步）：bun 套件输出计数
//      解析 + gezi-i stamp 形（脚本 IO 薄壳零测试面）。
import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  expectedUpgradeVersion,
  verifyPairingRollbackAttestation,
} from '../src/gateTruthTable'
import { parseSuiteCounts, stampAttestation } from '../../../scripts/gezi-refresh.ts'

const repoRoot = join(import.meta.dir, '..', '..', '..')

describe('W48 T2 G 卫生机械化（工单 v1.0 §2 T2）', () => {
  test('H1 安装品 cli.js sha256 重算 ≡ gezi-i 载体锚（install ≡ attestation 链）', () => {
    const cliPath = join(repoRoot, 'node_modules', '@atlaswork', 'atlascode', 'dist', 'cli.js')
    expect(existsSync(cliPath)).toBe(true)
    const actual = createHash('sha256').update(readFileSync(cliPath)).digest('hex')
    const attestation = JSON.parse(readFileSync(join(repoRoot, 'docs', 'attestations', 'gezi-i.json'), 'utf8')) as {
      carrier: { upgradeVersion: string; upgradeSha256Prefix: string }
    }
    expect(actual.startsWith(attestation.carrier.upgradeSha256Prefix)).toBe(true)
    // 安装版本 ≡ attestation upgrade 版本（链内第二锚）
    const installedPkg = JSON.parse(readFileSync(join(repoRoot, 'node_modules', '@atlaswork', 'atlascode', 'package.json'), 'utf8')) as { version: string }
    expect(installedPkg.version).toBe(attestation.carrier.upgradeVersion)
  })

  test('H2 EXPECTED 单源化：upgradeVersion 期望 ≡ repo pin（attestation 对表现值）', () => {
    const root = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
    const pin = root.dependencies?.['@atlaswork/atlascode'] ?? ''
    expect(expectedUpgradeVersion()).toBe(pin)
    // attestation 对表语义保持：verify 仍以现值为期望（staleness 检查本体）
    const r = verifyPairingRollbackAttestation()
    expect(r.state).toBe('satisfied')
  })

  test('H3 gezi-refresh 纯函数：套件计数解析 + stamp 形', () => {
    // bun test 尾行真形（全仓实跑输出样本）
    const sample = [
      '  some noise line',
      ' 1405 pass',
      ' 1 skip',
      ' 0 fail',
      'Ran 1406 tests across 147 files. [45.20s]',
      '',
    ].join('\n')
    const counts = parseSuiteCounts(sample)
    expect(counts).toEqual({ pass: 1405, fail: 0, skip: 1 })
    // 解析拒形：零 pass 行 → null（fail-closed，不 stamp）
    expect(parseSuiteCounts('garbage output')).toBeNull()
    expect(parseSuiteCounts(' 5 pass\n 2 fail')).toBeNull() // fail≠0 拒 stamp
    // stamp：hostPass/reportCommit/date 三点更新，其余面逐字保留
    const original = readFileSync(join(repoRoot, 'docs', 'attestations', 'gezi-i.json'), 'utf8')
    const stamped = stampAttestation(original, { pass: 1406, fail: 0, skip: 1 }, 'a'.repeat(40), '2026-12-28')
    const obj = JSON.parse(stamped) as Record<string, unknown>
    expect(obj.reportCommit).toBe('a'.repeat(40))
    const suites = obj.suites as Record<string, number>
    expect(suites.hostPass).toBe(1406)
    expect(suites.hostFail).toBe(0)
    expect((obj.carrier as Record<string, unknown>).upgradeVersion).toBe('0.1.181') // carrier 面零触
    // stamp 幂等形：同输入同输出
    expect(stampAttestation(original, { pass: 1406, fail: 0, skip: 1 }, 'a'.repeat(40), '2026-12-28')).toBe(stamped)
  })
})
