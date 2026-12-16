import type { Card } from '@/db/database'
import { normalizeText } from './normalizer'

export type ResolvedTestType = 'multiple_choice' | 'text' | 'cloze' | 'true_false'

export interface MultipleChoicePayload {
  type: 'multiple_choice'
  options: string[]
  correctAnswer: string
}

export interface TextPayload {
  type: 'text'
  expectedAnswer: string
}

export interface ClozePayload {
  type: 'cloze'
  originalAnswer: string
  maskedText: string
  blanks: Array<{
    id: number
    expectedWord: string
  }>
}

export interface TrueFalsePayload {
  type: 'true_false'
  correctAnswer: 'True' | 'False'
}

export type EvaluationQuestion =
  | MultipleChoicePayload
  | TextPayload
  | ClozePayload
  | TrueFalsePayload

export function normalizeTrueFalseAnswer(value: string): 'True' | 'False' {
  const norm = normalizeText(value)
  if (['true', 't', 'yes', '1', 'verdadero', 'v', 'si'].includes(norm)) {
    return 'True'
  }
  if (['false', 'f', 'no', '0', 'falso'].includes(norm)) {
    return 'False'
  }
  return norm.startsWith('t') || norm.startsWith('v') ? 'True' : 'False'
}

function buildExplicitMultipleChoiceOptions(card: Card): string[] {
  if (!card.options || card.options.length === 0) return []

  const correct = card.back.trim()
  const normCorrect = normalizeText(correct)
  const seen = new Set<string>()
  const result: string[] = []

  for (const rawOpt of card.options) {
    const trimmed = rawOpt.trim()
    if (!trimmed) continue
    const norm = normalizeText(trimmed)
    if (!seen.has(norm)) {
      seen.add(norm)
      result.push(trimmed)
    }
  }

  if (correct && !seen.has(normCorrect)) {
    result.push(correct)
  }

  return result
}

const STOP_WORDS = new Set([
  // English stop words
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'with', 'that', 'this', 'have', 'from', 'they',
  'will', 'would', 'there', 'their', 'what', 'about', 'which', 'when', 'make',
  'like', 'time', 'just', 'know', 'take', 'into', 'year', 'your', 'some', 'could',
  'them', 'than', 'then', 'look', 'only', 'come', 'over', 'also', 'after', 'used',
  // Spanish stop words (legacy compatibility)
  'de', 'la', 'el', 'en', 'y', 'a', 'los', 'del', 'se', 'las', 'por', 'un',
  'para', 'con', 'no', 'una', 'su', 'al', 'lo', 'como', 'mas', 'pero', 'sus',
  'le', 'ya', 'o', 'este', 'si', 'porque', 'esta', 'son', 'entre', 'cuando',
  'muy', 'sin', 'sobre', 'tambien', 'me', 'hasta', 'hay', 'donde', 'quien',
  'desde', 'todo', 'nos', 'durante', 'todos', 'uno', 'les', 'ni', 'contra',
  'otros', 'ese', 'eso', 'ante', 'ellos', 'e', 'esto', 'mi', 'antes', 'algunos',
  'que', 'es'
])

function getDistinctOtherAnswers(card: Card, pool: Card[]): string[] {
  const normCurrent = normalizeText(card.back)
  const set = new Set<string>()
  for (const other of pool) {
    if (other.id !== card.id) {
      const trimmed = other.back.trim()
      if (trimmed && normalizeText(trimmed) !== normCurrent) {
        set.add(trimmed)
      }
    }
  }
  return Array.from(set)
}

export function determineTestType(card: Card, pool: Card[]): ResolvedTestType {
  if (card.customTestType && card.customTestType !== 'auto') {
    if (card.customTestType === 'true_false') {
      return 'true_false'
    }
    if (card.customTestType === 'multiple_choice') {
      const explicitOptions = buildExplicitMultipleChoiceOptions(card)
      if (explicitOptions.length >= 2) {
        return 'multiple_choice'
      }
      const distinctOtherAnswers = getDistinctOtherAnswers(card, pool)
      if (distinctOtherAnswers.length >= 3) {
        return 'multiple_choice'
      }
      return 'text'
    }
    return card.customTestType
  }

  const answer = card.back.trim()
  const wordCount = answer.split(/\s+/).filter(Boolean).length
  const charCount = answer.length

  if (wordCount >= 9 || charCount >= 55) {
    return 'cloze'
  }

  if (wordCount <= 4 && charCount <= 35) {
    const distractors = getDistinctOtherAnswers(card, pool)
    if (distractors.length >= 3) {
      return 'multiple_choice'
    }
  }

  return 'text'
}

export function buildEvaluationQuestion(card: Card, pool: Card[]): EvaluationQuestion {
  const testType = determineTestType(card, pool)

  if (testType === 'true_false') {
    return {
      type: 'true_false',
      correctAnswer: normalizeTrueFalseAnswer(card.back)
    }
  }

  if (testType === 'multiple_choice') {
    const explicitOptions = buildExplicitMultipleChoiceOptions(card)
    if (explicitOptions.length >= 2) {
      const shuffled = [...explicitOptions].sort(() => Math.random() - 0.5)
      return {
        type: 'multiple_choice',
        options: shuffled,
        correctAnswer: card.back.trim()
      }
    }

    const otherAnswers = getDistinctOtherAnswers(card, pool)
    const shuffledOthers = [...otherAnswers].sort(() => Math.random() - 0.5)
    const distractors = shuffledOthers.slice(0, 3)
    const allOptions = [...distractors, card.back.trim()].sort(() => Math.random() - 0.5)

    return {
      type: 'multiple_choice',
      options: allOptions,
      correctAnswer: card.back.trim()
    }
  }

  if (testType === 'cloze') {
    return buildClozeQuestion(card.back.trim())
  }

  return {
    type: 'text',
    expectedAnswer: card.back.trim()
  }
}

export function buildClozeQuestion(answerText: string): ClozePayload {
  const words = answerText.split(/(\s+|[.,;:?!()[\]"'])/)
  const candidates: number[] = []

  for (let i = 0; i < words.length; i++) {
    const cleanWord = normalizeText(words[i])
    if (
      cleanWord.length >= 4 &&
      /^[a-zA-ZáéíóúñÁÉÍÓÚÑ]+$/.test(cleanWord) &&
      !STOP_WORDS.has(cleanWord)
    ) {
      candidates.push(i)
    }
  }

  if (candidates.length === 0) {
    for (let i = 0; i < words.length; i++) {
      const cleanWord = normalizeText(words[i])
      if (cleanWord.length >= 3 && /^[a-zA-ZáéíóúñÁÉÍÓÚÑ]+$/.test(cleanWord)) {
        candidates.push(i)
      }
    }
  }

  const numToMask = Math.min(2, Math.max(1, Math.floor(candidates.length / 3)))
  const shuffledCandidates = [...candidates].sort(() => Math.random() - 0.5)
  const chosenIndices = new Set(shuffledCandidates.slice(0, numToMask))

  const blanks: Array<{ id: number; expectedWord: string }> = []
  let blankCounter = 0

  const maskedWords = words.map((chunk, index) => {
    if (chosenIndices.has(index)) {
      blankCounter++
      blanks.push({
        id: blankCounter,
        expectedWord: chunk
      })
      return `[_____ #${blankCounter}_____]`
    }
    return chunk
  })

  if (blanks.length === 0 && words.length > 0) {
    const lastWordIdx = words.length - 1
    blanks.push({ id: 1, expectedWord: words[lastWordIdx] })
    maskedWords[lastWordIdx] = '[_____ #1_____]'
  }

  return {
    type: 'cloze',
    originalAnswer: answerText,
    maskedText: maskedWords.join(''),
    blanks
  }
}
