export type MathOperation = 'addition' | 'subtraction' | 'multiplication' | 'division'

export interface MathExercise {
  num1: number
  num2: number
  operation: '+' | '-' | '×' | '÷'
  operationName: MathOperation
  correctAnswer: number
  remainder: number
  warning: string | null
  question: string
}

export function parseStrictInteger(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^-?\d+$/.test(trimmed)) return null
  const num = Number(trimmed)
  return Number.isSafeInteger(num) ? num : null
}

function randomWithDigits(digits: number): number {
  const clamped = Math.max(1, Math.min(5, Math.floor(digits)))
  const min = Math.pow(10, clamped - 1)
  const max = Math.pow(10, clamped) - 1
  return Math.floor(Math.random() * (max - min + 1)) + min
}

export function generateMathExercise(
  operation: MathOperation,
  digits1: number,
  digits2: number
): MathExercise {
  let num1 = randomWithDigits(digits1)
  let num2 = randomWithDigits(digits2)

  let correctAnswer = 0
  let opSymbol: '+' | '-' | '×' | '÷' = '+'
  let remainder = 0
  let warning: string | null = null

  switch (operation) {
    case 'addition':
      opSymbol = '+'
      correctAnswer = num1 + num2
      break
    case 'subtraction':
      opSymbol = '-'
      if (num1 < num2) {
        warning = 'Heads up: the result will be a negative number!'
      }
      correctAnswer = num1 - num2
      break
    case 'multiplication':
      opSymbol = '×'
      correctAnswer = num1 * num2
      break
    case 'division':
      opSymbol = '÷'
      if (num1 < num2) {
        ;[num1, num2] = [num2, num1]
      }
      correctAnswer = Math.floor(num1 / num2)
      remainder = num1 % num2
      break
  }

  return {
    num1,
    num2,
    operation: opSymbol,
    operationName: operation,
    correctAnswer,
    remainder,
    warning,
    question: `${num1} ${opSymbol} ${num2} = ?`
  }
}

export function generateMathQuiz(
  operation: MathOperation,
  count: number,
  digits1: number,
  digits2: number
): MathExercise[] {
  const safeCount = Math.max(1, Math.min(50, Math.floor(count)))
  const list: MathExercise[] = []
  for (let i = 0; i < safeCount; i++) {
    list.push(generateMathExercise(operation, digits1, digits2))
  }
  return list
}

export function gradeMathExercise(
  exercise: MathExercise,
  answerInput: string,
  remainderInput = ''
): { valid: boolean; isCorrect: boolean; parsedAnswer: number | null; parsedRemainder: number | null } {
  const parsedAnswer = parseStrictInteger(answerInput)
  if (parsedAnswer === null) {
    return { valid: false, isCorrect: false, parsedAnswer: null, parsedRemainder: null }
  }

  if (exercise.operationName === 'division') {
    const remTrimmed = remainderInput.trim()
    const parsedRem = remTrimmed === '' ? 0 : parseStrictInteger(remTrimmed)
    if (parsedRem === null || parsedRem < 0) {
      return { valid: false, isCorrect: false, parsedAnswer, parsedRemainder: null }
    }
    return {
      valid: true,
      isCorrect: parsedAnswer === exercise.correctAnswer && parsedRem === exercise.remainder,
      parsedAnswer,
      parsedRemainder: parsedRem
    }
  }

  return {
    valid: true,
    isCorrect: parsedAnswer === exercise.correctAnswer,
    parsedAnswer,
    parsedRemainder: 0
  }
}
