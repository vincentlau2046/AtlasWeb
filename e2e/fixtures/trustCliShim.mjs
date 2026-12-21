#!/usr/bin/env node
// 【已退役 · 测试专用（F4 0.1.157 派单）】W1 样本 shim——wtrust1 腿族已重录到
// **真实 0.1.157 trust 命令面**（生产零假数据），本文件不再进任何腿的启动链；
// 保留 = 测试夹具历史 + 单测参照（packages/web-host/test 内 parser 反接受腿
// 曾以其形为准）。真实面 live 实证：.atlas.json（projects[绝对路径].
// hasTrustDialogAccepted + 顶层 trustRevision），receipt/冲突/继承形与下述
// 样本形逐字同（wtrust1 重录时 live 探针在案）。
//
// W1 样本 shim（**real-form 对齐 @A 卡 fcb45dcf 判定单 §3 live 形 + handler 逐
// 字**；只放测试——W5 正式包重录删）。双面：
// 1. `permissions trust status|grant|revoke`（**精确前缀匹配**——review 预审裁
//    示 1a）→ **真实输出形**：
//    - status 成功 = {v:1, workspace_id, revision, direct, inherited,
//      inherited_from?(仅 inherited), effective, allowed_actions:['grant','revoke']}
//    - 写成功 = {v:1, workspace_id, revision, result:'granted'|'revoked',
//      operation_id}（裁决① 回执 echo；无 direct/effective——裁决③族）
//    - revision_conflict = {v:1, error:'revision_conflict', current_revision}
//    - workspace_mismatch = {v:1, error:'workspace_mismatch'}（输入
//      --workspace-id ≠ 实算键——A-T07 防换目录撞写）
//    - 写输入 = **argv flags**（--workspace-id/--expected-revision/
//      --operation-id；A 卡 parseTrustArgs 形，非 stdin）
//    - 键样本形 = 'w-' + sha256(realpath(cwd)).slice(0,16)（real identity =
//      resolveProjectConfigKey TUI 同源——样本以稳定 hash 代位，W5 重录）
//    - 继承面 = TRUST_SHIM_INHERITED_FROM 环境种子；业务失败 rc0；参数错 rc2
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
  try { return 'w-' + createHash('sha256').update(realpathSync(cwd)).digest('hex').slice(0, 16) } catch { return 'w-unresolvable' }
}
function out(body, code = 0) {
  process.stdout.write(JSON.stringify(body) + '\n')
  process.exit(code)
}
function argFlag(name) {
  const idx = process.argv.indexOf(name)
  return idx === -1 ? undefined : process.argv[idx + 1]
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
    effective: direct || inherited, allowed_actions: ['grant', 'revoke'],
  })
} else if (sub === 'grant' || sub === 'revoke') {
  const workspaceId = argFlag('--workspace-id')
  const expectedRaw = argFlag('--expected-revision')
  const operationId = argFlag('--operation-id')
  if (workspaceId === undefined || expectedRaw === undefined || operationId === undefined) {
    process.stderr.write('trust shim: missing --workspace-id/--expected-revision/--operation-id\n')
    process.exit(2)
  }
  const expectedRevision = Number(expectedRaw)
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0 || !workspaceId.startsWith('w-')) {
    out({ v: 1, error: 'invalid_request' })
  }
  const state = loadState()
  const key = keyFor(cwd)
  // A-T07 workspace 身份比对（防换目录撞写）。
  if (workspaceId !== key) { out({ v: 1, error: 'workspace_mismatch' }) }
  // 幂等：同 operation_id 重放 = 首写结果零二次变更。
  const memo = state.operations[operationId]
  if (memo !== undefined) { out(memo) }
  if (expectedRevision !== state.revision) {
    out({ v: 1, error: 'revision_conflict', current_revision: state.revision })
  }
  if (sub === 'grant') {
    state.grants[key] = { operationId, revision: state.revision + 1 }
    state.revision += 1
  } else {
    if (state.grants[key] !== undefined) { delete state.grants[key]; state.revision += 1 }
  }
  const result = {
    v: 1, workspace_id: key, revision: state.revision,
    result: sub === 'grant' ? 'granted' : 'revoked', operation_id: operationId,
  }
  state.operations[operationId] = result
  saveState(state)
  out(result)
} else {
  process.stderr.write(`trust shim: unknown subcommand ${sub ?? '<missing>'}\n`)
  process.exit(2)
}
