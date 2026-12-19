<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFlashcardsStore } from '../flashcardsStore'
import { useAudio } from '@/services/audio/useAudio'
import { useToastStore } from '@/stores/toastStore'
import { filterCardsByTags, getUniqueTags } from '../core/scheduler'
import { resolveCardDirection, type ResolvedDirection, type StudyDirection } from '../core/evaluator'
import type { Card, TestType } from '@/db/database'
import CardEditorModal from '../components/CardEditorModal.vue'
import {
  ArrowLeft,
  Shuffle,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Volume2,
  Headphones,
  Eye,
  Pencil,
  ArrowLeftRight
} from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const store = useFlashcardsStore()
const audio = useAudio()
const toast = useToastStore()

const deckParam = computed(() => route.params.deckId as string)
const isAll = computed(() => deckParam.value === 'all')
const deckId = computed(() => (isAll.value ? 'all' : Number(deckParam.value)))
const currentDeck = computed(() =>
  isAll.value ? undefined : store.getDeckById(Number(deckParam.value))
)
const deckTitle = computed(() =>
  isAll.value ? 'All Decks' : currentDeck.value?.name || 'Study Session'
)

const allDeckCards = computed(() => store.getCardsForDeck(deckId.value))
const availableTags = computed(() => getUniqueTags(allDeckCards.value))

const direction = ref<StudyDirection>('front_to_back')
const selectedTag = ref<string>('all')
const listeningMode = ref(false)
const autoPlay = ref(false)
const promptRevealed = ref(false)

const sessionCards = ref<Card[]>([])
const cardDirections = ref<Record<number, ResolvedDirection>>({})
const currentIndex = ref(0)
const isFlipped = ref(false)

const showEditModal = ref(false)
const dragOffsetX = ref(0)
const isDragging = ref(false)
let touchStartX = 0
let touchStartY = 0
let swipeHandled = false

onMounted(async () => {
  if (store.cards.length === 0) {
    await store.loadAll()
  }
  direction.value = store.sessionPrefs.direction
  listeningMode.value = store.sessionPrefs.listeningMode
  autoPlay.value = Boolean(currentDeck.value?.autoPlayTts ?? store.sessionPrefs.autoPlayTts)
  rebuildSession()
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  audio.stopAll()
})

function rebuildSession(shuffle = false): void {
  const tags = selectedTag.value === 'all' ? undefined : [selectedTag.value]
  let list = [...filterCardsByTags(allDeckCards.value, tags)]
  if (shuffle) {
    list = list.sort(() => Math.random() - 0.5)
  }
  sessionCards.value = list
  const dirMap: Record<number, ResolvedDirection> = {}
  for (const card of list) {
    if (card.id !== undefined) {
      dirMap[card.id] = resolveCardDirection(direction.value)
    }
  }
  cardDirections.value = dirMap
  currentIndex.value = 0
  isFlipped.value = false
  promptRevealed.value = false
  maybeAutoPlayCurrent()
}

watch([direction, selectedTag], () => {
  if (allDeckCards.value.length > 0) {
    void store.saveSessionPrefs({ direction: direction.value })
    rebuildSession(false)
  }
})

watch(listeningMode, (val) => {
  promptRevealed.value = false
  void store.saveSessionPrefs({ listeningMode: val })
  if (val) {
    maybeAutoPlayCurrent(true)
  }
})

watch(autoPlay, (val) => {
  void store.saveSessionPrefs({ autoPlayTts: val })
})

const currentCard = computed(() => sessionCards.value[currentIndex.value] ?? null)

const activeDirection = computed<ResolvedDirection>(() => {
  if (!currentCard.value || currentCard.value.id === undefined) return 'front_to_back'
  return cardDirections.value[currentCard.value.id] ?? 'front_to_back'
})

const frontSideKey = computed<'front' | 'back'>(() =>
  activeDirection.value === 'back_to_front' ? 'back' : 'front'
)
const backSideKey = computed<'front' | 'back'>(() =>
  activeDirection.value === 'back_to_front' ? 'front' : 'back'
)

const promptText = computed(() =>
  currentCard.value ? currentCard.value[frontSideKey.value] : ''
)
const answerText = computed(() =>
  currentCard.value ? currentCard.value[backSideKey.value] : ''
)

const progressPct = computed(() => {
  if (sessionCards.value.length === 0) return 0
  return Math.round(((currentIndex.value + 1) / sessionCards.value.length) * 100)
})

function speakSide(side: 'front' | 'back', event?: Event): void {
  if (event) event.stopPropagation()
  if (!currentCard.value) return
  const text = currentCard.value[side]
  const lang = store.getDeckTtsLang(currentCard.value.deckId, side)
  void audio.speak(text, { lang, force: true })
}

function speakCurrentFace(event?: Event): void {
  const side = isFlipped.value ? backSideKey.value : frontSideKey.value
  speakSide(side, event)
}

function maybeAutoPlayCurrent(forcePlay = false): void {
  if (!currentCard.value) return
  if (!forcePlay && !autoPlay.value && !listeningMode.value) return
  const side = isFlipped.value ? backSideKey.value : frontSideKey.value
  const text = currentCard.value[side]
  const lang = store.getDeckTtsLang(currentCard.value.deckId, side)
  void audio.speak(text, { lang, force: true })
}

function flipCard(): void {
  isFlipped.value = !isFlipped.value
  if (autoPlay.value) {
    maybeAutoPlayCurrent()
  }
}

function shuffleCards(): void {
  rebuildSession(true)
}

function nextCard(): void {
  if (sessionCards.value.length === 0) return
  isFlipped.value = false
  promptRevealed.value = false
  currentIndex.value = (currentIndex.value + 1) % sessionCards.value.length
  maybeAutoPlayCurrent()
}

function prevCard(): void {
  if (sessionCards.value.length === 0) return
  isFlipped.value = false
  promptRevealed.value = false
  currentIndex.value =
    (currentIndex.value - 1 + sessionCards.value.length) % sessionCards.value.length
  maybeAutoPlayCurrent()
}

function onTouchStart(e: TouchEvent): void {
  const touch = e.touches[0]
  if (!touch) return
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  isDragging.value = true
  swipeHandled = false
  dragOffsetX.value = 0
}

function onTouchMove(e: TouchEvent): void {
  if (!isDragging.value) return
  const touch = e.touches[0]
  if (!touch) return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
    dragOffsetX.value = Math.max(-110, Math.min(110, dx))
  }
}

function onTouchEnd(): void {
  if (!isDragging.value) return
  isDragging.value = false
  const dx = dragOffsetX.value
  dragOffsetX.value = 0
  if (Math.abs(dx) >= 60) {
    swipeHandled = true
    if (dx < 0) nextCard()
    else prevCard()
  }
}

function handleCardClick(): void {
  if (swipeHandled) {
    swipeHandled = false
    return
  }
  flipCard()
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
      sessionCards.value = sessionCards.value.map((c) => (c.id === payload.id ? updated : c))
    }
  }
  showEditModal.value = false
  toast.success('Card updated.')
}

function exitStudy(): void {
  router.push(isAll.value ? '/flashcards' : `/flashcards/${deckParam.value}`)
}

function handleKeydown(e: KeyboardEvent): void {
  if (showEditModal.value) return
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault()
    flipCard()
  } else if (e.code === 'ArrowRight') {
    nextCard()
  } else if (e.code === 'ArrowLeft') {
    prevCard()
  } else if (e.key.toLowerCase() === 'r') {
    speakCurrentFace()
  } else if (e.code === 'Escape') {
    exitStudy()
  }
}
</script>

<template>
  <div class="study-session">
    <div class="session-header">
      <button type="button" class="btn-ghost" @click="exitStudy">
        <ArrowLeft :size="16" /> Back
      </button>
      <div class="session-meta">
        <span class="session-title">{{ deckTitle }}</span>
        <span v-if="sessionCards.length > 0" class="badge badge-neutral">
          {{ currentIndex + 1 }} / {{ sessionCards.length }}
        </span>
      </div>
      <button type="button" class="btn-secondary btn-sm" @click="shuffleCards">
        <Shuffle :size="15" /> Shuffle
      </button>
    </div>

    <div class="progress-track">
      <div class="progress-fill" :style="{ width: `${progressPct}%` }" />
    </div>

    <!-- Compact Study Controls -->
    <div class="study-controls">
      <label class="ctrl-pill">
        <ArrowLeftRight :size="14" />
        <select v-model="direction" aria-label="Study direction">
          <option value="front_to_back">Front → Back</option>
          <option value="back_to_front">Back → Front</option>
          <option value="mixed">Mixed</option>
        </select>
      </label>

      <select v-if="availableTags.length > 0" v-model="selectedTag" class="ctrl-select" aria-label="Filter tag">
        <option value="all">All Tags</option>
        <option v-for="tag in availableTags" :key="tag" :value="tag">#{{ tag }}</option>
      </select>

      <button
        type="button"
        class="ctrl-toggle"
        :class="{ active: listeningMode }"
        @click="listeningMode = !listeningMode"
      >
        <Headphones :size="14" /> Listen
      </button>

      <button
        type="button"
        class="ctrl-toggle"
        :class="{ active: autoPlay }"
        @click="autoPlay = !autoPlay"
      >
        <Volume2 :size="14" /> Auto
      </button>
    </div>

    <div v-if="!currentCard" class="card empty-box">
      <p>No cards available to study with these filters.</p>
      <button type="button" class="btn-primary" @click="exitStudy">Return</button>
    </div>

    <div v-else class="stage">
      <div
        class="flip-scene"
        :style="{
          transform: dragOffsetX ? `translateX(${dragOffsetX}px) rotate(${dragOffsetX * 0.04}deg)` : undefined,
          transition: isDragging ? 'none' : 'transform 0.2s ease'
        }"
        @touchstart.passive="onTouchStart"
        @touchmove.passive="onTouchMove"
        @touchend="onTouchEnd"
        @click="handleCardClick"
      >
        <div class="flip-card" :class="{ 'is-flipped': isFlipped }">
          <div class="flip-face flip-front card">
            <div class="face-top">
              <span class="face-label">
                {{ frontSideKey === 'front' ? 'FRONT' : 'BACK' }}
                <span v-if="listeningMode && !promptRevealed">• AUDIO</span>
              </span>
              <div class="face-actions">
                <button
                  type="button"
                  class="btn-ghost btn-sm"
                  aria-label="Edit card"
                  @click.stop="showEditModal = true"
                >
                  <Pencil :size="15" />
                </button>
                <button
                  type="button"
                  class="btn-ghost btn-sm speak-btn"
                  aria-label="Read aloud"
                  @click="speakSide(frontSideKey, $event)"
                >
                  <Volume2 :size="17" />
                </button>
              </div>
            </div>

            <div v-if="listeningMode && !promptRevealed" class="listen-placeholder">
              <button
                type="button"
                class="audio-orb"
                aria-label="Play audio"
                @click="speakSide(frontSideKey, $event)"
              >
                <Volume2 :size="30" />
              </button>
              <button
                type="button"
                class="btn-ghost btn-sm"
                @click.stop="promptRevealed = true"
              >
                <Eye :size="14" /> Reveal text
              </button>
            </div>
            <div v-else class="face-text">{{ promptText }}</div>

            <div class="face-hint"><RotateCw :size="14" /> Tap to flip • Swipe left/right</div>
          </div>

          <div class="flip-face flip-back card">
            <div class="face-top">
              <span class="face-label">
                {{ backSideKey === 'back' ? 'ANSWER' : 'FRONT' }}
              </span>
              <div class="face-actions">
                <button
                  type="button"
                  class="btn-ghost btn-sm"
                  aria-label="Edit card"
                  @click.stop="showEditModal = true"
                >
                  <Pencil :size="15" />
                </button>
                <button
                  type="button"
                  class="btn-ghost btn-sm speak-btn"
                  aria-label="Read aloud"
                  @click="speakSide(backSideKey, $event)"
                >
                  <Volume2 :size="17" />
                </button>
              </div>
            </div>

            <div class="back-body">
              <div class="face-text">{{ answerText }}</div>
              <div v-if="currentCard.notes" class="card-notes-box">
                {{ currentCard.notes }}
              </div>
              <div v-if="currentCard.tags && currentCard.tags.length > 0" class="card-tags">
                <span v-for="tag in currentCard.tags" :key="tag" class="badge badge-neutral">
                  #{{ tag }}
                </span>
              </div>
            </div>

            <div class="face-hint"><RotateCw :size="14" /> Passive browse — SRS unchanged</div>
          </div>
        </div>
      </div>

      <div class="nav-controls">
        <button type="button" class="btn-secondary nav-btn" @click="prevCard">
          <ChevronLeft :size="20" /> Prev
        </button>
        <button type="button" class="btn-primary flip-btn" @click="flipCard">
          <RotateCw :size="18" /> Flip
        </button>
        <button type="button" class="btn-secondary nav-btn" @click="nextCard">
          Next <ChevronRight :size="20" />
        </button>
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
  margin-bottom: 0.75rem;
}

.session-meta {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.session-title {
  font-weight: 700;
  font-size: 1.02rem;
}

.progress-track {
  width: 100%;
  height: 5px;
  border-radius: var(--radius-full);
  background: var(--border-color);
  overflow: hidden;
  margin-bottom: 0.9rem;
}

.progress-fill {
  height: 100%;
  background: var(--accent-flashcards);
  transition: width 0.25s ease;
}

.study-controls {
  max-width: 680px;
  margin: 0 auto 1rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.ctrl-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.65rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-surface);
  color: var(--text-muted);
  font-size: 0.82rem;
  font-weight: 600;
}

.ctrl-pill select {
  border: none;
  background: transparent;
  padding: 0;
  width: auto;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-main);
}

.ctrl-select {
  width: auto;
  border-radius: var(--radius-full);
  padding: 0.35rem 0.7rem;
  font-size: 0.82rem;
  font-weight: 600;
}

.ctrl-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.38rem 0.75rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-surface);
  color: var(--text-muted);
  font-size: 0.82rem;
  font-weight: 600;
  cursor: pointer;
}

.ctrl-toggle.active {
  background: var(--primary-light);
  color: var(--primary-text);
  border-color: var(--primary);
}

.stage {
  max-width: 680px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.flip-scene {
  perspective: 1200px;
  cursor: pointer;
  touch-action: pan-y;
}

.flip-card {
  position: relative;
  width: 100%;
  min-height: 330px;
  transform-style: preserve-3d;
  transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.flip-card.is-flipped {
  transform: rotateY(180deg);
}

.flip-face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.flip-back {
  transform: rotateY(180deg);
  background: var(--accent-flashcards-soft);
  border-color: color-mix(in srgb, var(--accent-flashcards) 35%, var(--border-color));
}

.face-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.face-actions {
  display: flex;
  align-items: center;
  gap: 0.15rem;
}

.face-label {
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--accent-flashcards);
}

.back-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  overflow-y: auto;
  max-height: 225px;
  padding: 0.35rem 0;
}

.face-text {
  font-size: 1.35rem;
  font-weight: 600;
  text-align: center;
  line-height: 1.42;
  padding: 0.5rem;
}

.listen-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.8rem;
}

.audio-orb {
  width: 78px;
  height: 78px;
  border-radius: 50%;
  background: var(--primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-md);
}

.card-notes-box {
  font-size: 0.9rem;
  color: var(--text-muted);
  text-align: center;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: 0.6rem 0.85rem;
  max-width: 100%;
}

.card-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.3rem;
}

.face-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  color: var(--text-muted);
}

.nav-controls {
  display: grid;
  grid-template-columns: 1fr 1.25fr 1fr;
  gap: 0.6rem;
}

.nav-btn,
.flip-btn {
  min-height: 48px;
  justify-content: center;
}

.empty-box {
  padding: 2.5rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
}
</style>
