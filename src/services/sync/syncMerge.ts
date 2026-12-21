import type {
  AudioCacheRecord,
  Card,
  Deck,
  MarkdownDocument,
  PracticeHistoryRecord,
  SettingRecord,
  SpellingProgress
} from '@/db/database'
import type { ParsedBackup } from '@/services/backup/backupService'
import { isLocalOnlySettingKey } from '@/services/backup/backupService'

const norm = (s: string | undefined | null): string => (s ?? '').trim().toLowerCase()

function withoutId<T extends { id?: number }>(row: T): T {
  const { id: _id, ...rest } = row
  return rest as T
}

function exportedAtMs(b: ParsedBackup): number {
  const t = Date.parse(b.payload.exportedAt)
  return Number.isNaN(t) ? 0 : t
}

/**
 * Deterministically merges two backups from different devices.
 * Local auto-increment ids are not comparable between devices, so rows are matched
 * by natural keys; ids are reassigned for decks (and cards re-pointed to them).
 */
export function mergeStudyHubBackups(local: ParsedBackup, remote: ParsedBackup): ParsedBackup {
  const lt = local.payload.tables
  const rt = remote.payload.tables
  const remoteNewer = exportedAtMs(remote) > exportedAtMs(local)

  // ---- Decks & cards ----
  const decks = new Map<string, Deck>() // key: normalized name
  const deckIdMap = { local: new Map<number, string>(), remote: new Map<number, string>() }
  for (const [side, list] of [
    ['local', lt.decks || []],
    ['remote', rt.decks || []]
  ] as const) {
    for (const d of list) {
      const key = norm(d.name)
      const existing = decks.get(key)
      if (!existing || d.updatedAt > existing.updatedAt) decks.set(key, { ...d })
      if (d.id !== undefined) deckIdMap[side].set(d.id, key)
    }
  }
  const deckKeys = Array.from(decks.keys())
  const mergedDecks: Deck[] = deckKeys.map((key, i) => ({ ...decks.get(key)!, id: i + 1 }))
  const newDeckId = new Map<string, number>(deckKeys.map((k, i) => [k, i + 1]))

  const cards = new Map<string, Card>()
  for (const [side, list] of [
    ['local', lt.cards || []],
    ['remote', rt.cards || []]
  ] as const) {
    for (const c of list) {
      const deckKey = deckIdMap[side].get(c.deckId)
      if (deckKey === undefined) continue
      const key = `${deckKey}\u0000${norm(c.front)}\u0000${norm(c.back)}`
      const existing = cards.get(key)
      const better =
        !existing ||
        c.timesReviewed > existing.timesReviewed ||
        (c.timesReviewed === existing.timesReviewed &&
          (c.lastReviewedAt ?? 0) > (existing.lastReviewedAt ?? 0))
      if (better) cards.set(key, { ...withoutId(c), deckId: newDeckId.get(deckKey)! })
    }
  }

  // ---- Notes ----
  const docs = new Map<string, MarkdownDocument>()
  for (const d of [...(lt.documents || []), ...(rt.documents || [])]) {
    const key = norm(d.filename) || norm(d.title)
    const existing = docs.get(key)
    if (!existing || d.updatedAt > existing.updatedAt) docs.set(key, withoutId(d))
  }

  // ---- Spelling ----
  const categories = new Map<string, (typeof lt.spellingCategories)[number]>()
  for (const c of [...(lt.spellingCategories || []), ...(rt.spellingCategories || [])]) {
    if (!categories.has(c.slug)) categories.set(c.slug, withoutId(c))
  }
  const words = new Map<string, (typeof lt.spellingWords)[number]>()
  for (const w of [...(lt.spellingWords || []), ...(rt.spellingWords || [])]) {
    const key = `${norm(w.word)}\u0000${w.categorySlug}`
    if (!words.has(key)) words.set(key, withoutId(w))
  }
  const progress = new Map<string, SpellingProgress>()
  for (const p of [...(lt.spellingProgress || []), ...(rt.spellingProgress || [])]) {
    const key = `${norm(p.word)}\u0000${p.categorySlug}\u0000${p.sublevel}`
    const existing = progress.get(key)
    const better =
      !existing ||
      p.lastPracticedAt > existing.lastPracticedAt ||
      (p.lastPracticedAt === existing.lastPracticedAt && p.score > existing.score)
    if (better) progress.set(key, withoutId(p))
  }

  // ---- Practice history ----
  const history = new Map<string, PracticeHistoryRecord>()
  for (const h of [...(lt.practiceHistory || []), ...(rt.practiceHistory || [])]) {
    const key = [h.timestamp, h.module, h.subtype, h.total, h.correct].join('|')
    if (!history.has(key)) history.set(key, withoutId(h))
  }
  const mergedHistory = Array.from(history.values()).sort((a, b) => a.timestamp - b.timestamp)

  // ---- Audio ----
  const audio = new Map<string, AudioCacheRecord>()
  for (const a of [...local.audioRecords, ...remote.audioRecords]) {
    const key = `${a.text}\u0000${a.lang}`
    const existing = audio.get(key)
    const aUsable = a.status === 'ready' && !!a.blob
    const eUsable = !!existing && existing.status === 'ready' && !!existing.blob
    if (!existing || (aUsable && !eUsable)) audio.set(key, withoutId(a))
  }

  // ---- Settings (newer export wins per key) ----
  const settings = new Map<string, SettingRecord>()
  const [older, newer] = remoteNewer ? [lt.settings, rt.settings] : [rt.settings, lt.settings]
  for (const s of [...(older || []), ...(newer || [])]) {
    if (!isLocalOnlySettingKey(s.key)) settings.set(s.key, s)
  }

  return {
    payload: {
      app: 'study-hub',
      version: Math.max(local.payload.version, remote.payload.version),
      exportedAt: new Date().toISOString(),
      tables: {
        decks: mergedDecks,
        cards: Array.from(cards.values()),
        documents: Array.from(docs.values()),
        spellingCategories: Array.from(categories.values()),
        spellingWords: Array.from(words.values()),
        spellingProgress: Array.from(progress.values()),
        practiceHistory: mergedHistory,
        settings: Array.from(settings.values()),
        audioCache: []
      }
    },
    audioRecords: Array.from(audio.values())
  }
}
