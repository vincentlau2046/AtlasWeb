/**
 * W-WEB-1 AW-T1（工单 v1.2 @efeb238 §1/§2/§3）：host 控制面发现文件——
 * `<scopeDir>/.atlasweb/control.json`（每 scope 一份，同 token）。
 *
 * 用途：AtlasCode `/webui` 复用运行中 host——读本文件取 port/controlToken，
 * 经 POST /auth/launch-token 铸一次性登录 token，免重复 spawn。
 *
 * 工程钉（工单 §1 + v1.1 建议 4/5/6 折入；commit 安全复核 ①③ 加固折入）：
 * - 0600 + 原子写（同目录 tmp+rename，sessionSidecar 先例；writeFileSync
 *   默认 0644 → 显式 mode——controlToken 落盘即凭据，世界可读 = 面失守）。
 *   tmp 创建 = O_CREAT|O_EXCL|O_NOFOLLOW 独占（复核 ①：可预测名 + 非独占
 *   创建的 symlink 换置/碰撞竞争面收口）。
 * - 版本闸与 pid 自证删均走 **steal-inspect-restore**（复核 ③）：rename
 *   单步原子先把既有文件窃到私有 tmp 名 → 审内容（v / pid）→ 各自分支
 *   提交或原路归还——compare-then-act 的 TOCTOU 窗收口（窃取后他人写不进
 *   同名路径；异 pid/v∉{0} 归还 = 「A 删/覆写 B 文件」不可能面）。归还窗
 *   内并发读者 ENOENT → 消费方 fail-open spawn 分支（既设降级，单用户面）。
 * - shutdown 删带 pid 自证守卫（重读比对 pid≡self 再弃——多实例下 A 退出
 *   不得删 B 文件，v1.1 建议 6；缺席/坏形/异 pid 全部原路归还 no-op）。
 * - 写面版本闸：既有文件可解析且 `v ∉ {0}` → 不可覆写 + stderr 升级 hint
 *   （版本倒灌防——更新版本实例的发现文件不得被本版本语义覆写；hint 面
 *   零 controlToken，never log 钉）。
 * - 坏形（坏 JSON / v 缺失 / v 非数）→ fail-open 可覆写——无法确立其为
 *   更新版本产物，保守不动反留死链。
 *
 * 契约（§2，跨仓逐字对齐）：`{ v: 0, port, host, controlToken, pid, startedAt }`；
 * controlToken 寿命 = host 实例寿命（重启轮换）；never log、never 走 ready 线。
 * AC 侧消费算法（含 v∉{0} 不 spawn 分支）在 AtlasCode 仓按 §2 直读本文件。
 * 服出面隔离（复核 ② 记账）：.json 不在 /api/file 图片白名单（415）、
 * staticRoot = 打包 dist（与 scope 根分离）、/sessions 枚举只 .jsonl
 * （§3 建议 8 腿）——发现文件不入任何服出面。
 */
import { closeSync, constants as fsConstants, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs'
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

/** launchCli T4 启动清障面：scope 的 control.json 路径（unlink 用，路径形单一出处）。 */
export function controlFilePath(scopeDir: string): string {
  return controlPath(scopeDir)
}

/** 解析既有内容：坏 JSON / 非对象 → null（corrupt 语义）。 */
function parsePayload(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * 原子窃取：既有 control.json → 同目录私有 tmp 名（rename 单步原子——
 * 窃取后同路径可安全写新/归还，inspect 窗内零竞争写入）。缺席 →
 * stolen=null。窃得名存在但读失败 → raw=null（corrupt 语义，stolen 在场）。
 */
function stealControl(scopeDir: string): { stolen: string | null; raw: string | null } {
  const stolen = join(scopeDir, SIDECAR_DIR, `${CONTROL_FILE}.steal-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  try {
    renameSync(controlPath(scopeDir), stolen)
  } catch {
    return { stolen: null, raw: null } // ENOENT = 缺席
  }
  let raw: string | null = null
  try {
    // 安全复核（第二波 ②折入半）：窃得名仅「正则文件 ∧ ≤64KiB」才读——
    // FIFO/设备入口 readFileSync 永阻塞（SIGTERM 关停 deadline 击穿防）；
    // 超帽/异形 = corrupt 语义（raw=null，stolen 在场 → 归还/弃置路径不动）。
    // 窃得名 = pid+时戳+随机私名（不可预告植面）；同用户本地行为者已越
    // 信任边界（既设单用户面），此处收口的是阻塞型资源意外/低成本的
    // 深度防御。per-scope 进程锁（复核①）认账不采：SIGKILL 残锁 = 后续
    // 全部写面死锁新死路，劣于既设竞态包络（工单 §4 自决 5 + AC pid
    // 存活探测消费兜底）。
    const st = statSync(stolen)
    if (st.isFile() && st.size <= 64 * 1024) raw = readFileSync(stolen, 'utf8')
  } catch {
    raw = null
  }
  return { stolen, raw }
}

/** 归还（异 pid / v∉{0} / 异常恢复）或弃置（自证提交后清场）。 */
function restoreOrDiscard(scopeDir: string, stolen: string, restore: boolean): void {
  if (restore) {
    renameSync(stolen, controlPath(scopeDir))
    return
  }
  try {
    unlinkSync(stolen)
  } catch {
    // 清场竞争（ENOENT）→ no-op。
  }
}

/** 写本 scope 的 control.json（0600 + 独占 tmp 原子写）；既有 `v∉{0}` → 归还 + 升级 hint。 */
export function writeControlFile(scopeDir: string, info: ControlFileInfo): void {
  const { stolen, raw } = stealControl(scopeDir)
  if (stolen !== null) {
    const parsed = raw !== null ? parsePayload(raw) : null
    const v = parsed?.v
    // 版本闸只认「可解析且 v 为数且 v≠0」——异形/坏形 fail-open（见模块注记）。
    if (typeof v === 'number' && v !== CONTROL_VERSION) {
      process.stderr.write(
        `controlSidecar: ${CONTROL_FILE} v=${v} (unknown version) — not overwritten; upgrade AtlasWeb to restore /webui reuse\n`,
      )
      restoreOrDiscard(scopeDir, stolen, true)
      return
    }
  }
  const payload: ControlFile = { v: CONTROL_VERSION, ...info }
  const dir = join(scopeDir, SIDECAR_DIR)
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, `${CONTROL_FILE}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  let fd: number | undefined
  try {
    // 独占 + nofollow + 0600（复核 ①：tmp 窗 symlink 换置/碰撞竞争收口）。
    fd = openSync(tmp, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | (fsConstants.O_NOFOLLOW ?? 0), 0o600)
    writeSync(fd, JSON.stringify(payload))
  } catch (error) {
    if (stolen !== null) restoreOrDiscard(scopeDir, stolen, true) // 写败 → 既有文件原路归还
    throw error
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
  renameSync(tmp, controlPath(scopeDir))
  if (stolen !== null) restoreOrDiscard(scopeDir, stolen, false)
}

/** 读面：v=0 且形状齐 → 值；缺席/坏形/v∉{0} → null（fail-open，消费方走 spawn 分支）。 */
export function readControlFile(scopeDir: string): ControlFile | null {
  let raw: string
  try {
    raw = readFileSync(controlPath(scopeDir), 'utf8')
  } catch {
    return null
  }
  const parsed = parsePayload(raw)
  if (parsed === null || parsed.v !== CONTROL_VERSION) return null
  const { port, host, controlToken, pid, startedAt } = parsed as Partial<ControlFile>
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

/** shutdown 删：窃取后重读 pid≡self 才弃（异 pid/坏形原路归还；多实例互删防）。 */
export function removeControlFile(scopeDir: string, selfPid: number): void {
  const { stolen, raw } = stealControl(scopeDir)
  if (stolen === null) return // 缺席 no-op
  const parsed = raw !== null ? parsePayload(raw) : null
  const pid = parsed?.pid
  if (typeof pid === 'number' && pid === selfPid) {
    restoreOrDiscard(scopeDir, stolen, false) // 自证 → 弃
    return
  }
  restoreOrDiscard(scopeDir, stolen, true) // 异 pid / 坏形 → 原路归还
}
