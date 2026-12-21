import { describe, expect, it } from 'vitest'
import type { Card } from '@/db/database'
import {
  buildEvaluationQueue,
  getCardWeight,
  getDueCards,
  getUniqueTags,
  isCardDue,
  selectNextCard
} from '../scheduler'
import {
  calculateNewScore,
  calculateSm2Update,
  DAY_MS,
  determineReviewQuality,
  formatIntervalLabel
} from '../scoring'
import {
  buildAutoHint,
  checkAnswer,
  evaluateTextAnswer,
  normalizeText,
  splitAcceptedAnswers
} from '../normalizer'
import {
  buildClozeQuestion,
  buildEvaluationQuestion,
  determineTestType,
  getAnswerWordCount,
  isShortTextAnswer,
  normalizeTrueFalseAnswer
} from '../evaluator'
import { exportDeckToCSV, exportToJSON, parseCSV, parseJSON, parseTagsInput } from '../io'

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

  it('bounds legacy scores between 0 and 100', () => {
    expect(calculateNewScore(98, true)).toBe(100)
    expect(calculateNewScore(2, false)).toBe(0)
    expect(calculateNewScore(50, true)).toBe(55)
    expect(calculateNewScore(50, false)).toBe(47)
  })

  it('runs SM-2 adapted intervals, ease factors, and smart quality determination', () => {
    const now = new Date('2026-12-18T12:00:00Z').getTime()
    const card = makeCard({ id: 1, score: 0, repetitions: 0, intervalDays: 0, easeFactor: 2.5 })

    const q1 = determineReviewQuality({ isCorrect: true, isWritten: true, isExact: true, responseMs: 3000 })
    expect(q1).toBe('easy')
    expect(determineReviewQuality({ isCorrect: true, usedHint: true })).toBe('hard')
    expect(determineReviewQuality({ isCorrect: true, isRetry: true })).toBe('hard')
    expect(determineReviewQuality({ isCorrect: false })).toBe('again')

    const step1 = calculateSm2Update(card, 'good', now)
    expect(step1.intervalDays).toBe(1)
    expect(step1.repetitions).toBe(1)
    expect(step1.nextReviewAt).toBe(now + DAY_MS)
    expect(step1.score).toBe(25)

    const step2 = calculateSm2Update({ ...card, ...step1 }, 'good', now + DAY_MS)
    expect(step2.intervalDays).toBe(6)
    expect(step2.repetitions).toBe(2)
    expect(step2.score).toBeGreaterThan(step1.score)

    const lapse = calculateSm2Update({ ...card, ...step2 }, 'again', now + 7 * DAY_MS)
    expect(lapse.intervalDays).toBe(0)
    expect(lapse.repetitions).toBe(0)
    expect(lapse.lapses).toBe(1)
    expect(lapse.easeFactor).toBe(2.3)

    expect(formatIntervalLabel(0)).toBe('Now')
    expect(formatIntervalLabel(1)).toBe('1d')
    expect(formatIntervalLabel(6)).toBe('6d')
    expect(formatIntervalLabel(60)).toBe('2mo')
  })

  it('builds due-today SRS queues and supports tag filtering', () => {
    const now = new Date('2026-12-18T12:00:00Z').getTime()
    const overdue = makeCard({ id: 1, nextReviewAt: now - DAY_MS, timesReviewed: 2, score: 30, tags: ['verbs'] })
    const future = makeCard({ id: 2, nextReviewAt: now + 5 * DAY_MS, timesReviewed: 2, score: 60, tags: ['nouns'] })
    const fresh = makeCard({ id: 3, createdAt: 2000, tags: ['verbs', 'travel'] })

    expect(isCardDue(overdue, now)).toBe(true)
    expect(isCardDue(future, now)).toBe(false)
    expect(isCardDue(fresh, now)).toBe(true)

    expect(getDueCards([overdue, future, fresh], now).map((c) => c.id)).toEqual([1, 3])
    expect(getUniqueTags([overdue, future, fresh])).toEqual(['nouns', 'travel', 'verbs'])

    const queue = buildEvaluationQueue([overdue, future, fresh], {
      limit: 'all_due',
      mode: 'srs',
      tags: ['verbs'],
      now
    })
    expect(queue.map((c) => c.id)).toEqual([1, 3])
  })

  it('normalizes accents, whitespace, surrounding punctuation, synonyms, and typos', () => {
    expect(normalizeText('  ¿Qué   tal?!  ')).toBe('que tal')
    expect(checkAnswer('  árbol ', 'arbol.')).toBe(true)
    expect(checkAnswer('wrong', 'right')).toBe(false)

    // Multiple valid answers without breaking unspaced slashes like TCP/IP
    expect(splitAcceptedAnswers('auto / coche; vehículo')).toEqual(['auto', 'coche', 'vehículo'])
    expect(splitAcceptedAnswers('TCP/IP')).toEqual(['TCP/IP'])
    expect(evaluateTextAnswer('coche', 'auto / coche').status).toBe('exact')

    // Typo tolerance on longer words, strict on <= 3 chars
    const typoRes = evaluateTextAnswer('javascrpt', 'javascript')
    expect(typoRes.status).toBe('typo')
    expect(typoRes.isCorrect).toBe(true)
    expect(evaluateTextAnswer('PUT', 'GET').isCorrect).toBe(false)

    // Progressive hints
    expect(buildAutoHint('hello world', 1)).toBe('h•••• w••••')
    expect(buildAutoHint('hello', 2)).toBe('hel••')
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

  it('supports bidirectional evaluation questions and written listening preference', () => {
    const c1 = makeCard({ id: 1, front: 'Hello', back: 'Hola' })
    const c2 = makeCard({ id: 2, front: 'Goodbye', back: 'Adios' })
    const c3 = makeCard({ id: 3, front: 'Please', back: 'Por favor' })
    const c4 = makeCard({ id: 4, front: 'Thanks', back: 'Gracias' })

    const reversed = buildEvaluationQuestion(c1, [c1, c2, c3, c4], { direction: 'back_to_front' })
    expect(reversed.type).toBe('multiple_choice')
    expect(reversed.promptText).toBe('Hola')
    if (reversed.type === 'multiple_choice') {
      expect(reversed.correctAnswer).toBe('Hello')
      expect(reversed.options).toContain('Hello')
    }

    const listening = buildEvaluationQuestion(c1, [c1, c2, c3, c4], {
      direction: 'front_to_back',
      preferWritten: true
    })
    expect(listening.type).toBe('text')
  })

  it('parses and exports enriched CSV and JSON fields cleanly', () => {
    expect(parseTagsInput('verbs, travel, Verbs | exam')).toEqual(['verbs', 'travel', 'exam'])

    const csv =
      'Front,Back,Score,Type,Options,Notes,Hint,Tags\n' +
      '"Capital of France",Paris,20,text,,"City of Light","Starts with P",geo|europe\n' +
      '"Sky is blue",Verdadero,0,true_false,,,'
    const parsed = parseCSV(csv)
    expect(parsed).toHaveLength(2)
    expect(parsed[0].back).toBe('Paris')
    expect(parsed[0].notes).toBe('City of Light')
    expect(parsed[0].hint).toBe('Starts with P')
    expect(parsed[0].tags).toEqual(['geo', 'europe'])
    expect(parsed[1].back).toBe('True')
    expect(parsed[1].customTestType).toBe('true_false')

    const exportedCsv = exportDeckToCSV([
      makeCard({ front: 'Q1', back: 'A1', score: 45, notes: 'Note', hint: 'Hint', tags: ['t1', 't2'] })
    ])
    expect(exportedCsv).toContain('Front,Back,Score,Type,Options,Notes,Hint,Tags')
    expect(exportedCsv).toContain('t1|t2')

    const jsonStr = exportToJSON([
      {
        deck: {
          name: 'Vocab',
          frontTtsLang: 'en-US',
          backTtsLang: 'es-ES',
          autoPlayTts: true,
          createdAt: 1,
          updatedAt: 2
        },
        cards: [
          makeCard({
            front: 'Book',
            back: 'Libro',
            notes: 'Un libro rojo',
            hint: 'Starts with L',
            tags: ['noun'],
            intervalDays: 6,
            repetitions: 2,
            easeFactor: 2.5
          })
        ]
      }
    ])
    const reParsed = parseJSON(jsonStr)
    expect(reParsed.decks[0].frontTtsLang).toBe('en-US')
    expect(reParsed.decks[0].backTtsLang).toBe('es-ES')
    expect(reParsed.decks[0].autoPlayTts).toBe(true)
    expect(reParsed.decks[0].cards[0].notes).toBe('Un libro rojo')
    expect(reParsed.decks[0].cards[0].hint).toBe('Starts with L')
    expect(reParsed.decks[0].cards[0].tags).toEqual(['noun'])
    expect(reParsed.decks[0].cards[0].intervalDays).toBe(6)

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

  it('enforces max 3 words for text test type and falls back to cloze for longer answers', () => {
    expect(getAnswerWordCount('GET')).toBe(1)
    expect(getAnswerWordCount('car / automobile')).toBe(1)
    expect(getAnswerWordCount('get up / wake up')).toBe(2)
    expect(getAnswerWordCount('one two three')).toBe(3)
    expect(getAnswerWordCount('one two three four')).toBe(4)

    expect(isShortTextAnswer('car / automobile / vehicle / auto / sedan / coupe / ride')).toBe(true)
    expect(isShortTextAnswer('one two three')).toBe(true)
    expect(isShortTextAnswer('one two three four')).toBe(false)

    // Explicit text: <= 3 words stays text, >= 4 words switches to cloze
    const shortText = makeCard({ id: 1, front: 'Car', back: 'car / automobile', customTestType: 'text' })
    const threeWordText = makeCard({ id: 2, front: 'Phrase', back: 'read only access', customTestType: 'text' })
    const longText = makeCard({
      id: 3,
      front: 'What does GET do?',
      back: 'Requests data without modifying',
      customTestType: 'text'
    })
    expect(determineTestType(shortText, [shortText])).toBe('text')
    expect(determineTestType(threeWordText, [threeWordText])).toBe('text')
    expect(determineTestType(longText, [longText])).toBe('cloze')

    // Auto mode: >= 4 words switches to cloze; 1-3 words without enough distractors stays text
    const fourWordAuto = makeCard({ id: 4, front: 'Q', back: 'one two three four', customTestType: 'auto' })
    expect(determineTestType(fourWordAuto, [fourWordAuto])).toBe('cloze')

    // Listening mode (preferWritten): >= 4 words switches to cloze
    expect(determineTestType(fourWordAuto, [fourWordAuto], 'front_to_back', true)).toBe('cloze')
    expect(determineTestType(threeWordText, [threeWordText], 'front_to_back', true)).toBe('text')

    // MC fallback with insufficient distractors: >= 4 words switches to cloze
    const longMcFallback = makeCard({
      id: 5,
      front: 'Q',
      back: 'one two three four',
      customTestType: 'multiple_choice'
    })
    expect(determineTestType(longMcFallback, [longMcFallback])).toBe('cloze')
  })
})
