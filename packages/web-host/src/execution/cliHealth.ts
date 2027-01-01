import { execFile } from 'node:child_process'

// AtlasCode introduced the stream-json approval channel in 0.1.129.
// Never invoke a prompt, inspect credentials or forward CLI output to the browser.
export function checkCli(command = 'atlas') {
  return new Promise<{ state: string; version?: string }>(resolve => {
    execFile(command, ['--version'], { timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 8192 }, (error, stdout) => {
      if (error) return resolve({ state: error.code === 'ENOENT' ? 'missing' : 'unknown' })
      // Preserve the numeric compatibility baseline for a SemVer candidate build.
      const version = /^(\d+\.\d+\.\d+)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)? \(AtlasCode\)$/m.exec(stdout.trim())?.[1]
      if (!version) return resolve({ state: 'unknown' })
      const old = version.startsWith('0.1.') && Number(version.split('.')[2]) < 129
      resolve({ state: old || version.startsWith('0.0.') ? 'old' : 'ready', version })
    }).stdin?.end()
  })
}

export function startupIssue(detail: string) {
  if (/\b401\b|unauthorized|invalid.{0,12}api.?key|authentication failed|not logged in|登录失效/i.test(detail)) return 'atlasAuthRequired'
  if (/unknown model|no (?:available |default )?(?:model|provider)|modelRoles|not configured|missing api.?key|模型未配置/i.test(detail)) return 'atlasModelRequired'
}
