import { describe, expect, it } from 'vitest'
import { generateMathExercise, gradeMathExercise, parseStrictInteger } from '../mathGenerator'

describe('mathGenerator', () => {
  it('parses strict integers and rejects partial numeric strings', () => {
    expect(parseStrictInteger('42')).toBe(42)
    expect(parseStrictInteger('-15')).toBe(-15)
    expect(parseStrictInteger('12abc')).toBeNull()
    expect(parseStrictInteger('3.14')).toBeNull()
    expect(parseStrictInteger('')).toBeNull()
  })

  it('always swaps division operands when num1 < num2 so quotient >= 1', () => {
    for (let i = 0; i < 40; i++) {
      const ex = generateMathExercise('division', 1, 1)
      expect(ex.num1).toBeGreaterThanOrEqual(ex.num2)
      expect(ex.correctAnswer).toBeGreaterThanOrEqual(1)
      expect(ex.num1).toBe(ex.correctAnswer * ex.num2 + ex.remainder)
    }
  })

  it('grades division with quotient and remainder accurately', () => {
    const ex = {
      num1: 17,
      num2: 5,
      operation: '÷' as const,
      operationName: 'division' as const,
      correctAnswer: 3,
      remainder: 2,
      warning: null,
      question: '17 ÷ 5 = ?'
    }
    expect(gradeMathExercise(ex, '3', '2').isCorrect).toBe(true)
    expect(gradeMathExercise(ex, '3', '1').isCorrect).toBe(false)
    expect(gradeMathExercise(ex, '3abc', '2').valid).toBe(false)
  })
})
