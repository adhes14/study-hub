<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFlashcardsStore } from '../flashcardsStore'
import { useActivityStore } from '@/stores/activityStore'
import { useAudio } from '@/services/audio/useAudio'
import { selectNextCard } from '../core/scheduler'
import { calculateNewScore } from '../core/scoring'
import { checkAnswer } from '../core/normalizer'
import {
  buildEvaluationQuestion,
  type EvaluationQuestion
} from '../core/evaluator'
import type { Card } from '@/db/database'
import { ArrowLeft, Volume2, CheckCircle2, XCircle, ArrowRight, Flag } from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const store = useFlashcardsStore()
const activityStore = useActivityStore()
const audio = useAudio()

const deckParam = computed(() => route.params.deckId as string)
const isAll = computed(() => deckParam.value === 'all')
const deckId = computed(() => (isAll.value ? 'all' : Number(deckParam.value)))
const deckTitle = computed(() =>
  isAll.value ? 'All Decks' : store.getDeckById(Number(deckParam.value))?.name || 'Evaluation'
)

const pool = computed(() => store.getCardsForDeck(deckId.value))

const currentCard = ref<Card | null>(null)
const currentQuestion = ref<EvaluationQuestion | null>(null)
const textAnswer = ref('')
const clozeAnswers = ref<Record<number, string>>({})
const selectedOption = ref<string | null>(null)
const feedback = ref<{ submitted: boolean; isCorrect: boolean; expectedText: string }>({
  submitted: false,
  isCorrect: false,
  expectedText: ''
})

const answeredCount = ref(0)
const correctCount = ref(0)
const sessionFinished = ref(false)

onMounted(async () => {
  if (store.cards.length === 0) {
    await store.loadAll()
  }
  loadNextQuestion()
})

onUnmounted(() => {
  audio.stopAll()
})

const currentLang = computed(() => {
  if (!currentCard.value) return 'en-US'
  return store.getDeckById(currentCard.value.deckId)?.ttsLang || 'en-US'
})

function loadNextQuestion(): void {
  const next = selectNextCard(pool.value, currentCard.value?.id)
  currentCard.value = next
  textAnswer.value = ''
  clozeAnswers.value = {}
  selectedOption.value = null
  feedback.value = { submitted: false, isCorrect: false, expectedText: '' }

  if (!next) {
    currentQuestion.value = null
    return
  }

  const question = buildEvaluationQuestion(next, pool.value)
  currentQuestion.value = question
  if (question.type === 'cloze') {
    for (const blank of question.blanks) {
      clozeAnswers.value[blank.id] = ''
    }
  }
}

async function submitAnswer(chosenOption?: string): Promise<void> {
  if (!currentCard.value || !currentQuestion.value || feedback.value.submitted) return

  let isCorrect = false
  let expectedText = currentCard.value.back

  if (currentQuestion.value.type === 'multiple_choice') {
    const picked = chosenOption ?? selectedOption.value ?? ''
    selectedOption.value = picked
    expectedText = currentQuestion.value.correctAnswer
    isCorrect = checkAnswer(picked, expectedText)
  } else if (currentQuestion.value.type === 'true_false') {
    const picked = chosenOption ?? selectedOption.value ?? ''
    selectedOption.value = picked
    expectedText = currentQuestion.value.correctAnswer
    isCorrect = picked === expectedText
  } else if (currentQuestion.value.type === 'text') {
    expectedText = currentQuestion.value.expectedAnswer
    isCorrect = checkAnswer(textAnswer.value, expectedText)
  } else if (currentQuestion.value.type === 'cloze') {
    expectedText = currentQuestion.value.originalAnswer
    isCorrect = currentQuestion.value.blanks.every((b) =>
      checkAnswer(clozeAnswers.value[b.id] || '', b.expectedWord)
    )
  }

  const newScore = calculateNewScore(currentCard.value.score, isCorrect)
  await store.recordCardEvaluation(currentCard.value.id!, isCorrect, newScore)

  answeredCount.value++
  if (isCorrect) {
    correctCount.value++
    void audio.sfxSuccess()
  } else {
    void audio.sfxError()
  }

  feedback.value = {
    submitted: true,
    isCorrect,
    expectedText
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
  sessionFinished.value = true
  void audio.sfxComplete()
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
        <span class="badge badge-neutral">Answered: {{ answeredCount }}</span>
        <span class="badge badge-high">Correct: {{ correctCount }}</span>
      </div>
      <button
        v-if="!sessionFinished && answeredCount > 0"
        type="button"
        class="btn-secondary btn-sm"
        @click="finishSession"
      >
        <Flag :size="14" /> Finish
      </button>
    </div>

    <div v-if="sessionFinished" class="card summary-card">
      <h2>Evaluation Summary</h2>
      <div class="summary-score">
        {{ correctCount }} / {{ answeredCount }}
        <span class="summary-pct">
          ({{ answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0 }}%)
        </span>
      </div>
      <p class="summary-sub">Your card mastery scores and daily study log have been updated.</p>
      <div class="summary-actions">
        <button
          type="button"
          class="btn-secondary"
          @click="
            () => {
              sessionFinished = false
              answeredCount = 0
              correctCount = 0
              loadNextQuestion()
            }
          "
        >
          Continue Evaluating
        </button>
        <button type="button" class="btn-primary" @click="exitEvaluation">Done</button>
      </div>
    </div>

    <div v-else-if="!currentCard || !currentQuestion" class="card summary-card">
      <p>No cards available in this selection.</p>
      <button type="button" class="btn-primary" @click="exitEvaluation">Return</button>
    </div>

    <div v-else class="question-card card">
      <div class="q-top">
        <span class="badge badge-neutral">{{ currentQuestion.type.replace('_', ' ') }}</span>
        <div class="q-right">
          <span class="badge badge-mid">Card Score: {{ currentCard.score }}</span>
          <button
            type="button"
            class="btn-ghost btn-sm"
            aria-label="Speak prompt"
            @click="audio.speak(currentCard.front, { lang: currentLang, force: true })"
          >
            <Volume2 :size="17" />
          </button>
        </div>
      </div>

      <h2 class="q-prompt">{{ currentCard.front }}</h2>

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
      <form v-else-if="currentQuestion.type === 'text'" class="text-form" @submit.prevent="submitAnswer()">
        <input
          v-model="textAnswer"
          type="text"
          placeholder="Type your answer..."
          :disabled="feedback.submitted"
          autofocus
        />
        <button v-if="!feedback.submitted" type="submit" class="btn-primary" :disabled="!textAnswer.trim()">
          Check Answer
        </button>
      </form>

      <!-- Cloze -->
      <form v-else-if="currentQuestion.type === 'cloze'" class="cloze-form" @submit.prevent="submitAnswer()">
        <p class="cloze-text">{{ currentQuestion.maskedText }}</p>
        <div v-for="blank in currentQuestion.blanks" :key="blank.id" class="cloze-input-row">
          <label :for="`blank-${blank.id}`">Blank #{{ blank.id }}</label>
          <input
            :id="`blank-${blank.id}`"
            v-model="clozeAnswers[blank.id]"
            type="text"
            placeholder="Missing keyword..."
            :disabled="feedback.submitted"
          />
        </div>
        <button v-if="!feedback.submitted" type="submit" class="btn-primary">
          Check Blanks
        </button>
      </form>

      <!-- Feedback Banner -->
      <div v-if="feedback.submitted" class="feedback-banner" :class="feedback.isCorrect ? 'ok' : 'err'">
        <div class="feedback-msg">
          <CheckCircle2 v-if="feedback.isCorrect" :size="20" />
          <XCircle v-else :size="20" />
          <div>
            <strong>{{ feedback.isCorrect ? 'Correct! (+5 pts)' : 'Not quite (-3 pts)' }}</strong>
            <div v-if="!feedback.isCorrect" class="expected">
              Expected: <span>{{ feedback.expectedText }}</span>
            </div>
          </div>
        </div>
        <button type="button" class="btn-primary" @click="loadNextQuestion">
          Next Card <ArrowRight :size="16" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.session-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
}

.session-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.session-title {
  font-weight: 700;
  margin-right: 0.3rem;
}

.question-card {
  max-width: 680px;
  margin: 0 auto;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.q-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.q-right {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.q-prompt {
  font-size: 1.3rem;
  font-weight: 700;
  line-height: 1.4;
}

.options-grid,
.tf-grid {
  display: grid;
  gap: 0.65rem;
}

.tf-grid {
  grid-template-columns: 1fr 1fr;
}

.option-btn {
  text-align: left;
  justify-content: flex-start;
  padding: 0.9rem 1rem;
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

.cloze-text {
  padding: 1rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
  line-height: 1.6;
  font-size: 1.02rem;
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

.feedback-banner {
  padding: 1rem;
  border-radius: var(--radius-md);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
}

.feedback-banner.ok {
  background: var(--success-bg);
  border: 1px solid var(--success-border);
  color: var(--success);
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

.expected {
  font-size: 0.9rem;
  color: var(--text-main);
  margin-top: 0.2rem;
}

.expected span {
  font-weight: 700;
}

.summary-card {
  max-width: 520px;
  margin: 0 auto;
  padding: 2.25rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
}

.summary-score {
  font-size: 2.25rem;
  font-weight: 800;
  color: var(--accent-flashcards);
}

.summary-pct {
  font-size: 1.25rem;
  color: var(--text-muted);
}

.summary-sub {
  color: var(--text-muted);
  font-size: 0.92rem;
}

.summary-actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 0.5rem;
}
</style>
