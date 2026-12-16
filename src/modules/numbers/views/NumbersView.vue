<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useActivityStore } from '@/stores/activityStore'
import { useAudio } from '@/services/audio/useAudio'
import { useToastStore } from '@/stores/toastStore'
import {
  checkEnglishNumberWords,
  generateEnglishNumberQuiz,
  type NumberExercise
} from '../core/numberConverter'
import { Play, Volume2, RotateCcw, CheckCircle2, XCircle, Trash2, ArrowRight } from 'lucide-vue-next'

const activityStore = useActivityStore()
const audio = useAudio()
const toast = useToastStore()

const phase = ref<'setup' | 'quiz' | 'results'>('setup')
const mode = ref<'read-write' | 'listen-write'>('read-write')
const count = ref(10)
const digits = ref(2)

const quiz = ref<NumberExercise[]>([])
const currentIndex = ref(0)
const userAnswer = ref('')
const feedback = ref<{ checked: boolean; isCorrect: boolean } | null>(null)
const results = ref<Array<{ exercise: NumberExercise; userInput: string; isCorrect: boolean }>>([])

const currentExercise = computed(() => quiz.value[currentIndex.value] ?? null)
const numbersHistory = computed(() =>
  activityStore.history.filter((h) => h.module === 'numbers').slice(0, 20)
)
const correctCount = computed(() => results.value.filter((r) => r.isCorrect).length)

onMounted(() => {
  if (activityStore.history.length === 0) {
    void activityStore.loadHistory()
  }
})

onUnmounted(() => {
  audio.stopAll()
})

function speakCurrentNumber(): void {
  const ex = currentExercise.value
  if (!ex) return
  void audio.speak(ex.correctWords, { lang: 'en-US', force: true })
}

function startQuiz(): void {
  const safeCount = Math.max(1, Math.min(50, Number(count.value) || 10))
  const safeDigits = Math.max(1, Math.min(6, Number(digits.value) || 2))
  count.value = safeCount
  digits.value = safeDigits

  quiz.value = generateEnglishNumberQuiz(safeCount, safeDigits)
  currentIndex.value = 0
  results.value = []
  userAnswer.value = ''
  feedback.value = null
  phase.value = 'quiz'

  if (mode.value === 'listen-write') {
    speakCurrentNumber()
  }
}

async function submitAnswer(): Promise<void> {
  const ex = currentExercise.value
  if (!ex) return

  if (feedback.value?.checked) {
    await nextQuestion()
    return
  }

  let isCorrect = false
  if (mode.value === 'listen-write') {
    const trimmedDigits = userAnswer.value.replace(/,/g, '').trim()
    isCorrect =
      trimmedDigits === String(ex.value) ||
      checkEnglishNumberWords(userAnswer.value, ex.correctWords)
  } else {
    isCorrect = checkEnglishNumberWords(userAnswer.value, ex.correctWords)
  }

  results.value.push({
    exercise: ex,
    userInput: userAnswer.value.trim(),
    isCorrect
  })

  feedback.value = { checked: true, isCorrect }
  if (isCorrect) void audio.sfxSuccess()
  else void audio.sfxError()
}

async function nextQuestion(): Promise<void> {
  userAnswer.value = ''
  feedback.value = null

  if (currentIndex.value < quiz.value.length - 1) {
    currentIndex.value++
    if (mode.value === 'listen-write') {
      speakCurrentNumber()
    }
  } else {
    phase.value = 'results'
    void audio.sfxComplete()
    await activityStore.recordSession({
      module: 'numbers',
      subtype: `${mode.value} (${digits.value}d)`,
      total: quiz.value.length,
      correct: correctCount.value
    })
  }
}

async function clearHistory(): Promise<void> {
  const ok = await toast.confirm({
    title: 'Clear Numbers History',
    message: 'Delete all recorded English numbers runs?',
    confirmLabel: 'Clear',
    danger: true
  })
  if (!ok) return
  await activityStore.clearModuleHistory('numbers')
  toast.info('English numbers history cleared.')
}
</script>

<template>
  <div class="numbers-view">
    <div class="page-header">
      <div>
        <h1 class="page-title">English Numbers</h1>
        <p class="page-subtitle">
          Practice reading, listening, and writing numbers (0–999,999) in English words.
        </p>
      </div>
    </div>

    <div v-if="phase === 'setup'" class="setup-grid">
      <section class="card panel">
        <h3>Configure Practice</h3>

        <div class="field">
          <label>Practice Mode</label>
          <div class="mode-grid">
            <button
              type="button"
              class="mode-btn"
              :class="{ active: mode === 'read-write' }"
              @click="mode = 'read-write'"
            >
              <strong>Read & Write</strong>
              <span>See the digits, type English words</span>
            </button>
            <button
              type="button"
              class="mode-btn"
              :class="{ active: mode === 'listen-write' }"
              @click="mode = 'listen-write'"
            >
              <strong>Listen & Write</strong>
              <span>Hear the spoken number, type digits or words</span>
            </button>
          </div>
        </div>

        <div class="nums-grid">
          <div class="field">
            <label for="eng-count">Questions (1–50)</label>
            <input id="eng-count" v-model.number="count" type="number" min="1" max="50" />
          </div>
          <div class="field">
            <label for="eng-digits">Digits (1–6)</label>
            <input id="eng-digits" v-model.number="digits" type="number" min="1" max="6" />
          </div>
        </div>

        <p class="hint">
          Flexible grading accepts optional hyphens (e.g. <code>twenty-one</code> or <code>twenty one</code>) and optional <code>and</code>.
        </p>

        <button type="button" class="btn-primary num-btn" @click="startQuiz">
          <Play :size="16" /> Start Practice
        </button>
      </section>

      <section class="card panel">
        <div class="history-head">
          <h3>Recent Runs</h3>
          <button v-if="numbersHistory.length > 0" type="button" class="btn-ghost btn-sm" @click="clearHistory">
            <Trash2 :size="14" /> Clear
          </button>
        </div>

        <p v-if="numbersHistory.length === 0" class="empty-msg">No English numbers runs yet.</p>
        <div v-else class="history-list">
          <div v-for="item in numbersHistory" :key="item.id" class="history-row">
            <div>
              <strong>{{ item.subtype }}</strong>
              <div class="hist-date">{{ new Date(item.timestamp).toLocaleString() }}</div>
            </div>
            <span class="badge" :class="item.accuracy >= 70 ? 'badge-high' : 'badge-mid'">
              {{ item.correct }} / {{ item.total }} ({{ item.accuracy }}%)
            </span>
          </div>
        </div>
      </section>
    </div>

    <!-- Active Quiz -->
    <div v-else-if="phase === 'quiz' && currentExercise" class="card quiz-card">
      <div class="quiz-top">
        <span class="badge badge-neutral">
          Question {{ currentIndex + 1 }} of {{ quiz.length }}
        </span>
        <button type="button" class="btn-ghost btn-sm" @click="phase = 'setup'">Quit</button>
      </div>

      <div class="progress-track">
        <div
          class="progress-fill"
          :style="{ width: `${((currentIndex + 1) / quiz.length) * 100}%` }"
        />
      </div>

      <div class="prompt-stage">
        <div v-if="mode === 'read-write'" class="number-hero">
          {{ currentExercise.value.toLocaleString() }}
        </div>
        <button type="button" class="speak-pill" @click="speakCurrentNumber">
          <Volume2 :size="20" />
          <span>{{ mode === 'listen-write' ? 'Listen to Number' : 'Hear Pronunciation' }}</span>
        </button>
      </div>

      <form class="quiz-form" @submit.prevent="submitAnswer">
        <input
          v-model="userAnswer"
          type="text"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck="false"
          :placeholder="
            mode === 'listen-write'
              ? 'Type the number (digits or English words)...'
              : 'Write the number in English words...'
          "
          :disabled="Boolean(feedback?.checked)"
          autofocus
        />

        <div v-if="feedback?.checked" class="instant-banner" :class="feedback.isCorrect ? 'ok' : 'err'">
          <div class="instant-left">
            <CheckCircle2 v-if="feedback.isCorrect" :size="20" />
            <XCircle v-else :size="20" />
            <div>
              <strong>{{ feedback.isCorrect ? 'Correct!' : 'Not quite' }}</strong>
              <div class="ans-reveal">
                {{ currentExercise.value.toLocaleString() }} →
                <strong>{{ currentExercise.correctWords }}</strong>
              </div>
            </div>
          </div>
          <button type="submit" class="btn-primary num-btn">
            {{ currentIndex < quiz.length - 1 ? 'Next' : 'Finish' }} <ArrowRight :size="15" />
          </button>
        </div>

        <button v-else type="submit" class="btn-primary num-btn" :disabled="!userAnswer.trim()">
          Check Answer
        </button>
      </form>
    </div>

    <!-- Results -->
    <div v-else class="card results-card">
      <h2>Practice Complete!</h2>
      <div class="results-score">
        {{ correctCount }} / {{ quiz.length }}
        <span>({{ Math.round((correctCount / Math.max(1, quiz.length)) * 100) }}%)</span>
      </div>

      <div class="breakdown-list">
        <div
          v-for="(row, idx) in results"
          :key="idx"
          class="breakdown-row"
          :class="row.isCorrect ? 'ok' : 'err'"
        >
          <div>
            <strong>{{ row.exercise.value.toLocaleString() }}</strong> → {{ row.exercise.correctWords }}
          </div>
          <div>
            Yours: <em>{{ row.userInput || '(empty)' }}</em>
          </div>
        </div>
      </div>

      <div class="results-actions">
        <button type="button" class="btn-primary num-btn" @click="startQuiz">
          <RotateCcw :size="16" /> Play Again
        </button>
        <button type="button" class="btn-secondary" @click="phase = 'setup'">
          Configure New Set
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.setup-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
  gap: 1.25rem;
}

.panel,
.quiz-card,
.results-card {
  padding: 1.4rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.quiz-card,
.results-card {
  max-width: 640px;
  margin: 0 auto;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.field label {
  font-size: 0.85rem;
  font-weight: 600;
}

.mode-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.6rem;
}

.mode-btn {
  padding: 0.8rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-hover);
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  gap: 0.25rem;
}

.mode-btn span {
  font-size: 0.78rem;
  color: var(--text-muted);
  font-weight: 400;
}

.mode-btn.active {
  background: var(--accent-numbers-soft);
  border-color: var(--accent-numbers);
  color: var(--accent-numbers);
}

.nums-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.hint {
  font-size: 0.84rem;
  color: var(--text-muted);
}

.num-btn {
  background: var(--accent-numbers);
}

.num-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent-numbers) 85%, #000000);
}

.history-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.empty-msg {
  color: var(--text-muted);
  font-size: 0.9rem;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  max-height: 340px;
  overflow-y: auto;
}

.history-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
}

.hist-date {
  font-size: 0.76rem;
  color: var(--text-muted);
}

.quiz-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.progress-track {
  height: 7px;
  border-radius: var(--radius-full);
  background: var(--bg-surface-hover);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--accent-numbers);
  transition: width 0.2s ease;
}

.prompt-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
  padding: 0.75rem 0;
}

.number-hero {
  font-size: 2.75rem;
  font-weight: 800;
  color: var(--accent-numbers);
}

.speak-pill {
  padding: 0.65rem 1.1rem;
  border-radius: var(--radius-full);
  background: var(--accent-numbers-soft);
  color: var(--accent-numbers);
  border: 1px solid color-mix(in srgb, var(--accent-numbers) 35%, transparent);
  font-weight: 700;
}

.quiz-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.instant-banner {
  padding: 0.9rem 1rem;
  border-radius: var(--radius-md);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
}

.instant-banner.ok {
  background: var(--success-bg);
  border: 1px solid var(--success-border);
  color: var(--success);
}

.instant-banner.err {
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  color: var(--danger);
}

.instant-left {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.ans-reveal {
  font-size: 0.88rem;
  color: var(--text-main);
}

.results-score {
  font-size: 2rem;
  font-weight: 800;
  color: var(--accent-numbers);
}

.results-score span {
  font-size: 1.15rem;
  color: var(--text-muted);
}

.breakdown-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.breakdown-row {
  padding: 0.65rem 0.9rem;
  border-radius: var(--radius-md);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.9rem;
}

.breakdown-row.ok {
  background: var(--success-bg);
}

.breakdown-row.err {
  background: var(--danger-bg);
}

.results-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}
</style>
