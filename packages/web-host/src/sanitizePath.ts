/**
 * 引擎 sanitizePath 等价复刻——产品副本（W-START-1 T1，工单 v1.2 §0.5）。
 *
 * 消费面（个人模式监督器）：npmEntry 合成
 * `--scope main=<data>/cfg/projects/<enc(<data>/ws)>`——引擎把回合转录写
 * `<ATLAS_CONFIG_DIR>/projects/<encoded-cwd>`（installedApp fixture 形同源
 * 取证），scope 目录必须与引擎落盘名逐字对齐，否则新回合 UI 永不可见
 * （审计必改 1）。T2① 判别腿的转录路径断言共用本函数（禁字面路径）。
 *
 * **事实源钉（复刻须随引擎再核）**：AtlasCode `src/shared/path.ts:89-97`
 * `sanitizePath` + `src/shared/hash.ts` `djb2Hash`（单一事实源；MAX_
 * SANITIZED_LENGTH = 200 @path.ts:76）。**勿引 TUI 第二拷贝**
 * `src/tui/utils/sessionStoragePortable.ts:344/366`（sessionStorage 面，
 * 判词微注记 1）。引擎内部 util 非包导出面（R3 pin：安装面仅经 node
 * bin 消费引擎）→ 跨仓 import 不可，复刻于此 + golden parity 判别测试
 * 守恒（packages/web-host/test/sanitizePath.test.ts，五样本锚 = e2e lane
 * 判定单 r-20261130-wuse1-red-sanitizepath §3 权威锚，实盘取证形双轨互证
 * 5/5；provenance 源 = e2e/fixtures/sanitizePath.ts W-USE-1 格 1——该
 * fixture 已改 import 本文件消双源，单一事实源）。
 *
 * **hash 支运行时依据（判词必改 1）**：引擎消费形 = npm bin shebang
 * `#!/usr/bin/env node` → >MAX(200) 样本实跑 djb2/simpleHash 分支
 * （`|djb2Hash(name)|.toString(36)`，shared/hash.ts 头注自证「跨运行时确定
 * 性」）；`Bun.hash`（wyhash）分支于消费形不可达——复刻取 djb2 **无条件形**
 * （勿随宿主运行时分支：产品监督器经 node 消费形与引擎同面）。hash 输入
 * = 原串（非 sanitized 串）。
 *
 * 引擎侧若改此算法（或换 bun 形 bin），本复刻与 golden 锚须随引擎再核——
 * 远期根除候选：引擎暴露编码查询面（如 `atlas debug sanitize-path`，W-USE-1
 * 工单 §5-4 登记不入波）。
 */

/** 引擎 MAX_SANITIZED_LENGTH（path.ts:76）。 */
const MAX_SANITIZED_LENGTH = 200

/** djb2 字符串哈希——shared/hash.ts 十行纯 JS 精确复刻（有符号 32 位）。 */
function djb2Hash(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
  }
  return hash
}

/** simpleHash = |djb2| base36（path.ts:81-83 Node 兜底分支，即引擎消费实跑形）。 */
function simpleHash(str: string): string {
  return Math.abs(djb2Hash(str)).toString(36)
}

/**
 * 引擎等价 scope 目录名编码：非字母数字全 → `-`；≤200 原样；>200 截断至
 * 200 + `-` + 原串 djb2 base36 后缀。
 */
export function sanitizePathLikeEngine(name: string): string {
  const sanitized = name.replace(/[^a-zA-Z0-9]/g, '-')
  if (sanitized.length <= MAX_SANITIZED_LENGTH) {
    return sanitized
  }
  return `${sanitized.slice(0, MAX_SANITIZED_LENGTH)}-${simpleHash(name)}`
}
