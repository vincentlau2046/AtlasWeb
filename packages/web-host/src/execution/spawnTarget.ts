/**
 * W-MAINT-1 T5（工单 v1.2 §2 T5）：PDEATHSIG rider——引擎 spawn 单点解析。
 *
 * 背景（A 先验实勘，工单 §2 T5）：host 是引擎的父进程，host 崩溃/被 KILL
 * 时引擎组全树孤儿（detached 独立组不受宿主组信号波及，收尸 rider 只覆盖
 * 优雅退出路径）。linux 内建解 = PR_SET_PDEATHSIG：父死亡即内核递 TERM。
 * 用户态达形 = setpriv --pdeathsig TERM -- <cli>（util-linux）：setpriv 置
 * 位后 execve 引擎——同 pid、同进程组（detached pgid=pid 跨 exec 保持），
 * pdeathsig 信号处置跨 execve 存活；TERM 对齐 A 主形收尸 rider 首步信号。
 *
 * 判形（fail-open 哲学，缺包/异平台保启动）：mode='off' ∨ 平台 ≠ linux ∨
 * setpriv 不可达 → 直 spawn 零包装。可达性探测 = spawnSync('setpriv',
 * ['--version']) error 字段判（ENOENT → error 在场；rc/旗标支持度无关，
 * 二进制在即真）——进程寿命 memo（可达性不翻转）。
 *
 * 边界注记（T6 live 观察账，工单 §2 T5）：pdeathsig 触发判据 = 父**线程**
 * 终止（内核 getppid 语义）而非进程组——node 单线程主线程退出即等效；
 * setpriv 与引擎同 pid，收尸 rider/rider.register/abort 直 kill 面 argv 无感。
 */
import { spawnSync } from 'node:child_process'

export interface SpawnTarget {
  /** 可执行（有效形 = 'setpriv'；直形 = cliPath 原值）。 */
  command: string
  /** argv 头段（有效形 = ['--pdeathsig','TERM','--', cliPath]；直形 = []）
   *  ——调用方拼接原引擎 argv 即全 argv（spawn(command, [...argsPrefix, ...argv])）。 */
  argsPrefix: readonly string[]
}

let setprivPresence: boolean | undefined

function probeSetpriv(): boolean {
  if (setprivPresence === undefined) {
    try {
      // ENOENT → error 字段在场（spawnSync 对缺二进制不抛）；探测面零输出。
      setprivPresence = spawnSync('setpriv', ['--version'], { stdio: 'ignore' }).error === undefined
    } catch {
      setprivPresence = false
    }
  }
  return setprivPresence
}

/** 单点解析：mode/platform/setprivReachable 可注入（决策表 hermetic 钉）。 */
export function resolveSpawnTarget(
  cliPath: string,
  options: { mode?: 'auto' | 'off'; platform?: NodeJS.Platform; setprivReachable?: () => boolean } = {},
): SpawnTarget {
  const mode = options.mode ?? 'auto'
  const platform = options.platform ?? process.platform
  const reachable = options.setprivReachable ?? probeSetpriv
  if (mode === 'off' || platform !== 'linux' || !reachable()) {
    return { command: cliPath, argsPrefix: [] }
  }
  // 包装形：cli 自身居 '--' 之后（setpriv execvp 目标）——调用方拼接原
  // 引擎 argv 即全 argv：[setpriv, --pdeathsig, TERM, --, cli, ...argv]。
  return { command: 'setpriv', argsPrefix: ['--pdeathsig', 'TERM', '--', cliPath] }
}
