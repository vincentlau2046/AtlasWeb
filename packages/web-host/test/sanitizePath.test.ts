// W-START-1 T1：sanitizePath 产品副本移植测试（工单 v1.2 §0.5）。
//
// 个人模式监督器合成 `--scope main=<data>/cfg/projects/<enc(<data>/ws)>` 的
// encode 函数 = 引擎 sanitizePath 等价复刻的产品副本（
// packages/web-host/src/sanitizePath.ts）——产品面（npmEntry）与判别腿
// （T2① 转录落盘路径断言）共用此单一事实源，禁字面路径（审计必改 1 判别
// 随改形）。
//
// 五样本期望 = W-USE-1 格 1 权威锚逐字移植（e2e/fixtures/sanitizePath.test.ts
// 同源；实盘取证形权威——引擎沙箱真跑落盘名与 djb2 向量双轨互证 5/5，
// 判定单 r-20261130-wuse1-red-sanitizepath §3）。产品副本与 fixture 锚同值
// = 移植零漂移直证；fixture 侧改 import 产品副本（单一事实源）后本测试 +
// fixture 测试双绿 = 单源成立。
import { describe, expect, test } from 'bun:test'
import { sanitizePathLikeEngine } from '../src/sanitizePath'

const WUSE1 = '/home/vince/projects/AtlasCode/user-e2e/wuse1'

describe('W-START-1 T1: sanitizePath 产品副本 ≡ 引擎落盘编码（golden parity 移植）', () => {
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

  test('W-START-1 个人模式形：<data>/ws 形输入编码稳定（监督器 scope 反推共用）', () => {
    // 监督器消费形：scope 目录 = <data>/cfg/projects/<enc(<data>/ws)>。
    // 真实 data 形（~/.atlasweb）含点号目录段——编码后点号归 '-'。
    expect(sanitizePathLikeEngine('/home/u/.atlasweb/ws')).toBe('-home-u--atlasweb-ws')
  })
})
