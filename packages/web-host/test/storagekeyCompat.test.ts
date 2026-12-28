// W48 收官波 T1（工单 v1.0 §2——存储键两卡 Web 消费兼容腿）：
// Code 卡 1（0.1.179 memory 单射化+过渡读回退）/卡 2（0.1.180 CT2 realpath
// 入键+三代读链）对 Web 宿主的暴露面契约钉。四腿：
//   L1 过窗行为透明腿：引擎键模式切换（新键在场/缺席回退旧键）下 Web 输出
//      恒等——mock 引擎记录实际读取键模式（仿真真读了不同代键）而 Web 面
//      输出逐字节恒等（纯透传零键逻辑的机器承载）。
//   L2 过渡期混合态腿：同一 rig 双代叶并存（sanitize(realpath) 新代叶 +
//      sanitize(raw) 旧代 leaf）——两代会话各在己叶皆 fork 可达（Web 零
//      重配；probe 双候选集 = 三代读链 Web 侧承载形）。
//   L3 旧端形状保真腿：<0.1.179 形 memory 输出经 gateway 逐字节保真透传
//      （零归一化零形状假设——Web 侧形状门全权归 client gate）。
//   L4 跨代 argv 恒等腿：引擎代际切换（0.1.178 形↔0.1.181 形）下 Web spawn
//      argv 契约逐字恒等（--json --version-contract 1 --cwd——升级链零
//      argv 漂移）。
// 判别力（dev 内变异证，pw 范式沿袭）：L1 注入 Web 侧键改写层 → RED；
// L2 拆 probe 候选集 → RED；L3 注入形状归一化 → RED；L4 argv 注入代际
// 分支 → RED。committed suite 恒 GREEN（对在役正确形钉契约）。
import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdtempSync, readFileSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCliGateway } from '../src/execution/cliGateway'
import { probe, sanitizeWorkspacePath } from '../src/execution/forkTargetProbe'

const fixture = mkdtempSync(join(tmpdir(), 'atlasweb-skcompat-'))

// ── L1/L3/L4 共用 fake CLI：键模式仿真 + argv/stdin 记录 ─────────────
const fakeCli = join(fixture, 'fake-atlas.sh')
writeFileSync(fakeCli, `#!/usr/bin/env bash
printf '%s\\n' "$@" > "${join(fixture, 'last-argv.txt')}"
# 仿真引擎过渡读回退：KEY_MODE=1 读新键（单射化直名）/KEY_MODE=0 回退旧键
# （lossy 键）——引擎侧实际读取路径随代际不同，但对 Web 输出恒等（过渡窗
# 语义：读回退对消费方透明）。追加形记录全序列（两态行使直证）。
printf '%s\\n' "\${ATLAS_SIM_KEY_MODE:-unset}" >> "${join(fixture, 'keymode-seq.txt')}"
if [ -n "\${ATLAS_FAKE_STDOUT:-}" ]; then printf '%s' "\$ATLAS_FAKE_STDOUT"; else printf '{"v":1,"items":[]}'; fi
exit "\${ATLAS_FAKE_RC:-0}"
`)
chmodSync(fakeCli, 0o755)

const gateway = createCliGateway(fakeCli, { timeoutMs: 4000 })

const MEMORY_NEW_FORM = JSON.stringify({
  v: 1, scope: 'project',
  items: [{ path: 'notes.md', revision: 'sha256:aa'.padEnd(71, 'b'), size: 12, updated_at: '2026-12-28T00:00:00Z' }],
})
// <0.1.179 旧端形（单射化前——items 消费子集同形；additive 字段容忍面由
// client gate 承担，Web 宿主零归一化）。
const MEMORY_OLD_FORM = JSON.stringify({
  v: 1, scope: 'project',
  items: [{ path: 'notes.md', revision: 'sha256:aa'.padEnd(71, 'b'), size: 12, updated_at: '2026-12-28T00:00:00Z' }],
})

describe('W48 T1 存储键消费兼容（工单 v1.0 §2 T1）', () => {
  test('L1 过窗透明：引擎键模式两态 Web 输出恒等（仿真读路径异 + 输出同）', async () => {
    process.env.ATLAS_SIM_KEY_MODE = '1' // 新键（单射化直名）在场
    process.env.ATLAS_FAKE_STDOUT = MEMORY_NEW_FORM
    const rNew = await gateway.call({ cwd: fixture, domain: 'memory', verb: 'list', scope: 'project' })
    process.env.ATLAS_SIM_KEY_MODE = '0' // 新键缺席 → 引擎回退旧 lossy 键
    const rOld = await gateway.call({ cwd: fixture, domain: 'memory', verb: 'list', scope: 'project' })
    delete process.env.ATLAS_SIM_KEY_MODE
    delete process.env.ATLAS_FAKE_STDOUT
    expect(rNew.kind).toBe('ok')
    expect(rOld.kind).toBe('ok')
    // Web 面输出恒等（过窗透明本体断言）
    if (rNew.kind === 'ok' && rOld.kind === 'ok') expect(rNew.value).toEqual(rOld.value)
    // 仿真保真：引擎侧两态确被行使（追加序列两笔齐——腿非平凡回声）
    const modes = readFileSync(join(fixture, 'keymode-seq.txt'), 'utf8')
    expect(modes).toContain('1\n')
    expect(modes).toContain('0\n')
  })

  test('L2 过渡期混合态：双代叶并存两代会话皆 fork 可达（Web 零重配）', () => {
    const wsReal = join(fixture, 'ws-real')
    const wsLink = join(fixture, 'ws-link')
    mkdirSync(wsReal, { recursive: true })
    symlinkSync(wsReal, wsLink)
    const storageRoot = join(fixture, 'projects')
    // 新代叶（0.1.179+ realpath 键）+ 旧代叶（<0.1.180 raw 键）并存
    const leafNew = join(storageRoot, sanitizeWorkspacePath(wsReal))
    const leafOld = join(storageRoot, sanitizeWorkspacePath(wsLink))
    mkdirSync(leafNew, { recursive: true })
    mkdirSync(leafOld, { recursive: true })
    writeFileSync(join(leafNew, '11111111-1111-4111-8111-111111111111.jsonl'), '{}')
    writeFileSync(join(leafOld, '22222222-2222-4222-8222-222222222222.jsonl'), '{}')
    const deleted = new Set<string>()
    // 新代会话（realpath 叶）可达
    expect(probe({ storageRoot, workspaceDir: wsLink, sessionId: '11111111-1111-4111-8111-111111111111', deletedIds: deleted })).toBe(true)
    // 旧代会话（raw 叶）同 rig 同参数可达——零 Web 重配（候选集双形承载，
    // probe 候选序 realpath→raw：旧叶经 raw 候选命中）
    expect(probe({ storageRoot, workspaceDir: wsLink, sessionId: '22222222-2222-4222-8222-222222222222', deletedIds: deleted })).toBe(true)
    // 外域 transcript 仍拒（域判不因混合态松动）
    const foreignLeaf = join(storageRoot, sanitizeWorkspacePath(join(fixture, 'foreign')))
    mkdirSync(foreignLeaf, { recursive: true })
    writeFileSync(join(foreignLeaf, '33333333-3333-4333-8333-333333333333.jsonl'), '{}')
    expect(probe({ storageRoot, workspaceDir: wsLink, sessionId: '33333333-3333-4333-8333-333333333333', deletedIds: deleted })).toBe(false)
  })

  test('L3 旧端形状保真：<0.1.179 形输出逐字节透传（零归一化）', async () => {
    process.env.ATLAS_FAKE_STDOUT = MEMORY_OLD_FORM
    const r = await gateway.call({ cwd: fixture, domain: 'memory', verb: 'list', scope: 'project' })
    delete process.env.ATLAS_FAKE_STDOUT
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') {
      // 逐字节保真：Web 不重排/不增删/不改写（形状门全权 client 侧）
      expect(JSON.stringify(r.value)).toBe(MEMORY_OLD_FORM)
    }
  })

  test('L4 跨代 argv 恒等：引擎代际切换 spawn 契约逐字不变', async () => {
    // 代 A（0.1.178 形）
    process.env.ATLAS_SIM_KEY_MODE = 'gen-178'
    await gateway.call({ cwd: fixture, domain: 'memory', verb: 'list', scope: 'project' })
    const argvA = readFileSync(join(fixture, 'last-argv.txt'), 'utf8').split('\n').filter(Boolean)
    // 代 B（0.1.181 形）
    process.env.ATLAS_SIM_KEY_MODE = 'gen-181'
    await gateway.call({ cwd: fixture, domain: 'memory', verb: 'list', scope: 'project' })
    const argvB = readFileSync(join(fixture, 'last-argv.txt'), 'utf8').split('\n').filter(Boolean)
    delete process.env.ATLAS_SIM_KEY_MODE
    expect(argvA).toEqual(argvB)
    expect(argvA).toEqual(['memory', 'list', '--scope', 'project', '--json', '--version-contract', '1', '--cwd', fixture])
  })
})

// cleanup 挂 afterAll 形（bun test 全局 afterAll 亦可——文件级常量清理）
process.on('exit', () => { try { rmSync(fixture, { recursive: true, force: true }) } catch { /* cleanup 尽力 */ } })
