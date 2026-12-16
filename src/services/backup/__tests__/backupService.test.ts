import { describe, expect, it } from 'vitest'
import { mapLegacySpellingBeeData } from '../backupService'

describe('backupService legacy mapping', () => {
  it('maps legacy spelling-bee data.json tables to StudyHub schema', () => {
    const mapped = mapLegacySpellingBeeData({
      version: 1,
      tables: {
        categorias: [{ id_cat: 'animals', name: 'Animals', icon: '🐾', color: '#ec4899', isCustom: true }],
        diccionario_palabras: [
          { word: 'Elephant', category: 'animals', difficulty: 'hard', isCustom: true, createdAt: '2026-01-01T00:00:00Z' }
        ],
        progreso_usuario: [
          { word: 'Elephant', category: 'animals', sublevel: 2, score: 80, lastPracticedAt: '2026-01-02T00:00:00Z' }
        ]
      }
    })

    expect(mapped.categories[0].slug).toBe('animals')
    expect(mapped.words[0].word).toBe('elephant')
    expect(mapped.words[0].categorySlug).toBe('animals')
    expect(mapped.progress[0].score).toBe(80)
    expect(mapped.progress[0].sublevel).toBe(2)
  })
})
