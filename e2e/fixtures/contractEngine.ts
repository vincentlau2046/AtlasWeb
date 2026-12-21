/**
 * 契约引擎解析（rig fail-closed 修形，F4 派单 2026-12-22——02 PATH 陷阱
 * 变体第二笔，仪器教训册）：trust 族契约腿（依赖 0.1.157+ 契约）的引擎
 * 源 = ATLASCODE_TGZ co-extract 隔离 bin——**仓内 .bin 非契约引擎源**
 * （REPO_ROOT/.bin 第二位 = Mac 0.1.156 残留静默命中面；Linux 仓恰好新
 * = 128/0 假象）。版本地板预检 fail-closed：实际命中版本 < 地板 = setup
 * 即败 + 命中路径与版本显文（禁神秘形慢败——Mac T01-a 15s 静默红反面
 * 教材）。
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'

let contractEngineBinDir: string | undefined

/** ATLASCODE_TGZ 隔离抽取（每 worker 进程一次；bin 目录返回——coInstall 同款 tar 形）。 */
export function contractEngineDir(tgz: string): string {
  if (contractEngineBinDir !== undefined) return contractEngineBinDir
  const root = mkdtempSync(join(tmpdir(), 'atlascode-contract-'))
  const nm = join(root, 'node_modules')
  const binDir = join(nm, '.bin')
  const dest = join(nm, '@atlaswork', 'atlascode')
  mkdirSync(binDir, { recursive: true })
  mkdirSync(dest, { recursive: true })
  const res = spawnSync('tar', ['-xzf', tgz, '-C', dest, '--strip-components=1'])
  if (res.status !== 0) {
    throw new Error(`contract engine extract failed for ${tgz}: ${(res.stderr ?? '').toString().slice(-300)}`)
  }
  const manifest = JSON.parse(readFileSync(join(dest, 'package.json'), 'utf8')) as { bin?: Record<string, string> }
  for (const [name, rel] of Object.entries(manifest.bin ?? {})) {
    const target = join(dest, rel)
    const link = join(binDir, name)
    try { rmSync(link) } catch { /* 不存在 */ }
    symlinkSync(relative(dirname(link), target), link)
  }
  contractEngineBinDir = binDir
  return binDir
}

function semverAtLeast(actual: string, floor: string): boolean {
  const parse = (s: string): number[] => s.split('.').map(part => Number(part.match(/\d+/)?.[0] ?? -1))
  const a = parse(actual)
  const f = parse(floor)
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? -1) > (f[i] ?? -1)) return true
    if ((a[i] ?? -1) < (f[i] ?? -1)) return false
  }
  return true
}

/** 版本地板预检（fail-closed）：命中 bin 实跑 --version，< 地板/畸形 = 抛
 * 出（消息携命中路径 + 实际版本 + 地板——禁静默降级/未知放行）。 */
export function assertContractEngine(binDir: string, floor: string): string {
  const bin = join(binDir, 'atlas')
  const probe = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: 30_000 })
  const version = (probe.stdout ?? '').trim().split(/\s+/)[0] ?? ''
  if (probe.status !== 0 || !/^\d+\.\d+\.\d+$/.test(version) || !semverAtLeast(version, floor)) {
    const detail = version || (probe.stderr ?? '').trim().slice(-120) || `exit=${probe.status}`
    throw new Error(
      `contract engine floor unmet: resolved ${bin} version '${detail}' < floor ${floor}`
      + ' — rig PATH 陷阱面 fail-closed（禁静默落仓内陈旧引擎，02 课变体）',
    )
  }
  return version
}
