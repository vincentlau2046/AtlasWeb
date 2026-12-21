/**
 * 文件界回收屏障（review 复验裁定 + F4 执行令 2026-12-21：rig 顺序鲁棒化）。
 *
 * 根因：childRegistry 出口扫杀 = **进程出口**（单 worker = 全文件跑完之后）；
 * 腿级 close 未清尽的存活子（mock 模型 / 嵌套 personal 实例 / reap 'unknown'
 * 账）跨文件存活 = 持端口（personal 钉窗 8940-8949）与实例状态 → 邻接文件
 * 页面呈异实例 registry 态（review 全量 116/6 指纹）= 顺序敏感账。
 *
 * 本屏障：afterAll 显式 reap 全注册子（TERM → 宽限 → KILL 等退出形），残留
 * = throw fail-visible（本文件 RED，零静默缩账）。零子文件 = no-op。
 * 各 pw 文件 import 即装（Playwright afterAll 注册于导入文件作用域）。
 */
import { test } from '@playwright/test'
import { reapAllRegisteredChildren } from './childRegistry'

export function installReclaimBarrier(label: string): void {
  test.afterAll(async () => {
    const survivors = await reapAllRegisteredChildren({ graceMs: 10_000, killWaitMs: 3_000 })
    if (survivors.length > 0) {
      throw new Error(`[${label}] 文件界回收屏障：${survivors.length} 个注册子 reap 后仍存活（${survivors.join('；')}）——实例跨文件泄漏面，fail-visible`)
    }
  })
}
