<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSpellingStore } from '../spellingStore'
import { useAudio, type CachedAudioState } from '@/services/audio/useAudio'
import { useToastStore } from '@/stores/toastStore'
import { classifyWord } from '../core/classifyWord'
import type { DifficultyLevel, SpellingWord } from '@/db/database'
import { ArrowLeft, Plus, Volume2, Trash2, RefreshCw } from 'lucide-vue-next'

const router = useRouter()
const store = useSpellingStore()
const audio = useAudio()
const toast = useToastStore()

const activeTab = ref<'add' | 'words' | 'progress'>('add')

// Add words batch wizard
const batchInput = ref('')
const batchQueue = ref<
  Array<{
    word: string
    difficulty: DifficultyLevel
    reasons: string[]
    categorySlug: string
  }>
>([])
const batchIndex = ref(0)
const newCategoryName = ref('')
const newCategoryIcon = ref('📘')
const showNewCatForm = ref(false)

// Manage words filter
const filterCategory = ref('all')
const audioStatusMap = ref<Record<string, CachedAudioState>>({})

const currentDraft = computed(() => batchQueue.value[batchIndex.value] ?? null)

const filteredWords = computed(() => {
  if (filterCategory.value === 'all') return store.words
  return store.words.filter((w) => w.categorySlug === filterCategory.value)
})

const progressMatrix = computed(() => {
  const map = new Map<string, number>()
  for (const p of store.progress) {
    map.set(`${p.categorySlug}::${p.word}::${p.sublevel}`, p.score)
  }
  return map
})

function prepareBatch(): void {
  const tokens = batchInput.value
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)

  if (tokens.length === 0) return

  const defaultCat = store.categories[0]?.slug || 'daily'
  batchQueue.value = tokens.map((word) => {
    const analysis = classifyWord(word)
    return {
      word,
      difficulty: analysis.difficulty,
      reasons: analysis.reasons,
      categorySlug: defaultCat
    }
  })
  batchIndex.value = 0
}

async function createInlineCategory(): Promise<void> {
  if (!newCategoryName.value.trim()) return
  const created = await store.addCategory({
    name: newCategoryName.value.trim(),
    icon: newCategoryIcon.value || '📘',
    color: '#7c3aed'
  })
  if (currentDraft.value) {
    currentDraft.value.categorySlug = created.slug
  }
  newCategoryName.value = ''
  showNewCatForm.value = false
  toast.success(`Category "${created.name}" created.`)
}

async function confirmDraftWord(): Promise<void> {
  const draft = currentDraft.value
  if (!draft) return
  const added = await store.addWord({
    word: draft.word,
    categorySlug: draft.categorySlug,
    difficulty: draft.difficulty
  })
  if (added) {
    toast.success(`Added "${draft.word}".`)
  } else {
    toast.warning(`"${draft.word}" already exists in that category.`)
  }
  advanceBatch()
}

function advanceBatch(): void {
  if (batchIndex.value < batchQueue.value.length - 1) {
    batchIndex.value++
  } else {
    batchQueue.value = []
    batchInput.value = ''
    batchIndex.value = 0
  }
}

async function refreshAudioStatuses(): Promise<void> {
  const next: Record<string, CachedAudioState> = {}
  for (const w of filteredWords.value.slice(0, 120)) {
    next[`${w.categorySlug}::${w.word}`] = await audio.getAudioStatus(w.word, 'en-US')
  }
  audioStatusMap.value = next
}

async function handleDeleteWord(w: SpellingWord): Promise<void> {
  const ok = await toast.confirm({
    title: 'Delete Word',
    message: `Remove "${w.word}" and its progress records?`,
    confirmLabel: 'Delete',
    danger: true
  })
  if (!ok) return
  await store.deleteWord(w)
  toast.info('Word deleted.')
}

async function retryAudio(word: string): Promise<void> {
  await audio.enqueueDownload(word, 'en-US')
  toast.info(`Queued audio download for "${word}".`)
}

async function retryAllAudio(): Promise<void> {
  const count = await audio.retryFailedDownloads()
  toast.info(count > 0 ? `Re-queued ${count} failed audio file(s).` : 'No failed audio entries.')
}

function getScoreColorClass(score: number): string {
  if (score >= 70) return 'badge-high'
  if (score >= 30) return 'badge-mid'
  return 'badge-low'
}

onMounted(async () => {
  await store.loadAll()
  await refreshAudioStatuses()
})
</script>

<template>
  <div class="spelling-manage">
    <div class="top-bar">
      <button type="button" class="btn-ghost" @click="router.push('/spelling')">
        <ArrowLeft :size="16" /> Spelling Bee
      </button>
    </div>

    <div class="page-header">
      <div>
        <h1 class="page-title">Vocabulary & Progress Manager</h1>
        <p class="page-subtitle">Add custom words, adjust difficulty, and inspect mastery across all 4 levels.</p>
      </div>
    </div>

    <div class="tabs-bar card">
      <button type="button" class="tab-btn" :class="{ active: activeTab === 'add' }" @click="activeTab = 'add'">
        Add Words
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ active: activeTab === 'words' }"
        @click="
          () => {
            activeTab = 'words'
            refreshAudioStatuses()
          }
        "
      >
        Manage Words ({{ store.words.length }})
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ active: activeTab === 'progress' }"
        @click="activeTab = 'progress'"
      >
        Progress Matrix
      </button>
    </div>

    <!-- Tab 1: Add Words Wizard -->
    <div v-if="activeTab === 'add'" class="card panel">
      <template v-if="!currentDraft">
        <h3>Batch Add Words</h3>
        <p class="hint">
          Enter one or more comma-separated words. StudyHub will classify each word's difficulty automatically.
        </p>
        <textarea
          v-model="batchInput"
          rows="3"
          placeholder="e.g. bicycle, astronaut, rhythm, cloud"
        />
        <div>
          <button type="button" class="btn-primary" :disabled="!batchInput.trim()" @click="prepareBatch">
            <Plus :size="16" /> Analyze & Review Words
          </button>
        </div>
      </template>

      <template v-else>
        <div class="wizard-head">
          <span class="badge badge-neutral">Word {{ batchIndex + 1 }} of {{ batchQueue.length }}</span>
          <button type="button" class="btn-ghost btn-sm" @click="audio.speak(currentDraft.word, { force: true })">
            <Volume2 :size="16" /> Pronounce
          </button>
        </div>

        <h2 class="draft-word">{{ currentDraft.word }}</h2>

        <ul class="reasons-list">
          <li v-for="r in currentDraft.reasons" :key="r">{{ r }}</li>
        </ul>

        <div class="draft-controls">
          <div class="field">
            <label>Difficulty</label>
            <select v-model="currentDraft.difficulty">
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <div class="field">
            <label>Category</label>
            <div class="cat-select-row">
              <select v-model="currentDraft.categorySlug">
                <option v-for="c in store.categories" :key="c.slug" :value="c.slug">
                  {{ c.icon }} {{ c.name }}
                </option>
              </select>
              <button type="button" class="btn-secondary btn-sm" @click="showNewCatForm = !showNewCatForm">
                + New
              </button>
            </div>
          </div>
        </div>

        <div v-if="showNewCatForm" class="inline-cat-box">
          <input v-model="newCategoryIcon" type="text" class="icon-input" maxlength="4" />
          <input v-model="newCategoryName" type="text" placeholder="New category name" />
          <button type="button" class="btn-primary btn-sm" @click="createInlineCategory">Create</button>
        </div>

        <div class="wizard-actions">
          <button type="button" class="btn-ghost" @click="advanceBatch">Skip</button>
          <button type="button" class="btn-primary" @click="confirmDraftWord">Save Word</button>
        </div>
      </template>
    </div>

    <!-- Tab 2: Manage Words -->
    <div v-else-if="activeTab === 'words'" class="card panel">
      <div class="manage-toolbar">
        <select v-model="filterCategory" class="cat-filter" @change="refreshAudioStatuses">
          <option value="all">All Categories</option>
          <option v-for="c in store.categories" :key="c.slug" :value="c.slug">
            {{ c.icon }} {{ c.name }}
          </option>
        </select>
        <button type="button" class="btn-secondary btn-sm" @click="retryAllAudio">
          <RefreshCw :size="14" /> Retry Failed Audio
        </button>
      </div>

      <div class="words-table">
        <div v-for="w in filteredWords" :key="w.id" class="word-row">
          <div class="word-main">
            <strong>{{ w.word }}</strong>
            <span class="badge badge-neutral">{{ w.categorySlug }}</span>
            <span
              class="badge"
              :class="
                audioStatusMap[`${w.categorySlug}::${w.word}`] === 'ready'
                  ? 'badge-high'
                  : audioStatusMap[`${w.categorySlug}::${w.word}`] === 'failed'
                    ? 'badge-low'
                    : 'badge-neutral'
              "
            >
              audio: {{ audioStatusMap[`${w.categorySlug}::${w.word}`] || 'tts' }}
            </span>
          </div>
          <div class="word-actions">
            <select
              :value="w.difficulty"
              class="diff-select"
              @change="
                store.updateWordDifficulty(
                  w.id!,
                  ($event.target as HTMLSelectElement).value as DifficultyLevel
                )
              "
            >
              <option value="easy">easy</option>
              <option value="medium">medium</option>
              <option value="hard">hard</option>
            </select>
            <button type="button" class="btn-ghost btn-sm" aria-label="Play word" @click="audio.speak(w.word, { force: true })">
              <Volume2 :size="15" />
            </button>
            <button
              v-if="audioStatusMap[`${w.categorySlug}::${w.word}`] === 'failed'"
              type="button"
              class="btn-ghost btn-sm"
              aria-label="Retry audio"
              @click="retryAudio(w.word)"
            >
              <RefreshCw :size="15" />
            </button>
            <button type="button" class="btn-ghost btn-sm" aria-label="Delete word" @click="handleDeleteWord(w)">
              <Trash2 :size="15" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Tab 3: Progress Matrix -->
    <div v-else class="card panel">
      <div class="matrix-wrap">
        <table class="matrix-table">
          <thead>
            <tr>
              <th>Word</th>
              <th>Category</th>
              <th>Lvl 1</th>
              <th>Lvl 2</th>
              <th>Lvl 3</th>
              <th>Lvl 4</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="w in store.words" :key="w.id">
              <td class="word-cell">{{ w.word }}</td>
              <td>{{ w.categorySlug }}</td>
              <td v-for="lvl in 4" :key="lvl">
                <span
                  class="badge"
                  :class="getScoreColorClass(progressMatrix.get(`${w.categorySlug}::${w.word}::${lvl}`) ?? 0)"
                >
                  {{ progressMatrix.get(`${w.categorySlug}::${w.word}::${lvl}`) ?? 0 }}%
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<style scoped>
.top-bar {
  margin-bottom: 0.75rem;
}

.tabs-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding: 0.5rem;
  margin-bottom: 1rem;
}

.tab-btn {
  padding: 0.55rem 0.95rem;
  border-radius: var(--radius-sm);
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-muted);
}

.tab-btn.active {
  background: var(--accent-spelling-soft);
  color: var(--accent-spelling);
}

.panel {
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.hint {
  color: var(--text-muted);
  font-size: 0.88rem;
}

.wizard-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.draft-word {
  font-size: 1.75rem;
  font-weight: 800;
  color: var(--accent-spelling);
}

.reasons-list {
  padding-left: 1.25rem;
  color: var(--text-muted);
  font-size: 0.88rem;
}

.draft-controls {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.field label {
  font-size: 0.85rem;
  font-weight: 600;
}

.cat-select-row {
  display: flex;
  gap: 0.5rem;
}

.inline-cat-box {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.icon-input {
  width: 64px;
  text-align: center;
}

.wizard-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.65rem;
}

.manage-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.75rem;
}

.cat-filter {
  width: auto;
  min-width: 190px;
}

.words-table {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.word-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0.9rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
}

.word-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.word-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.diff-select {
  width: auto;
  padding: 0.3rem 0.55rem;
  font-size: 0.82rem;
}

.matrix-wrap {
  overflow-x: auto;
}

.matrix-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}

.matrix-table th,
.matrix-table td {
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid var(--border-color);
  text-align: left;
}

.word-cell {
  font-weight: 700;
}
</style>
