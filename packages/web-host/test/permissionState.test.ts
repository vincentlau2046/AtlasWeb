/**
 * W2-T1 宿主 revision 授权态（F4 会签 2026-12-21：四裁定判据本体）。
 *
 * 存储面 = `<cfgDir>/.atlas.json` 同域 sidecar 顶层 `permissionState` 子面
 *（0600 + 原子写 temp+rename）；**命名空间隔离硬要求**：permissionRevision
 * 与 trustRevision 分子面各计——信任写/授权写互不顶掉对方乐观锁（review
 * 硬要求：W1 撤销信任禁顶掉 W2 授权态 revision）。
 * 键 = `<actor>:<workspaceId>:<sessionKey>`（无会话期 sessionKey = 草稿引用）；
 * 值 = {mode, revision, bypassAuthorized, confirmedAt}。
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PermissionStateStore } from '../src/execution/permissionState'

let home = ''
let cfgDir = ''

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'w2perm-')))
  cfgDir = join(home, '.atlas')
  mkdirSync(cfgDir, { recursive: true })
})

afterEach(() => {
  chmodSync(cfgDir, 0o755)
  rmSync(home, { recursive: true, force: true })
})

describe('W2-T1 宿主 revision 授权态（会签判据）', () => {
  test('缺省形：无状态读取 = default/revision 0/bypass false（零伪造）', () => {
    const store = new PermissionStateStore(cfgDir)
    const state = store.get('actor-a', 'main', 'draft-1')
    expect(state).toEqual({ mode: 'default', revision: 0, bypassAuthorized: false })
    expect(existsSync(join(cfgDir, '.atlas.json'))).toBe(false)
  })

  test('confirmBypass：落盘 + revision 单调 + 0600 + 原子写零 temp 残留', () => {
    const store = new PermissionStateStore(cfgDir)
    const first = store.confirmBypass('actor-a', 'main', 'draft-1')
    expect(first).toMatchObject({ mode: 'bypassPermissions', bypassAuthorized: true, confirmedActor: 'actor-a' })
    expect(first.revision).toBeGreaterThanOrEqual(1)
    const second = store.confirmBypass('actor-a', 'main', 'draft-1')
    expect(second.revision).toBeGreaterThan(first.revision)
    const file = join(cfgDir, '.atlas.json')
    expect((statSync(file).mode & 0o777)).toBe(0o600)
    expect(readdirSync(cfgDir).filter(n => n.includes('.atlas.json.') || n.endsWith('.tmp'))).toEqual([])
    // 重建 store = 持久面存活（跨进程语义）
    expect(new PermissionStateStore(cfgDir).get('actor-a', 'main', 'draft-1').bypassAuthorized).toBe(true)
  })

  test('命名空间隔离：trust 子面写不动 permissionRevision，反之亦然（review 硬要求判据）', () => {
    const store = new PermissionStateStore(cfgDir)
    store.confirmBypass('actor-a', 'main', 'draft-1')
    const permRevBefore = store.get('actor-a', 'main', 'draft-1').revision
    // 模拟信任子面写（A 卡 CLI 形：读改写全文件，trustRevision 顶格 + projects 变更）
    const file = join(cfgDir, '.atlas.json')
    const before = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(file, JSON.stringify({ ...before, projects: { '/w': { hasTrustDialogAccepted: true } }, trustRevision: (before.trustRevision ?? 0) + 1 }), { mode: 0o600 })
    // 授权态 revision 恒在（信任写零顶掉）
    expect(store.get('actor-a', 'main', 'draft-1').revision).toBe(permRevBefore)
    // 授权写不动 trustRevision
    const trustRevBefore = JSON.parse(readFileSync(file, 'utf8')).trustRevision
    store.setMode('actor-a', 'main', 'draft-1', 'default')
    expect(JSON.parse(readFileSync(file, 'utf8')).trustRevision).toBe(trustRevBefore)
    expect(JSON.parse(readFileSync(file, 'utf8')).projects['/w'].hasTrustDialogAccepted).toBe(true)
  })

  test('actor 绑定 fail-closed：他 actor 的 bypass 提交 = 未确认拒绝（F4 终裁②）', () => {
    const store = new PermissionStateStore(cfgDir)
    store.confirmBypass('actor-a', 'main', 'draft-1')
    expect(store.bypassAuthorizedFor('actor-b', 'main', 'draft-1')).toBe(false)
    expect(store.bypassAuthorizedFor('actor-a', 'main', 'draft-1')).toBe(true)
  })

  test('陈旧写入：expectedRevision 不符 = fail（多标签并发面）', () => {
    const store = new PermissionStateStore(cfgDir)
    const first = store.confirmBypass('actor-a', 'main', 'draft-1')
    expect(() => store.setMode('actor-a', 'main', 'draft-1', 'default', { expectedRevision: first.revision - 1 })).toThrow(/stale/)
  })

  test('损坏文件 fail-closed：坏 JSON = 读缺省形（零伪造零抛穿）', () => {
    writeFileSync(join(cfgDir, '.atlas.json'), '{broken', { mode: 0o600 })
    const store = new PermissionStateStore(cfgDir)
    expect(store.get('actor-a', 'main', 'draft-1')).toEqual({ mode: 'default', revision: 0, bypassAuthorized: false })
    // 写面自愈：坏根上首次授权写 = 重建子面（信任面同形——fail-open 可覆写）
    expect(store.confirmBypass('actor-a', 'main', 'draft-1').bypassAuthorized).toBe(true)
  })
})
