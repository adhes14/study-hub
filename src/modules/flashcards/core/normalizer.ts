export type TextMatchStatus = 'exact' | 'typo' | 'wrong'

export interface TextEvaluationResult {
  status: TextMatchStatus
  isCorrect: boolean
  matchedExpected: string
  distance: number
}

export function normalizeText(text: string): string {
  if (!text) return ''

  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[¿?¡!"'«»“”()[\]{}.:;,\s]+|[¿?¡!"'«»“”()[\]{}.:;,\s]+$/g, '')
    .trim()
}

export function checkAnswer(userInput: string, expected: string): boolean {
  const normUser = normalizeText(userInput)
  const normExpected = normalizeText(expected)

  if (!normExpected) return false
  return normUser === normExpected
}

/**
 * Splits alternative valid answers separated by " / " (with spaces, preserving terms like "TCP/IP")
 * or ";".
 */
export function splitAcceptedAnswers(expected: string): string[] {
  const raw = expected.trim()
  if (!raw) return []
  const parts = raw
    .split(/(?:\s+\/\s+|\s*;\s*)/)
    .map((p) => p.trim())
    .filter(Boolean)

  if (parts.length <= 1) return [raw]
  return parts
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length

  const prev = new Array<number>(b.length + 1)
  const curr = new Array<number>(b.length + 1)

  for (let j = 0; j <= b.length; j++) prev[j] = j

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]
  }

  return prev[b.length]
}

function maxAllowedTypos(normLength: number): number {
  if (normLength <= 3) return 0
  if (normLength <= 6) return 1
  if (normLength <= 11) return 2
  return Math.max(2, Math.floor(normLength * 0.18))
}

export function evaluateTextAnswer(userInput: string, expected: string): TextEvaluationResult {
  const normUser = normalizeText(userInput)
  const alternatives = splitAcceptedAnswers(expected)
  const primary = alternatives[0] ?? expected.trim()

  if (!normUser || alternatives.length === 0) {
    return { status: 'wrong', isCorrect: false, matchedExpected: primary, distance: normUser.length }
  }

  const fullNorm = normalizeText(expected)
  if (fullNorm && normUser === fullNorm) {
    return { status: 'exact', isCorrect: true, matchedExpected: expected.trim(), distance: 0 }
  }

  for (const alt of alternatives) {
    if (normUser === normalizeText(alt)) {
      return { status: 'exact', isCorrect: true, matchedExpected: alt, distance: 0 }
    }
  }

  let bestDistance = Infinity
  let bestMatch = primary
  let bestAllowed = 0

  for (const alt of alternatives) {
    const normAlt = normalizeText(alt)
    if (!normAlt) continue
    const dist = levenshteinDistance(normUser, normAlt)
    if (dist < bestDistance) {
      bestDistance = dist
      bestMatch = alt
      bestAllowed = maxAllowedTypos(normAlt.length)
    }
  }

  if (bestDistance <= bestAllowed && bestAllowed > 0) {
    return { status: 'typo', isCorrect: true, matchedExpected: bestMatch, distance: bestDistance }
  }

  return { status: 'wrong', isCorrect: false, matchedExpected: bestMatch, distance: bestDistance }
}

/**
 * Progressive letter hint for written/cloze answers.
 * Level 1: first letter per word.
 * Level 2: ~50% of letters per word.
 * Level 3+: ~75% of letters per word.
 */
export function buildAutoHint(expected: string, revealLevel: number): string {
  const target = splitAcceptedAnswers(expected)[0] ?? expected.trim()
  if (!target) return ''

  const level = Math.max(1, Math.min(3, Math.round(revealLevel)))
  const words = target.split(/\s+/)

  return words
    .map((word) => {
      const chars = [...word]
      if (chars.length <= 1) return word
      const visibleCount =
        level === 1
          ? 1
          : level === 2
            ? Math.max(2, Math.ceil(chars.length * 0.5))
            : Math.max(2, Math.ceil(chars.length * 0.75))

      return chars
        .map((ch, idx) => {
          if (idx < visibleCount || !/[a-zA-Z0-9áéíóúñÁÉÍÓÚÑüÜ]/.test(ch)) {
            return ch
          }
          return '•'
        })
        .join('')
    })
    .join(' ')
}
