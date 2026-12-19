import type { Card } from '@/db/database'

export type SessionGoalLimit = 10 | 20 | 'all_due'
export type SessionPracticeMode = 'srs' | 'free'

export function getCardWeight(score: number): number {
  const clampedScore = Math.max(0, Math.min(100, score))
  return 100 - clampedScore + 5
}

export function selectNextCard(cards: Card[], previousCardId?: number): Card | null {
  if (!cards || cards.length === 0) return null
  if (cards.length === 1) return cards[0]

  let candidatePool = cards
  if (previousCardId !== undefined) {
    const withoutPrevious = cards.filter((c) => c.id !== previousCardId)
    if (withoutPrevious.length > 0) {
      candidatePool = withoutPrevious
    }
  }

  const weights = candidatePool.map((c) => getCardWeight(c.score))
  const totalWeight = weights.reduce((acc, w) => acc + w, 0)

  const randomPoint = Math.random() * totalWeight
  let cumulativeWeight = 0

  for (let i = 0; i < candidatePool.length; i++) {
    cumulativeWeight += weights[i]
    if (randomPoint <= cumulativeWeight) {
      return candidatePool[i]
    }
  }

  return candidatePool[candidatePool.length - 1]
}

export function getEndOfDay(timestamp = Date.now()): number {
  const date = new Date(timestamp)
  date.setHours(23, 59, 59, 999)
  return date.getTime()
}

export function isCardNew(card: Card): boolean {
  return (card.timesReviewed || 0) === 0 && card.nextReviewAt === undefined
}

export function isCardDue(card: Card, now = Date.now()): boolean {
  if (card.nextReviewAt === undefined) return true
  return card.nextReviewAt <= getEndOfDay(now)
}

export function getDueCards(cards: Card[], now = Date.now()): Card[] {
  const end = getEndOfDay(now)
  return cards.filter((c) => c.nextReviewAt === undefined || c.nextReviewAt <= end)
}

export function getUniqueTags(cards: Card[]): string[] {
  const set = new Set<string>()
  for (const card of cards) {
    if (!card.tags) continue
    for (const tag of card.tags) {
      const cleaned = tag.trim()
      if (cleaned) set.add(cleaned)
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function filterCardsByTags(cards: Card[], selectedTags?: string[]): Card[] {
  if (!selectedTags || selectedTags.length === 0) return cards
  const wanted = new Set(selectedTags.map((t) => t.trim().toLowerCase()).filter(Boolean))
  if (wanted.size === 0) return cards
  return cards.filter((card) =>
    (card.tags || []).some((tag) => wanted.has(tag.trim().toLowerCase()))
  )
}

export function buildEvaluationQueue(
  cards: Card[],
  options: {
    limit: SessionGoalLimit
    mode: SessionPracticeMode
    tags?: string[]
    now?: number
  }
): Card[] {
  const now = options.now ?? Date.now()
  const filtered = filterCardsByTags(cards, options.tags)
  if (filtered.length === 0) return []

  if (options.mode === 'free') {
    const weightedPool = [...filtered].sort((a, b) => {
      const scoreDiff = (a.score || 0) - (b.score || 0)
      if (Math.abs(scoreDiff) > 15) return scoreDiff
      return Math.random() - 0.5
    })
    const maxCount = options.limit === 'all_due' ? weightedPool.length : options.limit
    return weightedPool.slice(0, maxCount)
  }

  const end = getEndOfDay(now)
  const overdueReviewed: Card[] = []
  const newCards: Card[] = []

  for (const card of filtered) {
    if (isCardNew(card)) {
      newCards.push(card)
    } else if (card.nextReviewAt === undefined || card.nextReviewAt <= end) {
      overdueReviewed.push(card)
    }
  }

  overdueReviewed.sort((a, b) => {
    const dueA = a.nextReviewAt ?? 0
    const dueB = b.nextReviewAt ?? 0
    if (dueA !== dueB) return dueA - dueB
    return (a.score || 0) - (b.score || 0)
  })

  newCards.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))

  const orderedDue = [...overdueReviewed, ...newCards]
  if (options.limit === 'all_due') {
    return orderedDue
  }
  return orderedDue.slice(0, options.limit)
}
