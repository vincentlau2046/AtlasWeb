// W-USE-1 格 1 golden parity 判别测试（工单 §1-V1 / §2-V1，判词必改 1 反转后终形）。
//
// 五样本期望名 = e2e lane 判定单 r-20261130-wuse1-red-sanitizepath §3 权威锚
// （AtlasCode user-e2e/reports/）——引擎实盘落盘名（沙箱 ATLAS_CONFIG_DIR +
// `atlas -p` 真跑 rc=0，S1 result=pong 直证非空转）与 djb2 向量复刻双轨互证
// 5/5 MATCH。实盘取证形为权威；本测试 pin 其结果（仓内零引擎真跑——引擎真跑
// 腿归 e2e lane B 段 GREEN，测试内部分工裁定 2026-11-30）。
//
// 引擎消费形 = npm bin shebang `#!/usr/bin/env node` → >MAX hash 支实跑
// djb2/simpleHash（判词必改 1：Bun 向量与实盘在 >MAX 样本必冲突，影响面仅
// >MAX 超长样本；≤200 样本 replace 形双运行时同值）。
import { describe, expect, test } from 'bun:test'
import { sanitizePathLikeEngine } from './sanitizePath'

const WUSE1 = '/home/vince/projects/AtlasCode/user-e2e/wuse1'

describe('W-USE-1 格 1: fixture scope 编码 ≡ 引擎 sanitizePath（golden parity）', () => {
  // 判定单 §3 权威锚（逐字；实盘落盘名 = 向量期望值，双轨互证 5/5）。
  const golden: Array<{ label: string; input: string; expected: string }> = [
    {
      label: 'S1 含点（live 实例 ws 形同族）',
      input: `${WUSE1}/ws.v1`,
      expected: '-home-vince-projects-AtlasCode-user-e2e-wuse1-ws-v1',
    },
    {
      label: 'S2 纯斜杠',
      input: `${WUSE1}/plainws`,
      expected: '-home-vince-projects-AtlasCode-user-e2e-wuse1-plainws',
    },
    {
      label: 'S3 空格下划线',
      input: `${WUSE1}/sp ace_ws`,
      expected: '-home-vince-projects-AtlasCode-user-e2e-wuse1-sp-ace-ws',
    },
    {
      label: 'S4 超长>MAX（hash 支，djb2 输入=原串非 sanitized 串）',
      input: `${WUSE1}/Lx${'a'.repeat(158)}`,
      expected: `-home-vince-projects-AtlasCode-user-e2e-wuse1-Lx${'a'.repeat(152)}-mecosa`,
    },
    {
      label: 'S5 已编码幂等',
      input: `${WUSE1}/ws-alpha-1`,
      expected: '-home-vince-projects-AtlasCode-user-e2e-wuse1-ws-alpha-1',
    },
  ]

  for (const g of golden) {
    test(`${g.label}: 逐字等引擎实盘落盘名`, () => {
      expect(sanitizePathLikeEngine(g.input)).toBe(g.expected)
    })
  }

  test('S4 输入长度 = 206（>MAX=200 前提成立，锚不空转）', () => {
    expect(golden[3]!.input.length).toBe(206)
    expect(golden[3]!.expected.length).toBe(207)
  })

  test('MAX 边界：恰 200 安全字符 = 原样返回（无 hash 无截断）', () => {
    const exactly200 = `/${'x'.repeat(199)}`
    expect(exactly200.length).toBe(200)
    expect(sanitizePathLikeEngine(exactly200)).toBe(`-${'x'.repeat(199)}`)
  })

  test('MAX 边界：201 安全字符 → 截断 200 + hash 后缀（结构形，hash 值由 S4 锚背书）', () => {
    const input201 = `/${'x'.repeat(200)}`
    const out = sanitizePathLikeEngine(input201)
    expect(out.length).toBeGreaterThan(201)
    expect(out.startsWith(`-${'x'.repeat(199)}-`)).toBe(true)
  })
})
