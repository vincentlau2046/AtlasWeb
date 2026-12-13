/**
 * W-START-1 判别件假子进程——监督器 spawn 面的替身引擎入口。
 *
 * 行为序（同步序钉死）：装信号处置 → 写记录文件（FAKE_CHILD_RECORD，测试
 * 以其在场为「处置已装」同步点）→ 按模式打 ready 行 → 按模式驻留/退出。
 * 模式（FAKE_CHILD_MODE）：ready-term0（默认；TERM→exit 0）/ ready-ignore-term
 * （吞 TERM→挨 KILL）/ ready-exit7（300ms 后 exit 7）/ no-ready-hold（零输出
 * 驻留）/ exit-immediately（stderr 噪声 + exit 3，不 ready）。
 */
import { writeFileSync } from 'node:fs'

const argv = process.argv.slice(2)
const mode = process.env.FAKE_CHILD_MODE ?? 'ready-term0'

if (mode === 'ready-term0') {
  process.on('SIGTERM', () => process.exit(0))
}
if (mode === 'ready-ignore-term') {
  process.on('SIGTERM', () => {})
}

writeFileSync(
  process.env.FAKE_CHILD_RECORD ?? '/dev/null',
  JSON.stringify({
    argv,
    env: { HOME: process.env.HOME, ATLAS_CONFIG_DIR: process.env.ATLAS_CONFIG_DIR },
  }),
)

if (mode.startsWith('ready')) {
  const port = argv[argv.indexOf('--port') + 1]
  process.stdout.write(
    JSON.stringify({ ready: true, port: Number(port), token: 'fake-token-abc123', host: '127.0.0.1' }) + '\n',
  )
}

if (mode === 'exit-immediately') {
  process.stderr.write('boom: fake child boot failure\n')
  process.exit(3)
}
if (mode === 'ready-exit7') {
  setTimeout(() => process.exit(7), 300)
} else {
  setInterval(() => {}, 10_000)
}
