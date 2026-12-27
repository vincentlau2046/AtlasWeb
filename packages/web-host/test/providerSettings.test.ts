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

test('settings-read view projection: valid shape projects nine-field providers and enum-closed errors (CS1)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aw46-cs1view-'))
  try {
    const fake = join(dir, 'atlas-fixture')
    writeFileSync(fake, `#!/usr/bin/env node
const fs = require('node:fs');
if (fs.readFileSync(3).length !== 32) process.exit(1);
if (process.argv.includes('settings-read')) {
  console.log(JSON.stringify({
    schemaVersion: 1, status: 'ok', revision: 'r1',
    providers: [{ id: 'p', protocol: 'openai-completions', baseUrl: 'https://example.test', models: ['m'], hasKey: true }],
    roles: [{ id: 'fast', configuredRef: null, effectiveRef: 'p/m', source: 'user' }],
    view: {
      cwd_realpath: '/tmp/demo-project',
      default_model_ref: 'p/m',
      default_model_source: 'user',
      providers: [{ id: 'p', origin: 'user', source: 'user', writable_via_cli: true, policy_locked: false, baseUrl: 'https://example.test', protocol: 'openai-completions', models: ['m', 'm2'], hasKey: true, futureField: 'ignored' }],
      settings_file_errors: [{ source: 'user', code: 'corrupt' }, { source: 'project', code: 'invalid' }],
      futureTop: 'ignored',
    },
  }));
} else process.exit(1);
`, { mode: 0o700 })
    const adapter = createProviderSettings(fake)
    expect(await adapter('read', dir)).toEqual({
      status: 'ok', revision: 'r1',
      providers: [{ id: 'p', protocol: 'openai-completions', baseUrl: 'https://example.test', models: ['m'], hasKey: true }],
      roles: [{ id: 'fast', configuredRef: null, effectiveRef: 'p/m', source: 'user' }],
      view: {
        cwd_realpath: '/tmp/demo-project',
        default_model_ref: 'p/m',
        default_model_source: 'user',
        providers: [{ id: 'p', origin: 'user', source: 'user', writable_via_cli: true, policy_locked: false, baseUrl: 'https://example.test', protocol: 'openai-completions', models: ['m', 'm2'], hasKey: true }],
        settings_file_errors: [{ source: 'user', code: 'corrupt' }, { source: 'project', code: 'invalid' }],
      },
    })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('settings-read view absent on legacy engine: projection keeps exact legacy shape (CS-06)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aw46-cs1absent-'))
  try {
    const fake = join(dir, 'atlas-fixture')
    writeFileSync(fake, `#!/usr/bin/env node
const fs = require('node:fs');
if (fs.readFileSync(3).length !== 32) process.exit(1);
if (process.argv.includes('settings-read')) {
  console.log(JSON.stringify({ schemaVersion: 1, status: 'ok', revision: 'r1', providers: [], roles: [] }));
} else process.exit(1);
`, { mode: 0o700 })
    const adapter = createProviderSettings(fake)
    expect(await adapter('read', dir)).toEqual({ status: 'ok', revision: 'r1', providers: [], roles: [] })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('settings-read view invalid: fail-closed whole-view drop with note, base projection intact', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aw46-cs1bad-'))
  try {
    const fake = join(dir, 'atlas-fixture')
    writeFileSync(fake, `#!/usr/bin/env node
const fs = require('node:fs');
if (fs.readFileSync(3).length !== 32) process.exit(1);
if (process.argv.includes('settings-read')) {
  console.log(JSON.stringify({
    schemaVersion: 1, status: 'ok', revision: 'r1', providers: [], roles: [],
    view: { cwd_realpath: '/tmp/x', default_model_ref: null, default_model_source: 'user',
      providers: [{ id: 'p', origin: 'weird', source: 'user', writable_via_cli: true, policy_locked: false, baseUrl: null, protocol: 'openai-completions', models: [], hasKey: false }],
      settings_file_errors: [] },
  }));
} else process.exit(1);
`, { mode: 0o700 })
    const adapter = createProviderSettings(fake)
    expect(await adapter('read', dir)).toEqual({ status: 'ok', revision: 'r1', providers: [], roles: [], viewDropped: true })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
