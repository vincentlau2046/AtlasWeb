/**
 * W-WEB-1 AW-T1（工单 v1.2 @efeb238 §1/§2/§3）：host 控制面发现文件——
 * `<scopeDir>/.atlasweb/control.json`（每 scope 一份，同 token）。
 *
 * 用途：AtlasCode `/webui` 复用运行中 host——读本文件取 port/controlToken，
 * 经 POST /auth/launch-token 铸一次性登录 token，免重复 spawn。
 *
 * 工程钉（工单 §1 + v1.1 建议 4/5/6 折入）：
 * - 0600 + 原子写（同目录 tmp+rename，sessionSidecar 先例；writeFileSync
 *   默认 0644 → 显式 mode——controlToken 落盘即凭据，世界可读 = 面失守）；
 * - shutdown 删带 pid 自证守卫（重读比对 pid≡self 再 unlink——多实例下
 *   A 退出不得删 B 文件；缺席/坏形/异 pid 全部 no-op）；
 * - 写面版本闸：既有文件可解析且 `v ∉ {0}` → 不可覆写 + stderr 升级 hint
 *   （版本倒灌防——更新版本实例的发现文件不得被本版本语义覆写；hint 面
 *   零 controlToken，never log 钉）；
 * - 坏形（坏 JSON / v 缺失 / v 非数）→ fail-open 可覆写——无法确立其为
 *   更新版本产物，保守不动反留死链。
 *
 * 契约（§2，跨仓逐字对齐）：`{ v: 0, port, host, controlToken, pid, startedAt }`；
 * controlToken 寿命 = host 实例寿命（重启轮换）；never log、never 走 ready 线。
 * AC 侧消费算法（含 v∉{0} 不 spawn 分支）在 AtlasCode 仓按 §2 直读本文件。
 */
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SIDECAR_DIR = '.atlasweb'
const CONTROL_FILE = 'control.json'
const CONTROL_VERSION = 0

export interface ControlFileInfo {
  port: number
  host: string
  controlToken: string
  pid: number
  startedAt: string
}

export type ControlFile = { v: 0 } & ControlFileInfo

function controlPath(scopeDir: string): string {
  return join(scopeDir, SIDECAR_DIR, CONTROL_FILE)
}

type Existing = { state: 'absent' | 'corrupt' } | { state: 'parsed'; value: Record<string, unknown> }

function readExisting(scopeDir: string): Existing {
  let raw: string
  try {
    raw = readFileSync(controlPath(scopeDir), 'utf8')
  } catch {
    return { state: 'absent' }
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { state: 'corrupt' }
    return { state: 'parsed', value: parsed as Record<string, unknown> }
  } catch {
    return { state: 'corrupt' }
  }
}

/** 写本 scope 的 control.json（0600 + 原子写）；既有 `v∉{0}` → 跳写 + 升级 hint。 */
export function writeControlFile(scopeDir: string, info: ControlFileInfo): void {
  const existing = readExisting(scopeDir)
  if (existing.state === 'parsed') {
    const v = existing.value.v
    // 版本闸只认「可解析且 v 为数且 v≠0」——异形/坏形 fail-open（见模块注记）。
    if (typeof v === 'number' && v !== CONTROL_VERSION) {
      process.stderr.write(
        `controlSidecar: ${CONTROL_FILE} v=${v} (unknown version) — not overwritten; upgrade AtlasWeb to restore /webui reuse\n`,
      )
      return
    }
  }
  const payload: ControlFile = { v: CONTROL_VERSION, ...info }
  const dir = join(scopeDir, SIDECAR_DIR)
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `${CONTROL_FILE}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  writeFileSync(tmp, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, controlPath(scopeDir))
}

/** 读面：v=0 且形状齐 → 值；缺席/坏形/v∉{0} → null（fail-open，消费方走 spawn 分支）。 */
export function readControlFile(scopeDir: string): ControlFile | null {
  const existing = readExisting(scopeDir)
  if (existing.state !== 'parsed') return null
  const v = existing.value
  if (v.v !== CONTROL_VERSION) return null
  const { port, host, controlToken, pid, startedAt } = v as Partial<ControlFile>
  if (
    typeof port !== 'number' || !Number.isInteger(port) ||
    typeof host !== 'string' || host.length === 0 ||
    typeof controlToken !== 'string' || controlToken.length === 0 ||
    typeof pid !== 'number' || !Number.isInteger(pid) ||
    typeof startedAt !== 'string' || startedAt.length === 0
  ) {
    return null
  }
  return { v: CONTROL_VERSION, port, host, controlToken, pid, startedAt }
}

/** shutdown 删：重读 pid≡self 才 unlink（异 pid/坏形/缺席 no-op——多实例互删防）。 */
export function removeControlFile(scopeDir: string, selfPid: number): void {
  const existing = readExisting(scopeDir)
  if (existing.state !== 'parsed') return
  const pid = existing.value.pid
  if (typeof pid !== 'number' || pid !== selfPid) return
  try {
    unlinkSync(controlPath(scopeDir))
  } catch {
    // 并发删除竞争（ENOENT）→ no-op。
  }
}
