import { describe, expect, it } from 'vitest'
import type { ParsedBackup } from '@/services/backup/backupService'
import { mergeStudyHubBackups } from '../syncMerge'

function backup(partial: Partial<ParsedBackup['payload']['tables']>, exportedAt: string, audio: ParsedBackup['audioRecords'] = []): ParsedBackup {
  return {
    payload: {
      app: 'study-hub',
      version: 1,
      exportedAt,
      tables: {
        decks: [],
        cards: [],
        documents: [],
        spellingCategories: [],
        spellingWords: [],
        spellingProgress: [],
        practiceHistory: [],
        settings: [],
        audioCache: [],
        ...partial
      }
    },
    audioRecords: audio
  }
}

const card = (id: number, deckId: number, front: string, reviewed: number) => ({
  id,
  deckId,
  front,
  back: 'b',
  score: 0,
  createdAt: 1,
  timesReviewed: reviewed,
  timesCorrect: 0
})

describe('mergeStudyHubBackups', () => {
  it('merges decks by name, remaps card deck ids and keeps most-reviewed card', () => {
    const local = backup(
      {
        decks: [{ id: 5, name: 'Spanish', createdAt: 1, updatedAt: 10 }],
        cards: [card(1, 5, 'hola', 2), card(2, 5, 'local-only', 0)]
      },
      '2026-01-01T00:00:00Z'
    )
    const remote = backup(
      {
        decks: [
          { id: 1, name: ' spanish ', createdAt: 1, updatedAt: 20 },
          { id: 2, name: 'Math', createdAt: 1, updatedAt: 1 }
        ],
        cards: [card(1, 1, 'HOLA', 7), card(2, 2, 'x', 1)]
      },
      '2026-01-02T00:00:00Z'
    )
    const m = mergeStudyHubBackups(local, remote).payload.tables
    expect(m.decks).toHaveLength(2)
    expect(m.cards).toHaveLength(3)
    const spanish = m.decks.find((d) => d.name.trim().toLowerCase() === 'spanish')!
    expect(spanish.updatedAt).toBe(20)
    const hola = m.cards.find((c) => c.front.toLowerCase() === 'hola')!
    expect(hola.timesReviewed).toBe(7)
    expect(hola.deckId).toBe(spanish.id)
    const math = m.decks.find((d) => d.name === 'Math')!
    expect(m.cards.find((c) => c.front === 'x')!.deckId).toBe(math.id)
  })

  it('keeps newest note, newest progress, dedupes history and prefers ready audio', () => {
    const local = backup(
      {
        documents: [{ id: 1, title: 'A', filename: 'a.md', content: 'old', createdAt: 1, updatedAt: 1 }],
        spellingProgress: [{ id: 1, word: 'Cat', categorySlug: 'a', sublevel: 1, score: 90, lastPracticedAt: 1 }],
        practiceHistory: [{ id: 1, module: 'math', subtype: 'add', total: 5, correct: 4, accuracy: 80, timestamp: 100 }]
      },
      '2026-01-01T00:00:00Z',
      [{ text: 'cat', lang: 'en', voiceName: null, format: null, blob: null, status: 'failed', createdAt: 1, lastPlayedAt: null }]
    )
    const remote = backup(
      {
        documents: [{ id: 9, title: 'A', filename: 'a.md', content: 'new', createdAt: 1, updatedAt: 5 }],
        spellingProgress: [{ id: 3, word: 'cat', categorySlug: 'a', sublevel: 1, score: 40, lastPracticedAt: 50 }],
        practiceHistory: [
          { id: 4, module: 'math', subtype: 'add', total: 5, correct: 4, accuracy: 80, timestamp: 100 },
          { id: 5, module: 'math', subtype: 'add', total: 5, correct: 5, accuracy: 100, timestamp: 50 }
        ]
      },
      '2026-01-02T00:00:00Z',
      [{ text: 'cat', lang: 'en', voiceName: null, format: null, blob: new Blob(['x']), status: 'ready', createdAt: 1, lastPlayedAt: null }]
    )
    const merged = mergeStudyHubBackups(local, remote)
    const t = merged.payload.tables
    expect(t.documents).toHaveLength(1)
    expect(t.documents[0].content).toBe('new')
    expect(t.spellingProgress[0].lastPracticedAt).toBe(50)
    expect(t.practiceHistory.map((h) => h.timestamp)).toEqual([50, 100])
    expect(merged.audioRecords).toHaveLength(1)
    expect(merged.audioRecords[0].status).toBe('ready')
  })

  it('never carries local-only settings', () => {
    const local = backup({ settings: [{ key: 'googleTtsApiKey', value: 'secret' }, { key: 'theme', value: 'dark' }] }, '2026-01-01T00:00:00Z')
    const remote = backup({ settings: [{ key: 'theme', value: 'light' }] }, '2026-01-02T00:00:00Z')
    const s = mergeStudyHubBackups(local, remote).payload.tables.settings
    expect(s).toEqual([{ key: 'theme', value: 'light' }])
  })
})
