import type { Card } from '@/db/database'
import { normalizeText, splitAcceptedAnswers } from './normalizer'

export const MAX_TEXT_ANSWER_WORDS = 3

export type ResolvedTestType = 'multiple_choice' | 'text' | 'cloze' | 'true_false'
export type StudyDirection = 'front_to_back' | 'back_to_front' | 'mixed'
export type ResolvedDirection = 'front_to_back' | 'back_to_front'

export interface MultipleChoicePayload {
  type: 'multiple_choice'
  options: string[]
  correctAnswer: string
  promptText: string
  direction: ResolvedDirection
}

export interface TextPayload {
  type: 'text'
  expectedAnswer: string
  promptText: string
  direction: ResolvedDirection
}

export interface ClozePayload {
  type: 'cloze'
  originalAnswer: string
  maskedText: string
  blanks: Array<{
    id: number
    expectedWord: string
  }>
  promptText?: string
  direction?: ResolvedDirection
}

export interface TrueFalsePayload {
  type: 'true_false'
  correctAnswer: 'True' | 'False'
  promptText: string
  direction: ResolvedDirection
}

export type EvaluationQuestion =
  | MultipleChoicePayload
  | TextPayload
  | ClozePayload
  | TrueFalsePayload

export function resolveCardDirection(direction: StudyDirection): ResolvedDirection {
  if (direction === 'mixed') {
    return Math.random() < 0.5 ? 'front_to_back' : 'back_to_front'
  }
  return direction
}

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

function getEffectiveDirection(card: Card, requested: ResolvedDirection): ResolvedDirection {
  // True/False cards and cards with explicit custom distractors are authored front->back.
  if (card.customTestType === 'true_false') return 'front_to_back'
  if (
    card.customTestType === 'multiple_choice' &&
    card.options &&
    card.options.length > 0
  ) {
    return 'front_to_back'
  }
  return requested
}

function getDistinctOtherSides(
  card: Card,
  pool: Card[],
  side: 'front' | 'back'
): string[] {
  const currentText = side === 'front' ? card.front : card.back
  const normCurrent = normalizeText(currentText)
  const set = new Set<string>()
  for (const other of pool) {
    if (other.id !== card.id) {
      const trimmed = (side === 'front' ? other.front : other.back).trim()
      if (trimmed && normalizeText(trimmed) !== normCurrent) {
        set.add(trimmed)
      }
    }
  }
  return Array.from(set)
}

export function getAnswerWordCount(answer: string): number {
  const primary = splitAcceptedAnswers(answer)[0] ?? answer.trim()
  if (!primary) return 0
  return primary.split(/\s+/).filter(Boolean).length
}

export function isShortTextAnswer(answer: string): boolean {
  const primary = splitAcceptedAnswers(answer)[0] ?? answer.trim()
  const wordCount = primary ? primary.split(/\s+/).filter(Boolean).length : 0
  return wordCount >= 1 && wordCount <= MAX_TEXT_ANSWER_WORDS && primary.length < 55
}

export function determineTestType(
  card: Card,
  pool: Card[],
  direction: ResolvedDirection = 'front_to_back',
  preferWritten = false
): ResolvedTestType {
  const effectiveDir = getEffectiveDirection(card, direction)
  const answerSide: 'front' | 'back' = effectiveDir === 'back_to_front' ? 'front' : 'back'
  const answer = (answerSide === 'front' ? card.front : card.back).trim()

  if (preferWritten && card.customTestType !== 'true_false') {
    return isShortTextAnswer(answer) ? 'text' : 'cloze'
  }

  if (card.customTestType && card.customTestType !== 'auto') {
    if (card.customTestType === 'true_false') {
      return 'true_false'
    }
    if (card.customTestType === 'multiple_choice') {
      if (effectiveDir === 'front_to_back') {
        const explicitOptions = buildExplicitMultipleChoiceOptions(card)
        if (explicitOptions.length >= 2) {
          return 'multiple_choice'
        }
      }
      const distinctOtherAnswers = getDistinctOtherSides(card, pool, answerSide)
      if (distinctOtherAnswers.length >= 3) {
        return 'multiple_choice'
      }
      return isShortTextAnswer(answer) ? 'text' : 'cloze'
    }
    if (card.customTestType === 'text') {
      return isShortTextAnswer(answer) ? 'text' : 'cloze'
    }
    return card.customTestType
  }

  const primaryAnswer = splitAcceptedAnswers(answer)[0] ?? answer
  const wordCount = primaryAnswer ? primaryAnswer.split(/\s+/).filter(Boolean).length : 0
  const charCount = primaryAnswer.length

  if (wordCount > MAX_TEXT_ANSWER_WORDS || charCount >= 55) {
    return 'cloze'
  }

  if (wordCount <= MAX_TEXT_ANSWER_WORDS && charCount <= 35) {
    const distractors = getDistinctOtherSides(card, pool, answerSide)
    if (distractors.length >= 3) {
      return 'multiple_choice'
    }
  }

  return 'text'
}

export function buildEvaluationQuestion(
  card: Card,
  pool: Card[],
  options: { direction?: ResolvedDirection; preferWritten?: boolean } = {}
): EvaluationQuestion {
  const requestedDir = options.direction ?? 'front_to_back'
  const effectiveDir = getEffectiveDirection(card, requestedDir)
  const promptText = (effectiveDir === 'back_to_front' ? card.back : card.front).trim()
  const answerSide: 'front' | 'back' = effectiveDir === 'back_to_front' ? 'front' : 'back'
  const expectedText = (answerSide === 'front' ? card.front : card.back).trim()

  const testType = determineTestType(card, pool, effectiveDir, options.preferWritten)

  if (testType === 'true_false') {
    return {
      type: 'true_false',
      correctAnswer: normalizeTrueFalseAnswer(card.back),
      promptText: card.front.trim(),
      direction: 'front_to_back'
    }
  }

  if (testType === 'multiple_choice') {
    if (effectiveDir === 'front_to_back') {
      const explicitOptions = buildExplicitMultipleChoiceOptions(card)
      if (explicitOptions.length >= 2) {
        const shuffled = [...explicitOptions].sort(() => Math.random() - 0.5)
        return {
          type: 'multiple_choice',
          options: shuffled,
          correctAnswer: expectedText,
          promptText,
          direction: effectiveDir
        }
      }
    }

    const otherAnswers = getDistinctOtherSides(card, pool, answerSide)
    const shuffledOthers = [...otherAnswers].sort(() => Math.random() - 0.5)
    const distractors = shuffledOthers.slice(0, 3)
    const allOptions = [...distractors, expectedText].sort(() => Math.random() - 0.5)

    return {
      type: 'multiple_choice',
      options: allOptions,
      correctAnswer: expectedText,
      promptText,
      direction: effectiveDir
    }
  }

  if (testType === 'cloze') {
    const cloze = buildClozeQuestion(expectedText)
    return {
      ...cloze,
      promptText,
      direction: effectiveDir
    }
  }

  return {
    type: 'text',
    expectedAnswer: expectedText,
    promptText,
    direction: effectiveDir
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
