import type { SpellingWord } from '@/db/database'

export const MAX_SPELLING_ERRORS = 4

export function computeStarsFromErrors(errorCount: number): number {
  if (errorCount <= 0) return 3
  if (errorCount === 1) return 2
  if (errorCount === 2) return 1
  return 0
}

export function computeMasteryIncrement(errorCount: number): number {
  if (errorCount <= 0) return 40
  if (errorCount === 1) return 30
  if (errorCount === 2) return 20
  if (errorCount === 3) return 10
  return 0
}

export function computeDecayedScore(
  currentScore: number,
  lastPracticedAt: number,
  nowMs: number,
  decayPerDay: number
): number {
  if (!lastPracticedAt || decayPerDay <= 0) return currentScore
  const diffDays = Math.floor(Math.max(0, nowMs - lastPracticedAt) / 86_400_000)
  if (diffDays <= 0) return currentScore
  return Math.max(0, currentScore - diffDays * decayPerDay)
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export function selectSessionWords(
  words: SpellingWord[],
  scoreByWord: Map<string, number>,
  limit: number
): SpellingWord[] {
  if (words.length === 0) return []

  const groups = new Map<number, SpellingWord[]>()
  for (const w of words) {
    const score = scoreByWord.get(w.word) ?? 0
    const bucket = groups.get(score) ?? []
    bucket.push(w)
    groups.set(score, bucket)
  }

  const sortedScores = Array.from(groups.keys()).sort((a, b) => a - b)
  const ordered: SpellingWord[] = []
  for (const s of sortedScores) {
    ordered.push(...shuffleArray(groups.get(s) ?? []))
  }

  return ordered.slice(0, limit)
}
