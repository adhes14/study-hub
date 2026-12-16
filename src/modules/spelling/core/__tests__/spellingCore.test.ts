import { describe, expect, it } from 'vitest'
import { classifyWord } from '../classifyWord'
import {
  computeDecayedScore,
  computeMasteryIncrement,
  computeStarsFromErrors,
  selectSessionWords
} from '../scoring'
import { createLetterPool, createWordSlots, isWordCompleted, tryPlaceTile } from '../tileLogic'

describe('spelling core', () => {
  it('classifies word difficulty accurately', () => {
    expect(classifyWord('cat').difficulty).toBe('easy')
    expect(classifyWord('summer').difficulty).toBe('medium')
    expect(classifyWord('cell phone').difficulty).toBe('hard')
  })

  it('calculates stars, mastery increment, and daily decay', () => {
    expect(computeStarsFromErrors(0)).toBe(3)
    expect(computeStarsFromErrors(1)).toBe(2)
    expect(computeStarsFromErrors(2)).toBe(1)
    expect(computeStarsFromErrors(3)).toBe(0)

    expect(computeMasteryIncrement(0)).toBe(40)
    expect(computeMasteryIncrement(4)).toBe(0)

    const threeDaysMs = 3 * 86_400_000
    expect(computeDecayedScore(80, 1000, 1000 + threeDaysMs, 5)).toBe(65)
    expect(computeDecayedScore(10, 1000, 1000 + threeDaysMs, 5)).toBe(0)
  })

  it('handles repeated letters in drag-and-drop tiles without losing duplicate instances', () => {
    const word = 'baseball'
    const slots = createWordSlots(word)
    const pool = createLetterPool(word, 3)

    expect(pool.filter((t) => t.char === 'b')).toHaveLength(2)
    expect(pool.filter((t) => t.char === 'a')).toHaveLength(2)
    expect(pool.filter((t) => t.char === 'l')).toHaveLength(2)
    expect(pool.filter((t) => t.isDistractor)).toHaveLength(3)

    for (const slot of slots) {
      const matchingTile = pool.find((t) => !t.isUsed && t.char === slot.expectedChar)
      expect(matchingTile).toBeDefined()
      const res = tryPlaceTile(slots, pool, matchingTile!.id, slot.index)
      expect(res.placed).toBe(true)
      expect(res.isMatch).toBe(true)
    }

    expect(isWordCompleted(slots)).toBe(true)
    expect(pool.filter((t) => !t.isDistractor).every((t) => t.isUsed)).toBe(true)
  })

  it('prioritizes lowest-score words in session selection', () => {
    const words = [
      { id: 1, word: 'alpha', categorySlug: 'daily', difficulty: 'easy' as const, isCustom: false, createdAt: 1 },
      { id: 2, word: 'beta', categorySlug: 'daily', difficulty: 'easy' as const, isCustom: false, createdAt: 2 },
      { id: 3, word: 'gamma', categorySlug: 'daily', difficulty: 'easy' as const, isCustom: false, createdAt: 3 }
    ]
    const scores = new Map([
      ['alpha', 90],
      ['beta', 10],
      ['gamma', 50]
    ])
    const picked = selectSessionWords(words, scores, 2)
    expect(picked.map((w) => w.word)).toEqual(['beta', 'gamma'])
  })
})
