<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Sortable from 'sortablejs'
import { useSpellingStore } from '../spellingStore'
import { useActivityStore } from '@/stores/activityStore'
import { useAudio } from '@/services/audio/useAudio'
import {
  createLetterPool,
  createWordSlots,
  isWordCompleted,
  tryPlaceTile,
  type LetterTile,
  type WordSlot
} from '../core/tileLogic'
import { MAX_SPELLING_ERRORS } from '../core/scoring'
import type { LetterSequenceHandle } from '@/services/audio/letterAudio'
import QwertyKeyboard from '../components/QwertyKeyboard.vue'
import { ArrowLeft, Volume2, RotateCcw, Star, ArrowRight, CheckCircle2, XCircle } from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const store = useSpellingStore()
const activityStore = useActivityStore()
const audio = useAudio()

const categorySlug = computed(() => route.params.categorySlug as string)
const sublevel = computed(() => Number(route.params.sublevel) || 1)
const currentWordObj = computed(() => store.sessionWords[store.sessionIndex] ?? null)

const phase = ref<'playing' | 'word-result' | 'session-summary'>('playing')
const slots = ref<WordSlot[]>([])
const pool = ref<LetterTile[]>([])
const typedChars = ref<string[]>([])
const cursorIndex = ref(0)
const errors = ref(0)
const lastWordStars = ref(0)
const wordFailed = ref(false)
const shakingIndex = ref<number | null>(null)
const isDictating = ref(false)
const poolRef = ref<HTMLElement | null>(null)
let sortablePool: Sortable | null = null
let activeDictation: LetterSequenceHandle | null = null

const isTileMode = computed(() => sublevel.value === 1 || sublevel.value === 2)

function cancelActiveDictation(): void {
  if (activeDictation) {
    activeDictation.cancel()
    activeDictation = null
  }
  isDictating.value = false
}

function setupWord(): void {
  cancelActiveDictation()
  audio.stopAll()

  const wordObj = currentWordObj.value
  if (!wordObj) {
    void completeSession()
    return
  }

  const w = wordObj.word.toLowerCase()
  errors.value = 0
  wordFailed.value = false
  lastWordStars.value = 0
  phase.value = 'playing'

  if (isTileMode.value) {
    slots.value = createWordSlots(w)
    pool.value = createLetterPool(w, sublevel.value === 2 ? 3 : 0)
    void nextTick(() => initSortablePool())
  } else {
    typedChars.value = Array.from(w).map((ch) => (ch === ' ' ? ' ' : ''))
    const firstWritable = typedChars.value.findIndex((c) => c === '')
    cursorIndex.value = firstWritable >= 0 ? firstWritable : 0
  }

  // Trigger audio
  if (sublevel.value === 4) {
    void triggerDictation(w)
  } else {
    void audio.speak(w, { lang: 'en-US', rate: 0.78 })
  }
}

async function triggerDictation(word: string): Promise<void> {
  cancelActiveDictation()
  isDictating.value = true
  const handle = audio.playLetterSequence(word, 1750)
  activeDictation = handle
  await handle.promise
  if (activeDictation === handle) {
    isDictating.value = false
    activeDictation = null
  }
}

function replayAudio(): void {
  const w = currentWordObj.value?.word
  if (!w) return
  if (sublevel.value === 4) {
    void triggerDictation(w)
  } else {
    void audio.speak(w, { lang: 'en-US', rate: 0.78, force: true })
  }
}

function initSortablePool(): void {
  if (sortablePool) {
    sortablePool.destroy()
    sortablePool = null
  }
  if (!poolRef.value) return
  sortablePool = Sortable.create(poolRef.value, {
    group: { name: 'spelling-letters', pull: 'clone', put: false },
    sort: false,
    animation: 150,
    onEnd: (evt) => {
      const tileId = evt.item.getAttribute('data-tile-id')
      if (!tileId) return
      // Revert DOM move so Vue remains source of truth
      if (evt.from && evt.item.parentNode !== evt.from) {
        evt.from.insertBefore(evt.item, evt.from.children[evt.oldIndex ?? 0] ?? null)
      }
      const targetSlotAttr = evt.to?.getAttribute('data-slot-index')
      const targetIdx = targetSlotAttr !== null && targetSlotAttr !== undefined ? Number(targetSlotAttr) : undefined
      handleTileSelect(tileId, Number.isNaN(targetIdx) ? undefined : targetIdx)
    }
  })
}

function triggerError(slotIdx?: number): void {
  errors.value++
  void audio.sfxError()
  if (slotIdx !== undefined) {
    shakingIndex.value = slotIdx
    setTimeout(() => {
      if (shakingIndex.value === slotIdx) shakingIndex.value = null
    }, 350)
  }
  if (errors.value >= MAX_SPELLING_ERRORS) {
    wordFailed.value = true
    void finishCurrentWord()
  }
}

function handleTileSelect(tileId: string, targetSlotIndex?: number): void {
  if (phase.value !== 'playing') return
  const res = tryPlaceTile(slots.value, pool.value, tileId, targetSlotIndex)
  if (!res.isMatch && res.slotIndex >= 0) {
    triggerError(res.slotIndex)
    return
  }
  if (res.placed) {
    void audio.sfxClick()
    if (isWordCompleted(slots.value)) {
      void finishCurrentWord()
    }
  }
}

function moveCursorNext(): void {
  const word = currentWordObj.value?.word || ''
  for (let i = cursorIndex.value + 1; i < word.length; i++) {
    if (word[i] !== ' ') {
      cursorIndex.value = i
      return
    }
  }
}

function moveCursorPrev(): void {
  const word = currentWordObj.value?.word || ''
  for (let i = cursorIndex.value - 1; i >= 0; i--) {
    if (word[i] !== ' ') {
      cursorIndex.value = i
      return
    }
  }
}

function handleTypedChar(ch: string): void {
  if (phase.value !== 'playing' || isTileMode.value) return
  const word = currentWordObj.value?.word.toLowerCase() || ''
  if (!word) return

  if (ch === ' ') {
    moveCursorNext()
    return
  }

  if (!/^[a-z\-']$/i.test(ch)) return

  if (sublevel.value === 3) {
    void audio.playLetter(ch)
  }

  if (cursorIndex.value < word.length && word[cursorIndex.value] !== ' ') {
    typedChars.value[cursorIndex.value] = ch.toLowerCase()
    moveCursorNext()
  }
}

function handleBackspace(): void {
  if (phase.value !== 'playing' || isTileMode.value) return
  const word = currentWordObj.value?.word || ''
  if (!word) return

  if (typedChars.value[cursorIndex.value] && word[cursorIndex.value] !== ' ') {
    typedChars.value[cursorIndex.value] = ''
  } else {
    moveCursorPrev()
    if (word[cursorIndex.value] !== ' ') {
      typedChars.value[cursorIndex.value] = ''
    }
  }
}

function submitTypedWord(): void {
  if (phase.value !== 'playing' || isTileMode.value) return
  if (sublevel.value === 4 && isDictating.value) return
  const word = currentWordObj.value?.word.toLowerCase() || ''
  const attempt = typedChars.value.join('').toLowerCase()

  if (attempt === word) {
    void finishCurrentWord()
  } else {
    triggerError()
  }
}

async function finishCurrentWord(): Promise<void> {
  cancelActiveDictation()
  const wordObj = currentWordObj.value
  if (!wordObj) return

  lastWordStars.value = await store.recordWordResult(wordObj.word, errors.value)
  if (wordFailed.value) {
    void audio.sfxError()
  } else {
    void audio.sfxSuccess()
  }
  phase.value = 'word-result'
  void audio.speak(wordObj.word, { lang: 'en-US', rate: 0.78 })
}

function goNextWord(): void {
  if (store.sessionIndex < store.sessionWords.length - 1) {
    store.sessionIndex++
    setupWord()
  } else {
    void completeSession()
  }
}

async function completeSession(): Promise<void> {
  cancelActiveDictation()
  phase.value = 'session-summary'
  void audio.sfxComplete()

  if (!store.isRetryRound && store.fullSessionWords.length > 0) {
    const total = store.fullSessionWords.length
    const passed = store.fullSessionWords.filter(
      (w) => (store.sessionStars[w.word] ?? 0) > 0
    ).length
    await activityStore.recordSession({
      module: 'spelling',
      subtype: `${categorySlug.value} (Level ${sublevel.value})`,
      total,
      correct: passed
    })
  }
}

const missedWords = computed(() =>
  store.fullSessionWords.filter((w) => (store.sessionStars[w.word] ?? 0) === 0)
)

function retryMissed(): void {
  if (missedWords.value.length === 0) return
  store.startRetryRound(missedWords.value)
  setupWord()
}

function playAnotherSession(): void {
  store.prepareSession(categorySlug.value, sublevel.value)
  setupWord()
}

function handlePhysicalKey(e: KeyboardEvent): void {
  if (phase.value !== 'playing' || isTileMode.value) return
  if (e.ctrlKey || e.metaKey || e.altKey) return

  if (e.key === 'Backspace') {
    e.preventDefault()
    handleBackspace()
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    moveCursorPrev()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    moveCursorNext()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    submitTypedWord()
  } else if (/^[a-z\-']$/i.test(e.key)) {
    e.preventDefault()
    handleTypedChar(e.key)
  }
}

onMounted(async () => {
  if (store.categories.length === 0) {
    await store.loadAll()
  }
  store.prepareSession(categorySlug.value, sublevel.value)
  setupWord()
  window.addEventListener('keydown', handlePhysicalKey)
})

onUnmounted(() => {
  cancelActiveDictation()
  audio.stopAll()
  sortablePool?.destroy()
  window.removeEventListener('keydown', handlePhysicalKey)
})
</script>

<template>
  <div class="spelling-game">
    <div class="game-top">
      <button type="button" class="btn-ghost" @click="router.push(`/spelling/${categorySlug}`)">
        <ArrowLeft :size="16" /> Levels
      </button>
      <div v-if="phase !== 'session-summary' && store.sessionWords.length > 0" class="game-meta">
        <span class="badge badge-neutral">
          Word {{ store.sessionIndex + 1 }} / {{ store.sessionWords.length }}
        </span>
        <span class="badge" :class="errors >= 3 ? 'badge-low' : 'badge-mid'">
          Errors: {{ errors }} / {{ MAX_SPELLING_ERRORS }}
        </span>
      </div>
    </div>

    <!-- Playing Phase -->
    <div v-if="phase === 'playing' && currentWordObj" class="game-card card">
      <div class="audio-hero">
        <button type="button" class="speak-circle" @click="replayAudio">
          <Volume2 :size="26" />
        </button>
        <p class="audio-caption">
          <template v-if="sublevel === 4">
            {{ isDictating ? 'Listening to letter dictation...' : 'Tap to replay letter dictation' }}
          </template>
          <template v-else>
            Tap to hear the word ({{ currentWordObj.difficulty }})
          </template>
        </p>
      </div>

      <!-- Sublevels 1 & 2: Slots + Tile Pool -->
      <template v-if="isTileMode">
        <div class="slots-row">
          <div
            v-for="slot in slots"
            :key="slot.index"
            :data-slot-index="slot.index"
            class="letter-slot"
            :class="{
              'is-space': slot.isSpace,
              'is-filled': slot.filledChar !== null && !slot.isSpace,
              'is-shake': shakingIndex === slot.index
            }"
          >
            {{ slot.isSpace ? '' : slot.filledChar?.toUpperCase() || '' }}
          </div>
        </div>

        <div ref="poolRef" class="pool-row">
          <button
            v-for="tile in pool"
            :key="tile.id"
            :data-tile-id="tile.id"
            type="button"
            class="tile-btn"
            :class="{ 'is-used': tile.isUsed }"
            :disabled="tile.isUsed"
            @click="handleTileSelect(tile.id)"
          >
            {{ tile.char.toUpperCase() }}
          </button>
        </div>
      </template>

      <!-- Sublevels 3 & 4: Interactive Writing Line + QWERTY -->
      <template v-else>
        <div class="slots-row">
          <button
            v-for="(ch, idx) in typedChars"
            :key="idx"
            type="button"
            class="letter-slot interactive"
            :class="{
              'is-space': currentWordObj.word[idx] === ' ',
              'is-cursor': cursorIndex === idx && currentWordObj.word[idx] !== ' ',
              'is-filled': ch !== '' && currentWordObj.word[idx] !== ' '
            }"
            :disabled="currentWordObj.word[idx] === ' '"
            @click="cursorIndex = idx"
          >
            {{ currentWordObj.word[idx] === ' ' ? '' : ch.toUpperCase() }}
          </button>
        </div>

        <QwertyKeyboard
          :has-space="currentWordObj.word.includes(' ')"
          :submit-disabled="sublevel === 4 && isDictating"
          @key="handleTypedChar"
          @backspace="handleBackspace"
          @submit="submitTypedWord"
        />
      </template>
    </div>

    <!-- Word Result Phase -->
    <div v-else-if="phase === 'word-result' && currentWordObj" class="result-card card">
      <div class="result-icon" :class="wordFailed ? 'err' : 'ok'">
        <XCircle v-if="wordFailed" :size="40" />
        <CheckCircle2 v-else :size="40" />
      </div>

      <h2>{{ wordFailed ? 'Keep Practicing!' : 'Well Done!' }}</h2>
      <div class="revealed-word">{{ currentWordObj.word }}</div>

      <div class="stars-row">
        <Star
          v-for="n in 3"
          :key="n"
          :size="28"
          :fill="n <= lastWordStars ? '#f59e0b' : 'none'"
          :color="n <= lastWordStars ? '#f59e0b' : 'var(--border-color)'"
        />
      </div>

      <div class="result-actions">
        <button type="button" class="btn-secondary" @click="audio.speak(currentWordObj.word, { force: true })">
          <Volume2 :size="16" /> Hear Again
        </button>
        <button type="button" class="btn-primary" @click="goNextWord">
          {{ store.sessionIndex < store.sessionWords.length - 1 ? 'Next Word' : 'View Summary' }}
          <ArrowRight :size="16" />
        </button>
      </div>
    </div>

    <!-- Session Summary Phase -->
    <div v-else-if="phase === 'session-summary'" class="summary-card card">
      <h2>Session Complete!</h2>
      <p class="summary-sub">Review your spelling stars for each word in this round.</p>

      <div class="summary-list">
        <div v-for="w in store.fullSessionWords" :key="w.word" class="summary-row">
          <span class="summary-word">{{ w.word }}</span>
          <span class="summary-stars">
            <Star
              v-for="n in 3"
              :key="n"
              :size="16"
              :fill="n <= (store.sessionStars[w.word] ?? 0) ? '#f59e0b' : 'none'"
              :color="n <= (store.sessionStars[w.word] ?? 0) ? '#f59e0b' : 'var(--border-color)'"
            />
          </span>
        </div>
      </div>

      <div class="summary-actions">
        <button v-if="missedWords.length > 0" type="button" class="btn-secondary" @click="retryMissed">
          <RotateCcw :size="16" /> Retry Missed ({{ missedWords.length }})
        </button>
        <button type="button" class="btn-primary" @click="playAnotherSession">
          Play Another Session
        </button>
        <button type="button" class="btn-ghost" @click="router.push(`/spelling/${categorySlug}`)">
          Back to Levels
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.game-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.25rem;
}

.game-meta {
  display: flex;
  gap: 0.5rem;
}

.game-card,
.result-card,
.summary-card {
  max-width: 680px;
  margin: 0 auto;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
}

.audio-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
}

.speak-circle {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: var(--accent-spelling);
  color: #ffffff;
  box-shadow: var(--shadow-md);
}

.speak-circle:hover {
  transform: scale(1.04);
}

.audio-caption {
  font-size: 0.86rem;
  color: var(--text-muted);
}

.slots-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
}

.letter-slot {
  width: 42px;
  height: 50px;
  border-radius: var(--radius-sm);
  border: 2px dashed var(--border-color);
  background: var(--bg-surface-hover);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.25rem;
  font-weight: 800;
}

.letter-slot.is-space {
  width: 18px;
  border: none;
  background: transparent;
}

.letter-slot.is-filled {
  border-style: solid;
  border-color: var(--accent-spelling);
  background: var(--accent-spelling-soft);
  color: var(--accent-spelling);
}

.letter-slot.interactive.is-cursor {
  border-style: solid;
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2);
}

.letter-slot.is-shake {
  animation: shake 0.3s ease;
  border-color: var(--danger);
}

.pool-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}

.tile-btn {
  width: 44px;
  height: 48px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-color);
  background: var(--bg-surface);
  font-size: 1.15rem;
  font-weight: 800;
  box-shadow: var(--shadow-sm);
}

.tile-btn:hover:not(:disabled) {
  border-color: var(--accent-spelling);
  transform: translateY(-2px);
}

.tile-btn.is-used {
  opacity: 0.25;
  transform: none;
}

.result-card,
.summary-card {
  text-align: center;
  align-items: center;
}

.result-icon.ok {
  color: var(--success);
}

.result-icon.err {
  color: var(--danger);
}

.revealed-word {
  font-size: 2rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--accent-spelling);
}

.stars-row {
  display: flex;
  gap: 0.45rem;
}

.result-actions,
.summary-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.7rem;
}

.summary-sub {
  color: var(--text-muted);
  font-size: 0.9rem;
}

.summary-list {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.summary-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.65rem 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
}

.summary-word {
  font-weight: 700;
}

.summary-stars {
  display: flex;
  gap: 0.2rem;
}

@keyframes shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-5px); }
  75% { transform: translateX(5px); }
}
</style>
