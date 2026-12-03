import { afterAll, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// @atlasharness/atlasweb 发布 staging 判据腿（0.1.1 判据形延续；A1 改形
// 2026-11-20：自包含包形——bin.atlasweb=server/atlasweb.js（Node ESM
// bundle，载体 web-session-runtime 构建时打进 bundle），dist/ 只放浏览器
// 产物，发布 manifest 零 npm runtime dependencies，atlaswebCarrier 仅作
// 溯源（实际载体版本 + 实际输入的 runtime JS 字节 SHA256）。
// 版本=收口契约：version 单一事实源 = root package.json；测的=发布的。
// 重建隔离（F4 2026-12-01 制品纪律点核）：测试重建走脚本 --out 隔离
// tmp 目录——**零写 build/**。漂移源史实：本测试曾直写 build/ 发布名
// tgz（当前树内容 × 0.1.5 命名），全量套件每跑一遍即重写一次；发布步
// 唯一消费面 = build/anchor-archive/，测试面不得污染同名件。canary 腿
// 钉住：build/ 既存发布名件 mtime 在测试构建前后不变。

const repoRoot = join(import.meta.dir, '..', '..', '..')
const scriptPath = join(repoRoot, 'scripts', 'build-npm-package.ts')
const outDir = mkdtempSync(join(tmpdir(), 'atlasweb-pkg-test-'))
const stagingDir = join(outDir, 'npm-package')
const atlasworkStaging = join(outDir, 'npm-package-atlaswork')
const buildDir = join(repoRoot, 'build')

// 版本单一事实源（F4 2026-12-03 根修裁定）：本文件曾全文件硬编码版本字面量
// （0.1.7），bump 0.1.8 未同步 → gate 全仓 4 真红（W-USE-2 复核阻发同族）。
// 此后版本面全派生自 root package.json——bump 不再可能漏同步本文件；跨面
// 一致性断言（root = apps = manifest.version = tarball 名内嵌）保契约本质。
const VERSION = (JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as { version: string }).version
const pkgTarball = (scope: string): string => `${scope}-atlasweb-${VERSION}.tgz`
const tarballPath = join(outDir, pkgTarball('atlasharness'))
const atlasworkTarball = join(outDir, pkgTarball('atlaswork'))

afterAll(() => { rmSync(outDir, { recursive: true, force: true }) })

/** build/ 发布名件 mtime canary（缺席 → null；fresh checkout 面不假红）。 */
const buildTarballCanary = (name: string): number | null => {
  const p = join(buildDir, name)
  return existsSync(p) ? statSync(p).mtimeMs : null
}

/** 载体双 pin 对表源：host manifest 的 exact pin。 */
const hostPin = (JSON.parse(readFileSync(join(repoRoot, 'packages/web-host/package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies['@atlaswork/atlascode']!

/** 实际构建输入的载体 runtime JS（exports 解析面 = bundle 实际打进的面）。 */
const carrierRuntimePath = join(repoRoot, 'node_modules', '@atlaswork', 'atlascode', 'dist', 'web-session-runtime', 'index.js')

describe(`@atlasharness/atlasweb ${VERSION} publish staging (A1 self-contained)`, () => {
  test('staging script exists and version contract holds (root = apps = derived VERSION)', () => {
    expect(existsSync(scriptPath)).toBe(true)
    const root = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as { version: string }
    const app = JSON.parse(readFileSync(join(repoRoot, 'apps/atlasweb/package.json'), 'utf8')) as { version: string }
    expect(root.version).toBe(VERSION)
    expect(app.version).toBe(root.version)
  })

  test('staged manifest: scoped name, bin entry, files = dist+server+README, no runtime deps, carrier provenance', async () => {
    const canary = buildTarballCanary(pkgTarball('atlasharness'))
    const proc = Bun.spawn(['bun', 'run', scriptPath, '--out', outDir], { cwd: repoRoot, stdout: 'pipe', stderr: 'pipe' })
    const stderr = await new Response(proc.stderr).text()
    const exitCode = await proc.exited
    // vite/bun 构建告警走 stderr（chunk size 等）——断言零 error 面而非零输出。
    expect(stderr.toLowerCase()).not.toContain('error')
    expect(exitCode).toBe(0)
    // 漂移源 guard：测试重建零写 build/ 发布名件（mtime 不动 / 缺席仍缺席）。
    expect(buildTarballCanary(pkgTarball('atlasharness'))).toBe(canary)

    const manifest = JSON.parse(readFileSync(join(stagingDir, 'package.json'), 'utf8')) as Record<string, unknown>
    expect(manifest.name).toBe('@atlasharness/atlasweb')
    expect(manifest.version).toBe(VERSION)
    expect(manifest.private).toBeUndefined()
    expect(manifest.files).toEqual(['dist', 'server', 'README.md'])
    expect(manifest.license).toBe('MIT')
    // A1：一条启动命令——bin 固定 server/atlasweb.js（Node shebang bundle）。
    expect(manifest.bin).toEqual({ atlasweb: 'server/atlasweb.js' })
    expect(manifest.dependencies).toBeUndefined()
    expect(manifest.devDependencies).toBeUndefined()
    // 溯源面（仅 provenance，非运行时依赖）：实际载体版本 + 实际输入 runtime 字节 SHA256。
    const carrier = manifest.atlaswebCarrier as { version: string; runtimeSha256: string }
    expect(carrier.version).toBe(hostPin)
    expect(carrier.runtimeSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(existsSync(join(stagingDir, 'dist', 'index.html'))).toBe(true)
    expect(existsSync(join(stagingDir, 'README.md'))).toBe(true)
  }, { timeout: 180_000 }) // 测试预算 = staging 内建 vite build 真时延（高负载拉长；bun 默认 5s 会先杀测试体）

  test('packed carrier provenance matches build input (runtimeSha256 = 实际载体 JS 字节)', () => {
    const manifest = JSON.parse(readFileSync(join(stagingDir, 'package.json'), 'utf8')) as {
      atlaswebCarrier: { version: string; runtimeSha256: string }
    }
    // 载体版本对表：node_modules 实装 manifest 版本 = staging 溯源版本 = host pin。
    const installed = JSON.parse(readFileSync(join(repoRoot, 'node_modules', '@atlaswork', 'atlascode', 'package.json'), 'utf8')) as { version: string }
    expect(installed.version).toBe(manifest.atlaswebCarrier.version)
    expect(manifest.atlaswebCarrier.version).toBe(hostPin)
    // runtimeSha256 = 构建实际读取（打进 bundle）的载体 runtime JS 字节 SHA256。
    expect(manifest.atlaswebCarrier.runtimeSha256).toBe(
      createHash('sha256').update(readFileSync(carrierRuntimePath)).digest('hex'),
    )
  })

  test('staged server bundle: node shebang, executable, self-contained ESM', () => {
    const serverPath = join(stagingDir, 'server', 'atlasweb.js')
    expect(existsSync(serverPath)).toBe(true)
    const bytes = readFileSync(serverPath, 'utf8')
    expect(bytes.startsWith('#!/usr/bin/env node')).toBe(true)
    // 可执行位（npm pack 保留 mode → .bin shim 直跑）。
    expect(statSync(serverPath).mode & 0o111).not.toBe(0)
    // 自包含：零裸 import（非 node: 内建 / 非 bundle 内部模块）。
    const bareImports = [...bytes.matchAll(/^import\s+['"]([^'".][^'"]*)['"]/gm)].map(m => m[1]!)
    expect(bareImports, `bare imports must be node: builtins only, got ${JSON.stringify(bareImports)}`)
      .toEqual([])
    // dist/ 只放浏览器产物：server/ 不得出现在 dist 下。
    expect(existsSync(join(stagingDir, 'dist', 'server'))).toBe(false)
  })

  test('tarball packed with SRI surface (sha256/sha512 recorded)', async () => {
    expect(existsSync(tarballPath)).toBe(true)
    const integrity = JSON.parse(readFileSync(join(stagingDir, 'pack-integrity.json'), 'utf8')) as {
      tarball: string
      sha256: string
      sha512Base64: string
    }
    expect(integrity.tarball.endsWith('.tgz')).toBe(true)
    expect(integrity.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(integrity.sha512Base64).toMatch(/^sha512-[\w+/]+={0,2}$/)
  })

  test('--name form: second-org staging (@atlaswork/atlasweb) with own tarball+integrity, same carrier provenance', async () => {
    // 双组织发布（version-contract.md）：同版本同内容第二 scope；
    // A1：镜像与主面同载体溯源同值（同 staging 产物派生）。
    const canary = buildTarballCanary(pkgTarball('atlaswork'))
    const proc = Bun.spawn(['bun', 'run', scriptPath, '--name', '@atlaswork/atlasweb', '--out', outDir], {
      cwd: repoRoot, stdout: 'pipe', stderr: 'pipe',
    })
    const stderr = await new Response(proc.stderr).text()
    const exitCode = await proc.exited
    expect(stderr.toLowerCase()).not.toContain('error')
    expect(exitCode).toBe(0)
    expect(buildTarballCanary(pkgTarball('atlaswork'))).toBe(canary)
    const manifest = JSON.parse(
      readFileSync(join(atlasworkStaging, 'package.json'), 'utf8'),
    ) as Record<string, unknown>
    expect(manifest.name).toBe('@atlaswork/atlasweb')
    expect(manifest.version).toBe(VERSION)
    expect(manifest.bin).toEqual({ atlasweb: 'server/atlasweb.js' })
    const carrier = manifest.atlaswebCarrier as { version: string; runtimeSha256: string }
    const mainManifest = JSON.parse(readFileSync(join(stagingDir, 'package.json'), 'utf8')) as {
      atlaswebCarrier: { version: string; runtimeSha256: string }
    }
    expect(carrier.version).toBe(mainManifest.atlaswebCarrier.version)
    expect(carrier.runtimeSha256).toBe(mainManifest.atlaswebCarrier.runtimeSha256)
    const integrity = JSON.parse(
      readFileSync(join(atlasworkStaging, 'pack-integrity.json'), 'utf8'),
    ) as { tarball: string; sha256: string }
    expect(integrity.tarball).toBe(pkgTarball('atlaswork'))
    expect(integrity.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(existsSync(atlasworkTarball)).toBe(true)
  }, { timeout: 180_000 }) // 测试预算 = staging 内建 vite build 真时延（同 :78 形；bun 默认 5s 会先杀测试体——F4 复核阻发项）

  test('bad scope fails closed on the staged server bundle (non-zero exit, no ready line)', async () => {
    // 缺 --scope → parseArgs throw → 非零退出；stdout 零就绪行（无 listener）。
    const serverPath = join(stagingDir, 'server', 'atlasweb.js')
    const proc = Bun.spawn(['node', serverPath, '--port', '0'], {
      cwd: repoRoot, stdout: 'pipe', stderr: 'pipe',
    })
    const stdout = await new Response(proc.stdout).text()
    const code = await proc.exited
    expect(code).not.toBe(0)
    expect(stdout).not.toContain('"ready"')
  })

  test('A4-final: --static is rejected on the installed package entry (static root is fixed, fail-closed)', async () => {
    // 安装包入口拒绝 --static：静态根固定包内 dist/（A1 契约）。静态层在
    // cookie 鉴权之前服文件——用户指定根即可让未鉴权 HTTP 面服出任意本地
    // 目录（reviewer Fix 7）。拒绝 = 非零退出 + 零就绪行 + stderr 指引。
    const serverPath = join(stagingDir, 'server', 'atlasweb.js')
    const proc = Bun.spawn(['node', serverPath, '--port', '0', '--static', '/tmp'], {
      cwd: repoRoot, stdout: 'pipe', stderr: 'pipe',
    })
    const stdout = await new Response(proc.stdout).text()
    const stderr = await new Response(proc.stderr).text()
    const code = await proc.exited
    expect(code).not.toBe(0)
    expect(stdout).not.toContain('"ready"')
    expect(stderr).toContain('--static')
  })
})
