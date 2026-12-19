<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFlashcardsStore } from '../flashcardsStore'
import { useActivityStore } from '@/stores/activityStore'
import { useAudio } from '@/services/audio/useAudio'
import { useToastStore } from '@/stores/toastStore'
import {
  buildEvaluationQueue,
  filterCardsByTags,
  getDueCards,
  getUniqueTags,
  type SessionGoalLimit,
  type SessionPracticeMode
} from '../core/scheduler'
import {
  determineReviewQuality,
  formatIntervalLabel,
  getReviewQualityLabel,
  type ReviewQuality
} from '../core/scoring'
import { buildAutoHint, evaluateTextAnswer, type TextMatchStatus } from '../core/normalizer'
import {
  buildEvaluationQuestion,
  resolveCardDirection,
  type EvaluationQuestion,
  type ResolvedDirection,
  type StudyDirection
} from '../core/evaluator'
import { db, type Card, type TestType } from '@/db/database'
import CardEditorModal from '../components/CardEditorModal.vue'
import {
  ArrowLeft,
  Volume2,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Flag,
  Lightbulb,
  Headphones,
  Eye,
  Pencil,
  RotateCcw,
  Sparkles,
  TrendingUp,
  TrendingDown
} from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const store = useFlashcardsStore()
const activityStore = useActivityStore()
const audio = useAudio()
const toast = useToastStore()

const deckParam = computed(() => route.params.deckId as string)
const isAll = computed(() => deckParam.value === 'all')
const deckId = computed(() => (isAll.value ? 'all' : Number(deckParam.value)))
const currentDeck = computed(() =>
  isAll.value ? undefined : store.getDeckById(Number(deckParam.value))
)
const deckTitle = computed(() =>
  isAll.value ? 'All Decks' : currentDeck.value?.name || 'Evaluation'
)

const pool = computed(() => store.getCardsForDeck(deckId.value))
const availableTags = computed(() => getUniqueTags(pool.value))

// Setup state
type Phase = 'setup' | 'active' | 'summary'
const phase = ref<Phase>('setup')
const goalLimit = ref<SessionGoalLimit>(10)
const direction = ref<StudyDirection>('front_to_back')
const listeningMode = ref(false)
const autoPlayTts = ref(false)
const selectedTags = ref<string[]>([])
const practiceMode = ref<SessionPracticeMode>('srs')

const filteredPool = computed(() => filterCardsByTags(pool.value, selectedTags.value))
const dueInFiltered = computed(() => getDueCards(filteredPool.value))

// Active session queue & state
const mainQueue = ref<Card[]>([])
const retryQueue = ref<Card[]>([])
const isRetryRound = ref(false)
const queueTotal = ref(0)
const completedMainCount = ref(0)

const currentCard = ref<Card | null>(null)
const currentQuestion = ref<EvaluationQuestion | null>(null)
const questionStartedAt = ref(0)
const promptRevealed = ref(false)

const textAnswer = ref('')
const clozeAnswers = ref<Record<number, string>>({})
const selectedOption = ref<string | null>(null)
const hintLevel = ref(0)
const hintText = ref('')

const preReviewSnapshot = ref<Card | null>(null)
const showEditModal = ref(false)

interface FeedbackState {
  submitted: boolean
  isCorrect: boolean
  matchStatus?: TextMatchStatus
  expectedText: string
  quality: ReviewQuality
  nextIntervalDays: number
  overridden?: boolean
}

const feedback = ref<FeedbackState>({
  submitted: false,
  isCorrect: false,
  expectedText: '',
  quality: 'good',
  nextIntervalDays: 0
})

// Session metrics & summary tracking
const answeredCount = ref(0)
const correctCount = ref(0)
const progressedCount = ref(0)
const resetCount = ref(0)
const missedCardsMap = ref<Map<number, Card>>(new Map())

const missedCardsList = computed(() => Array.from(missedCardsMap.value.values()))

onMounted(async () => {
  if (store.cards.length === 0) {
    await store.loadAll()
  }
  goalLimit.value = store.sessionPrefs.goalLimit
  direction.value = store.sessionPrefs.direction
  listeningMode.value = store.sessionPrefs.listeningMode
  autoPlayTts.value = Boolean(currentDeck.value?.autoPlayTts ?? store.sessionPrefs.autoPlayTts)
  practiceMode.value = dueInFiltered.value.length > 0 ? 'srs' : 'free'
})

onUnmounted(() => {
  audio.stopAll()
})

const currentPromptSide = computed<'front' | 'back'>(() =>
  currentQuestion.value?.direction === 'back_to_front' ? 'back' : 'front'
)
const currentAnswerSide = computed<'front' | 'back'>(() =>
  currentPromptSide.value === 'front' ? 'back' : 'front'
)

const progressPct = computed(() => {
  if (queueTotal.value === 0) return 0
  if (isRetryRound.value) return 100
  return Math.min(100, Math.round((completedMainCount.value / queueTotal.value) * 100))
})

const expectedForHint = computed(() => {
  if (!currentQuestion.value) return ''
  if (currentQuestion.value.type === 'text') return currentQuestion.value.expectedAnswer
  if (currentQuestion.value.type === 'cloze') {
    return currentQuestion.value.blanks.map((b) => b.expectedWord).join(' / ')
  }
  return currentCard.value?.[currentAnswerSide.value] || ''
})

function toggleTag(tag: string): void {
  const idx = selectedTags.value.indexOf(tag)
  if (idx >= 0) selectedTags.value.splice(idx, 1)
  else selectedTags.value.push(tag)
  practiceMode.value = dueInFiltered.value.length > 0 ? 'srs' : 'free'
}

function speakSide(side: 'front' | 'back', text: string): void {
  if (!currentCard.value || !text) return
  const lang = store.getDeckTtsLang(currentCard.value.deckId, side)
  void audio.speak(text, { lang, force: true })
}

function speakPrompt(): void {
  if (!currentQuestion.value) return
  const text = currentQuestion.value.promptText || currentCard.value?.[currentPromptSide.value] || ''
  speakSide(currentPromptSide.value, text)
}

async function startSession(opts?: { customQueue?: Card[]; mode?: SessionPracticeMode }): Promise<void> {
  const chosenMode = opts?.mode ?? (dueInFiltered.value.length > 0 ? 'srs' : 'free')
  practiceMode.value = chosenMode

  await store.saveSessionPrefs({
    goalLimit: goalLimit.value,
    direction: direction.value,
    listeningMode: listeningMode.value,
    autoPlayTts: autoPlayTts.value
  })

  const queue =
    opts?.customQueue ??
    buildEvaluationQueue(pool.value, {
      limit: goalLimit.value,
      mode: chosenMode,
      tags: selectedTags.value
    })

  if (queue.length === 0) {
    toast.info('No cards match the selected session settings.')
    return
  }

  mainQueue.value = [...queue]
  retryQueue.value = []
  isRetryRound.value = false
  queueTotal.value = queue.length
  completedMainCount.value = 0

  answeredCount.value = 0
  correctCount.value = 0
  progressedCount.value = 0
  resetCount.value = 0
  missedCardsMap.value = new Map()

  phase.value = 'active'
  advanceToNextCard()
}

function advanceToNextCard(): void {
  let next: Card | undefined
  if (mainQueue.value.length > 0) {
    next = mainQueue.value.shift()
    isRetryRound.value = false
  } else if (retryQueue.value.length > 0) {
    if (!isRetryRound.value) {
      toast.info(`Reinforcement round: ${retryQueue.value.length} missed card(s).`)
    }
    next = retryQueue.value.shift()
    isRetryRound.value = true
  }

  if (!next) {
    void finishSession()
    return
  }

  // Always pull latest card snapshot from store
  const fresh = (next.id !== undefined ? store.cards.find((c) => c.id === next!.id) : undefined) ?? next
  currentCard.value = fresh
  preReviewSnapshot.value = { ...fresh }

  textAnswer.value = ''
  clozeAnswers.value = {}
  selectedOption.value = null
  hintLevel.value = 0
  hintText.value = ''
  promptRevealed.value = false
  feedback.value = {
    submitted: false,
    isCorrect: false,
    expectedText: '',
    quality: 'good',
    nextIntervalDays: fresh.intervalDays || 0
  }

  const resolvedDir: ResolvedDirection = resolveCardDirection(direction.value)
  const question = buildEvaluationQuestion(fresh, pool.value, {
    direction: resolvedDir,
    preferWritten: listeningMode.value
  })
  currentQuestion.value = question
  questionStartedAt.value = Date.now()

  if (question.type === 'cloze') {
    for (const blank of question.blanks) {
      clozeAnswers.value[blank.id] = ''
    }
  }

  if (listeningMode.value || autoPlayTts.value) {
    setTimeout(() => speakPrompt(), 80)
  }
}

function revealHint(): void {
  if (!currentCard.value || !currentQuestion.value || feedback.value.submitted) return
  if (hintLevel.value === 0 && currentCard.value.hint) {
    hintLevel.value = 1
    hintText.value = currentCard.value.hint
    return
  }
  const autoLevel = currentCard.value.hint ? hintLevel.value : hintLevel.value + 1
  if (currentQuestion.value.type === 'text' || currentQuestion.value.type === 'cloze') {
    hintLevel.value += 1
    const base =
      currentQuestion.value.type === 'text'
        ? currentQuestion.value.expectedAnswer
        : currentQuestion.value.blanks.map((b) => b.expectedWord).join(' / ')
    const auto = buildAutoHint(base, Math.min(3, autoLevel))
    hintText.value = currentCard.value.hint ? `${currentCard.value.hint} — ${auto}` : auto
  } else if (expectedForHint.value) {
    hintLevel.value = 1
    hintText.value = buildAutoHint(expectedForHint.value, 1)
  }
}

async function submitAnswer(chosenOption?: string): Promise<void> {
  if (!currentCard.value || !currentQuestion.value || feedback.value.submitted) return

  const responseMs = Math.max(0, Date.now() - questionStartedAt.value)
  let isCorrect = false
  let matchStatus: TextMatchStatus = 'exact'
  let expectedText = currentCard.value[currentAnswerSide.value]
  let isWritten = false

  if (currentQuestion.value.type === 'multiple_choice') {
    const picked = chosenOption ?? selectedOption.value ?? ''
    selectedOption.value = picked
    expectedText = currentQuestion.value.correctAnswer
    isCorrect = evaluateTextAnswer(picked, expectedText).status === 'exact'
  } else if (currentQuestion.value.type === 'true_false') {
    const picked = chosenOption ?? selectedOption.value ?? ''
    selectedOption.value = picked
    expectedText = currentQuestion.value.correctAnswer
    isCorrect = picked === expectedText
  } else if (currentQuestion.value.type === 'text') {
    isWritten = true
    expectedText = currentQuestion.value.expectedAnswer
    const evalRes = evaluateTextAnswer(textAnswer.value, expectedText)
    isCorrect = evalRes.isCorrect
    matchStatus = evalRes.status
  } else if (currentQuestion.value.type === 'cloze') {
    isWritten = true
    expectedText = currentQuestion.value.originalAnswer
    let hadTypo = false
    isCorrect = currentQuestion.value.blanks.every((b) => {
      const res = evaluateTextAnswer(clozeAnswers.value[b.id] || '', b.expectedWord)
      if (res.status === 'typo') hadTypo = true
      return res.isCorrect
    })
    matchStatus = isCorrect ? (hadTypo ? 'typo' : 'exact') : 'wrong'
  }

  const quality = determineReviewQuality({
    isCorrect,
    usedHint: hintLevel.value > 0,
    isRetry: isRetryRound.value,
    isExact: matchStatus === 'exact',
    isWritten,
    responseMs
  })

  const prevInterval = currentCard.value.intervalDays || 0
  const srs = await store.recordSm2Review(currentCard.value.id!, quality, {
    freePractice: practiceMode.value === 'free'
  })

  if (!isRetryRound.value) {
    completedMainCount.value++
    answeredCount.value++
    if (isCorrect) {
      correctCount.value++
      if (srs && srs.intervalDays > prevInterval) progressedCount.value++
    } else {
      resetCount.value++
      if (currentCard.value.id !== undefined) {
        missedCardsMap.value.set(currentCard.value.id, { ...currentCard.value })
        retryQueue.value.push({ ...currentCard.value })
      }
    }
  }

  if (isCorrect) {
    void audio.sfxSuccess()
  } else {
    void audio.sfxError()
  }

  feedback.value = {
    submitted: true,
    isCorrect,
    matchStatus,
    expectedText,
    quality,
    nextIntervalDays: srs?.intervalDays ?? prevInterval
  }
}

async function overrideAsCorrect(): Promise<void> {
  if (!currentCard.value || !feedback.value.submitted || feedback.value.isCorrect) return
  const snapshot = preReviewSnapshot.value
  const cardId = currentCard.value.id
  if (!snapshot || cardId === undefined) return

  // Restore pre-review state in DB & store before re-recording as accepted
  const restorePayload: Partial<Card> = {
    score: snapshot.score,
    easeFactor: snapshot.easeFactor,
    intervalDays: snapshot.intervalDays,
    repetitions: snapshot.repetitions,
    nextReviewAt: snapshot.nextReviewAt,
    lapses: snapshot.lapses,
    lastReviewedAt: snapshot.lastReviewedAt,
    timesReviewed: snapshot.timesReviewed,
    timesCorrect: snapshot.timesCorrect
  }
  await db.cards.update(cardId, restorePayload)
  const storeCard = store.cards.find((c) => c.id === cardId)
  if (storeCard) Object.assign(storeCard, restorePayload)

  const quality: ReviewQuality = hintLevel.value > 0 || isRetryRound.value ? 'hard' : 'good'
  const prevInterval = snapshot.intervalDays || 0
  const srs = await store.recordSm2Review(cardId, quality, {
    freePractice: practiceMode.value === 'free'
  })

  if (!isRetryRound.value) {
    correctCount.value++
    resetCount.value = Math.max(0, resetCount.value - 1)
    if (srs && srs.intervalDays > prevInterval) progressedCount.value++
    missedCardsMap.value.delete(cardId)
    retryQueue.value = retryQueue.value.filter((c) => c.id !== cardId)
  }

  void audio.sfxSuccess()
  feedback.value = {
    ...feedback.value,
    isCorrect: true,
    quality,
    nextIntervalDays: srs?.intervalDays ?? prevInterval,
    overridden: true
  }
}

async function finishSession(): Promise<void> {
  if (answeredCount.value > 0) {
    await activityStore.recordSession({
      module: 'flashcards',
      subtype: deckTitle.value,
      total: answeredCount.value,
      correct: correctCount.value
    })
  }
  phase.value = 'summary'
  void audio.sfxComplete()
}

async function handleSaveCard(payload: {
  id?: number
  deckId: number
  front: string
  back: string
  score: number
  customTestType: TestType
  options?: string[]
  notes?: string
  hint?: string
  tags?: string[]
}): Promise<void> {
  await store.saveCard(payload)
  if (payload.id !== undefined) {
    const updated = store.cards.find((c) => c.id === payload.id)
    if (updated) {
      currentCard.value = updated
    }
  }
  showEditModal.value = false
  toast.success('Card updated.')
}

function exitEvaluation(): void {
  router.push(isAll.value ? '/flashcards' : `/flashcards/${deckParam.value}`)
}
</script>

<template>
  <div class="eval-session">
    <div class="session-header">
      <button type="button" class="btn-ghost" @click="exitEvaluation">
        <ArrowLeft :size="16" /> Exit
      </button>
      <div class="session-stats">
        <span class="session-title">{{ deckTitle }}</span>
        <span v-if="phase === 'active'" class="badge badge-neutral">
          {{ isRetryRound ? 'Retry' : `${completedMainCount}/${queueTotal}` }}
        </span>
      </div>
      <button
        v-if="phase === 'active' && answeredCount > 0"
        type="button"
        class="btn-secondary btn-sm"
        @click="finishSession"
      >
        <Flag :size="14" /> Finish
      </button>
    </div>

    <!-- Setup Panel -->
    <div v-if="phase === 'setup'" class="card setup-card">
      <div class="setup-top">
        <h2>Session Setup</h2>
        <div class="due-pill" :class="dueInFiltered.length > 0 ? 'has-due' : 'caught-up'">
          <Sparkles v-if="dueInFiltered.length === 0" :size="14" />
          {{
            dueInFiltered.length > 0
              ? `${dueInFiltered.length} due today`
              : "All caught up for today!"
          }}
        </div>
      </div>

      <div v-if="pool.length === 0" class="empty-msg">
        <p>No cards available in this selection.</p>
        <button type="button" class="btn-primary" @click="exitEvaluation">Return</button>
      </div>

      <template v-else>
        <div class="setup-section">
          <label class="setup-label">Session Goal</label>
          <div class="pill-grid">
            <button
              v-for="opt in ([10, 20, 'all_due'] as const)"
              :key="String(opt)"
              type="button"
              class="select-pill"
              :class="{ active: goalLimit === opt }"
              @click="goalLimit = opt"
            >
              {{
                opt === 'all_due'
                  ? dueInFiltered.length > 0
                    ? `All Due (${dueInFiltered.length})`
                    : `All (${filteredPool.length})`
                  : `${opt} cards`
              }}
            </button>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">Direction</label>
          <div class="pill-grid">
            <button
              type="button"
              class="select-pill"
              :class="{ active: direction === 'front_to_back' }"
              @click="direction = 'front_to_back'"
            >
              Front → Back
            </button>
            <button
              type="button"
              class="select-pill"
              :class="{ active: direction === 'back_to_front' }"
              @click="direction = 'back_to_front'"
            >
              Back → Front
            </button>
            <button
              type="button"
              class="select-pill"
              :class="{ active: direction === 'mixed' }"
              @click="direction = 'mixed'"
            >
              Mixed
            </button>
          </div>
        </div>

        <div class="setup-section">
          <label class="setup-label">Audio Options</label>
          <div class="toggle-grid">
            <button
              type="button"
              class="select-pill icon-pill"
              :class="{ active: listeningMode }"
              @click="listeningMode = !listeningMode"
            >
              <Headphones :size="15" /> Listening Mode
            </button>
            <button
              type="button"
              class="select-pill icon-pill"
              :class="{ active: autoPlayTts }"
              @click="autoPlayTts = !autoPlayTts"
            >
              <Volume2 :size="15" /> Auto-play Audio
            </button>
          </div>
        </div>

        <div v-if="availableTags.length > 0" class="setup-section">
          <label class="setup-label">Filter by Tags (optional)</label>
          <div class="tag-chips">
            <button
              v-for="tag in availableTags"
              :key="tag"
              type="button"
              class="tag-chip"
              :class="{ active: selectedTags.includes(tag) }"
              @click="toggleTag(tag)"
            >
              #{{ tag }}
            </button>
          </div>
        </div>

        <div class="setup-actions">
          <button
            v-if="dueInFiltered.length > 0"
            type="button"
            class="btn-primary start-btn"
            @click="startSession({ mode: 'srs' })"
          >
            Start Evaluation
          </button>
          <button
            v-else
            type="button"
            class="btn-primary start-btn"
            @click="startSession({ mode: 'free' })"
          >
            Start Free Practice
          </button>
          <p v-if="dueInFiltered.length === 0" class="free-note">
            Free practice won't shorten your future spaced repetition intervals.
          </p>
        </div>
      </template>
    </div>

    <!-- Summary View -->
    <div v-else-if="phase === 'summary'" class="card summary-card">
      <h2>Session Complete</h2>
      <div class="summary-score">
        {{ correctCount }} / {{ answeredCount }}
        <span class="summary-pct">
          ({{ answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0 }}%)
        </span>
      </div>

      <div class="srs-summary-grid">
        <div class="srs-stat up">
          <TrendingUp :size="18" />
          <strong>{{ progressedCount }}</strong>
          <span>Interval up</span>
        </div>
        <div class="srs-stat down">
          <TrendingDown :size="18" />
          <strong>{{ resetCount }}</strong>
          <span>Need review</span>
        </div>
      </div>

      <div v-if="missedCardsList.length > 0" class="missed-section">
        <h3>Missed Cards ({{ missedCardsList.length }})</h3>
        <div v-for="mCard in missedCardsList" :key="mCard.id" class="missed-row">
          <div class="missed-front">{{ mCard.front }}</div>
          <div class="missed-back">{{ mCard.back }}</div>
          <div v-if="mCard.notes" class="missed-notes">{{ mCard.notes }}</div>
        </div>
      </div>

      <div class="summary-actions">
        <button
          v-if="missedCardsList.length > 0"
          type="button"
          class="btn-secondary"
          @click="startSession({ customQueue: missedCardsList, mode: practiceMode })"
        >
          <RotateCcw :size="15" /> Practice Missed Only
        </button>
        <button type="button" class="btn-secondary" @click="phase = 'setup'">
          New Session
        </button>
        <button type="button" class="btn-primary" @click="exitEvaluation">Done</button>
      </div>
    </div>

    <!-- Active Evaluation Card -->
    <div v-else-if="currentCard && currentQuestion" class="eval-stage">
      <div class="progress-track">
        <div class="progress-fill" :class="{ retry: isRetryRound }" :style="{ width: `${progressPct}%` }" />
      </div>

      <div v-if="isRetryRound" class="retry-banner">
        Reinforcement Round — {{ retryQueue.length + 1 }} left
      </div>

      <div class="question-card card">
        <div class="q-top">
          <div class="q-badges">
            <span class="badge badge-neutral">{{ currentQuestion.type.replace('_', ' ') }}</span>
            <span v-if="currentQuestion.direction === 'back_to_front'" class="badge badge-neutral">
              Back → Front
            </span>
          </div>
          <div class="q-right">
            <span class="badge badge-mid">{{ currentCard.score }}%</span>
            <button
              type="button"
              class="btn-ghost btn-sm"
              aria-label="Edit card"
              @click="showEditModal = true"
            >
              <Pencil :size="15" />
            </button>
            <button
              type="button"
              class="btn-ghost btn-sm"
              aria-label="Speak prompt"
              @click="speakPrompt"
            >
              <Volume2 :size="17" />
            </button>
          </div>
        </div>

        <!-- Prompt (or listening orb) -->
        <div v-if="listeningMode && !promptRevealed && !feedback.submitted" class="listen-box">
          <button type="button" class="audio-orb" aria-label="Play audio" @click="speakPrompt">
            <Volume2 :size="30" />
          </button>
          <p class="listen-hint">Listen and answer</p>
          <button type="button" class="btn-ghost btn-sm" @click="promptRevealed = true">
            <Eye :size="14" /> Reveal prompt
          </button>
        </div>
        <h2 v-else class="q-prompt">
          {{ currentQuestion.promptText || currentCard[currentPromptSide] }}
        </h2>

        <!-- Hint Display / Trigger -->
        <div v-if="hintText" class="hint-box">
          <Lightbulb :size="15" />
          <span>{{ hintText }}</span>
        </div>

        <!-- Multiple Choice -->
        <div v-if="currentQuestion.type === 'multiple_choice'" class="options-grid">
          <button
            v-for="opt in currentQuestion.options"
            :key="opt"
            type="button"
            class="option-btn"
            :class="{
              'is-correct': feedback.submitted && opt === currentQuestion.correctAnswer,
              'is-wrong':
                feedback.submitted && selectedOption === opt && opt !== currentQuestion.correctAnswer
            }"
            :disabled="feedback.submitted"
            @click="submitAnswer(opt)"
          >
            {{ opt }}
          </button>
        </div>

        <!-- True / False -->
        <div v-else-if="currentQuestion.type === 'true_false'" class="tf-grid">
          <button
            v-for="opt in (['True', 'False'] as const)"
            :key="opt"
            type="button"
            class="option-btn"
            :class="{
              'is-correct': feedback.submitted && opt === currentQuestion.correctAnswer,
              'is-wrong':
                feedback.submitted && selectedOption === opt && opt !== currentQuestion.correctAnswer
            }"
            :disabled="feedback.submitted"
            @click="submitAnswer(opt)"
          >
            {{ opt }}
          </button>
        </div>

        <!-- Text -->
        <form
          v-else-if="currentQuestion.type === 'text'"
          class="text-form"
          @submit.prevent="submitAnswer()"
        >
          <input
            v-model="textAnswer"
            type="text"
            placeholder="Type your answer..."
            :disabled="feedback.submitted"
            autocomplete="off"
            autocapitalize="none"
            autofocus
          />
          <div v-if="!feedback.submitted" class="form-actions">
            <button type="button" class="btn-secondary" @click="revealHint">
              <Lightbulb :size="15" /> Hint
            </button>
            <button type="submit" class="btn-primary submit-btn" :disabled="!textAnswer.trim()">
              Check Answer
            </button>
          </div>
        </form>

        <!-- Cloze -->
        <form
          v-else-if="currentQuestion.type === 'cloze'"
          class="cloze-form"
          @submit.prevent="submitAnswer()"
        >
          <p class="cloze-text">{{ currentQuestion.maskedText }}</p>
          <div v-for="blank in currentQuestion.blanks" :key="blank.id" class="cloze-input-row">
            <label :for="`blank-${blank.id}`">Blank #{{ blank.id }}</label>
            <input
              :id="`blank-${blank.id}`"
              v-model="clozeAnswers[blank.id]"
              type="text"
              placeholder="Missing keyword..."
              :disabled="feedback.submitted"
              autocomplete="off"
            />
          </div>
          <div v-if="!feedback.submitted" class="form-actions">
            <button type="button" class="btn-secondary" @click="revealHint">
              <Lightbulb :size="15" /> Hint
            </button>
            <button type="submit" class="btn-primary submit-btn">
              Check Blanks
            </button>
          </div>
        </form>

        <!-- Optional hint button for MC/TF if custom hint exists -->
        <div
          v-if="
            !feedback.submitted &&
            currentCard.hint &&
            hintLevel === 0 &&
            (currentQuestion.type === 'multiple_choice' || currentQuestion.type === 'true_false')
          "
        >
          <button type="button" class="btn-ghost btn-sm" @click="revealHint">
            <Lightbulb :size="14" /> Show Hint
          </button>
        </div>

        <!-- Feedback Banner -->
        <div
          v-if="feedback.submitted"
          class="feedback-banner"
          :class="feedback.isCorrect ? (feedback.matchStatus === 'typo' ? 'typo' : 'ok') : 'err'"
        >
          <div class="feedback-msg">
            <CheckCircle2 v-if="feedback.isCorrect" :size="20" class="fb-icon" />
            <XCircle v-else :size="20" class="fb-icon" />
            <div class="fb-body">
              <div class="fb-title-row">
                <strong>
                  {{
                    feedback.overridden
                      ? 'Accepted as correct!'
                      : feedback.isCorrect
                        ? feedback.matchStatus === 'typo'
                          ? 'Almost exact! (Accepted)'
                          : 'Correct!'
                        : 'Not quite'
                  }}
                </strong>
                <span class="srs-badge">
                  {{ getReviewQualityLabel(feedback.quality) }} •
                  {{ formatIntervalLabel(feedback.nextIntervalDays) }}
                </span>
              </div>
              <div
                v-if="!feedback.isCorrect || feedback.matchStatus === 'typo'"
                class="expected"
              >
                Expected: <span>{{ feedback.expectedText }}</span>
              </div>
              <div v-if="currentCard.notes" class="feedback-notes">
                {{ currentCard.notes }}
              </div>
              <div class="feedback-sub-actions">
                <button
                  type="button"
                  class="btn-ghost btn-sm"
                  @click="speakSide(currentAnswerSide, currentCard[currentAnswerSide])"
                >
                  <Volume2 :size="14" /> Listen answer
                </button>
                <button
                  v-if="
                    !feedback.isCorrect &&
                    (currentQuestion.type === 'text' || currentQuestion.type === 'cloze')
                  "
                  type="button"
                  class="override-btn"
                  @click="overrideAsCorrect"
                >
                  I was right
                </button>
              </div>
            </div>
          </div>

          <button type="button" class="btn-primary next-btn" @click="advanceToNextCard">
            Next Card <ArrowRight :size="16" />
          </button>
        </div>
      </div>
    </div>

    <CardEditorModal
      v-if="currentCard"
      :is-open="showEditModal"
      :deck-id="currentCard.deckId"
      :card-to-edit="currentCard"
      @close="showEditModal = false"
      @save="handleSaveCard"
    />
  </div>
</template>

<style scoped>
.session-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.session-stats {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.session-title {
  font-weight: 700;
}

/* Setup Card */
.setup-card {
  max-width: 560px;
  margin: 0 auto;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.setup-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.due-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.28rem 0.7rem;
  border-radius: var(--radius-full);
  font-size: 0.82rem;
  font-weight: 700;
}

.due-pill.has-due {
  background: var(--accent-flashcards-soft);
  color: var(--accent-flashcards);
}

.due-pill.caught-up {
  background: var(--success-bg);
  color: var(--success);
}

.setup-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.setup-label {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.pill-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
}

.toggle-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}

.select-pill {
  padding: 0.65rem 0.55rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-hover);
  font-size: 0.85rem;
  font-weight: 600;
  text-align: center;
  justify-content: center;
  min-height: 44px;
}

.icon-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.select-pill.active {
  background: var(--primary-light);
  color: var(--primary-text);
  border-color: var(--primary);
}

.tag-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.tag-chip {
  padding: 0.35rem 0.75rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-hover);
  color: var(--text-muted);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.tag-chip.active {
  background: var(--primary-light);
  color: var(--primary-text);
  border-color: var(--primary);
}

.setup-actions {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-top: 0.25rem;
}

.start-btn {
  width: 100%;
  min-height: 48px;
  justify-content: center;
  font-size: 1rem;
}

.free-note {
  font-size: 0.8rem;
  color: var(--text-muted);
  text-align: center;
}

/* Active Card */
.eval-stage {
  max-width: 680px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.progress-track {
  width: 100%;
  height: 6px;
  border-radius: var(--radius-full);
  background: var(--border-color);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--accent-flashcards);
  transition: width 0.25s ease;
}

.progress-fill.retry {
  background: var(--warning);
}

.retry-banner {
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-md);
  background: var(--warning-bg);
  border: 1px solid var(--warning-border);
  color: var(--warning);
  font-size: 0.84rem;
  font-weight: 700;
  text-align: center;
}

.question-card {
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.q-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.q-badges,
.q-right {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.q-prompt {
  font-size: 1.3rem;
  font-weight: 700;
  line-height: 1.4;
}

.listen-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  padding: 1.1rem 0;
}

.audio-orb {
  width: 76px;
  height: 76px;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-md);
}

.listen-hint {
  font-size: 0.88rem;
  color: var(--text-muted);
  font-weight: 600;
}

.hint-box {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-md);
  background: var(--warning-bg);
  border: 1px solid var(--warning-border);
  color: var(--text-main);
  font-size: 0.9rem;
}

.options-grid,
.tf-grid {
  display: grid;
  gap: 0.6rem;
}

.tf-grid {
  grid-template-columns: 1fr 1fr;
}

.option-btn {
  text-align: left;
  justify-content: flex-start;
  padding: 0.95rem 1rem;
  min-height: 50px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-hover);
  font-weight: 600;
}

.option-btn:hover:not(:disabled) {
  border-color: var(--primary);
  background: var(--primary-light);
}

.option-btn.is-correct {
  background: var(--success-bg);
  border-color: var(--success);
  color: var(--success);
}

.option-btn.is-wrong {
  background: var(--danger-bg);
  border-color: var(--danger);
  color: var(--danger);
}

.text-form,
.cloze-form {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.form-actions {
  display: flex;
  gap: 0.6rem;
}

.submit-btn {
  flex: 1;
  min-height: 46px;
  justify-content: center;
}

.cloze-text {
  padding: 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
  line-height: 1.6;
  font-size: 1rem;
}

.cloze-input-row {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.cloze-input-row label {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-muted);
}

/* Feedback Banner */
.feedback-banner {
  padding: 1rem;
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.feedback-banner.ok {
  background: var(--success-bg);
  border: 1px solid var(--success-border);
  color: var(--success);
}

.feedback-banner.typo {
  background: var(--warning-bg);
  border: 1px solid var(--warning-border);
  color: var(--warning);
}

.feedback-banner.err {
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  color: var(--danger);
}

.feedback-msg {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.fb-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.fb-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.fb-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.srs-badge {
  font-size: 0.74rem;
  font-weight: 700;
  padding: 0.15rem 0.5rem;
  border-radius: var(--radius-full);
  background: rgba(0, 0, 0, 0.08);
  color: var(--text-main);
}

.expected {
  font-size: 0.9rem;
  color: var(--text-main);
}

.expected span {
  font-weight: 700;
}

.feedback-notes {
  font-size: 0.86rem;
  color: var(--text-muted);
  padding: 0.45rem 0.65rem;
  background: var(--bg-surface);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
}

.feedback-sub-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.15rem;
}

.override-btn {
  padding: 0.25rem 0.65rem;
  border-radius: var(--radius-full);
  border: 1px solid currentColor;
  background: transparent;
  color: var(--text-main);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
}

.next-btn {
  width: 100%;
  min-height: 46px;
  justify-content: center;
}

/* Summary */
.summary-card {
  max-width: 560px;
  margin: 0 auto;
  padding: 1.75rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}

.summary-score {
  font-size: 2.2rem;
  font-weight: 800;
  color: var(--accent-flashcards);
}

.summary-pct {
  font-size: 1.2rem;
  color: var(--text-muted);
}

.srs-summary-grid {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.srs-stat {
  padding: 0.85rem;
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.82rem;
}

.srs-stat strong {
  font-size: 1.4rem;
}

.srs-stat.up {
  background: var(--success-bg);
  color: var(--success);
}

.srs-stat.down {
  background: var(--danger-bg);
  color: var(--danger);
}

.missed-section {
  width: 100%;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.missed-section h3 {
  font-size: 0.9rem;
  color: var(--text-muted);
}

.missed-row {
  padding: 0.7rem 0.85rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
  border: 1px solid var(--border-color);
}

.missed-front {
  font-weight: 700;
  font-size: 0.92rem;
}

.missed-back {
  color: var(--text-muted);
  font-size: 0.86rem;
}

.missed-notes {
  font-size: 0.8rem;
  color: var(--text-muted);
  font-style: italic;
  margin-top: 0.2rem;
}

.summary-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6rem;
  width: 100%;
}

.empty-msg {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.8rem;
  padding: 1rem 0;
}

@media (max-width: 480px) {
  .pill-grid {
    grid-template-columns: 1fr;
  }
  .toggle-grid {
    grid-template-columns: 1fr;
  }
  .summary-actions > button {
    flex: 1;
    justify-content: center;
  }
}
</style>
