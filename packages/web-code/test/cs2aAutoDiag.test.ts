// W45 卡 1 T3（工单 v1.0 §1 T3）：CS2a Auto 诊断行显文契约（纯 helper 形——
// 接线归 pw T4 活体）。零噪音钉：unverified 常态零显文；configured=false /
// missing 才显文（裁 D——离决策点最近由 Composer 挂载位承担）。
import { describe, expect, test } from 'bun:test'
import { autoDiagnosticFace } from '../src/execution/permissionMode.ts'

describe('W45 卡 1 CS2a Auto 诊断行显文', () => {
  test('缺席/unverified 常态 → 零显文（零噪音钉）', () => {
    expect(autoDiagnosticFace(undefined)).toBeNull()
    expect(autoDiagnosticFace({ configured: true, modelRef: 'iff/glm-5.3-flash', credentialStatus: 'unverified' })).toBeNull()
  })

  test('configured=false → 显文（含引用时带 modelRef）', () => {
    expect(autoDiagnosticFace({ configured: false, modelRef: null, credentialStatus: 'unverified' })).toContain('未配置')
    expect(autoDiagnosticFace({ configured: false, modelRef: 'p/small', credentialStatus: 'unverified' })).toContain('p/small')
  })

  test('credentialStatus=missing → 显文', () => {
    expect(autoDiagnosticFace({ configured: true, modelRef: 'p/small', credentialStatus: 'missing' })).toContain('凭证')
  })
})
