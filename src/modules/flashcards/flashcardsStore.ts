import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { db, stripReactive, type Card, type Deck, type TestType } from '@/db/database'
import { toPlainCardRecords, type ExportData, type ParsedCardItem } from './core/io'

export const useFlashcardsStore = defineStore('flashcards', () => {
  const decks = ref<Deck[]>([])
  const cards = ref<Card[]>([])
  const loading = ref(false)

  async function loadAll(): Promise<void> {
    loading.value = true
    try {
      const [allDecks, allCards] = await Promise.all([
        db.decks.orderBy('updatedAt').reverse().toArray(),
        db.cards.toArray()
      ])
      decks.value = allDecks
      cards.value = allCards
    } finally {
      loading.value = false
    }
  }

  function getDeckById(deckId: number): Deck | undefined {
    return decks.value.find((d) => d.id === deckId)
  }

  function getCardsForDeck(deckId: number | 'all'): Card[] {
    if (deckId === 'all') return cards.value
    return cards.value.filter((c) => c.deckId === deckId)
  }

  const weakCardsCount = computed(() => cards.value.filter((c) => c.score < 30).length)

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
  }): Promise<number> {
    const now = Date.now()
    if (payload.id !== undefined) {
      await db.decks.update(payload.id, {
        name: payload.name.trim(),
        description: payload.description?.trim() || undefined,
        ttsLang: payload.ttsLang || 'en-US',
        updatedAt: now
      })
      await loadAll()
      return payload.id
    }
    const id = await db.decks.add({
      name: payload.name.trim(),
      description: payload.description?.trim() || undefined,
      ttsLang: payload.ttsLang || 'en-US',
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
  }): Promise<number> {
    const cleanOptions = payload.options
      ?.map((o) => o.trim())
      .filter(Boolean)
    const now = Date.now()

    if (payload.id !== undefined) {
      await db.cards.update(
        payload.id,
        stripReactive({
          front: payload.front.trim(),
          back: payload.back.trim(),
          score: Math.max(0, Math.min(100, Math.round(payload.score))),
          customTestType: payload.customTestType,
          options: cleanOptions && cleanOptions.length > 0 ? cleanOptions : undefined
        })
      )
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

  async function recordCardEvaluation(cardId: number, isCorrect: boolean, newScore: number): Promise<void> {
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
        const deckId = await db.decks.add({
          name: deckItem.name.trim() || 'Imported Deck',
          description: deckItem.description,
          ttsLang: deckItem.ttsLang || 'en-US',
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
    weakCardsCount,
    averageScore,
    loadAll,
    getDeckById,
    getCardsForDeck,
    saveDeck,
    deleteDeck,
    saveCard,
    deleteCard,
    recordCardEvaluation,
    importCsvIntoDeck,
    importJsonDecks
  }
})
