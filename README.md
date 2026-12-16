# StudyHub

An installable, offline-first **Personal Learning Studio PWA** built with Vue 3, TypeScript, Pinia, Vue Router, Dexie (IndexedDB), and `vite-plugin-pwa`. StudyHub unifies the core engines and best features from `flascards`, `spelling-bee`, and `learnKids` into a single responsive web app.

## Modules

- **Dashboard**: Study streak tracking, daily practice KPIs, 7-day activity chart, and quick-launch module cards.
- **Flashcards**: Deck & card CRUD, 3D flip Study Mode (keyboard shortcuts + TTS playback), weighted adaptive Evaluation Mode (Multiple Choice, True/False, Written, Cloze), and CSV/TSV/JSON import & export.
- **Spelling Bee**: 4 progressive levels (Letter Tiles, Tiles + Distractors, Hear & Write, Letter-by-Letter Dictation), mastery scoring with daily decay, missed-word retry rounds, batch word wizard with automatic difficulty classification, and collision-free progress matrix.
- **Math Practice**: Configurable arithmetic drills (`+`, `−`, `×`, `÷` with quotient & remainder), strict integer validation, instant or end-of-quiz feedback, and persistent history.
- **English Numbers**: Practice reading, listening, and writing numbers (`0–999,999`) in English words with flexible grading (optional hyphens and `"and"`).
- **Markdown Notes**: Lazy-loaded offline `.md` library featuring GFM, KaTeX math, syntax-highlighted code blocks, theme-synced Mermaid diagrams, and in-document search.
- **Settings & Unified Backup**: Light/Dark/System themes, shared 3-tier offline Audio/TTS engine (optional Google Cloud TTS cache + browser `SpeechSynthesis` + static letter MP3s + Web Audio SFX), full `.zip` backup/restore, and legacy import compatibility for `flascards` JSON and `spelling-bee` ZIP backups.

## Scripts

```bash
npm install
npm run dev        # Start development server
npm run test       # Run Vitest unit tests
npm run typecheck  # Run vue-tsc type check
npm run build      # Build production PWA bundle
npm run preview    # Preview built PWA
```
