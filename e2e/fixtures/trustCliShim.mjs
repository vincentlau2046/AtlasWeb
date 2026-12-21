#!/usr/bin/env node
// W1 样本 shim（**sample-contract 形，只放测试**——04 工单 W5：A 卡 0.1.157 落
// 地后正式包重录，删生产假数据）。双面：
// 1. `permissions trust status|grant|revoke`（**精确前缀匹配**——review 预审裁
//    示 1a，防误拦真引擎其他 permissions 子命令）→ A 契约固定样本应答：
//    - 键 = canonical 归并键样本形：'ws-' + sha256(realpath(cwd)).slice(0,16)
//    - 状态文件 TRUST_SHIM_STATE（JSON：revision 计数 + grants 表 + operations
//      幂等账）——跨进程一致性（授权后另起进程查询/撤销可见）
//    - grant/revoke：stdin JSON {workspace_id, expected_revision, operation_id}；
//      expected_revision ≠ 现值 → {error:{code:'revision_conflict'}}；同
//      operation_id 重放 → 幂等返回首写结果零二次变更；成功 → revision+1
//    - 继承面：TRUST_SHIM_INHERITED_FROM 环境种子（父目录串）→ inherited:true
//      + inherited_from 显文（T03 直接授权与父级继承并存的样本构造）
//    - 业务失败 = stdout JSON error + exit 0；参数错 exit 2；内部异常 exit 1
// 2. 其余 argv 原样 exec TRUST_SHIM_REAL_ATLAS（真引擎——turn runner/capabilities
//    零扰）。
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { realpathSync } from 'node:fs'
import process from 'node:process'

const [, , a1, a2] = process.argv
if (!(a1 === 'permissions' && a2 === 'trust')) {
  const real = process.env.TRUST_SHIM_REAL_ATLAS
  if (real === undefined || real.length === 0) {
    process.stderr.write('trust shim: TRUST_SHIM_REAL_ATLAS not set\n')
    process.exit(1)
  }
  const result = spawnSync(real, process.argv.slice(2), { stdio: 'inherit' })
  process.exit(result.status ?? 1)
}

const statePath = process.env.TRUST_SHIM_STATE ?? ''
const inheritedFrom = process.env.TRUST_SHIM_INHERITED_FROM ?? ''
function loadState() {
  try { return JSON.parse(readFileSync(statePath, 'utf8')) } catch { return { revision: 0, grants: {}, operations: {} } }
}
function saveState(state) { writeFileSync(statePath, JSON.stringify(state), 'utf8') }
function keyFor(cwd) {
  try { return 'ws-' + createHash('sha256').update(realpathSync(cwd)).digest('hex').slice(0, 16) } catch { return 'ws-unresolvable' }
}
function out(body, code = 0) {
  process.stdout.write(JSON.stringify(body) + '\n')
  process.exit(code)
}
function readStdin() {
  try { return JSON.parse(readFileSync(0, 'utf8')) } catch { return undefined }
}

const sub = process.argv[4]
const cwd = process.cwd()
if (sub === 'status') {
  const state = loadState()
  const key = keyFor(cwd)
  const direct = state.grants[key] !== undefined
  const inherited = inheritedFrom.length > 0
  out({
    v: 1, workspace_id: key, revision: state.revision, direct, inherited,
    ...(inherited && inheritedFrom.length > 0 ? { inherited_from: inheritedFrom } : {}),
    effective: direct || inherited, allowed_actions: ['open', 'grant', 'revoke'],
  })
} else if (sub === 'grant' || sub === 'revoke') {
  const input = readStdin()
  if (typeof input !== 'object' || input === null || typeof input.workspace_id !== 'string' ||
      typeof input.expected_revision !== 'number' || typeof input.operation_id !== 'string') {
    process.stderr.write('trust shim: invalid structured input\n')
    process.exit(2)
  }
  const state = loadState()
  const key = keyFor(cwd)
  // 幂等：同 operation_id 重放 = 首写结果零二次变更。
  const memo = state.operations[input.operation_id]
  if (memo !== undefined) { out(memo) }
  if (input.expected_revision !== state.revision) {
    out({ error: { code: 'revision_conflict', message: 'trust revision moved' } })
  }
  const grant = sub === 'grant'
  if (grant) {
    state.grants[key] = { operationId: input.operation_id, revision: state.revision + 1 }
    state.revision += 1
  } else {
    if (state.grants[key] !== undefined) { delete state.grants[key]; state.revision += 1 }
  }
  const result = {
    v: 1, workspace_id: key, revision: state.revision, direct: state.grants[key] !== undefined,
    effective: state.grants[key] !== undefined || inheritedFrom.length > 0,
  }
  state.operations[input.operation_id] = result
  saveState(state)
  out(result)
} else {
  process.stderr.write(`trust shim: unknown subcommand ${sub ?? '<missing>'}\n`)
  process.exit(2)
}
