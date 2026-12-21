import type { Table } from 'dexie'
import { db } from '@/db/database'
import { isLocalOnlySettingKey } from '@/services/backup/backupService'

let suspended = 0
let installed = false
let listener: (() => void) | null = null
let timer: ReturnType<typeof setTimeout> | null = null

function notify(): void {
  if (suspended > 0 || !listener) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    listener?.()
  }, 300)
}

/** Runs fn without marking the database as locally modified (used for restores/pulls). */
export async function runWithoutDirtyTracking<T>(fn: () => Promise<T>): Promise<T> {
  suspended++
  try {
    return await fn()
  } finally {
    // Dexie hooks fire synchronously inside the transaction, so releasing now is safe.
    suspended--
  }
}

export function installChangeTracker(onChange: () => void): void {
  listener = onChange
  if (installed) return
  installed = true

  const tables: Array<Table<any, any>> = [
    db.decks,
    db.cards,
    db.documents,
    db.spellingCategories,
    db.spellingWords,
    db.spellingProgress,
    db.practiceHistory
  ]
  for (const table of tables) {
    table.hook('creating', () => {
      notify()
    })
    table.hook('updating', () => {
      notify()
    })
    table.hook('deleting', () => {
      notify()
    })
  }

  db.audioCache.hook('creating', () => {
    notify()
  })
  db.audioCache.hook('updating', (mods: object) => {
    // Playing a clip only touches lastPlayedAt; that is not worth a sync.
    const keys = Object.keys(mods)
    if (!(keys.length > 0 && keys.every((k) => k === 'lastPlayedAt'))) notify()
  })
  db.audioCache.hook('deleting', () => {
    notify()
  })

  db.settings.hook('creating', (_key, obj) => {
    if (!isLocalOnlySettingKey(obj.key)) notify()
  })
  db.settings.hook('updating', (_mods, key) => {
    if (!isLocalOnlySettingKey(String(key))) notify()
  })
  db.settings.hook('deleting', (key) => {
    if (!isLocalOnlySettingKey(String(key))) notify()
  })
}
