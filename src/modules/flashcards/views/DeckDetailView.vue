<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFlashcardsStore } from '../flashcardsStore'
import { useToastStore } from '@/stores/toastStore'
import { useAudio } from '@/services/audio/useAudio'
import { exportDeckToCSV, downloadFile } from '../core/io'
import { getUniqueTags, isCardDue } from '../core/scheduler'
import { formatIntervalLabel } from '../core/scoring'
import type { Card, TestType } from '@/db/database'
import CardEditorModal from '../components/CardEditorModal.vue'
import {
  ArrowLeft,
  Plus,
  BookOpen,
  CheckCircle,
  Download,
  Search,
  Pencil,
  Trash2,
  Volume2,
  Clock,
  Lightbulb,
  MessageSquareText
} from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const store = useFlashcardsStore()
const toast = useToastStore()
const audio = useAudio()

const deckId = computed(() => Number(route.params.deckId))
const deck = computed(() => store.getDeckById(deckId.value))
const deckCards = computed(() => store.getCardsForDeck(deckId.value))
const availableTags = computed(() => getUniqueTags(deckCards.value))
const dueCount = computed(() => deckCards.value.filter((c) => isCardDue(c)).length)

const searchQuery = ref('')
const selectedTag = ref<string>('all')
const sortBy = ref<'due' | 'newest' | 'score_asc' | 'score_desc'>('due')
const showCardModal = ref(false)
const cardToEdit = ref<Card | null>(null)

onMounted(async () => {
  if (store.decks.length === 0) {
    await store.loadAll()
  }
})

const filteredCards = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = deckCards.value.filter((c) => {
    const matchesSearch =
      !q ||
      c.front.toLowerCase().includes(q) ||
      c.back.toLowerCase().includes(q) ||
      (c.notes || '').toLowerCase().includes(q) ||
      (c.tags || []).some((t) => t.toLowerCase().includes(q))
    const matchesTag =
      selectedTag.value === 'all' ||
      (c.tags || []).some((t) => t.toLowerCase() === selectedTag.value.toLowerCase())
    return matchesSearch && matchesTag
  })
  return [...list].sort((a, b) => {
    if (sortBy.value === 'due') {
      const dueA = isCardDue(a) ? 0 : 1
      const dueB = isCardDue(b) ? 0 : 1
      if (dueA !== dueB) return dueA - dueB
      return (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0)
    }
    if (sortBy.value === 'score_asc') return a.score - b.score
    if (sortBy.value === 'score_desc') return b.score - a.score
    return b.createdAt - a.createdAt
  })
})

function scoreBadgeClass(score: number): string {
  if (score >= 70) return 'badge-high'
  if (score >= 35) return 'badge-mid'
  return 'badge-low'
}

function openAddCard(): void {
  cardToEdit.value = null
  showCardModal.value = true
}

function openEditCard(card: Card): void {
  cardToEdit.value = card
  showCardModal.value = true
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
  showCardModal.value = false
  toast.success(payload.id ? 'Card updated.' : 'Card added.')
}

async function handleDeleteCard(card: Card): Promise<void> {
  if (!card.id) return
  const ok = await toast.confirm({
    title: 'Delete Card',
    message: 'Delete this flashcard permanently?',
    confirmLabel: 'Delete',
    danger: true
  })
  if (!ok) return
  await store.deleteCard(card.id)
  toast.info('Card deleted.')
}

function exportCsv(): void {
  if (!deck.value) return
  const csv = exportDeckToCSV(deckCards.value)
  const slug = deck.value.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  downloadFile(`${slug || 'deck'}.csv`, csv, 'text/csv;charset=utf-8;')
  toast.success('Deck exported as CSV.')
}
</script>

<template>
  <div v-if="deck" class="deck-detail">
    <div class="detail-top">
      <button type="button" class="btn-ghost" @click="router.push('/flashcards')">
        <ArrowLeft :size="16" /> All Decks
      </button>
      <div class="detail-actions">
        <button type="button" class="btn-secondary btn-sm" :disabled="deckCards.length === 0" @click="exportCsv">
          <Download :size="15" /> CSV
        </button>
        <button
          type="button"
          class="btn-secondary btn-sm"
          :disabled="deckCards.length === 0"
          @click="router.push(`/flashcards/${deck.id}/study`)"
        >
          <BookOpen :size="15" /> Study
        </button>
        <button
          type="button"
          class="btn-primary btn-sm"
          :disabled="deckCards.length === 0"
          @click="router.push(`/flashcards/${deck.id}/evaluate`)"
        >
          <CheckCircle :size="15" /> Evaluate
          <span v-if="dueCount > 0" class="btn-pill">{{ dueCount }}</span>
        </button>
      </div>
    </div>

    <div class="page-header">
      <div>
        <h1 class="page-title">{{ deck.name }}</h1>
        <p v-if="deck.description" class="page-subtitle">{{ deck.description }}</p>
      </div>
      <button type="button" class="btn-primary" @click="openAddCard">
        <Plus :size="16" /> Add Card
      </button>
    </div>

    <div class="toolbar card">
      <div class="search-wrap">
        <Search :size="16" class="search-icon" />
        <input v-model="searchQuery" type="search" placeholder="Search fronts, backs, notes, or tags..." />
      </div>
      <select v-model="sortBy" class="sort-select">
        <option value="due">Due Today First</option>
        <option value="score_asc">Lowest Mastery First</option>
        <option value="score_desc">Highest Mastery First</option>
        <option value="newest">Newest First</option>
      </select>
    </div>

    <div v-if="availableTags.length > 0" class="tag-filter-row">
      <button
        type="button"
        class="tag-chip"
        :class="{ active: selectedTag === 'all' }"
        @click="selectedTag = 'all'"
      >
        All ({{ deckCards.length }})
      </button>
      <button
        v-for="tag in availableTags"
        :key="tag"
        type="button"
        class="tag-chip"
        :class="{ active: selectedTag === tag }"
        @click="selectedTag = selectedTag === tag ? 'all' : tag"
      >
        #{{ tag }}
      </button>
    </div>

    <div v-if="filteredCards.length === 0" class="empty-cards card">
      <p>{{ deckCards.length === 0 ? 'No cards in this deck yet.' : 'No cards match your filters.' }}</p>
    </div>

    <div v-else class="cards-list">
      <div v-for="card in filteredCards" :key="card.id" class="card-row card">
        <div class="card-row-content">
          <div class="card-front">{{ card.front }}</div>
          <div class="card-back">{{ card.back }}</div>
          <div class="card-meta">
            <span class="badge" :class="scoreBadgeClass(card.score)">{{ card.score }}%</span>
            <span v-if="isCardDue(card)" class="badge badge-due">
              <Clock :size="11" /> Due
            </span>
            <span v-else-if="card.intervalDays" class="badge badge-neutral">
              Next: {{ formatIntervalLabel(card.intervalDays) }}
            </span>
            <span class="badge badge-neutral">{{ card.customTestType || 'auto' }}</span>
            <span v-if="card.hint" class="meta-icon" title="Has custom hint">
              <Lightbulb :size="13" />
            </span>
            <span v-if="card.notes" class="meta-icon" title="Has explanation/example">
              <MessageSquareText :size="13" />
            </span>
            <span
              v-for="tag in card.tags || []"
              :key="tag"
              class="badge tag-mini"
              @click="selectedTag = tag"
            >
              #{{ tag }}
            </span>
          </div>
        </div>
        <div class="card-row-actions">
          <button
            type="button"
            class="btn-ghost btn-sm"
            aria-label="Speak front"
            @click="audio.speak(card.front, { lang: store.getDeckTtsLang(deck.id!, 'front'), force: true })"
          >
            <Volume2 :size="15" />
          </button>
          <button type="button" class="btn-ghost btn-sm" aria-label="Edit card" @click="openEditCard(card)">
            <Pencil :size="15" />
          </button>
          <button type="button" class="btn-ghost btn-sm" aria-label="Delete card" @click="handleDeleteCard(card)">
            <Trash2 :size="15" />
          </button>
        </div>
      </div>
    </div>

    <CardEditorModal
      :is-open="showCardModal"
      :deck-id="deckId"
      :card-to-edit="cardToEdit"
      @close="showCardModal = false"
      @save="handleSaveCard"
    />
  </div>

  <div v-else class="card empty-cards">
    <p>Deck not found.</p>
    <button type="button" class="btn-secondary" @click="router.push('/flashcards')">Back to Decks</button>
  </div>
</template>

<style scoped>
.detail-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.btn-pill {
  background: rgba(255, 255, 255, 0.25);
  border-radius: var(--radius-full);
  padding: 0.05rem 0.42rem;
  font-size: 0.72rem;
  font-weight: 700;
}

.toolbar {
  padding: 0.85rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
}

.search-wrap {
  flex: 1;
  min-width: 200px;
  position: relative;
}

.search-icon {
  position: absolute;
  left: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
}

.search-wrap input {
  padding-left: 2.3rem;
}

.sort-select {
  width: auto;
  min-width: 190px;
}

.tag-filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 1rem;
}

.tag-chip {
  padding: 0.3rem 0.75rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-surface);
  color: var(--text-muted);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.tag-chip.active {
  background: var(--primary-light);
  color: var(--primary-text);
  border-color: var(--primary);
}

.cards-list {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.card-row {
  padding: 1rem 1.15rem;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
}

.card-row-content {
  flex: 1;
  min-width: 0;
}

.card-front {
  font-weight: 700;
  margin-bottom: 0.25rem;
}

.card-back {
  color: var(--text-muted);
  font-size: 0.925rem;
  margin-bottom: 0.6rem;
}

.card-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.badge-due {
  background: var(--accent-flashcards-soft);
  color: var(--accent-flashcards);
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
}

.meta-icon {
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
}

.tag-mini {
  background: var(--bg-surface-hover);
  color: var(--text-muted);
  cursor: pointer;
}

.card-row-actions {
  display: flex;
  gap: 0.15rem;
}

.empty-cards {
  padding: 2.5rem;
  text-align: center;
  color: var(--text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.8rem;
}
</style>
