import type { PendingAskEntry } from '../controller'

export type AskDraft = { selections: Map<string, string[]>; notes: Map<string, string> }
type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
type StoredDraft = { shape: string; selections: [string, string[]][]; notes: [string, string][] }

const storageKey = 'atlasweb:ask-drafts:v1'
const maxDrafts = 16

export function askDraftKey(scope: string | undefined, askId: string) {
  return scope ? JSON.stringify([scope, askId]) : undefined
}

export function askDraftShape(entry: PendingAskEntry) {
  return JSON.stringify([entry.toolName, entry.questions])
}

function readEntries(storage: DraftStorage | null | undefined): Map<string, unknown> {
  try {
    const rows: unknown = JSON.parse(storage?.getItem(storageKey) ?? '[]')
    if (Array.isArray(rows)) return new Map(rows.slice(-maxDrafts)
      .filter((row): row is [string, unknown] => Array.isArray(row) && typeof row[0] === 'string'))
  } catch { /* A blocked storage area leaves the form usable. */ }
  return new Map()
}

export function readAskDraft(storage: DraftStorage | null | undefined, key: string | undefined, shape: string): AskDraft {
  const draft: AskDraft = { selections: new Map(), notes: new Map() }
  if (!key) return draft
  const saved = readEntries(storage).get(key) as Partial<StoredDraft> | undefined
  if (saved?.shape !== shape) return draft
  for (const row of Array.isArray(saved.selections) ? saved.selections : []) {
    if (Array.isArray(row) && typeof row[0] === 'string' && Array.isArray(row[1]) && row[1].every(label => typeof label === 'string')) {
      draft.selections.set(row[0], row[1])
    }
  }
  for (const row of Array.isArray(saved.notes) ? saved.notes : []) {
    if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string') draft.notes.set(row[0], row[1])
  }
  return draft
}

function writeEntries(storage: DraftStorage, entries: Map<string, unknown>) {
  try {
    if (entries.size) storage.setItem(storageKey, JSON.stringify([...entries].slice(-maxDrafts)))
    else storage.removeItem(storageKey)
  } catch { /* Keep editing in memory if tab storage cannot be written. */ }
}

export function saveAskDraft(storage: DraftStorage | null | undefined, key: string | undefined, shape: string, draft: AskDraft) {
  if (!storage || !key) return
  const selections = [...draft.selections].filter(([, labels]) => labels.length > 0)
  const notes = [...draft.notes].filter(([, text]) => text.length > 0)
  const entries = readEntries(storage)
  const removed = entries.delete(key)
  if (selections.length || notes.length) entries.set(key, { shape, selections, notes } satisfies StoredDraft)
  if (removed || entries.has(key)) writeEntries(storage, entries)
}

export function forgetAskDraft(storage: DraftStorage | null | undefined, key: string | undefined) {
  if (!storage || !key) return
  const entries = readEntries(storage)
  if (entries.delete(key)) writeEntries(storage, entries)
}
