<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useFlashcardsStore } from '../flashcardsStore'
import { useToastStore } from '@/stores/toastStore'
import { isCardDue } from '../core/scheduler'
import type { Deck } from '@/db/database'
import DeckEditorModal from '../components/DeckEditorModal.vue'
import FlashcardsImportExportModal from '../components/FlashcardsImportExportModal.vue'
import {
  Plus,
  Upload,
  BookOpen,
  CheckCircle,
  Clock,
  Pencil,
  Trash2,
  FolderOpen,
  Volume2
} from 'lucide-vue-next'

const router = useRouter()
const store = useFlashcardsStore()
const toast = useToastStore()

const showDeckModal = ref(false)
const deckToEdit = ref<Deck | null>(null)
const showImportModal = ref(false)

onMounted(() => {
  void store.loadAll()
})

function deckStats(deckId: number) {
  const cards = store.getCardsForDeck(deckId)
  const count = cards.length
  const avg = count > 0 ? Math.round(cards.reduce((s, c) => s + c.score, 0) / count) : 0
  const due = cards.filter((c) => isCardDue(c)).length
  return { count, avg, due }
}

function deckLangLabel(deck: Deck): string {
  const f = (deck.frontTtsLang || deck.ttsLang || 'en-US').split('-')[0].toUpperCase()
  const b = (deck.backTtsLang || deck.ttsLang || 'en-US').split('-')[0].toUpperCase()
  return f === b ? f : `${f} → ${b}`
}

function scoreBadgeClass(avg: number): string {
  if (avg >= 70) return 'badge-high'
  if (avg >= 35) return 'badge-mid'
  return 'badge-low'
}

function openCreateDeck(): void {
  deckToEdit.value = null
  showDeckModal.value = true
}

function openEditDeck(deck: Deck): void {
  deckToEdit.value = deck
  showDeckModal.value = true
}

async function handleSaveDeck(payload: {
  id?: number
  name: string
  description?: string
  ttsLang: string
  frontTtsLang: string
  backTtsLang: string
  autoPlayTts: boolean
}): Promise<void> {
  await store.saveDeck(payload)
  showDeckModal.value = false
  toast.success(payload.id ? 'Deck updated.' : 'Deck created.')
}

async function handleDeleteDeck(deck: Deck): Promise<void> {
  if (!deck.id) return
  const ok = await toast.confirm({
    title: 'Delete Deck',
    message: `Delete "${deck.name}" and all its cards? This cannot be undone.`,
    confirmLabel: 'Delete',
    danger: true
  })
  if (!ok) return
  await store.deleteDeck(deck.id)
  toast.info('Deck deleted.')
}
</script>

<template>
  <div class="flashcards-home">
    <div class="page-header">
      <div>
        <h1 class="page-title">Flashcards</h1>
        <p class="page-subtitle">Spaced repetition decks with SM-2 scheduling and bilingual audio.</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn-secondary" @click="showImportModal = true">
          <Upload :size="16" /> Import / Export
        </button>
        <button type="button" class="btn-primary" @click="openCreateDeck">
          <Plus :size="16" /> New Deck
        </button>
      </div>
    </div>

    <!-- Global Metrics & Study All Bar -->
    <div class="stats-bar card">
      <div class="stats-metrics">
        <div class="metric-item">
          <span class="metric-label">Due Today</span>
          <span class="metric-value due">{{ store.dueCardsCount }}</span>
        </div>
        <div class="metric-item">
          <span class="metric-label">Decks</span>
          <span class="metric-value">{{ store.decks.length }}</span>
        </div>
        <div class="metric-item">
          <span class="metric-label">Total Cards</span>
          <span class="metric-value">{{ store.cards.length }}</span>
        </div>
        <div class="metric-item">
          <span class="metric-label">Avg Mastery</span>
          <span class="metric-value">{{ store.averageScore }}%</span>
        </div>
      </div>

      <div v-if="store.cards.length > 0" class="global-actions">
        <button type="button" class="btn-secondary" @click="router.push('/flashcards/all/study')">
          <BookOpen :size="16" /> Study All
        </button>
        <button type="button" class="btn-primary" @click="router.push('/flashcards/all/evaluate')">
          <CheckCircle :size="16" /> Evaluate All
        </button>
      </div>
    </div>

    <!-- Deck Grid -->
    <div v-if="store.decks.length === 0 && !store.loading" class="empty-state card">
      <FolderOpen :size="40" class="empty-icon" />
      <h3>No decks yet</h3>
      <p>Create your first flashcard deck or import an existing CSV/JSON file.</p>
      <button type="button" class="btn-primary" @click="openCreateDeck">
        <Plus :size="16" /> Create Deck
      </button>
    </div>

    <div v-else class="deck-grid">
      <article v-for="deck in store.decks" :key="deck.id" class="deck-card card">
        <div class="deck-card-top">
          <div class="deck-title-area" @click="router.push(`/flashcards/${deck.id}`)">
            <h2 class="deck-name">{{ deck.name }}</h2>
            <p v-if="deck.description" class="deck-desc">{{ deck.description }}</p>
          </div>
          <div class="deck-icon-actions">
            <button type="button" class="btn-ghost btn-sm" aria-label="Edit deck" @click="openEditDeck(deck)">
              <Pencil :size="15" />
            </button>
            <button type="button" class="btn-ghost btn-sm" aria-label="Delete deck" @click="handleDeleteDeck(deck)">
              <Trash2 :size="15" />
            </button>
          </div>
        </div>

        <div class="deck-badges">
          <span class="badge badge-neutral">{{ deckStats(deck.id!).count }} cards</span>
          <span class="badge" :class="scoreBadgeClass(deckStats(deck.id!).avg)">
            {{ deckStats(deck.id!).avg }}% mastery
          </span>
          <span v-if="deckStats(deck.id!).due > 0" class="badge badge-due">
            <Clock :size="12" /> {{ deckStats(deck.id!).due }} due
          </span>
          <span v-else-if="deckStats(deck.id!).count > 0" class="badge badge-high">
            Caught up
          </span>
          <span class="badge badge-neutral lang-badge">
            <Volume2 :size="11" /> {{ deckLangLabel(deck) }}
          </span>
        </div>

        <div class="deck-actions">
          <button type="button" class="btn-ghost btn-sm" @click="router.push(`/flashcards/${deck.id}`)">
            Manage Cards
          </button>
          <div class="deck-play-btns">
            <button
              type="button"
              class="btn-secondary btn-sm"
              :disabled="deckStats(deck.id!).count === 0"
              @click="router.push(`/flashcards/${deck.id}/study`)"
            >
              <BookOpen :size="14" /> Study
            </button>
            <button
              type="button"
              class="btn-primary btn-sm"
              :disabled="deckStats(deck.id!).count === 0"
              @click="router.push(`/flashcards/${deck.id}/evaluate`)"
            >
              <CheckCircle :size="14" /> Evaluate
            </button>
          </div>
        </div>
      </article>
    </div>

    <DeckEditorModal
      :is-open="showDeckModal"
      :deck-to-edit="deckToEdit"
      @close="showDeckModal = false"
      @save="handleSaveDeck"
    />

    <FlashcardsImportExportModal
      :is-open="showImportModal"
      @close="showImportModal = false"
    />
  </div>
</template>

<style scoped>
.header-actions {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.stats-bar {
  padding: 1.15rem 1.35rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.stats-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 1.4rem;
}

.metric-item {
  display: flex;
  flex-direction: column;
}

.metric-label {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.metric-value {
  font-size: 1.35rem;
  font-weight: 800;
}

.metric-value.due {
  color: var(--accent-flashcards);
}

.global-actions {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.deck-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 1rem;
}

.deck-card {
  padding: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.deck-card:hover {
  box-shadow: var(--shadow-md);
}

.deck-card-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
}

.deck-title-area {
  cursor: pointer;
  flex: 1;
}

.deck-name {
  font-size: 1.1rem;
  font-weight: 700;
}

.deck-desc {
  margin-top: 0.25rem;
  font-size: 0.86rem;
  color: var(--text-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.deck-icon-actions {
  display: flex;
  gap: 0.15rem;
}

.deck-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.badge-due {
  background: var(--accent-flashcards-soft);
  color: var(--accent-flashcards);
}

.lang-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.deck-actions {
  margin-top: auto;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.deck-play-btns {
  display: flex;
  gap: 0.45rem;
}

.empty-state {
  padding: 3rem 1.5rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.empty-icon {
  color: var(--text-muted);
}

@media (max-width: 520px) {
  .global-actions {
    width: 100%;
  }
  .global-actions > button {
    flex: 1;
    justify-content: center;
  }
}
</style>
