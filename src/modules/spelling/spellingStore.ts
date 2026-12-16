import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  db,
  stripReactive,
  type DifficultyLevel,
  type SpellingCategory,
  type SpellingProgress,
  type SpellingWord
} from '@/db/database'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  computeDecayedScore,
  computeMasteryIncrement,
  computeStarsFromErrors,
  selectSessionWords
} from './core/scoring'

export const useSpellingStore = defineStore('spelling', () => {
  const settingsStore = useSettingsStore()

  const categories = ref<SpellingCategory[]>([])
  const words = ref<SpellingWord[]>([])
  const progress = ref<SpellingProgress[]>([])
  const loading = ref(false)
  const decayApplied = ref(false)

  // Active session state
  const currentCategorySlug = ref<string | null>(null)
  const currentSublevel = ref<number>(1)
  const sessionWords = ref<SpellingWord[]>([])
  const fullSessionWords = ref<SpellingWord[]>([])
  const sessionIndex = ref(0)
  const sessionStars = ref<Record<string, number>>({})
  const errorCount = ref(0)
  const isRetryRound = ref(false)

  async function loadAll(): Promise<void> {
    loading.value = true
    try {
      const [cats, allWords, allProgress] = await Promise.all([
        db.spellingCategories.toArray(),
        db.spellingWords.toArray(),
        db.spellingProgress.toArray()
      ])
      categories.value = cats
      words.value = allWords
      progress.value = allProgress
    } finally {
      loading.value = false
    }
  }

  async function applyDecayOnStartup(): Promise<void> {
    if (decayApplied.value) return
    decayApplied.value = true

    const decayPerDay = settingsStore.spellingDecayPerDay
    if (decayPerDay <= 0) return

    const now = Date.now()
    const rows = await db.spellingProgress.toArray()
    for (const row of rows) {
      if (!row.lastPracticedAt || row.id === undefined) continue
      const decayed = computeDecayedScore(row.score, row.lastPracticedAt, now, decayPerDay)
      if (decayed !== row.score) {
        await db.spellingProgress.update(row.id, {
          score: decayed,
          lastPracticedAt: now
        })
      }
    }
    progress.value = await db.spellingProgress.toArray()
  }

  const allowedDifficulties = computed(() =>
    settingsStore.spellingDifficultyFilter.split(',').map((s) => s.trim())
  )

  function getFilteredWordsForCategory(categorySlug: string): SpellingWord[] {
    return words.value.filter(
      (w) => w.categorySlug === categorySlug && allowedDifficulties.value.includes(w.difficulty)
    )
  }

  function getCategoryMasteryPercent(categorySlug: string): number {
    const list = getFilteredWordsForCategory(categorySlug)
    if (list.length === 0) return 0
    const map = new Map(
      progress.value
        .filter((p) => p.categorySlug === categorySlug)
        .map((p) => [`${p.word}::${p.sublevel}`, p.score])
    )
    let sum = 0
    for (const w of list) {
      for (let sl = 1; sl <= 4; sl++) {
        sum += map.get(`${w.word}::${sl}`) ?? 0
      }
    }
    return Math.round(sum / (list.length * 4))
  }

  function getSublevelMasteryPercent(categorySlug: string, sublevel: number): number {
    const list = getFilteredWordsForCategory(categorySlug)
    if (list.length === 0) return 0
    const map = new Map(
      progress.value
        .filter((p) => p.categorySlug === categorySlug && p.sublevel === sublevel)
        .map((p) => [p.word, p.score])
    )
    const sum = list.reduce((acc, w) => acc + (map.get(w.word) ?? 0), 0)
    return Math.round(sum / list.length)
  }

  const overallMasteryPercent = computed(() => {
    if (categories.value.length === 0) return 0
    const total = categories.value.reduce((s, c) => s + getCategoryMasteryPercent(c.slug), 0)
    return Math.round(total / categories.value.length)
  })

  function prepareSession(categorySlug: string, sublevel: number): void {
    currentCategorySlug.value = categorySlug
    currentSublevel.value = sublevel
    isRetryRound.value = false
    sessionStars.value = {}
    errorCount.value = 0
    sessionIndex.value = 0

    const pool = getFilteredWordsForCategory(categorySlug)
    const scoreMap = new Map(
      progress.value
        .filter((p) => p.categorySlug === categorySlug && p.sublevel === sublevel)
        .map((p) => [p.word, p.score])
    )
    const selected = selectSessionWords(pool, scoreMap, settingsStore.spellingSessionLimit)
    sessionWords.value = selected
    fullSessionWords.value = [...selected]
  }

  async function recordWordResult(word: string, errors: number): Promise<number> {
    const stars = computeStarsFromErrors(errors)
    const slug = currentCategorySlug.value
    const sublevel = currentSublevel.value

    if (slug && !isRetryRound.value) {
      const increment = computeMasteryIncrement(errors)
      const existing = await db.spellingProgress
        .where('[word+categorySlug+sublevel]')
        .equals([word, slug, sublevel])
        .first()

      const currentScore = existing?.score ?? 0
      const newScore = Math.min(100, currentScore + increment)
      const now = Date.now()

      if (existing?.id !== undefined) {
        await db.spellingProgress.update(existing.id, {
          score: newScore,
          lastPracticedAt: now
        })
      } else {
        await db.spellingProgress.add({
          word,
          categorySlug: slug,
          sublevel,
          score: newScore,
          lastPracticedAt: now
        })
      }

      progress.value = await db.spellingProgress.toArray()
    }

    sessionStars.value[word] = Math.max(sessionStars.value[word] ?? 0, stars)
    return stars
  }

  function startRetryRound(missedWords: SpellingWord[]): void {
    isRetryRound.value = true
    sessionWords.value = [...missedWords]
    sessionIndex.value = 0
    errorCount.value = 0
  }

  async function addCategory(payload: { name: string; icon: string; color: string }): Promise<SpellingCategory> {
    const baseSlug = payload.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom'
    let slug = baseSlug
    let counter = 1
    while (categories.value.some((c) => c.slug === slug)) {
      slug = `${baseSlug}-${counter++}`
    }
    const record: SpellingCategory = {
      slug,
      name: payload.name.trim(),
      icon: payload.icon || '📚',
      color: payload.color || '#7c3aed',
      isCustom: true
    }
    const id = await db.spellingCategories.add(record)
    const saved = { ...record, id }
    categories.value.push(saved)
    return saved
  }

  async function addWord(payload: {
    word: string
    categorySlug: string
    difficulty: DifficultyLevel
  }): Promise<boolean> {
    const clean = payload.word.trim().toLowerCase()
    if (!clean) return false

    const dup = await db.spellingWords
      .where('[word+categorySlug]')
      .equals([clean, payload.categorySlug])
      .first()
    if (dup) return false

    const record: Omit<SpellingWord, 'id'> = stripReactive({
      word: clean,
      categorySlug: payload.categorySlug,
      difficulty: payload.difficulty,
      isCustom: true,
      createdAt: Date.now()
    })
    const id = await db.spellingWords.add(record)
    words.value.push({ ...record, id })
    return true
  }

  async function updateWordDifficulty(wordId: number, difficulty: DifficultyLevel): Promise<void> {
    await db.spellingWords.update(wordId, { difficulty })
    const item = words.value.find((w) => w.id === wordId)
    if (item) item.difficulty = difficulty
  }

  async function deleteWord(wordObj: SpellingWord): Promise<void> {
    if (wordObj.id === undefined) return
    await db.transaction('rw', db.spellingWords, db.spellingProgress, async () => {
      await db.spellingWords.delete(wordObj.id!)
      await db.spellingProgress
        .where('[word+categorySlug+sublevel]')
        .between([wordObj.word, wordObj.categorySlug, 0], [wordObj.word, wordObj.categorySlug, 99])
        .delete()
    })
    words.value = words.value.filter((w) => w.id !== wordObj.id)
    progress.value = progress.value.filter(
      (p) => !(p.word === wordObj.word && p.categorySlug === wordObj.categorySlug)
    )
  }

  return {
    categories,
    words,
    progress,
    loading,
    currentCategorySlug,
    currentSublevel,
    sessionWords,
    fullSessionWords,
    sessionIndex,
    sessionStars,
    errorCount,
    isRetryRound,
    overallMasteryPercent,
    loadAll,
    applyDecayOnStartup,
    getFilteredWordsForCategory,
    getCategoryMasteryPercent,
    getSublevelMasteryPercent,
    prepareSession,
    recordWordResult,
    startRetryRound,
    addCategory,
    addWord,
    updateWordDifficulty,
    deleteWord
  }
})
