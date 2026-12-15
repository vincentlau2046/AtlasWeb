import { test, expect } from 'bun:test'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ProjectRegistry, directory } from '../src/projectRegistry'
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
    expect(db.list(b).recent[0]?.name).toBe('My project')
    rmSync(a, {recursive: true})
    expect(() => directory(a)).toThrow()
    symlinkSync(b, a, 'junction')
    expect(db.list(b).recent[0]?.available).toBe(false)
    db.update(a, 'remove')
    expect(db.list(b).recent).toEqual([])
    expect(directory(a)).toBe(b)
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
