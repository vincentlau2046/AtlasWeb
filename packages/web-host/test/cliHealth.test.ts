import { expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkCli, startupIssue } from '../src/execution/cliHealth'

test('checks the selected CLI on every attempt without forwarding arbitrary output', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-check-'))
  const cli = join(dir, 'atlas')
  try {
    expect(await checkCli(cli)).toEqual({ state: 'missing' })
    for (const [version, state] of [['0.1.122', 'old'], ['0.1.129', 'ready'], ['0.1.146', 'ready'], ['0.1.182-ac12.local.1', 'ready'], ['private', 'unknown']]) {
      writeFileSync(cli, `#!/bin/sh\n[ "$1" = "--version" ] || exit 1\necho "${version} (AtlasCode)"\n`)
      chmodSync(cli, 0o700)
      expect(await checkCli(cli)).toEqual(state === 'unknown' ? { state } : { state, version: version.split('-')[0] })
    }
  } finally { rmSync(dir, { recursive: true }) }
})

test('classifies only known startup failures', () => {
  expect(startupIssue('No models configured for role premium')).toBe('atlasModelRequired')
  expect(startupIssue('401 Unauthorized')).toBe('atlasAuthRequired')
  expect(startupIssue('network timeout')).toBeUndefined()
})
