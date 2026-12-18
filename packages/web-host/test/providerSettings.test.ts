import { expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProviderSettings, getProviderInput } from '../src/execution/providerSettings'

test('provider updates accept only the bounded v1 command fields', () => {
  const valid = { revision: 'r1', provider: { id: 'p', credential: { operation: 'replace', value: 'test-key' } } }
  expect(getProviderInput('update', valid)).toEqual(valid)
  expect(getProviderInput('update', { ...valid, scope: 'project' })).toBeUndefined()
  expect(getProviderInput('update', { ...valid, provider: { id: 'p', baseUrl: 'https://user:password@example.test' } })).toBeUndefined()
  expect(getProviderInput('test', { revision: 'r1', providerId: 'p', modelId: 'm', baseUrl: 'https://example.test' })).toBeUndefined()
})

test('CLI uses fd 3 and private stdin, and the browser projection drops raw response fields', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aw35-provider-'))
  try {
    const fake = join(dir, 'atlas-fixture')
    writeFileSync(fake, `#!/usr/bin/env node
const fs = require('node:fs');
if (fs.readFileSync(3).length !== 32) process.exit(1);
const input = fs.readFileSync(0, 'utf8');
if (process.argv.join(' ').includes('fixture-secret')) process.exit(2);
if (process.argv.includes('settings-read')) {
  if (input) process.exit(1);
  console.log(JSON.stringify({schemaVersion:1,status:'ok',revision:'r1',providers:[{id:'p',protocol:'openai-completions',baseUrl:'https://example.test/?token=fixture-secret',models:['m'],hasKey:true,key:'fixture-secret'}],roles:[]}));
} else if (JSON.parse(input).provider.credential.value === 'fixture-secret') {
  console.log(JSON.stringify({schemaVersion:1,status:'conflict',raw:'fixture-secret'}));
} else process.exit(1);
`, { mode: 0o700 })
    const adapter = createProviderSettings(fake)
    expect(await adapter('read', dir)).toEqual({ status: 'ok', revision: 'r1', providers: [
      { id: 'p', protocol: 'openai-completions', baseUrl: null, models: ['m'], hasKey: true },
    ], roles: [] })
    expect(await adapter('update', dir, { revision: 'r1', provider: { id: 'p', credential: { operation: 'replace', value: 'fixture-secret' } } })).toEqual({ status: 'conflict' })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
