import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readControlFile, removeControlFile, writeControlFile, type ControlFileInfo } from '../src/controlSidecar.ts'

// W-WEB-1 AW-T1（工单 v1.2 @efeb238 §1/§2/§3 gate 形预注册）：host 控制面
// 发现文件 `<scopeDir>/.atlasweb/control.json`——CLI 侧 /webui 复用运行中
// host 的钥匙面。工程钉（工单 §1 + v1.1 建议 5/6）：
// - 0600 + 原子写（同目录 tmp+rename，sessionSidecar 先例；writeFileSync
//   默认 0644 → 显式 mode 0600——controlToken 落盘即凭据，世界可读 = 面失守）；
// - shutdown 删带 pid 自证守卫（重读比对 pid≡self 再 unlink——多实例下
//   A 退出不得删 B 文件，v1.1 建议 6）；
// - `v∉{0}` → 不可复用且不覆写 + 升级 hint（版本倒灌防——新版本实例的
//   发现文件不得被旧版本语义覆写）；
// - 损坏/异形 → fail-open（视同缺席，可覆写——无法确立其为更新版本产物）。
// - controlToken never log（stderr hint 面 token 零出现）。
describe('controlSidecar（W-WEB-1 AW-T1）', () => {
  const makeDir = (): string => mkdtempSync(join(tmpdir(), 'atlasweb-control-'))
  const controlPath = (root: string): string => join(root, '.atlasweb', 'control.json')

  const info = (over: Partial<ControlFileInfo> = {}): ControlFileInfo => ({
    port: 8941,
    host: '127.0.0.1',
    controlToken: 'q3tJm2fJ8kE5nR7wP9yU2aB4cD6eF0gH1iK3lM5nO7Q', // 32B base64url 形（测试字面）
    pid: 424242,
    startedAt: '2026-12-06T09:00:00.000Z',
    ...over,
  })

  test('writeControlFile → control.json 0600 落盘 + 形状逐字（§2 契约钉）', () => {
    const dir = makeDir()
    try {
      writeControlFile(dir, info())
      expect(existsSync(controlPath(dir))).toBe(true)
      const mode = statSync(controlPath(dir)).mode & 0o777
      expect(mode, 'control.json 必须 0600（controlToken 落盘即凭据）').toBe(0o600)
      const stored = JSON.parse(readFileSync(controlPath(dir), 'utf8')) as Record<string, unknown>
      expect(stored.v).toBe(0)
      expect(stored.port).toBe(8941)
      expect(stored.host).toBe('127.0.0.1')
      expect(stored.controlToken).toBe(info().controlToken)
      expect(stored.pid).toBe(424242)
      expect(stored.startedAt).toBe('2026-12-06T09:00:00.000Z')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('writeControlFile 原子写：同目录零 tmp 残留', () => {
    const dir = makeDir()
    try {
      writeControlFile(dir, info())
      writeControlFile(dir, info({ pid: 424243 }))
      const sidecarFiles = readdirSync(join(dir, '.atlasweb'))
      expect(sidecarFiles.filter(f => f.includes('.tmp-')), 'tmp+rename 后零残留').toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('readControlFile round-trip；缺席 → null', () => {
    const dir = makeDir()
    try {
      expect(readControlFile(dir), '缺席 = null（静默，spawn 分支判据）').toBeNull()
      writeControlFile(dir, info())
      const read = readControlFile(dir)
      expect(read).not.toBeNull()
      expect(read!.v).toBe(0)
      expect(read!.port).toBe(8941)
      expect(read!.controlToken).toBe(info().controlToken)
      expect(read!.pid).toBe(424242)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('removeControlFile pid 自证：pid≡self 删 / 异 pid 不删 / 缺席 no-op（建议 6）', () => {
    const dirA = makeDir()
    const dirB = makeDir()
    try {
      writeControlFile(dirA, info({ pid: 111 }))
      removeControlFile(dirA, 111)
      expect(existsSync(controlPath(dirA)), 'pid≡self → unlink').toBe(false)
      writeControlFile(dirB, info({ pid: 111 }))
      removeControlFile(dirB, 222)
      expect(existsSync(controlPath(dirB)), '异 pid → 不删（A 退出不得删 B 文件）').toBe(true)
      removeControlFile(dirA, 111) // 缺席再删 = no-op 零抛
      expect(existsSync(controlPath(dirA))).toBe(false)
    } finally {
      rmSync(dirA, { recursive: true, force: true })
      rmSync(dirB, { recursive: true, force: true })
    }
  })

  test('v∉{0} → 不覆写 + 升级 hint + token 零泄（建议 5）', () => {
    const dir = makeDir()
    try {
      // 预置「更新版本」产物：v=1 + 异 token。本实例不得覆写。
      mkdirSync(join(dir, '.atlasweb'), { recursive: true })
      const newer = { v: 1, port: 9999, host: '127.0.0.1', controlToken: 'NEWER-INSTANCE-TOKEN', pid: 555, startedAt: '2026-12-07T00:00:00.000Z' }
      writeFileSync(controlPath(dir), JSON.stringify(newer), 'utf8')
      const hints: string[] = []
      const origWrite = process.stderr.write.bind(process.stderr)
      process.stderr.write = ((chunk: string | Uint8Array): boolean => {
        hints.push(String(chunk))
        return true
      }) as typeof process.stderr.write
      try {
        writeControlFile(dir, info())
      } finally {
        process.stderr.write = origWrite
      }
      const stored = JSON.parse(readFileSync(controlPath(dir), 'utf8')) as Record<string, unknown>
      expect(stored.v, 'v∉{0} 文件原封（版本倒灌防）').toBe(1)
      expect(stored.controlToken).toBe('NEWER-INSTANCE-TOKEN')
      const joined = hints.join('')
      expect(joined, '升级 hint 在场').toContain('control.json')
      expect(joined, 'hint 面零 controlToken 泄（never log 钉）').not.toContain(info().controlToken)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('坏形（坏 JSON / v 缺失异形）→ fail-open 可覆写（gate：坏形忽略）', () => {
    const dir = makeDir()
    try {
      mkdirSync(join(dir, '.atlasweb'), { recursive: true })
      writeFileSync(controlPath(dir), '{not-json', 'utf8')
      writeControlFile(dir, info())
      const stored = JSON.parse(readFileSync(controlPath(dir), 'utf8')) as Record<string, unknown>
      expect(stored.v, '坏 JSON 无法确立更新版本 → fail-open 覆写').toBe(0)
      // v 缺失异形（非数）同面：无法确立 v∉{0} → 覆写。
      writeFileSync(controlPath(dir), JSON.stringify({ port: 1 }), 'utf8')
      writeControlFile(dir, info({ pid: 424243 }))
      const reread = readControlFile(dir)
      expect(reread?.v).toBe(0)
      expect(reread?.pid).toBe(424243)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('readControlFile 坏形 → null（消费方 fail-open → spawn 分支）', () => {
    const dir = makeDir()
    try {
      mkdirSync(join(dir, '.atlasweb'), { recursive: true })
      writeFileSync(controlPath(dir), 'nonsense{{', 'utf8')
      expect(readControlFile(dir), '坏形读 = null').toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('FIFO 入口 → 非阻塞 corrupt 语义（不悬挂 + 原路归还；写面 fail-open 覆写）', () => {
    const dir = makeDir()
    try {
      mkdirSync(join(dir, '.atlasweb'), { recursive: true })
      // mkfifo（POSIX；node:fs 无 API——spawnSync 真体）。FIFO 上 readFileSync
      // 永阻塞 = SIGTERM 关停 deadline 击穿面（复核②第二波）：窃取后仅正则
      // 文件才读，FIFO = corrupt 语义（raw=null）→ 删面原路归还 / 写面 fail-open。
      const { spawnSync } = require('node:child_process') as typeof import('node:child_process')
      expect(spawnSync('mkfifo', [controlPath(dir)]).status, 'mkfifo 前置').toBe(0)
      const t0 = Date.now()
      removeControlFile(dir, process.pid)
      expect(Date.now() - t0, '删面零悬挂（deadline 内返回）').toBeLessThan(3000)
      expect(existsSync(controlPath(dir)), 'pid 不可证 → 原路归还（FIFO 未被误删）').toBe(true)
      writeControlFile(dir, info())
      expect(statSync(controlPath(dir)).isFile(), '写面 fail-open：FIFO 原子换正则 v=0').toBe(true)
      expect(readControlFile(dir)?.v).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('removeControlFile：v∉{0} 文件 pid≡self 亦删（本实例自产自删不受版本闸缚）——v=1 属更新实例则 pid 必异', () => {
    const dir = makeDir()
    try {
      mkdirSync(join(dir, '.atlasweb'), { recursive: true })
      writeFileSync(controlPath(dir), JSON.stringify({ v: 1, pid: 777 }), 'utf8')
      removeControlFile(dir, 777)
      expect(existsSync(controlPath(dir)), 'pid 自证为唯一删据（版本闸属写面）').toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
