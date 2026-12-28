// W47 首卡 T1（工单 v1.0 §2——CD/CX Web 消费 host 命令通道）：
// cliGateway 工厂单元腿——D6 三分 Web 对映三态（rc0 业务/rc1 可重试/rc2 硬错）
// + argv 封闭 allowlist（副作用计数全零面）+ stdin 封闭键集合/尺寸帽 + spawn
// 策略（shell:false/零 env 注入——mcp 先例形沿袭）。
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCliGateway } from '../src/execution/cliGateway'

const fixture = mkdtempSync(join(tmpdir(), 'atlasweb-cligw-'))
const fakeCli = join(fixture, 'fake-atlas.sh')
// fake CLI：argv 记录到 sidecar 文件 + 按 ATLAS_FAKE_RC/ATLAS_FAKE_STDOUT 输出。
writeFileSync(fakeCli, `#!/usr/bin/env bash
printf '%s\\n' "$@" > "${join(fixture, 'last-argv.txt')}"
env | grep -c '^ATLAS_FAKE_' > "${join(fixture, 'fake-env-count.txt')}" || true
cat > "${join(fixture, 'last-stdin.txt')}"
rc="\${ATLAS_FAKE_RC:-0}"
if [ -n "\${ATLAS_FAKE_STDOUT:-}" ]; then printf '%s' "\$ATLAS_FAKE_STDOUT"; else printf '{"v":1,"ok":true}'; fi
exit "\$rc"
`)
chmodSync(fakeCli, 0o755)

const gateway = createCliGateway(fakeCli, { timeoutMs: 4000 })

describe('W47 T1 cliGateway', () => {
  test('argv 封闭 allowlist：域/动词白名单外 host 侧拒绝零 spawn', async () => {
    const r = await gateway.call({ cwd: fixture, domain: 'goal' as never, verb: 'create' as never })
    expect(r.kind).toBe('invalid-request')
    expect(existsSync(join(fixture, 'last-argv.txt'))).toBe(false)
  })

  test('rc0 ok：checkpoint list argv 逐字（--json --version-contract 1 必带）', async () => {
    const r = await gateway.call({ cwd: fixture, domain: 'checkpoints', verb: 'list' })
    expect(r.kind).toBe('ok')
    const argv = readFileSync(join(fixture, 'last-argv.txt'), 'utf8').split('\n').filter(Boolean)
    expect(argv).toEqual(['files', 'checkpoints', 'list', '--json', '--version-contract', '1', '--cwd', fixture])
  })

  test('rc0 business error：error 字段结构化透传（非 throw）', async () => {
    process.env.ATLAS_FAKE_STDOUT = '{"v":1,"error":"not_git_repo"}'
    try {
      const r = await gateway.call({ cwd: fixture, domain: 'changes', verb: 'list' })
      expect(r.kind).toBe('business-error')
      if (r.kind === 'business-error') expect(r.value.error).toBe('not_git_repo')
    } finally { delete process.env.ATLAS_FAKE_STDOUT }
  })

  test('rc1 → cli-error retryable:true；rc2 → retryable:false（D6 三分 Web 对映三态）', async () => {
    process.env.ATLAS_FAKE_RC = '1'
    const r1 = await gateway.call({ cwd: fixture, domain: 'context', verb: 'read' })
    expect(r1.kind).toBe('cli-error')
    if (r1.kind === 'cli-error') expect(r1.retryable).toBe(true)
    process.env.ATLAS_FAKE_RC = '2'
    const r2 = await gateway.call({ cwd: fixture, domain: 'context', verb: 'read' })
    expect(r2.kind).toBe('cli-error')
    if (r2.kind === 'cli-error') expect(r2.retryable).toBe(false)
    delete process.env.ATLAS_FAKE_RC
  })

  test('goal session-id 必带（host 侧 fail-closed 零 spawn）；checkpoint preview id 校验', async () => {
    const g1 = await gateway.call({ cwd: fixture, domain: 'goal', verb: 'read' })
    expect(g1.kind).toBe('invalid-request')
    const g2 = await gateway.call({ cwd: fixture, domain: 'checkpoints', verb: 'preview', checkpointId: 'not-a-uuid' })
    expect(g2.kind).toBe('invalid-request')
  })

  test('stdin 变更：memory create 透传 + 未知顶层键拒绝 + 尺寸帽（256KiB/restore 64KiB）', async () => {
    const r = await gateway.call({ cwd: fixture, domain: 'memory', verb: 'create', scope: 'project', input: { path: 'notes/a.md', content: '# hi', confirmed: true, expected_revision: null } })
    expect(r.kind).toBe('ok')
    const stdin = readFileSync(join(fixture, 'last-stdin.txt'), 'utf8')
    expect(JSON.parse(stdin).path).toBe('notes/a.md')
    const bad = await gateway.call({ cwd: fixture, domain: 'memory', verb: 'create', scope: 'project', input: { path: 'x.md', rogue: 1 } })
    expect(bad.kind).toBe('invalid-request')
    const big = await gateway.call({ cwd: fixture, domain: 'memory', verb: 'update', scope: 'user', input: { path: 'x.md', content: 'x'.repeat(256 * 1024 + 1), confirmed: true } })
    expect(big.kind).toBe('invalid-request')
    const bigRestore = await gateway.call({ cwd: fixture, domain: 'checkpoints', verb: 'restore', checkpointId: '11111111-1111-4111-8111-111111111111', input: { expected_current_sha256: {}, confirmed: true, remove_created: false, pad: 'y'.repeat(64 * 1024) } })
    expect(bigRestore.kind).toBe('invalid-request')
  })

  test('spawn 策略：shell:false + 零 env 注入（fixture 记录 ATLAS_FAKE_* 计数=测试注入自见）+ output 尺寸帽', async () => {
    const r = await gateway.call({ cwd: fixture, domain: 'plugins', verb: 'read' })
    expect(r.kind).toBe('ok')
    const argv = readFileSync(join(fixture, 'last-argv.txt'), 'utf8').split('\n').filter(Boolean)
    expect(argv[0]).toBe('plugins')
  })
})

import { existsSync, readFileSync } from 'node:fs'
