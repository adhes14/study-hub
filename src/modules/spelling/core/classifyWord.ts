import type { DifficultyLevel } from '@/db/database'

export interface WordClassification {
  difficulty: DifficultyLevel
  score: number
  reasons: string[]
}

export function classifyWord(word: string): WordClassification {
  if (!word || typeof word !== 'string') {
    return { difficulty: 'easy', score: 0, reasons: ['No text provided'] }
  }

  const cleanWord = word.trim().toLowerCase()
  const len = cleanWord.length
  let score = 0
  const reasons: string[] = []

  if (len <= 4) {
    score += 1.0
    reasons.push(`Short word (${len} letters)`)
  } else if (len >= 5 && len <= 6) {
    score += 2.0
    reasons.push(`Medium-short word (${len} letters)`)
  } else if (len >= 7 && len <= 8) {
    score += 3.5
    reasons.push(`Medium-long word (${len} letters)`)
  } else {
    score += 5.0
    reasons.push(`Long word (${len} letters)`)
  }

  const complexPatterns = [
    { regex: /th/gi, name: 'th' },
    { regex: /ch/gi, name: 'ch' },
    { regex: /sh/gi, name: 'sh' },
    { regex: /ph/gi, name: 'ph' },
    { regex: /gh/gi, name: 'gh' },
    { regex: /kn/gi, name: 'kn (silent k)' },
    { regex: /wr/gi, name: 'wr (silent w)' },
    { regex: /gn/gi, name: 'gn (silent g)' },
    { regex: /wh/gi, name: 'wh' },
    { regex: /igh/gi, name: 'igh' },
    { regex: /ough/gi, name: 'ough' }
  ]

  for (const pattern of complexPatterns) {
    const matches = cleanWord.match(pattern.regex)
    if (matches) {
      score += 1.5 * matches.length
      reasons.push(
        `Contains spelling pattern: "${pattern.name}"${matches.length > 1 ? ` (x${matches.length})` : ''}`
      )
    }
  }

  const vowelDigraphs = [
    { regex: /ea/gi, name: 'ea' },
    { regex: /ee/gi, name: 'ee' },
    { regex: /oo/gi, name: 'oo' },
    { regex: /ou/gi, name: 'ou' },
    { regex: /ie/gi, name: 'ie' },
    { regex: /ei/gi, name: 'ei' },
    { regex: /ai/gi, name: 'ai' },
    { regex: /ay/gi, name: 'ay' },
    { regex: /oy/gi, name: 'oy' },
    { regex: /oi/gi, name: 'oi' },
    { regex: /au/gi, name: 'au' },
    { regex: /aw/gi, name: 'aw' }
  ]

  for (const pattern of vowelDigraphs) {
    if (pattern.name === 'ou' && cleanWord.includes('ough')) continue
    const matches = cleanWord.match(pattern.regex)
    if (matches) {
      score += 0.75 * matches.length
      reasons.push(
        `Contains vowel combination: "${pattern.name}"${matches.length > 1 ? ` (x${matches.length})` : ''}`
      )
    }
  }

  const doubleConsonants = cleanWord.match(/([^aeiou\s-])\1/gi)
  if (doubleConsonants) {
    score += 0.75 * doubleConsonants.length
    reasons.push(`Contains double consonant: "${doubleConsonants[0]}"`)
  }

  if (/\s/.test(cleanWord)) {
    score += 2.0
    reasons.push('Contains spaces (multi-word)')
  }
  if (/[-']/.test(cleanWord)) {
    score += 1.5
    reasons.push('Contains special characters (hyphen/apostrophe)')
  }

  let difficulty: DifficultyLevel = 'easy'
  if (score >= 4.5) {
    difficulty = 'hard'
  } else if (score >= 2.5) {
    difficulty = 'medium'
  }

  return { difficulty, score, reasons }
}
