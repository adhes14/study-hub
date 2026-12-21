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

## Importing Flashcard Decks from Files

You can create new decks (or add cards to an existing deck) from **Flashcards → Import / Export**. Both **CSV / TSV / TXT** and **JSON** files are supported.

### Option 1: CSV / TSV / TXT

1. Open the **CSV / TSV Import** tab.
2. Upload a `.csv`, `.tsv`, or `.txt` file (or paste the text directly).
3. Review the detected cards preview.
4. Choose **Create new deck** (and enter a name) or **Add to existing deck**, then click **Import**.

**Format details:**
- **Delimiters** are detected automatically: comma (`,`), semicolon (`;`), or tab (`\t`). Quoted fields with escaped quotes (`""`) are supported.
- **Header row (optional):** recognized automatically when it includes front/back column names (English or Spanish, e.g., `Front`/`Question`/`Frente`/`Pregunta` and `Back`/`Answer`/`Reverso`/`Respuesta`).
- **Supported columns (with header):** `Front`, `Back`, `Score`, `Type`, `Options`, `Notes`, `Hint`, `Tags` (Spanish aliases like `Puntuacion`, `Tipo`, `Opciones`, `Nota`/`Explicacion`/`Ejemplo`, `Pista`, and `Etiqueta` are also accepted).
- **Without header:** `Front,Back`, `Front,Back,Score,[Type],[Options]`, or `Front,Back,Type,[Options]`.
- **`Score`:** integer from `0` to `100` (defaults to `0`).
- **`Type`:** `auto`, `multiple_choice` (`mc`), `text` (1–3 words, preferably 1; longer answers automatically switch to `cloze`), `cloze`, or `true_false` (`tf`, `vf`, `boolean`). Spanish aliases (`opcion_multiple`, `texto`, `completar`, `verdadero_falso`, etc.) are supported. For `true_false`, values such as `True`/`False`, `Yes`/`No`, `1`/`0`, `Verdadero`/`Falso`, or `Si` are normalized automatically.
- **`Options`:** custom multiple-choice distractors separated by `|` (e.g., `POST|PUT|DELETE`).
- **`Tags`:** separated by `|` or `,` (e.g., `verbs|travel`).
- **Multiple valid answers:** separate synonyms in `Back` with ` / ` (with spaces, so terms like `TCP/IP` are preserved) or `;`.

**Example CSV:**

```csv
Front,Back,Score,Type,Options,Notes,Hint,Tags
"What does HTTP GET do?",Requests data without modifying it,0,cloze,,"Safe and idempotent method","Starts with Requests",http|web
"HTTP safe read method",GET,0,multiple_choice,POST|PUT|DELETE,"Common REST method",,http|rest
"Car (Spanish)",auto / coche,0,text,,"Both terms are accepted","4 or 5 letters",vocab|travel
"Service Workers work offline",True,0,true_false,,"Enables offline PWA caching",,pwa
```

### Option 2: JSON

1. Open the **JSON Decks** tab.
2. Select a `.json` file under **Import JSON** — decks and cards are imported immediately.

**Supported JSON structures:**
- **StudyHub Export (`version: 2`) / Legacy `flascards` JSON:** an object with a `decks` array. Preserves deck settings (`name`, `description`, `ttsLang`, `frontTtsLang`, `backTtsLang`, `autoPlayTts`) and optional card fields (`score`, `customTestType`/`testType`/`type`, `options`, `notes`, `hint`, `tags`, and SM-2 state: `easeFactor`, `intervalDays`, `repetitions`, `nextReviewAt`, `lapses`).
- **Plain card array:** a top-level array of `{ "front": "...", "back": "..." }` objects, imported into a new deck named `Imported Deck`.

**Example JSON:**

```json
{
  "version": 2,
  "decks": [
    {
      "name": "English Vocabulary",
      "description": "Everyday words and phrases",
      "frontTtsLang": "en-US",
      "backTtsLang": "es-ES",
      "autoPlayTts": false,
      "cards": [
        {
          "front": "Book",
          "back": "Libro",
          "customTestType": "auto",
          "notes": "Example: I am reading a book.",
          "hint": "Starts with L",
          "tags": ["nouns", "basics"]
        },
        {
          "front": "HTTP safe read method",
          "back": "GET",
          "customTestType": "multiple_choice",
          "options": ["POST", "PUT", "DELETE"],
          "tags": ["web"]
        }
      ]
    }
  ]
}
```

## Scripts

```bash
npm install
npm run dev        # Start development server
npm run test       # Run Vitest unit tests
npm run typecheck  # Run vue-tsc type check
npm run build      # Build production PWA bundle
npm run preview    # Preview built PWA
```
