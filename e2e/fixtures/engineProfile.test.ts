import { describe, expect, test } from 'bun:test'
import { minimalProfileSettings } from './engineProfile.ts'

// 最小剖面 engine settings 判别测试（W-USE-1 V3 gate 环境红收口，F4
// 2026-12-02 委托单腿面）。判别实证（2026-12-02 双腿探针，--verbose 形）：
// 引擎 pin 0.1.131 × 真 ~/.atlas settings（mcpServers stdio 面）→ 回合完成
// （result 行已产出）但进程不退（exit=124 timeout 杀）→ host creator close
// 不 fire → POST /execution/sessions 悬挂 → 引擎真跑腿全环境红；去
// mcpServers → exit=0 绿。F4 2026-12-01 终判同形（环境剖面×引擎代差，非
// 制品缺陷）。minimalProfileSettings = 最小剖面形纯函数：settings.json 去
// mcpServers，其余键逐字保留（模型角色/提供商/env 面 = 引擎回合语义不变）。
describe('minimalProfileSettings: engine settings 最小剖面（去 mcpServers）', () => {
  test('mcpServers 清空，其余键逐字保留（模型角色/提供商/env 不动）', () => {
    const raw = JSON.stringify({
      model: 'm-1',
      modelRoles: { main: 'm-1' },
      providers: { p1: { baseUrl: 'https://x' } },
      env: { FOO: 'bar' },
      mcpServers: { 'msprof-mcp': { type: 'stdio', command: '/home/x/y', args: [] } },
    })
    const out = JSON.parse(minimalProfileSettings(raw)) as Record<string, unknown>
    expect(out.mcpServers).toEqual({})
    expect(out.model).toBe('m-1')
    expect(out.modelRoles).toEqual({ main: 'm-1' })
    expect(out.providers).toEqual({ p1: { baseUrl: 'https://x' } })
    expect(out.env).toEqual({ FOO: 'bar' })
  })

  test('malformed JSON → throw（fail-closed，零静默回落真 profile 悬挂形）', () => {
    expect(() => minimalProfileSettings('not json {')).toThrow()
  })

  test('幂等：已最小剖面输入零变', () => {
    const raw = JSON.stringify({ model: 'm-1', mcpServers: {} })
    expect(JSON.parse(minimalProfileSettings(raw))).toEqual({ model: 'm-1', mcpServers: {} })
  })
})
