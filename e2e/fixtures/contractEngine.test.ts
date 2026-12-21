/**
 * rig fail-closed 修形判据（F4 派单 2026-12-22——02 PATH 陷阱变体第二笔）：
 * trust 族契约腿引擎源 = ATLASCODE_TGZ co-extract 隔离 bin + 版本地板预检
 * fail-closed。RED 形 = 陈旧引擎 PATH fixture 复现静默降级（命中 < 地板 →
 * setup 即败显文，禁神秘形慢败——Mac T01-a 15s 静默红反面教材）。
 */
import { describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertContractEngine } from './contractEngine.ts'

function fakeEngineDir(version: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'fake-engine-'))
  const script = join(dir, 'atlas')
  writeFileSync(script, `#!/bin/sh\necho "${version} (AtlasCode)"\n`)
  chmodSync(script, 0o755)
  return dir
}

describe('契约引擎解析（rig fail-closed）', () => {
  test('地板达标（实际 ≥ floor）→ 放行', () => {
    const dir = fakeEngineDir('0.1.158 (AtlasCode)')
    expect(assertContractEngine(dir, '0.1.157')).toBe('0.1.158')
  })
  test('陈旧引擎（实际 < floor）→ setup 即败 + 命中路径与版本显文（禁静默降级）', () => {
    const dir = fakeEngineDir('0.1.156 (AtlasCode)')
    let message = ''
    try {
      assertContractEngine(dir, '0.1.157')
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('0.1.156')
    expect(message).toContain('0.1.157')
    expect(message).toContain(join(dir, 'atlas'))
  })
  test('版本输出畸形（非 semver）→ 同败显文（禁未知放行）', () => {
    const dir = fakeEngineDir('garbage-output')
    expect(() => assertContractEngine(dir, '0.1.157')).toThrow(/garbage-output|floor unmet/)
  })
})
