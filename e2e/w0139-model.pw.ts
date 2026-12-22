/**
 * W-0139 卡 2 验收腿：session.model 详情投影活体（d1 活体形最小版）。
 *
 * 被测本体：真引擎 0.1.161 会话持久态只读投影（G2 face = `permissions
 * capabilities --json --session-id` additive session 块）经宿主臂透传 →
 * controller 代际守卫消费 → 详情头 data-session-model 渲染。
 *
 * 判据（P-T01 形）：
 * - **wire 断言对发布件**：宿主臂 spawn 安装件引擎（ATLASCODE_TGZ co-extract
 *   co-install rig 纪律）——model 回显 = 引擎转录历史事实（resolved + ref
 *   非空；mock 环境回显 mock id，不钉值钉「历史事实回显一致」形）。
 * - **跨域并入 rc0**：不存在 uuid → 404 sessionNotFound（跨域 id 与无记录
 *   id 同形应答，零 scope_denied 泄漏——0.1.161 活体探针实读形见
 *   packages/web-host/src/sessionModelQuery.ts 头注）。
 * - **详情头投影**：data-session-model 文本 = wire 同源 ref（reload 重拉——
 *   controller openSession 时点拉取，转录落地后经 reload 重触发）。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0139-model')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0139 leg runs as placeholder pass (wperm conditional-arm precedent); set ATLASCODE_TGZ to the atlascode 0.1.161 tgz to exercise for real'

let app: InstalledApp | undefined
let env: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0139-model: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  env = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0139-model') })
})

test.afterAll(async () => {
  await env?.close()
  cleanupInstalled(app)
})

test('session.model 详情投影活体：真引擎转录历史事实回显 → wire resolved → 详情头同源渲染；不存在 uuid → 404 rc0', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  await page.goto(env!.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('请只回复两个字：收到')
  await page.getByRole('button', { name: '发送' }).click()

  // 会话 id（URL 深链 ?session=<id>——syncSessionUrl 随会话切换写 URL）。
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()
  const sessionId = decodeURIComponent(page.url().match(/[?&]session=([^&]+)/)![1]!)

  // wire 活体：宿主臂真 spawn 安装件引擎 capabilities --session-id——
  // 转录 assistant 记录落地后 model resolved（历史事实回显；resolved + ref
  // 非空，不钉 mock id 值）。手写轮询带诊断（超时 dump 末次响应）。
  let modelRef: string | null = null
  let lastWire: unknown = null
  const wireDeadline = Date.now() + 90_000
  while (Date.now() < wireDeadline) {
    const r = await page.evaluate(async (id) => {
      const res = await fetch(`/sessions/${encodeURIComponent(id)}/model?scopeId=main`)
      return { status: res.status, body: await res.json().catch(() => null) }
    }, sessionId)
    lastWire = r
    const body = r.body as { model?: { status?: string; ref?: string } } | null
    if (r.status === 200 && body?.model?.status === 'resolved' && typeof body.model.ref === 'string' && body.model.ref.length > 0) {
      modelRef = body.model.ref
      break
    }
    await page.waitForTimeout(2_000)
  }
  if (modelRef === null) {
    process.stderr.write(`w0139-model: wire poll timeout; sessionId=${sessionId}; lastWire=${JSON.stringify(lastWire)}\n`)
  }
  expect(modelRef, `wire resolved 回显（lastWire=${JSON.stringify(lastWire)}）`).toBeTruthy()
  expect(typeof modelRef).toBe('string')
  expect(modelRef!.length).toBeGreaterThan(0)

  // 详情头投影：reload 后自侧栏重开会话（真实用户路径——刷新后深链恢复
  // 有工作区选择前置条件；点行 = openSession 同一机制）→ controller 重拉
  // → data-session-model 文本 = wire 同源 ref（同一历史事实，非预测）。
  await page.reload()
  await page.locator(`[data-session-id="${sessionId}"]`).first().click()
  await expect(page.locator('[data-session-model]'), '详情头投影 = wire 同源 ref').toHaveText(modelRef, { timeout: 30_000 })

  // 跨域并入 rc0：不存在 uuid → 404 + sessionNotFound（零 scope_denied 泄漏）。
  const miss = await page.evaluate(async () => {
    const res = await fetch(`/sessions/22222222-2222-4222-8222-222222222222/model?scopeId=main`)
    return { status: res.status, body: await res.json().catch(() => null) as { error?: { code?: string } } | null }
  })
  expect(miss.status).toBe(404)
  expect(miss.body?.error?.code).toBe('sessionNotFound')
})
