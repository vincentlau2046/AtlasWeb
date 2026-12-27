// W45 卡 1 T3（工单 v1.0 §1 T3）：CS2a capabilities additive auto_diagnostic
// 宿主投影腿——四键严格形 / 缺席容忍（旧引擎）/ 冻结保留位 verified|invalid
// fail-closed 弃显 / 违形整体弃。
import { expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { queryPermissionCapabilities } from '../src/execution/permissionMode'

function fixtureWith(autoDiagnostic: unknown): { dir: string; cli: string } {
  if (typeof autoDiagnostic === 'string') process.env.CS2A_DIAG = autoDiagnostic
  const dir = mkdtempSync(join(tmpdir(), 'aw46-cs2a-'))
  const cli = join(dir, 'atlas-fixture')
  writeFileSync(cli, `#!/usr/bin/env node
const diag = process.env.CS2A_DIAG
const base = { v: 1, workspace_id: 'ws-1', session_id: null, model: 'p/m', modes: { auto: { available: true } }, bypassPermissions: { available: false }, rules: { v: 1 } }
if (diag === 'present') base.auto_diagnostic = { configured: true, model_ref: 'p/small', credential_status: 'unverified', note: 'static_config_only' }
else if (diag === 'verified') base.auto_diagnostic = { configured: true, model_ref: 'p/small', credential_status: 'verified', note: 'static_config_only' }
else if (diag === 'malformed') base.auto_diagnostic = { configured: 'yes', model_ref: null, credential_status: 'unverified', note: 'static_config_only' }
else if (diag === 'weird_status') base.auto_diagnostic = { configured: true, model_ref: null, credential_status: 'garbage', note: 'x' }
process.stdout.write(JSON.stringify(base) + '\\n')
`, { mode: 0o700 })
  chmodSync(cli, 0o700)
  return { dir, cli }
}

test('CS2a auto_diagnostic 在场 → 四键严格投影', async () => {
  const { dir, cli } = fixtureWith('present')
  try {
    const caps = await queryPermissionCapabilities(cli, dir)
    expect(caps?.autoDiagnostic).toEqual({ configured: true, modelRef: 'p/small', credentialStatus: 'unverified', note: 'static_config_only' })
  } finally { rmSync(dir, { recursive: true, force: true }); delete process.env.CS2A_DIAG }
})

test('CS2a auto_diagnostic 缺席（旧引擎）→ 字段缺席零新增（CS-06）', async () => {
  const { dir, cli } = fixtureWith(undefined)
  try {
    const caps = await queryPermissionCapabilities(cli, dir)
    expect(caps?.autoDiagnostic).toBeUndefined()
    expect(caps?.auto).toBe(true)
  } finally { rmSync(dir, { recursive: true, force: true }); delete process.env.CS2A_DIAG }
})

test('CS2a 冻结保留位 verified → fail-closed 弃显（枚举零变更照旧形）', async () => {
  const { dir, cli } = fixtureWith('verified')
  try {
    const caps = await queryPermissionCapabilities(cli, dir)
    expect(caps?.autoDiagnostic).toBeUndefined()
  } finally { rmSync(dir, { recursive: true, force: true }); delete process.env.CS2A_DIAG }
})

test('CS2a 违形（configured 非布尔 / credential_status 闭集外）→ 整体弃', async () => {
  for (const mode of ['malformed', 'weird_status'] as const) {
    const { dir, cli } = fixtureWith(mode)
    try {
      const caps = await queryPermissionCapabilities(cli, dir)
      expect(caps?.autoDiagnostic).toBeUndefined()
    } finally { rmSync(dir, { recursive: true, force: true }); delete process.env.CS2A_DIAG }
  }
})
