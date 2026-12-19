import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { db, stripReactive, type Card, type Deck, type TestType } from '@/db/database'
import { toPlainCardRecords, type ExportData, type ParsedCardItem } from './core/io'
import { getDueCards, isCardDue, type SessionGoalLimit } from './core/scheduler'
import { calculateSm2Update, type ReviewQuality, type SrsUpdateResult } from './core/scoring'
import type { StudyDirection } from './core/evaluator'

export interface FlashcardsSessionPrefs {
  goalLimit: SessionGoalLimit
  direction: StudyDirection
  listeningMode: boolean
  autoPlayTts: boolean
}

const DEFAULT_SESSION_PREFS: FlashcardsSessionPrefs = {
  goalLimit: 10,
  direction: 'front_to_back',
  listeningMode: false,
  autoPlayTts: false
}

export const useFlashcardsStore = defineStore('flashcards', () => {
  const decks = ref<Deck[]>([])
  const cards = ref<Card[]>([])
  const loading = ref(false)
  const sessionPrefs = ref<FlashcardsSessionPrefs>({ ...DEFAULT_SESSION_PREFS })
  const prefsLoaded = ref(false)

  async function loadAll(): Promise<void> {
    loading.value = true
    try {
      const [allDecks, allCards] = await Promise.all([
        db.decks.orderBy('updatedAt').reverse().toArray(),
        db.cards.toArray()
      ])
      decks.value = allDecks
      cards.value = allCards
      if (!prefsLoaded.value) {
        await loadSessionPrefs()
      }
    } finally {
      loading.value = false
    }
  }

  async function loadSessionPrefs(): Promise<void> {
    try {
      const record = await db.settings.get('flashcardsSessionPrefs')
      if (record && typeof record.value === 'object' && record.value !== null) {
        const val = record.value as Partial<FlashcardsSessionPrefs>
        sessionPrefs.value = {
          goalLimit:
            val.goalLimit === 10 || val.goalLimit === 20 || val.goalLimit === 'all_due'
              ? val.goalLimit
              : DEFAULT_SESSION_PREFS.goalLimit,
          direction:
            val.direction === 'front_to_back' ||
            val.direction === 'back_to_front' ||
            val.direction === 'mixed'
              ? val.direction
              : DEFAULT_SESSION_PREFS.direction,
          listeningMode: Boolean(val.listeningMode),
          autoPlayTts: Boolean(val.autoPlayTts)
        }
      }
    } catch {
      // Ignore storage errors and keep defaults
    } finally {
      prefsLoaded.value = true
    }
  }

  async function saveSessionPrefs(next: Partial<FlashcardsSessionPrefs>): Promise<void> {
    sessionPrefs.value = { ...sessionPrefs.value, ...next }
    await db.settings.put({
      key: 'flashcardsSessionPrefs',
      value: stripReactive(sessionPrefs.value)
    })
  }

  function getDeckById(deckId: number): Deck | undefined {
    return decks.value.find((d) => d.id === deckId)
  }

  function getDeckTtsLang(deckId: number, side: 'front' | 'back'): string {
    const deck = getDeckById(deckId)
    if (!deck) return 'en-US'
    if (side === 'front') return deck.frontTtsLang || deck.ttsLang || 'en-US'
    return deck.backTtsLang || deck.ttsLang || deck.frontTtsLang || 'en-US'
  }

  function getCardsForDeck(deckId: number | 'all'): Card[] {
    if (deckId === 'all') return cards.value
    return cards.value.filter((c) => c.deckId === deckId)
  }

  function getDueCardsForDeck(deckId: number | 'all', now = Date.now()): Card[] {
    return getDueCards(getCardsForDeck(deckId), now)
  }

  const weakCardsCount = computed(() => cards.value.filter((c) => c.score < 30).length)
  const dueCardsCount = computed(() => cards.value.filter((c) => isCardDue(c)).length)

  const averageScore = computed(() => {
    if (cards.value.length === 0) return 0
    const sum = cards.value.reduce((acc, c) => acc + c.score, 0)
    return Math.round(sum / cards.value.length)
  })

  async function saveDeck(payload: {
    id?: number
    name: string
    description?: string
    ttsLang?: string
    frontTtsLang?: string
    backTtsLang?: string
    autoPlayTts?: boolean
  }): Promise<number> {
    const now = Date.now()
    const frontLang = payload.frontTtsLang || payload.ttsLang || 'en-US'
    const backLang = payload.backTtsLang || payload.ttsLang || frontLang

    if (payload.id !== undefined) {
      await db.decks.update(payload.id, {
        name: payload.name.trim(),
        description: payload.description?.trim() || undefined,
        ttsLang: frontLang,
        frontTtsLang: frontLang,
        backTtsLang: backLang,
        autoPlayTts: Boolean(payload.autoPlayTts),
        updatedAt: now
      })
      await loadAll()
      return payload.id
    }
    const id = await db.decks.add({
      name: payload.name.trim(),
      description: payload.description?.trim() || undefined,
      ttsLang: frontLang,
      frontTtsLang: frontLang,
      backTtsLang: backLang,
      autoPlayTts: Boolean(payload.autoPlayTts),
      createdAt: now,
      updatedAt: now
    })
    await loadAll()
    return id
  }

  async function deleteDeck(deckId: number): Promise<void> {
    await db.transaction('rw', db.decks, db.cards, async () => {
      await db.cards.where('deckId').equals(deckId).delete()
      await db.decks.delete(deckId)
    })
    decks.value = decks.value.filter((d) => d.id !== deckId)
    cards.value = cards.value.filter((c) => c.deckId !== deckId)
  }

  async function saveCard(payload: {
    id?: number
    deckId: number
    front: string
    back: string
    score: number
    customTestType: TestType
    options?: string[]
    notes?: string
    hint?: string
    tags?: string[]
  }): Promise<number> {
    const cleanOptions = payload.options?.map((o) => o.trim()).filter(Boolean)
    const cleanTags = payload.tags?.map((t) => t.trim()).filter(Boolean)
    const now = Date.now()

    if (payload.id !== undefined) {
      const updates = stripReactive({
        front: payload.front.trim(),
        back: payload.back.trim(),
        score: Math.max(0, Math.min(100, Math.round(payload.score))),
        customTestType: payload.customTestType,
        options: cleanOptions && cleanOptions.length > 0 ? cleanOptions : undefined,
        notes: payload.notes?.trim() || undefined,
        hint: payload.hint?.trim() || undefined,
        tags: cleanTags && cleanTags.length > 0 ? cleanTags : undefined
      })
      await db.cards.update(payload.id, updates)
      await db.decks.update(payload.deckId, { updatedAt: now })
      await loadAll()
      return payload.id
    }

    const id = await db.cards.add(
      stripReactive({
        deckId: payload.deckId,
        front: payload.front.trim(),
        back: payload.back.trim(),
        score: Math.max(0, Math.min(100, Math.round(payload.score))),
        customTestType: payload.customTestType,
        options: cleanOptions && cleanOptions.length > 0 ? cleanOptions : undefined,
        notes: payload.notes?.trim() || undefined,
        hint: payload.hint?.trim() || undefined,
        tags: cleanTags && cleanTags.length > 0 ? cleanTags : undefined,
        createdAt: now,
        timesReviewed: 0,
        timesCorrect: 0
      })
    )
    await db.decks.update(payload.deckId, { updatedAt: now })
    await loadAll()
    return id
  }

  async function deleteCard(cardId: number): Promise<void> {
    await db.cards.delete(cardId)
    cards.value = cards.value.filter((c) => c.id !== cardId)
  }

  async function recordCardEvaluation(
    cardId: number,
    isCorrect: boolean,
    newScore: number
  ): Promise<void> {
    const target = cards.value.find((c) => c.id === cardId)
    if (!target) return
    const now = Date.now()
    const updates = {
      score: newScore,
      lastReviewedAt: now,
      timesReviewed: (target.timesReviewed || 0) + 1,
      timesCorrect: (target.timesCorrect || 0) + (isCorrect ? 1 : 0)
    }
    await db.cards.update(cardId, updates)
    Object.assign(target, updates)
  }

  async function recordSm2Review(
    cardId: number,
    quality: ReviewQuality,
    options: { now?: number; freePractice?: boolean } = {}
  ): Promise<SrsUpdateResult | null> {
    const target = cards.value.find((c) => c.id === cardId)
    if (!target) return null
    const now = options.now ?? Date.now()
    const isCorrect = quality !== 'again'

    const srs = calculateSm2Update(target, quality, now)
    // In free practice (when user is already caught up), never shorten an existing future interval.
    const keepExistingInterval =
      Boolean(options.freePractice) &&
      target.nextReviewAt !== undefined &&
      target.nextReviewAt > now &&
      srs.intervalDays < (target.intervalDays || 0)

    const updates: Partial<Card> = keepExistingInterval
      ? {
          lastReviewedAt: now,
          timesReviewed: (target.timesReviewed || 0) + 1,
          timesCorrect: (target.timesCorrect || 0) + (isCorrect ? 1 : 0)
        }
      : {
          score: srs.score,
          easeFactor: srs.easeFactor,
          intervalDays: srs.intervalDays,
          repetitions: srs.repetitions,
          nextReviewAt: srs.nextReviewAt,
          lapses: srs.lapses,
          lastReviewedAt: now,
          timesReviewed: (target.timesReviewed || 0) + 1,
          timesCorrect: (target.timesCorrect || 0) + (isCorrect ? 1 : 0)
        }

    await db.cards.update(cardId, updates)
    Object.assign(target, updates)
    return srs
  }

  async function importCsvIntoDeck(
    items: ParsedCardItem[],
    target: { existingDeckId?: number; newDeckName?: string }
  ): Promise<number> {
    const now = Date.now()
    let deckId = target.existingDeckId
    if (deckId === undefined) {
      deckId = await db.decks.add({
        name: target.newDeckName?.trim() || 'Imported Deck',
        description: 'Imported from CSV/TSV',
        ttsLang: 'en-US',
        frontTtsLang: 'en-US',
        backTtsLang: 'en-US',
        createdAt: now,
        updatedAt: now
      })
    } else {
      await db.decks.update(deckId, { updatedAt: now })
    }
    const plainCards = toPlainCardRecords(items, deckId, now)
    await db.cards.bulkAdd(plainCards)
    await loadAll()
    return plainCards.length
  }

  async function importJsonDecks(data: ExportData): Promise<{ decksAdded: number; cardsAdded: number }> {
    let decksAdded = 0
    let cardsAdded = 0
    const now = Date.now()

    await db.transaction('rw', db.decks, db.cards, async () => {
      for (const deckItem of data.decks) {
        const frontLang = deckItem.frontTtsLang || deckItem.ttsLang || 'en-US'
        const backLang = deckItem.backTtsLang || deckItem.ttsLang || frontLang
        const deckId = await db.decks.add({
          name: deckItem.name.trim() || 'Imported Deck',
          description: deckItem.description,
          ttsLang: frontLang,
          frontTtsLang: frontLang,
          backTtsLang: backLang,
          autoPlayTts: deckItem.autoPlayTts,
          createdAt: now,
          updatedAt: now
        })
        decksAdded++
        if (deckItem.cards.length > 0) {
          const records = toPlainCardRecords(deckItem.cards, deckId, now)
          await db.cards.bulkAdd(records)
          cardsAdded += records.length
        }
      }
    })

    await loadAll()
    return { decksAdded, cardsAdded }
  }

  return {
    decks,
    cards,
    loading,
    sessionPrefs,
    weakCardsCount,
    dueCardsCount,
    averageScore,
    loadAll,
    loadSessionPrefs,
    saveSessionPrefs,
    getDeckById,
    getDeckTtsLang,
    getCardsForDeck,
    getDueCardsForDeck,
    saveDeck,
    deleteDeck,
    saveCard,
    deleteCard,
    recordCardEvaluation,
    recordSm2Review,
    importCsvIntoDeck,
    importJsonDecks
  }
})
