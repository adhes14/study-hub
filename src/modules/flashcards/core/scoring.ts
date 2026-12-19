import type { Card } from '@/db/database'

export type ReviewQuality = 'again' | 'hard' | 'good' | 'easy'

export interface SrsUpdateResult {
  score: number
  easeFactor: number
  intervalDays: number
  repetitions: number
  nextReviewAt: number
  lapses: number
  quality: ReviewQuality
}

export const DAY_MS = 24 * 60 * 60 * 1000
export const DEFAULT_EASE_FACTOR = 2.5
export const MIN_EASE_FACTOR = 1.3
export const MAX_EASE_FACTOR = 3.0

export function calculateNewScore(currentScore: number, isCorrect: boolean): number {
  if (isCorrect) {
    return Math.min(100, currentScore + 5)
  }
  return Math.max(0, currentScore - 3)
}

export function deriveMasteryScore(params: {
  repetitions: number
  intervalDays: number
  lapses?: number
}): number {
  const { repetitions, intervalDays } = params
  if (repetitions <= 0 || intervalDays <= 0) return 0
  if (repetitions === 1 && intervalDays <= 1) return 25
  if (repetitions === 1) return 35
  if (repetitions === 2 && intervalDays <= 6) return 48
  return Math.max(50, Math.min(100, Math.round(45 + Math.log2(Math.max(1, intervalDays)) * 8)))
}

export function determineReviewQuality(opts: {
  isCorrect: boolean
  usedHint?: boolean
  isRetry?: boolean
  isExact?: boolean
  isWritten?: boolean
  responseMs?: number
}): ReviewQuality {
  if (!opts.isCorrect) return 'again'
  if (opts.isRetry || opts.usedHint) return 'hard'
  if (
    opts.isWritten &&
    opts.isExact &&
    typeof opts.responseMs === 'number' &&
    opts.responseMs > 0 &&
    opts.responseMs <= 8000
  ) {
    return 'easy'
  }
  return 'good'
}

export function calculateSm2Update(
  card: Pick<Card, 'score' | 'easeFactor' | 'intervalDays' | 'repetitions' | 'lapses'>,
  quality: ReviewQuality,
  now = Date.now()
): SrsUpdateResult {
  let easeFactor = card.easeFactor ?? DEFAULT_EASE_FACTOR
  let repetitions = card.repetitions ?? 0
  let intervalDays = card.intervalDays ?? 0
  let lapses = card.lapses ?? 0

  if (quality === 'again') {
    repetitions = 0
    intervalDays = 0
    easeFactor = Math.max(MIN_EASE_FACTOR, Number((easeFactor - 0.2).toFixed(2)))
    lapses += 1
    const softenedScore = Math.max(0, Math.min(20, Math.round((card.score || 0) * 0.25)))
    return {
      score: softenedScore,
      easeFactor,
      intervalDays,
      repetitions,
      nextReviewAt: now,
      lapses,
      quality
    }
  }

  if (quality === 'hard') {
    intervalDays = repetitions === 0 ? 1 : Math.max(1, Math.round(intervalDays * 1.2))
    repetitions = Math.max(1, repetitions + 1)
    easeFactor = Math.max(MIN_EASE_FACTOR, Number((easeFactor - 0.15).toFixed(2)))
  } else if (quality === 'good') {
    if (repetitions === 0) {
      intervalDays = 1
    } else if (repetitions === 1) {
      intervalDays = 6
    } else {
      intervalDays = Math.max(2, Math.round(intervalDays * easeFactor))
    }
    repetitions += 1
  } else {
    // easy
    if (repetitions === 0) {
      intervalDays = 4
    } else if (repetitions === 1) {
      intervalDays = 8
    } else {
      intervalDays = Math.max(4, Math.round(intervalDays * easeFactor * 1.3))
    }
    repetitions += 1
    easeFactor = Math.min(MAX_EASE_FACTOR, Number((easeFactor + 0.15).toFixed(2)))
  }

  const score = deriveMasteryScore({ repetitions, intervalDays, lapses })
  return {
    score,
    easeFactor,
    intervalDays,
    repetitions,
    nextReviewAt: now + intervalDays * DAY_MS,
    lapses,
    quality
  }
}

export function formatIntervalLabel(days?: number): string {
  if (!days || days <= 0) return 'Now'
  if (days === 1) return '1d'
  if (days < 30) return `${days}d`
  if (days < 365) {
    const months = Math.round((days / 30) * 10) / 10
    return `${months}mo`
  }
  const years = Math.round((days / 365) * 10) / 10
  return `${years}y`
}

export function getReviewQualityLabel(quality: ReviewQuality): string {
  switch (quality) {
    case 'again':
      return 'Again'
    case 'hard':
      return 'Hard'
    case 'good':
      return 'Good'
    case 'easy':
      return 'Easy'
  }
}
