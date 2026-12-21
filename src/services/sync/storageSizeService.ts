import { db } from '@/db/database'
import { isLocalOnlySettingKey } from '@/services/backup/backupService'

export type StorageCategoryKey = 'flashcards' | 'notes' | 'spelling' | 'history' | 'settings' | 'audio'

export interface StorageCategoryStat {
  key: StorageCategoryKey
  label: string
  bytes: number
  items: number
}

export interface SyncStorageBreakdown {
  totalBytes: number
  categories: StorageCategoryStat[]
}

/** Formats a byte count using the unit that fits best (B, KB, MB, GB). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  if (i === 0) return `${Math.round(value)} B`
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[i]}`
}

const encoder = new TextEncoder()

export function jsonByteSize(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length
}

export async function calculateSyncStorageBreakdown(): Promise<SyncStorageBreakdown> {
  const [
    decks,
    cards,
    documents,
    spellingCategories,
    spellingWords,
    spellingProgress,
    practiceHistory,
    settings,
    audioCache
  ] = await Promise.all([
    db.decks.toArray(),
    db.cards.toArray(),
    db.documents.toArray(),
    db.spellingCategories.toArray(),
    db.spellingWords.toArray(),
    db.spellingProgress.toArray(),
    db.practiceHistory.toArray(),
    db.settings.toArray(),
    db.audioCache.toArray()
  ])

  const syncedSettings = settings.filter((s) => !isLocalOnlySettingKey(s.key))
  let audioBytes = 0
  for (const a of audioCache) {
    const { blob, ...meta } = a
    audioBytes += jsonByteSize(meta) + (blob ? blob.size : 0)
  }

  const categories: StorageCategoryStat[] = [
    {
      key: 'flashcards',
      label: 'Flashcards',
      bytes: jsonByteSize(decks) + jsonByteSize(cards),
      items: cards.length
    },
    { key: 'notes', label: 'Markdown Notes', bytes: jsonByteSize(documents), items: documents.length },
    {
      key: 'spelling',
      label: 'Spelling Bee',
      bytes:
        jsonByteSize(spellingCategories) + jsonByteSize(spellingWords) + jsonByteSize(spellingProgress),
      items: spellingWords.length
    },
    {
      key: 'history',
      label: 'Practice History',
      bytes: jsonByteSize(practiceHistory),
      items: practiceHistory.length
    },
    { key: 'settings', label: 'Settings', bytes: jsonByteSize(syncedSettings), items: syncedSettings.length },
    { key: 'audio', label: 'Cached Audios', bytes: audioBytes, items: audioCache.length }
  ]

  return { totalBytes: categories.reduce((sum, c) => sum + c.bytes, 0), categories }
}
