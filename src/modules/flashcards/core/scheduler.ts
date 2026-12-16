import type { Card } from '@/db/database'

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
