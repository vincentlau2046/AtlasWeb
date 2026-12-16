import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const providerId = /^[A-Za-z0-9][A-Za-z0-9_.:@+-]{0,127}$/
const modelId = /^[A-Za-z0-9][A-Za-z0-9_.:@+/\-]{0,191}$/

// Project identifiers only. AtlasCode resolves policies and credentials at execution time.
export function declaredModels(): string[] {
  const file = join(process.env.ATLAS_CONFIG_DIR || join(homedir(), '.atlas'), 'settings.json')
  try {
    const settings = JSON.parse(readFileSync(file, 'utf8'))
    const choices = new Set<string>()
    for (const [provider, value] of Object.entries(settings?.providers ?? {})) {
      const models = (value as { models?: unknown })?.models
      if (!providerId.test(provider) || !Array.isArray(models)) continue
      for (const item of models) {
        if (typeof item?.id === 'string' && modelId.test(item.id)) choices.add(provider + '/' + item.id)
        if (choices.size >= 200) return [...choices]
      }
    }
    return [...choices]
  } catch {
    return []
  }
}
