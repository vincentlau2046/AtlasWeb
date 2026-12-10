/**
 * W-MAINT-3 T3 版本四点契约腿（工单 docs/2026-12-10-wmaint3-0.1.20-ticket.md
 * v1.2 M3）。
 *
 * 四点 = 根 package.json = apps/atlasweb/package.json = capture-golden.ts
 * VERSION（golden 路径锚）= sessionSnapshot.tsx EXPORT_VERSION（export
 * footer 渲染面）。fail-closed 直读文件（无 capture 导入——capture-golden
 * 拖 installedApp 依赖链）；任一点掉队即 RED。
 *
 * 判别史：d5e9e79（0.1.18 波）真历史 = 0.1.18/18/18/**17**——EXPORT_VERSION
 * lazy constant 滞后一代，golden footer 版本面错代。本腿恒等断言即该类
 * 失败的回归闸。末位断言 = 本波四点 bump 目标（forcing function：漏 bump
 * 整波 → 此处 RED；次波 bump 时随行改此一行）。
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const REPO_ROOT = join(import.meta.dir, '..', '..')
const read = (rel: string): string => readFileSync(join(REPO_ROOT, rel), 'utf8')

const rootVersion = (JSON.parse(read('package.json')) as { version: string }).version
const appVersion = (JSON.parse(read('apps/atlasweb/package.json')) as { version: string }).version
const captureVersion = read('e2e/scripts/capture-golden.ts').match(/^const VERSION = '(.+)'$/m)?.[1]
const exportVersion = read('packages/web-code/src/export/sessionSnapshot.tsx').match(/^const EXPORT_VERSION = '(.+)'$/m)?.[1]

describe('W-MAINT-3 T3 版本四点契约', () => {
  test('四点同值且 = 本波 bump 目标', () => {
    expect(rootVersion, '根 package.json').toBe(appVersion)
    expect(captureVersion, 'capture-golden.ts VERSION（golden 路径锚）').toBe(appVersion)
    expect(exportVersion, 'sessionSnapshot.tsx EXPORT_VERSION（footer 面）').toBe(appVersion)
    expect(appVersion, '本波四点 bump 目标（W-MAINT-3 → 0.1.20）').toBe('0.1.20')
  })
})
