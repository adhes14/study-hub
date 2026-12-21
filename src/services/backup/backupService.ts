import JSZip from 'jszip'
import {
  db,
  stripReactive,
  type AudioCacheRecord,
  type Card,
  type Deck,
  type DifficultyLevel,
  type MarkdownDocument,
  type PracticeHistoryRecord,
  type SettingRecord,
  type SpellingCategory,
  type SpellingProgress,
  type SpellingWord
} from '@/db/database'
import { parseJSON, toPlainCardRecords } from '@/modules/flashcards/core/io'

/**
 * Settings that must never leave the device (secrets and per-device sync state).
 * They are excluded from every export/sync and preserved on every restore.
 */
export const LOCAL_ONLY_SETTING_KEYS: readonly string[] = [
  'googleTtsApiKey',
  'googleDriveClientId',
  'syncDeviceId',
  'syncDeviceName',
  'syncLastRevision',
  'syncLastSyncedAt',
  'syncLastContentHash',
  'syncDirty',
  'syncLocalUpdatedAt'
]

export function isLocalOnlySettingKey(key: string): boolean {
  return LOCAL_ONLY_SETTING_KEYS.includes(key)
}

export interface StudyHubBackupPayload {
  app: 'study-hub'
  version: number
  exportedAt: string
  tables: {
    decks: Deck[]
    cards: Card[]
    documents: MarkdownDocument[]
    spellingCategories: SpellingCategory[]
    spellingWords: SpellingWord[]
    spellingProgress: SpellingProgress[]
    practiceHistory: PracticeHistoryRecord[]
    settings: SettingRecord[]
    audioCache: Array<Omit<AudioCacheRecord, 'blob'> & { blobRef?: string }>
  }
}

/** A backup fully loaded in memory: JSON tables plus audio records with their blobs. */
export interface ParsedBackup {
  payload: StudyHubBackupPayload
  audioRecords: AudioCacheRecord[]
}

export interface BackupCounts {
  decks: number
  cards: number
  notes: number
  words: number
  progress: number
  history: number
  audios: number
}

export function audioBlobPath(audio: { text: string; lang: string }): string {
  return `audios/${encodeURIComponent(audio.text)}_${encodeURIComponent(audio.lang)}.mp3`
}

export function countBackup(parsed: ParsedBackup): BackupCounts {
  const t = parsed.payload.tables
  return {
    decks: t.decks?.length || 0,
    cards: t.cards?.length || 0,
    notes: t.documents?.length || 0,
    words: t.spellingWords?.length || 0,
    progress: t.spellingProgress?.length || 0,
    history: t.practiceHistory?.length || 0,
    audios: parsed.audioRecords.filter((a) => a.status === 'ready' && a.blob).length
  }
}

/** Reads the whole database into an in-memory backup (local-only settings excluded). */
export async function buildStudyHubBackup(
  options: { includeAudio?: boolean } = {}
): Promise<ParsedBackup> {
  const includeAudio = options.includeAudio ?? true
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

  const audioRecords = includeAudio ? audioCache : []
  return {
    payload: {
      app: 'study-hub',
      version: 1,
      exportedAt: new Date().toISOString(),
      tables: {
        decks,
        cards,
        documents,
        spellingCategories,
        spellingWords,
        spellingProgress,
        practiceHistory,
        settings: settings.filter((s) => !isLocalOnlySettingKey(s.key)),
        audioCache: []
      }
    },
    audioRecords
  }
}

export async function serializeBackupToZip(parsed: ParsedBackup): Promise<Blob> {
  const zip = new JSZip()
  const serializedAudio: StudyHubBackupPayload['tables']['audioCache'] = []

  for (const audio of parsed.audioRecords) {
    const { blob, ...rest } = audio
    if (audio.status === 'ready' && blob) {
      const filename = audioBlobPath(audio)
      zip.file(filename, blob, { compression: 'STORE' })
      serializedAudio.push({ ...rest, blobRef: filename })
    } else {
      serializedAudio.push(rest)
    }
  }

  const payload: StudyHubBackupPayload = {
    ...parsed.payload,
    tables: { ...parsed.payload.tables, audioCache: serializedAudio }
  }
  zip.file('studyhub-backup.json', JSON.stringify(payload), {
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  })
  return zip.generateAsync({ type: 'blob' })
}

export async function exportStudyHubZip(options: { includeAudio?: boolean } = {}): Promise<Blob> {
  return serializeBackupToZip(await buildStudyHubBackup(options))
}

export function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export async function parseStudyHubZip(file: Blob): Promise<ParsedBackup> {
  const zip = await JSZip.loadAsync(file)
  const backupFile = zip.file('studyhub-backup.json')
  if (!backupFile) {
    throw new Error('Invalid StudyHub backup: studyhub-backup.json not found in ZIP.')
  }

  const text = await backupFile.async('text')
  const payload = JSON.parse(text) as StudyHubBackupPayload
  if (payload.app !== 'study-hub' || !payload.tables) {
    throw new Error('Unrecognized StudyHub backup format.')
  }

  const audioRecords: AudioCacheRecord[] = []
  for (const item of payload.tables.audioCache || []) {
    let blob: Blob | null = null
    let status = item.status
    if (item.blobRef) {
      const entry = zip.file(item.blobRef)
      if (entry) {
        const buf = await entry.async('arraybuffer')
        blob = new Blob([buf], { type: 'audio/mpeg' })
      } else {
        status = 'failed'
      }
    }
    audioRecords.push({
      id: item.id,
      text: item.text,
      lang: item.lang,
      voiceName: item.voiceName,
      format: item.format,
      blob,
      status,
      createdAt: item.createdAt,
      lastPlayedAt: item.lastPlayedAt
    })
  }
  return { payload, audioRecords }
}

/**
 * Atomically replaces every synced table with the given backup.
 * Local-only settings (API keys, sync state) are preserved.
 */
export async function applyBackupToDb(parsed: ParsedBackup): Promise<void> {
  const t = parsed.payload.tables
  const existingSettings = await db.settings.toArray()
  const localOnly = existingSettings.filter((s) => isLocalOnlySettingKey(s.key))

  await db.transaction(
    'rw',
    [
      db.decks,
      db.cards,
      db.documents,
      db.spellingCategories,
      db.spellingWords,
      db.spellingProgress,
      db.practiceHistory,
      db.settings,
      db.audioCache
    ],
    async () => {
      await Promise.all([
        db.decks.clear(),
        db.cards.clear(),
        db.documents.clear(),
        db.spellingCategories.clear(),
        db.spellingWords.clear(),
        db.spellingProgress.clear(),
        db.practiceHistory.clear(),
        db.settings.clear(),
        db.audioCache.clear()
      ])

      if (t.decks?.length) await db.decks.bulkAdd(t.decks.map(stripReactive))
      if (t.cards?.length) await db.cards.bulkAdd(t.cards.map(stripReactive))
      if (t.documents?.length) await db.documents.bulkAdd(t.documents.map(stripReactive))
      if (t.spellingCategories?.length) {
        await db.spellingCategories.bulkAdd(t.spellingCategories.map(stripReactive))
      }
      if (t.spellingWords?.length) await db.spellingWords.bulkAdd(t.spellingWords.map(stripReactive))
      if (t.spellingProgress?.length) {
        await db.spellingProgress.bulkAdd(t.spellingProgress.map(stripReactive))
      }
      if (t.practiceHistory?.length) {
        await db.practiceHistory.bulkAdd(t.practiceHistory.map(stripReactive))
      }
      if (t.settings?.length) {
        await db.settings.bulkAdd(
          t.settings.filter((s) => !isLocalOnlySettingKey(s.key)).map(stripReactive)
        )
      }
      if (localOnly.length) await db.settings.bulkPut(localOnly)
      if (parsed.audioRecords.length) await db.audioCache.bulkAdd(parsed.audioRecords)
    }
  )
}

export async function restoreStudyHubZip(file: File): Promise<{
  decks: number
  cards: number
  notes: number
  words: number
}> {
  const parsed = await parseStudyHubZip(file)
  await applyBackupToDb(parsed)
  const c = countBackup(parsed)
  return { decks: c.decks, cards: c.cards, notes: c.notes, words: c.words }
}

export interface LegacySpellingBeeRaw {
  version?: number
  tables?: {
    categorias?: Array<{
      id_cat?: string
      id?: string | number
      name: string
      icon?: string
      color?: string
      isCustom?: boolean
    }>
    diccionario_palabras?: Array<{
      word: string
      category: string
      difficulty?: string
      isCustom?: boolean
      createdAt?: string | number
    }>
    progreso_usuario?: Array<{
      word: string
      category: string
      sublevel: number
      score: number
      lastPracticedAt?: string | number
    }>
    audios_blob?: Array<{
      word: string
      category: string
      voiceName?: string | null
      format?: string | null
      status?: string
      blobRef?: string
      createdAt?: string | number
      lastPlayed?: string | number | null
    }>
  }
}

export function mapLegacySpellingBeeData(raw: LegacySpellingBeeRaw): {
  categories: SpellingCategory[]
  words: Omit<SpellingWord, 'id'>[]
  progress: Omit<SpellingProgress, 'id'>[]
} {
  const tables = raw.tables
  if (!tables) {
    throw new Error('Invalid legacy Spelling Bee backup: missing tables object.')
  }

  const categories: SpellingCategory[] = (tables.categorias || []).map((c) => ({
    slug: String(c.id_cat || c.id || c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
    name: c.name,
    icon: c.icon || '📚',
    color: c.color?.startsWith('#') ? c.color : '#7c3aed',
    isCustom: Boolean(c.isCustom)
  }))

  const words: Omit<SpellingWord, 'id'>[] = (tables.diccionario_palabras || []).map((w) => {
    const diff: DifficultyLevel =
      w.difficulty === 'easy' || w.difficulty === 'medium' || w.difficulty === 'hard'
        ? w.difficulty
        : 'medium'
    return {
      word: String(w.word).trim().toLowerCase(),
      categorySlug: String(w.category),
      difficulty: diff,
      isCustom: Boolean(w.isCustom),
      createdAt: w.createdAt ? new Date(w.createdAt).getTime() : Date.now()
    }
  })

  const progress: Omit<SpellingProgress, 'id'>[] = (tables.progreso_usuario || []).map((p) => ({
    word: String(p.word).trim().toLowerCase(),
    categorySlug: String(p.category),
    sublevel: Number(p.sublevel) || 1,
    score: Math.max(0, Math.min(100, Number(p.score) || 0)),
    lastPracticedAt: p.lastPracticedAt ? new Date(p.lastPracticedAt).getTime() : Date.now()
  }))

  return { categories, words, progress }
}

export async function importLegacySpellingBeeZip(file: File): Promise<{
  categoriesAdded: number
  wordsAdded: number
  progressMerged: number
  audiosAdded: number
}> {
  const zip = await JSZip.loadAsync(file)
  const dataJsonFile = zip.file('data.json')
  if (!dataJsonFile) {
    throw new Error('Invalid legacy Spelling Bee ZIP: data.json not found.')
  }

  const raw = JSON.parse(await dataJsonFile.async('text')) as LegacySpellingBeeRaw
  const mapped = mapLegacySpellingBeeData(raw)

  const audiosToInsert: Array<Omit<AudioCacheRecord, 'id'>> = []
  for (const a of raw.tables?.audios_blob || []) {
    if (a.status === 'ready' && a.blobRef) {
      const entry = zip.file(a.blobRef)
      if (entry) {
        const buf = await entry.async('arraybuffer')
        audiosToInsert.push({
          text: String(a.word).trim().toLowerCase(),
          lang: 'en-US',
          voiceName: a.voiceName ?? null,
          format: a.format ?? 'audio/mp3',
          blob: new Blob([buf], { type: 'audio/mpeg' }),
          status: 'ready',
          createdAt: a.createdAt ? new Date(a.createdAt).getTime() : Date.now(),
          lastPlayedAt: a.lastPlayed ? new Date(a.lastPlayed).getTime() : null
        })
      }
    }
  }

  let categoriesAdded = 0
  let wordsAdded = 0
  let progressMerged = 0
  let audiosAdded = 0

  await db.transaction(
    'rw',
    [db.spellingCategories, db.spellingWords, db.spellingProgress, db.audioCache],
    async () => {
      for (const cat of mapped.categories) {
        const existing = await db.spellingCategories.where('slug').equals(cat.slug).first()
        if (!existing) {
          await db.spellingCategories.add(cat)
          categoriesAdded++
        }
      }

      for (const w of mapped.words) {
        const existing = await db.spellingWords
          .where('[word+categorySlug]')
          .equals([w.word, w.categorySlug])
          .first()
        if (!existing) {
          await db.spellingWords.add(w)
          wordsAdded++
        }
      }

      for (const p of mapped.progress) {
        const existing = await db.spellingProgress
          .where('[word+categorySlug+sublevel]')
          .equals([p.word, p.categorySlug, p.sublevel])
          .first()
        if (existing?.id !== undefined) {
          if (p.score > existing.score) {
            await db.spellingProgress.update(existing.id, {
              score: p.score,
              lastPracticedAt: p.lastPracticedAt
            })
            progressMerged++
          }
        } else {
          await db.spellingProgress.add(p)
          progressMerged++
        }
      }

      for (const audio of audiosToInsert) {
        const existing = await db.audioCache
          .where('[text+lang]')
          .equals([audio.text, audio.lang])
          .first()
        if (!existing) {
          await db.audioCache.add(audio)
          audiosAdded++
        }
      }
    }
  )

  return { categoriesAdded, wordsAdded, progressMerged, audiosAdded }
}

export async function importLegacyFlascardsJson(jsonText: string): Promise<{
  decksAdded: number
  cardsAdded: number
}> {
  const parsed = parseJSON(jsonText)
  let decksAdded = 0
  let cardsAdded = 0
  const now = Date.now()

  await db.transaction('rw', db.decks, db.cards, async () => {
    for (const d of parsed.decks) {
      const deckId = await db.decks.add({
        name: d.name,
        description: d.description,
        ttsLang: d.ttsLang || 'es-ES',
        createdAt: now,
        updatedAt: now
      })
      decksAdded++
      if (d.cards.length > 0) {
        const records = toPlainCardRecords(d.cards, deckId, now)
        await db.cards.bulkAdd(records)
        cardsAdded += records.length
      }
    }
  })

  return { decksAdded, cardsAdded }
}
