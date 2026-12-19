import Dexie, { type Table } from 'dexie'

export type TestType = 'auto' | 'multiple_choice' | 'text' | 'cloze' | 'true_false'
export type DifficultyLevel = 'easy' | 'medium' | 'hard'
export type AudioStatus = 'ready' | 'failed'
export type StudyModule = 'flashcards' | 'spelling' | 'math' | 'numbers' | 'notes'

export interface Deck {
  id?: number
  name: string
  description?: string
  ttsLang?: string
  frontTtsLang?: string
  backTtsLang?: string
  autoPlayTts?: boolean
  createdAt: number
  updatedAt: number
}

export interface Card {
  id?: number
  deckId: number
  front: string
  back: string
  score: number // 0 to 100
  customTestType?: TestType
  options?: string[]
  notes?: string
  hint?: string
  tags?: string[]
  easeFactor?: number
  intervalDays?: number
  repetitions?: number
  nextReviewAt?: number
  lapses?: number
  createdAt: number
  lastReviewedAt?: number
  timesReviewed: number
  timesCorrect: number
}

export interface MarkdownDocument {
  id?: number
  title: string
  filename: string
  content: string
  createdAt: number
  updatedAt: number
}

export interface SpellingCategory {
  id?: number
  slug: string
  name: string
  icon: string
  color: string
  isCustom: boolean
}

export interface SpellingWord {
  id?: number
  word: string
  categorySlug: string
  difficulty: DifficultyLevel
  isCustom: boolean
  createdAt: number
}

export interface SpellingProgress {
  id?: number
  word: string
  categorySlug: string
  sublevel: number // 1..4
  score: number // 0..100
  lastPracticedAt: number
}

export interface AudioCacheRecord {
  id?: number
  text: string
  lang: string
  voiceName: string | null
  format: string | null
  blob: Blob | null
  status: AudioStatus
  createdAt: number
  lastPlayedAt: number | null
}

export interface PracticeHistoryRecord {
  id?: number
  module: StudyModule
  subtype: string
  total: number
  correct: number
  accuracy: number // 0..100
  details?: Record<string, unknown>
  timestamp: number
}

export interface SettingRecord {
  key: string
  value: unknown
}

export class StudyHubDatabase extends Dexie {
  decks!: Table<Deck, number>
  cards!: Table<Card, number>
  documents!: Table<MarkdownDocument, number>
  spellingCategories!: Table<SpellingCategory, number>
  spellingWords!: Table<SpellingWord, number>
  spellingProgress!: Table<SpellingProgress, number>
  audioCache!: Table<AudioCacheRecord, number>
  practiceHistory!: Table<PracticeHistoryRecord, number>
  settings!: Table<SettingRecord, string>

  constructor() {
    super('StudyHubDatabase')
    this.version(1).stores({
      decks: '++id, name, createdAt, updatedAt',
      cards: '++id, deckId, score, createdAt, lastReviewedAt',
      documents: '++id, title, createdAt, updatedAt',
      spellingCategories: '++id, &slug, name, isCustom',
      spellingWords: '++id, word, categorySlug, difficulty, isCustom, createdAt, [word+categorySlug]',
      spellingProgress: '++id, word, categorySlug, sublevel, score, lastPracticedAt, [word+categorySlug+sublevel]',
      audioCache: '++id, text, lang, status, [text+lang]',
      practiceHistory: '++id, module, subtype, timestamp',
      settings: 'key'
    })
    this.version(2).stores({
      decks: '++id, name, createdAt, updatedAt',
      cards: '++id, deckId, score, nextReviewAt, createdAt, lastReviewedAt',
      documents: '++id, title, createdAt, updatedAt',
      spellingCategories: '++id, &slug, name, isCustom',
      spellingWords: '++id, word, categorySlug, difficulty, isCustom, createdAt, [word+categorySlug]',
      spellingProgress: '++id, word, categorySlug, sublevel, score, lastPracticedAt, [word+categorySlug+sublevel]',
      audioCache: '++id, text, lang, status, [text+lang]',
      practiceHistory: '++id, module, subtype, timestamp',
      settings: 'key'
    })
  }
}

export const db = new StudyHubDatabase()

/**
 * Strip Vue reactive proxies before passing objects to IndexedDB structured clone.
 */
export function stripReactive<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Blob || value instanceof Date) return value
  if (Array.isArray(value)) return value.map((item) => stripReactive(item)) as unknown as T
  const plain: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val !== undefined) {
      plain[key] = stripReactive(val)
    }
  }
  return plain as T
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    try {
      const alreadyPersisted = await navigator.storage.persisted()
      if (alreadyPersisted) return true
      return await navigator.storage.persist()
    } catch {
      return false
    }
  }
  return false
}
