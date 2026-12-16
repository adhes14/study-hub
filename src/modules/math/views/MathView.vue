<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useActivityStore } from '@/stores/activityStore'
import { useAudio } from '@/services/audio/useAudio'
import { useToastStore } from '@/stores/toastStore'
import {
  generateMathQuiz,
  gradeMathExercise,
  type MathExercise,
  type MathOperation
} from '../core/mathGenerator'
import { Play, RotateCcw, CheckCircle2, XCircle, AlertTriangle, Trash2, ArrowRight } from 'lucide-vue-next'

const activityStore = useActivityStore()
const audio = useAudio()
const toast = useToastStore()

const phase = ref<'setup' | 'quiz' | 'results'>('setup')
const operation = ref<MathOperation>('addition')
const count = ref(10)
const digits1 = ref(2)
const digits2 = ref(2)
const instantFeedback = ref(true)

const quiz = ref<MathExercise[]>([])
const currentIndex = ref(0)
const answerInput = ref('')
const remainderInput = ref('')
const lastInstantResult = ref<{ checked: boolean; isCorrect: boolean } | null>(null)
const results = ref<
  Array<{
    exercise: MathExercise
    userAnswer: number | null
    userRemainder: number | null
    isCorrect: boolean
  }>
>([])

const operations: Array<{ id: MathOperation; label: string; symbol: string }> = [
  { id: 'addition', label: 'Addition', symbol: '+' },
  { id: 'subtraction', label: 'Subtraction', symbol: '−' },
  { id: 'multiplication', label: 'Multiplication', symbol: '×' },
  { id: 'division', label: 'Division', symbol: '÷' }
]

const currentExercise = computed(() => quiz.value[currentIndex.value] ?? null)
const mathHistory = computed(() =>
  activityStore.history.filter((h) => h.module === 'math').slice(0, 20)
)

const correctCount = computed(() => results.value.filter((r) => r.isCorrect).length)

onMounted(() => {
  if (activityStore.history.length === 0) {
    void activityStore.loadHistory()
  }
})

function startQuiz(): void {
  const safeCount = Math.max(1, Math.min(50, Number(count.value) || 10))
  const d1 = Math.max(1, Math.min(5, Number(digits1.value) || 1))
  const d2 = Math.max(1, Math.min(5, Number(digits2.value) || 1))
  count.value = safeCount
  digits1.value = d1
  digits2.value = d2

  quiz.value = generateMathQuiz(operation.value, safeCount, d1, d2)
  currentIndex.value = 0
  results.value = []
  answerInput.value = ''
  remainderInput.value = ''
  lastInstantResult.value = null
  phase.value = 'quiz'
}

async function submitCurrent(): Promise<void> {
  const ex = currentExercise.value
  if (!ex) return

  if (lastInstantResult.value?.checked) {
    await advanceQuestion()
    return
  }

  const graded = gradeMathExercise(ex, answerInput.value, remainderInput.value)
  if (!graded.valid) {
    toast.warning('Please enter a valid integer answer.')
    return
  }

  results.value.push({
    exercise: ex,
    userAnswer: graded.parsedAnswer,
    userRemainder: graded.parsedRemainder,
    isCorrect: graded.isCorrect
  })

  if (instantFeedback.value) {
    lastInstantResult.value = { checked: true, isCorrect: graded.isCorrect }
    if (graded.isCorrect) void audio.sfxSuccess()
    else void audio.sfxError()
  } else {
    void audio.sfxClick()
    await advanceQuestion()
  }
}

async function advanceQuestion(): Promise<void> {
  answerInput.value = ''
  remainderInput.value = ''
  lastInstantResult.value = null

  if (currentIndex.value < quiz.value.length - 1) {
    currentIndex.value++
  } else {
    phase.value = 'results'
    void audio.sfxComplete()
    await activityStore.recordSession({
      module: 'math',
      subtype: operation.value,
      total: quiz.value.length,
      correct: correctCount.value,
      details: { digits1: digits1.value, digits2: digits2.value }
    })
  }
}

async function clearHistory(): Promise<void> {
  const ok = await toast.confirm({
    title: 'Clear Math History',
    message: 'Delete all recorded math practice runs?',
    confirmLabel: 'Clear',
    danger: true
  })
  if (!ok) return
  await activityStore.clearModuleHistory('math')
  toast.info('Math history cleared.')
}
</script>

<template>
  <div class="math-view">
    <div class="page-header">
      <div>
        <h1 class="page-title">Math Practice</h1>
        <p class="page-subtitle">Configurable arithmetic drills with division remainders.</p>
      </div>
    </div>

    <!-- Setup Phase -->
    <div v-if="phase === 'setup'" class="setup-grid">
      <section class="card panel">
        <h3>Configure Session</h3>

        <div class="field">
          <label>Operation</label>
          <div class="op-grid">
            <button
              v-for="op in operations"
              :key="op.id"
              type="button"
              class="op-btn"
              :class="{ active: operation === op.id }"
              @click="operation = op.id"
            >
              <span class="op-sym">{{ op.symbol }}</span>
              <span>{{ op.label }}</span>
            </button>
          </div>
        </div>

        <div class="nums-grid">
          <div class="field">
            <label for="math-count">Questions (1–50)</label>
            <input id="math-count" v-model.number="count" type="number" min="1" max="50" />
          </div>
          <div class="field">
            <label for="math-d1">1st Number Digits (1–5)</label>
            <input id="math-d1" v-model.number="digits1" type="number" min="1" max="5" />
          </div>
          <div class="field">
            <label for="math-d2">2nd Number Digits (1–5)</label>
            <input id="math-d2" v-model.number="digits2" type="number" min="1" max="5" />
          </div>
        </div>

        <label class="checkbox-row">
          <input v-model="instantFeedback" type="checkbox" />
          <span>Show instant feedback after each question</span>
        </label>

        <button type="button" class="btn-primary math-btn" @click="startQuiz">
          <Play :size="16" /> Start Practice
        </button>
      </section>

      <section class="card panel">
        <div class="history-head">
          <h3>Recent Math Runs</h3>
          <button v-if="mathHistory.length > 0" type="button" class="btn-ghost btn-sm" @click="clearHistory">
            <Trash2 :size="14" /> Clear
          </button>
        </div>

        <p v-if="mathHistory.length === 0" class="empty-msg">No math sessions recorded yet.</p>
        <div v-else class="history-list">
          <div v-for="item in mathHistory" :key="item.id" class="history-row">
            <div>
              <strong class="cap">{{ item.subtype }}</strong>
              <div class="hist-date">{{ new Date(item.timestamp).toLocaleString() }}</div>
            </div>
            <span class="badge" :class="item.accuracy >= 70 ? 'badge-high' : 'badge-mid'">
              {{ item.correct }} / {{ item.total }} ({{ item.accuracy }}%)
            </span>
          </div>
        </div>
      </section>
    </div>

    <!-- Active Quiz Phase -->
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

      <div v-if="currentExercise.warning" class="warn-banner">
        <AlertTriangle :size="16" />
        <span>{{ currentExercise.warning }}</span>
      </div>

      <div class="question-display">{{ currentExercise.question }}</div>

      <form class="quiz-form" @submit.prevent="submitCurrent">
        <div class="inputs-row">
          <div class="field">
            <label for="math-ans">
              {{ currentExercise.operationName === 'division' ? 'Quotient' : 'Answer' }}
            </label>
            <input
              id="math-ans"
              v-model="answerInput"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              placeholder="Enter integer..."
              :disabled="Boolean(lastInstantResult?.checked)"
              autofocus
            />
          </div>

          <div v-if="currentExercise.operationName === 'division'" class="field">
            <label for="math-rem">Remainder (R)</label>
            <input
              id="math-rem"
              v-model="remainderInput"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              placeholder="0"
              :disabled="Boolean(lastInstantResult?.checked)"
            />
          </div>
        </div>

        <div v-if="lastInstantResult?.checked" class="instant-banner" :class="lastInstantResult.isCorrect ? 'ok' : 'err'">
          <div class="instant-left">
            <CheckCircle2 v-if="lastInstantResult.isCorrect" :size="20" />
            <XCircle v-else :size="20" />
            <span>
              <template v-if="lastInstantResult.isCorrect">Correct!</template>
              <template v-else>
                Expected: <strong>{{ currentExercise.correctAnswer }}</strong>
                <template v-if="currentExercise.operationName === 'division'">
                  R <strong>{{ currentExercise.remainder }}</strong>
                </template>
              </template>
            </span>
          </div>
          <button type="submit" class="btn-primary math-btn">
            {{ currentIndex < quiz.length - 1 ? 'Next' : 'Finish' }} <ArrowRight :size="15" />
          </button>
        </div>

        <button v-else type="submit" class="btn-primary math-btn">
          {{ instantFeedback ? 'Check Answer' : currentIndex < quiz.length - 1 ? 'Next' : 'Finish' }}
        </button>
      </form>
    </div>

    <!-- Results Phase -->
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
          <span class="b-q">{{ row.exercise.question }}</span>
          <span class="b-ans">
            Your answer: <strong>{{ row.userAnswer }}</strong>
            <template v-if="row.exercise.operationName === 'division'">
              R {{ row.userRemainder ?? 0 }}
            </template>
            <template v-if="!row.isCorrect">
              • Correct: <strong>{{ row.exercise.correctAnswer }}</strong>
              <template v-if="row.exercise.operationName === 'division'">
                R {{ row.exercise.remainder }}
              </template>
            </template>
          </span>
        </div>
      </div>

      <div class="results-actions">
        <button type="button" class="btn-primary math-btn" @click="startQuiz">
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

.op-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.6rem;
}

.op-btn {
  padding: 0.75rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-hover);
  font-weight: 600;
}

.op-btn.active {
  background: var(--accent-math-soft);
  border-color: var(--accent-math);
  color: var(--accent-math);
}

.op-sym {
  font-size: 1.2rem;
  font-weight: 800;
}

.nums-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 0.75rem;
}

.checkbox-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.9rem;
  cursor: pointer;
}

.checkbox-row input {
  width: auto;
}

.math-btn {
  background: var(--accent-math);
}

.math-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent-math) 85%, #000000);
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

.cap {
  text-transform: capitalize;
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
  background: var(--accent-math);
  transition: width 0.2s ease;
}

.warn-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-md);
  background: var(--warning-bg);
  border: 1px solid var(--warning-border);
  color: var(--warning);
  font-size: 0.875rem;
  font-weight: 600;
}

.question-display {
  font-size: 2.25rem;
  font-weight: 800;
  text-align: center;
  padding: 0.75rem 0;
}

.quiz-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.inputs-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.75rem;
}

.instant-banner {
  padding: 0.85rem 1rem;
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
  align-items: center;
  gap: 0.5rem;
}

.results-score {
  font-size: 2rem;
  font-weight: 800;
  color: var(--accent-math);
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

.b-q {
  font-weight: 700;
}

.results-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}
</style>
