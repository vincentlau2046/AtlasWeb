/**
 * 第一波只读验收——0.1.3 对照组处置后现形（2026-12-01 处置，W-USE-1 release prep ④）。
 *
 * A0 原形 = 三条 [对照] 腿（docs/2026-11-20-first-wave-product-reaudit.md 行 1/3/4）。
 * 处置裁定（build/ 制品漂移事故回票 + 本 lane 落码）：
 * - 腿 2（长会话尾部 m360）/腿 3（刷新后选择丢失）退役：A1+ 候选正腿已取代
 *   （first-wave-candidate.pw.ts 正向断言；不翻正避免与候选正腿重复）。反例腿
 *   仅对真 0.1.3 制品有意义；build/ 测试重建链已使盘面 0.1.3 名件失真
 *   （0.1.5 名下 V1+V2 字节事故，anchor-archive/quarantine 账在案）——「喂候选
 *   制品给反例腿」的跑形错配即终审 readonly 3 红的根因，退役 = 错配源销。
 * - 腿 1 保留并 rescope：registry 实取 @atlaswork/atlasweb@0.1.3（不可变已发布
 *   源，sha256 全形 pin 于下；显式 registry.npmjs.org 禁镜像/缓存替代）——清单
 *   无 bin 断言（reaudit 行 1）自此不依赖任何本地 build/ 制品（D1 判定源纪律
 *   的落码形，run-contrast.sh 冻结副本喂件形随之退役）。
 * 生命周期条款：本文件只对 registry 0.1.3 判 reaudit 行 1 的历史缺口；候选制品
 * 的判定面 = candidate 正腿，本文件永不喂候选制品。
 *
 * 报告卫生：本文件不输出令牌或宿主绝对路径。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { cleanupInstalled, installTgz, type InstalledApp } from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('first-wave-readonly')

// registry 0.1.3 实件指纹（2026-12-01 实取定谳；dist.integrity 交叉值
// sha512-uWpxGDzuop1V8xo4LHHDy1VS+gYV4LT6NJR5eC9kecXB0B09dgbMqefhjnP3YxFkSrhJgflggKAZKcHACS+2GQ==）。
const REGISTRY_013_SHA256 = '145cec043726d31684b10e7221921817dfa151298bf23e8ee497374b8bb8d3e2'

let installed: InstalledApp
let fetchDir: string

test.beforeAll(() => {
  // registry 实取 + sha256 全形 pin（判前取证；错件即红，非静默换件）。
  fetchDir = mkdtempSync(join(tmpdir(), 'atlasweb-readonly-013-'))
  execFileSync(
    'npm',
    ['pack', '@atlaswork/atlasweb@0.1.3', '--registry', 'https://registry.npmjs.org', '--pack-destination', fetchDir],
    { stdio: 'pipe' },
  )
  const tgzPath = join(fetchDir, 'atlaswork-atlasweb-0.1.3.tgz')
  expect(existsSync(tgzPath), 'registry pack must produce atlaswork-atlasweb-0.1.3.tgz').toBe(true)
  const actual = createHash('sha256').update(readFileSync(tgzPath)).digest('hex')
  expect(actual, `registry 0.1.3 sha256 pin mismatch (got ${actual.slice(0, 8)}…)`)
    .toBe(REGISTRY_013_SHA256)
  installed = installTgz(tgzPath)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
  if (fetchDir) rmSync(fetchDir, { recursive: true, force: true })
})

test('[对照] 0.1.3 安装包无 bin 入口（registry 实取件，reaudit 行 1）', () => {
  // 反例①（reaudit 行 1）：清单无 bin 字段；.bin/atlasweb 不存在。
  // 生命周期：本腿只判 registry 0.1.3 的历史缺口（见文件头处置裁定与
  // 生命周期条款）；候选（A1+）bin 面由 candidate 正腿判。
  expect(installed.manifest.bin).toBeUndefined()
  expect(installed.manifest.files?.includes('dist')).toBe(true)
  expect(existsSync(join(installed.installDir, 'node_modules', '@atlaswork', 'atlasweb', '.bin', 'atlasweb'))).toBe(false)
})
