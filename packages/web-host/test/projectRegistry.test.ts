import { test, expect } from 'bun:test'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ProjectRegistry, directory, available } from '../src/projectRegistry'
import { personalPaths } from '../src/personalMode'
import { desktop } from '../src/desktop'

test('personal histories stay separate even when the engine normalizes paths identically', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'project-')))
  try {
    const a = join(root, 'demo.a'), b = join(root, 'demo-a')
    mkdirSync(a); mkdirSync(b)
    expect(personalPaths(root, a).scopeDir).not.toBe(personalPaths(root, b).scopeDir)
    const db = new ProjectRegistry(root)
    db.update(a, 'visit'); db.update(a, 'rename', 'My project'); db.update(b, 'visit')
    expect(new ProjectRegistry(root).read()[0]?.path).toBe(b)
    // 当前行保留（F4 UX 裁）：recent[0] = 当前 b，alias 行随其后。
    expect(db.list(b).recent[0]).toMatchObject({ name: 'demo-a', isCurrent: true })
    expect(db.list(b).recent[1]?.name).toBe('My project')
    rmSync(a, {recursive: true})
    expect(() => directory(a)).toThrow()
    symlinkSync(b, a, 'junction')
    expect(db.list(b).recent[1]?.available, '失效链接行不可用（当前行 recent[0] = b）').toBe(false)
    db.update(a, 'remove')
    // 当前行保留（F4 UX 裁）：仅剩当前 b 行。
    expect(db.list(b).recent).toEqual([{ path: b, name: 'demo-a', available: true, isCurrent: true }])
    expect(directory(a)).toBe(b)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('recent 行保留当前工作区（isCurrent 标注）——已打开项目信任管理入口可达（F4 UX 裁 2026-12-21）', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'project-')))
  try {
    const a = join(root, 'alpha'), b = join(root, 'beta')
    mkdirSync(a); mkdirSync(b)
    const db = new ProjectRegistry(root)
    db.update(a, 'visit'); db.update(b, 'visit')
    const view = db.list(a)
    // 当前行保留在 recent 内 + isCurrent 标注；他行不标。
    const selfRow = view.recent.find(row => row.path === a)
    expect(selfRow, '当前工作区行保留（信任管理入口可达）').toBeTruthy()
    expect(selfRow!.isCurrent, '当前行标注').toBe(true)
    expect(view.recent.find(row => row.path === b)?.isCurrent ?? false).toBe(false)
    expect(view.current.path).toBe(a)
    // re-open 语义不变：switch 面照旧以 registry.read() 判存在（read 不受标注影响）。
    expect(db.read().some(row => row.path === a)).toBe(true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('available() 判定走 realpath 归一形——别名前缀拼写不假阴（macOS /var 形，对齐引擎同键判定语义）；末组件换置为链接仍拒绝', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'available-')))
  try {
    const real = join(root, 'proj')
    mkdirSync(real)
    const aliasRoot = join(root, 'alias')
    symlinkSync(root, aliasRoot, 'junction')
    const aliased = join(aliasRoot, 'proj')
    expect(available(real), '真形可用').toBe(true)
    expect(available(aliased), '别名前缀拼写同样可用（realpath 归一判定，/var 形假阴修）').toBe(true)
    expect(available(join(root, 'gone'))).toBe(false)
    symlinkSync(real, join(root, 'gone'), 'junction')
    expect(available(join(root, 'gone')), '失效链接行不可用（F4 UX 裁在案）').toBe(false)
    const file = join(root, 'file.txt')
    writeFileSync(file, '')
    expect(available(file)).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('Ubuntu respects the desktop association and hides desktop actions on SSH and without a display', () => {
  const tools = new Set(['/usr/bin/zenity', '/usr/bin/xdg-open'])
  const exists = (p: unknown) => tools.has(String(p))
  const env = { WAYLAND_DISPLAY: 'wayland-0' }
  expect(desktop('linux', env, exists)).toMatchObject({ picker: '/usr/bin/zenity', manager: '/usr/bin/xdg-open' })
  expect(desktop('linux', {}, exists)).toEqual({})
  expect(desktop('linux', {...env, SSH_CONNECTION: 'forward'}, exists)).toEqual({})
})
