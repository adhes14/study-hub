import { describe, expect, it } from 'vitest'
import type { Card } from '@/db/database'
import { getCardWeight, selectNextCard } from '../scheduler'
import { calculateNewScore } from '../scoring'
import { checkAnswer, normalizeText } from '../normalizer'
import { buildClozeQuestion, buildEvaluationQuestion, normalizeTrueFalseAnswer } from '../evaluator'
import { exportDeckToCSV, parseCSV, parseJSON } from '../io'

const makeCard = (overrides: Partial<Card>): Card => ({
  id: 1,
  deckId: 1,
  front: 'Question',
  back: 'Answer',
  score: 0,
  customTestType: 'auto',
  createdAt: 1000,
  timesReviewed: 0,
  timesCorrect: 0,
  ...overrides
})

describe('flashcards core', () => {
  it('computes adaptive weights and avoids repeating previous card', () => {
    expect(getCardWeight(0)).toBe(105)
    expect(getCardWeight(100)).toBe(5)
    const cards = [makeCard({ id: 1, score: 100 }), makeCard({ id: 2, score: 0 })]
    const next = selectNextCard(cards, 1)
    expect(next?.id).toBe(2)
  })

  it('bounds scores between 0 and 100', () => {
    expect(calculateNewScore(98, true)).toBe(100)
    expect(calculateNewScore(2, false)).toBe(0)
    expect(calculateNewScore(50, true)).toBe(55)
    expect(calculateNewScore(50, false)).toBe(47)
  })

  it('normalizes accents, whitespace, and surrounding punctuation', () => {
    expect(normalizeText('  ¿Qué   tal?!  ')).toBe('que tal')
    expect(checkAnswer('  árbol ', 'arbol.')).toBe(true)
    expect(checkAnswer('wrong', 'right')).toBe(false)
  })

  it('normalizes bilingual True/False values to canonical English', () => {
    expect(normalizeTrueFalseAnswer('Verdadero')).toBe('True')
    expect(normalizeTrueFalseAnswer('si')).toBe('True')
    expect(normalizeTrueFalseAnswer('Falso')).toBe('False')
    expect(normalizeTrueFalseAnswer('0')).toBe('False')
  })

  it('builds cloze questions masking significant non-stopwords', () => {
    const cloze = buildClozeQuestion(
      'IndexedDB is a browser database for storing structured data offline'
    )
    expect(cloze.type).toBe('cloze')
    expect(cloze.blanks.length).toBeGreaterThanOrEqual(1)
    expect(cloze.maskedText).toContain('[_____ #1_____]')
  })

  it('parses CSV and legacy JSON exports cleanly', () => {
    const csv = 'Frente,Reverso,Puntuacion,Tipo\n"Capital of France",Paris,20,text\n"Sky is blue",Verdadero,0,true_false'
    const parsed = parseCSV(csv)
    expect(parsed).toHaveLength(2)
    expect(parsed[0].back).toBe('Paris')
    expect(parsed[1].back).toBe('True')
    expect(parsed[1].customTestType).toBe('true_false')

    const exportedCsv = exportDeckToCSV([makeCard({ front: 'Q1', back: 'A1', score: 45 })])
    expect(exportedCsv).toContain('Front,Back,Score,Type,Options')

    const legacyJson = parseJSON(
      JSON.stringify({
        version: 1,
        decks: [{ name: 'Legacy', cards: [{ front: 'Test?', back: 'Falso', customTestType: 'vf' }] }]
      })
    )
    expect(legacyJson.decks[0].cards[0].back).toBe('False')
    expect(legacyJson.decks[0].cards[0].customTestType).toBe('true_false')
  })

  it('supports explicit multiple choice options', () => {
    const card = makeCard({
      front: 'HTTP safe read method',
      back: 'GET',
      customTestType: 'multiple_choice',
      options: ['POST', 'DELETE']
    })
    const q = buildEvaluationQuestion(card, [card])
    expect(q.type).toBe('multiple_choice')
    if (q.type === 'multiple_choice') {
      expect(q.options).toContain('GET')
      expect(q.options).toContain('POST')
      expect(q.options).toContain('DELETE')
    }
  })
})
