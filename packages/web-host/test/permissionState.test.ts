/**
 * W2-T1 宿主 revision 授权态（F4 会签 2026-12-21：四裁定判据本体 + 安全复审
 * 2026-12-21 四项处置判据）。
 *
 * 存储面 = `<cfgDir>/permission-state.json` **独立单主文件**（0600 + 原子写）
 * ——安全复审②④：.atlas.json 共享面 RMW 与引擎 CLI（trust 子面）竞态，
 * rename 不足；独立单主 = 宿主唯一写者，单线程同步 RMW = 临界区。
 * 键 = JSON.stringify([actor, ws, sessionKey])（复审①无歧义编码）。
 * bootstrap 复制排除（复审③）：permission-state.json 不随 copyPersonalConfig
 * 传播（npmEntryPersonal 判据在案）。
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { entryKey, PermissionStateStore } from '../src/execution/permissionState'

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
  test('缺省形：无状态读取 = default/revision 0/bypass false（零伪造零文件）', () => {
    const store = new PermissionStateStore(cfgDir)
    const state = store.get('actor-a', 'main', 'draft-1')
    expect(state).toEqual({ mode: 'default', revision: 0, bypassAuthorized: false })
    expect(existsSync(join(cfgDir, 'permission-state.json'))).toBe(false)
  })

  test('confirmBypass：落盘 + revision 单调 + 0600 + 原子写零 temp 残留', () => {
    const store = new PermissionStateStore(cfgDir)
    const first = store.confirmBypass('actor-a', 'main', 'draft-1')
    expect(first).toMatchObject({ mode: 'bypassPermissions', bypassAuthorized: true, confirmedActor: 'actor-a' })
    expect(first.revision).toBeGreaterThanOrEqual(1)
    const second = store.confirmBypass('actor-a', 'main', 'draft-1')
    expect(second.revision).toBeGreaterThan(first.revision)
    const file = join(cfgDir, 'permission-state.json')
    expect((statSync(file).mode & 0o777)).toBe(0o600)
    expect(readdirSync(cfgDir).filter(n => n.includes('permission-state.json.') || n.endsWith('.tmp'))).toEqual([])
    // 重建 store = 持久面存活（跨进程语义）
    expect(new PermissionStateStore(cfgDir).get('actor-a', 'main', 'draft-1').bypassAuthorized).toBe(true)
  })

  test('文件级隔离：trust 子面（.atlas.json）与 permission-state.json 互不涉（复审②结构性）', () => {
    const store = new PermissionStateStore(cfgDir)
    store.confirmBypass('actor-a', 'main', 'draft-1')
    // 信任子面写（A 卡 CLI 形 .atlas.json RMW）零触及 permission-state.json
    const trustFile = join(cfgDir, '.atlas.json')
    writeFileSync(trustFile, JSON.stringify({ projects: { '/w': { hasTrustDialogAccepted: true } }, trustRevision: 1 }), { mode: 0o600 })
    const permFile = join(cfgDir, 'permission-state.json')
    const permBefore = readFileSync(permFile, 'utf8')
    writeFileSync(trustFile, JSON.stringify({ projects: { '/w': { hasTrustDialogAccepted: false } }, trustRevision: 2 }), { mode: 0o600 })
    expect(readFileSync(permFile, 'utf8')).toBe(permBefore)
    expect(store.get('actor-a', 'main', 'draft-1').revision).toBeGreaterThanOrEqual(1)
    // 授权写零触及 .atlas.json（无 permissionState 键混入，trust 面原样）
    store.setMode('actor-a', 'main', 'draft-1', 'default')
    const trust = JSON.parse(readFileSync(trustFile, 'utf8'))
    expect(trust.trustRevision).toBe(2)
    expect(trust.permissionState).toBeUndefined()
    expect(JSON.parse(readFileSync(permFile, 'utf8'))[entryKey('actor-a', 'main', 'draft-1')]?.mode).toBe('default')
  })

  test('键无歧义：含分隔符组件无碰撞 + 跨工作区 bypass 隔离（复审①）', () => {
    const store = new PermissionStateStore(cfgDir)
    store.confirmBypass('actor-a', 'main', 'draft:x:1')
    store.confirmBypass('actor-a', 'ma', 'in:draft-1')
    // JSON 编码消歧：['a','main','draft:x:1'] ≠ ['a','ma','in:draft-1']
    expect(store.get('actor-a', 'main', 'draft:x:1').bypassAuthorized).toBe(true)
    expect(store.get('actor-a', 'ma', 'in:draft-1').bypassAuthorized).toBe(true)
    expect(store.get('actor-a', 'main', 'in:draft-1').bypassAuthorized).toBe(false)
    expect(store.get('actor-a', 'ma', 'draft:x:1').bypassAuthorized).toBe(false)
    // 跨工作区隔离：ws-1 的授权对 ws-2 不可见
    store.confirmBypass('actor-a', 'ws-1', 'draft-1')
    expect(store.get('actor-a', 'ws-2', 'draft-1').bypassAuthorized).toBe(false)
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

  test('损坏文件 fail-closed：坏 JSON = 读缺省形（零伪造零抛穿）+ 写面自愈', () => {
    writeFileSync(join(cfgDir, 'permission-state.json'), '{broken', { mode: 0o600 })
    const store = new PermissionStateStore(cfgDir)
    expect(store.get('actor-a', 'main', 'draft-1')).toEqual({ mode: 'default', revision: 0, bypassAuthorized: false })
    expect(store.confirmBypass('actor-a', 'main', 'draft-1').bypassAuthorized).toBe(true)
  })
})
