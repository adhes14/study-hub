import { shuffleArray } from './scoring'

export interface LetterTile {
  id: string
  char: string
  isUsed: boolean
  isDistractor: boolean
}

export interface WordSlot {
  index: number
  expectedChar: string
  isSpace: boolean
  filledChar: string | null
  filledTileId: string | null
}

export function createWordSlots(word: string): WordSlot[] {
  const lower = word.toLowerCase()
  return Array.from(lower).map((ch, index) => ({
    index,
    expectedChar: ch,
    isSpace: ch === ' ',
    filledChar: ch === ' ' ? ' ' : null,
    filledTileId: null
  }))
}

export function createLetterPool(word: string, distractorCount = 0): LetterTile[] {
  const lower = word.toLowerCase()
  const tiles: LetterTile[] = []
  let seq = 0

  for (const ch of lower) {
    if (ch === ' ') continue
    tiles.push({
      id: `tile-${seq++}-${ch}`,
      char: ch,
      isUsed: false,
      isDistractor: false
    })
  }

  if (distractorCount > 0) {
    const presentChars = new Set(tiles.map((t) => t.char))
    const alphabet = 'abcdefghijklmnopqrstuvwxyz'
    const candidates = Array.from(alphabet).filter((ch) => !presentChars.has(ch))
    const picked = shuffleArray(candidates).slice(0, distractorCount)
    for (const ch of picked) {
      tiles.push({
        id: `distractor-${seq++}-${ch}`,
        char: ch,
        isUsed: false,
        isDistractor: true
      })
    }
  }

  return shuffleArray(tiles)
}

/**
 * Places a specific tile (by unique ID) into the next empty slot or a specific slot index.
 * Properly supports words with repeated letters like "baseball" or "summer".
 */
export function tryPlaceTile(
  slots: WordSlot[],
  pool: LetterTile[],
  tileId: string,
  targetSlotIndex?: number
): { placed: boolean; isMatch: boolean; slotIndex: number } {
  const tile = pool.find((t) => t.id === tileId && !t.isUsed)
  if (!tile) {
    return { placed: false, isMatch: false, slotIndex: -1 }
  }

  const slot =
    targetSlotIndex !== undefined
      ? slots[targetSlotIndex]
      : slots.find((s) => !s.isSpace && s.filledChar === null)

  if (!slot || slot.isSpace || slot.filledChar !== null) {
    return { placed: false, isMatch: false, slotIndex: -1 }
  }

  const isMatch = tile.char.toLowerCase() === slot.expectedChar.toLowerCase()
  if (!isMatch) {
    return { placed: false, isMatch: false, slotIndex: slot.index }
  }

  tile.isUsed = true
  slot.filledChar = tile.char
  slot.filledTileId = tile.id
  return { placed: true, isMatch: true, slotIndex: slot.index }
}

export function isWordCompleted(slots: WordSlot[]): boolean {
  return slots.length > 0 && slots.every((s) => s.isSpace || s.filledChar !== null)
}
