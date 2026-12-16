import { db, type Card } from './database'
import {
  DEFAULT_SPELLING_CATEGORIES,
  DEFAULT_SPELLING_WORDS
} from '@/modules/spelling/data/defaultWords'

export const DEFAULT_SETTINGS: Array<{ key: string; value: unknown }> = [
  { key: 'theme', value: 'system' },
  { key: 'sfxEnabled', value: true },
  { key: 'ttsEnabled', value: true },
  { key: 'ttsRate', value: 0.85 },
  { key: 'spellingDifficultyFilter', value: 'easy,medium,hard' },
  { key: 'spellingSessionLimit', value: 10 },
  { key: 'spellingDecayPerDay', value: 5 }
]

const WELCOME_MARKDOWN = `# Welcome to StudyHub

Your unified **offline-first personal learning studio** is ready! Everything you create or practice is saved locally in your browser's IndexedDB.

## Included Modules

1. **Flashcards** — 3D flip cards with adaptive weighted evaluation (Multiple Choice, True/False, Text, and Cloze).
2. **Spelling Bee** — 4 progressive levels from letter tiles to audio dictation.
3. **Math Practice** — Configurable arithmetic drills with integer division remainders.
4. **English Numbers** — Practice converting numbers to English words with flexible grading and voice playback.
5. **Markdown Notes** — Read and search offline study notes with math formulas and diagrams.

## Rich Markdown Demo

Inline math works with KaTeX: $E = mc^2$ and $a^2 + b^2 = c^2$.

$$
\\text{Retention Score} = \\text{clamp}(s + \\Delta, 0, 100)
$$

\`\`\`ts
export function greet(topic: string): string {
  return \`Keep practicing \${topic} every day!\`
}
\`\`\`

\`\`\`mermaid
flowchart LR
  Study["Review Notes & Cards"] --> Practice["Practice & Evaluate"]
  Practice --> Track["Track Mastery"]
  Track --> Study
\`\`\`
`

export async function seedDatabaseIfNeeded(): Promise<void> {
  // 1. Seed default settings idempotently
  for (const setting of DEFAULT_SETTINGS) {
    const existing = await db.settings.get(setting.key)
    if (!existing) {
      await db.settings.put(setting)
    }
  }

  // 2. Seed Spelling Bee categories & words if empty
  const catCount = await db.spellingCategories.count()
  if (catCount === 0) {
    await db.spellingCategories.bulkAdd(
      DEFAULT_SPELLING_CATEGORIES.map((c) => ({
        slug: c.slug,
        name: c.name,
        icon: c.icon,
        color: c.color,
        isCustom: false
      }))
    )
  }

  const wordCount = await db.spellingWords.count()
  if (wordCount === 0) {
    const now = Date.now()
    await db.spellingWords.bulkAdd(
      DEFAULT_SPELLING_WORDS.map((w) => ({
        word: w.word.toLowerCase(),
        categorySlug: w.categorySlug,
        difficulty: w.difficulty,
        isCustom: false,
        createdAt: now
      }))
    )
  }

  // 3. Seed sample Flashcard deck + Welcome note on very first launch
  const initialized = await db.settings.get('initialSeedDone')
  if (!initialized) {
    const deckCount = await db.decks.count()
    if (deckCount === 0) {
      const now = Date.now()
      const sampleDeckId = await db.decks.add({
        name: 'Web Development Fundamentals',
        description: 'Sample deck to explore 3D study mode and adaptive evaluation.',
        ttsLang: 'en-US',
        createdAt: now,
        updatedAt: now
      })

      const sampleCards: Omit<Card, 'id'>[] = [
        {
          deckId: sampleDeckId,
          front: 'What is a Progressive Web App (PWA)?',
          back: 'A web application built with modern web technologies that delivers app-like experiences and works offline.',
          score: 0,
          customTestType: 'auto',
          createdAt: now,
          timesReviewed: 0,
          timesCorrect: 0
        },
        {
          deckId: sampleDeckId,
          front: 'Which HTTP method requests data from a server without modifying it?',
          back: 'GET',
          score: 0,
          customTestType: 'auto',
          createdAt: now,
          timesReviewed: 0,
          timesCorrect: 0
        },
        {
          deckId: sampleDeckId,
          front: 'Which standard language defines the structure of web pages?',
          back: 'HTML',
          score: 0,
          customTestType: 'auto',
          createdAt: now,
          timesReviewed: 0,
          timesCorrect: 0
        },
        {
          deckId: sampleDeckId,
          front: 'Which browser storage API handles large structured datasets offline?',
          back: 'IndexedDB',
          score: 0,
          customTestType: 'auto',
          createdAt: now,
          timesReviewed: 0,
          timesCorrect: 0
        },
        {
          deckId: sampleDeckId,
          front: 'IndexedDB works completely offline inside modern browsers.',
          back: 'True',
          score: 0,
          customTestType: 'true_false',
          createdAt: now,
          timesReviewed: 0,
          timesCorrect: 0
        }
      ]

      await db.cards.bulkAdd(sampleCards)
    }

    const docCount = await db.documents.count()
    if (docCount === 0) {
      const now = Date.now()
      await db.documents.add({
        title: 'Welcome to StudyHub',
        filename: 'welcome-to-studyhub.md',
        content: WELCOME_MARKDOWN,
        createdAt: now,
        updatedAt: now
      })
    }

    await db.settings.put({ key: 'initialSeedDone', value: true })
  }
}
