<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFlashcardsStore } from '../flashcardsStore'
import { useAudio } from '@/services/audio/useAudio'
import type { Card } from '@/db/database'
import { ArrowLeft, Shuffle, ChevronLeft, ChevronRight, RotateCw, Volume2 } from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const store = useFlashcardsStore()
const audio = useAudio()

const deckParam = computed(() => route.params.deckId as string)
const isAll = computed(() => deckParam.value === 'all')
const deckId = computed(() => (isAll.value ? 'all' : Number(deckParam.value)))
const deckTitle = computed(() =>
  isAll.value ? 'All Decks' : store.getDeckById(Number(deckParam.value))?.name || 'Study Session'
)

const sessionCards = ref<Card[]>([])
const currentIndex = ref(0)
const isFlipped = ref(false)

onMounted(async () => {
  if (store.cards.length === 0) {
    await store.loadAll()
  }
  sessionCards.value = [...store.getCardsForDeck(deckId.value)]
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  audio.stopAll()
})

const currentCard = computed(() => sessionCards.value[currentIndex.value] ?? null)

const currentLang = computed(() => {
  if (!currentCard.value) return 'en-US'
  return store.getDeckById(currentCard.value.deckId)?.ttsLang || 'en-US'
})

function shuffleCards(): void {
  sessionCards.value = [...sessionCards.value].sort(() => Math.random() - 0.5)
  currentIndex.value = 0
  isFlipped.value = false
}

function nextCard(): void {
  if (sessionCards.value.length === 0) return
  isFlipped.value = false
  currentIndex.value = (currentIndex.value + 1) % sessionCards.value.length
}

function prevCard(): void {
  if (sessionCards.value.length === 0) return
  isFlipped.value = false
  currentIndex.value =
    (currentIndex.value - 1 + sessionCards.value.length) % sessionCards.value.length
}

function speakCurrentSide(event: Event): void {
  event.stopPropagation()
  if (!currentCard.value) return
  const text = isFlipped.value ? currentCard.value.back : currentCard.value.front
  void audio.speak(text, { lang: currentLang.value, force: true })
}

function exitStudy(): void {
  router.push(isAll.value ? '/flashcards' : `/flashcards/${deckParam.value}`)
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault()
    isFlipped.value = !isFlipped.value
  } else if (e.code === 'ArrowRight') {
    nextCard()
  } else if (e.code === 'ArrowLeft') {
    prevCard()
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

    <div v-if="!currentCard" class="card empty-box">
      <p>No cards available to study.</p>
      <button type="button" class="btn-primary" @click="exitStudy">Return</button>
    </div>

    <div v-else class="stage">
      <div class="flip-scene" @click="isFlipped = !isFlipped">
        <div class="flip-card" :class="{ 'is-flipped': isFlipped }">
          <div class="flip-face flip-front card">
            <div class="face-top">
              <span class="face-label">FRONT</span>
              <button
                type="button"
                class="btn-ghost btn-sm speak-btn"
                aria-label="Read aloud"
                @click="speakCurrentSide"
              >
                <Volume2 :size="17" />
              </button>
            </div>
            <div class="face-text">{{ currentCard.front }}</div>
            <div class="face-hint"><RotateCw :size="14" /> Click or press Space to flip</div>
          </div>

          <div class="flip-face flip-back card">
            <div class="face-top">
              <span class="face-label">BACK</span>
              <button
                type="button"
                class="btn-ghost btn-sm speak-btn"
                aria-label="Read aloud"
                @click="speakCurrentSide"
              >
                <Volume2 :size="17" />
              </button>
            </div>
            <div class="face-text">{{ currentCard.back }}</div>
            <div class="face-hint"><RotateCw :size="14" /> Click or press Space to flip</div>
          </div>
        </div>
      </div>

      <div class="nav-controls">
        <button type="button" class="btn-secondary" @click="prevCard">
          <ChevronLeft :size="18" /> Previous
        </button>
        <button type="button" class="btn-primary" @click="isFlipped = !isFlipped">
          Flip Card
        </button>
        <button type="button" class="btn-secondary" @click="nextCard">
          Next <ChevronRight :size="18" />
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

.session-meta {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.session-title {
  font-weight: 700;
  font-size: 1.05rem;
}

.stage {
  max-width: 680px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
}

.flip-scene {
  perspective: 1200px;
  cursor: pointer;
}

.flip-card {
  position: relative;
  width: 100%;
  min-height: 320px;
  transform-style: preserve-3d;
  transition: transform 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}

.flip-card.is-flipped {
  transform: rotateY(180deg);
}

.flip-face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  padding: 1.5rem;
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

.face-label {
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--accent-flashcards);
}

.face-text {
  font-size: 1.35rem;
  font-weight: 600;
  text-align: center;
  line-height: 1.45;
  padding: 1rem 0.5rem;
  overflow-y: auto;
  max-height: 200px;
}

.face-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: var(--text-muted);
}

.nav-controls {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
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
