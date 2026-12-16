<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSpellingStore } from '../spellingStore'
import { ArrowLeft, Play, Sparkles, Puzzle, Headphones, Mic } from 'lucide-vue-next'

const route = useRoute()
const router = useRouter()
const store = useSpellingStore()

const categorySlug = computed(() => route.params.categorySlug as string)
const category = computed(() => store.categories.find((c) => c.slug === categorySlug.value))
const activeWordCount = computed(() => store.getFilteredWordsForCategory(categorySlug.value).length)

const sublevels = [
  {
    level: 1,
    title: 'Level 1 — Letter Tiles',
    description: 'Arrange the exact letters of the word into the slots.',
    icon: Puzzle
  },
  {
    level: 2,
    title: 'Level 2 — Tiles + Distractors',
    description: 'Build the word while ignoring 3 extra distractor letters.',
    icon: Sparkles
  },
  {
    level: 3,
    title: 'Level 3 — Hear & Write',
    description: 'Listen to the word pronunciation and type it letter by letter.',
    icon: Headphones
  },
  {
    level: 4,
    title: 'Level 4 — Letter Dictation',
    description: 'Listen to each dictated letter in sequence and type from memory.',
    icon: Mic
  }
]

onMounted(async () => {
  if (store.categories.length === 0) {
    await store.loadAll()
  }
})
</script>

<template>
  <div v-if="category" class="levels-view">
    <div class="top-bar">
      <button type="button" class="btn-ghost" @click="router.push('/spelling')">
        <ArrowLeft :size="16" /> All Categories
      </button>
    </div>

    <div class="page-header">
      <div class="title-row">
        <span class="cat-badge">{{ category.icon }}</span>
        <div>
          <h1 class="page-title">{{ category.name }}</h1>
          <p class="page-subtitle">{{ activeWordCount }} active words matching your difficulty filter</p>
        </div>
      </div>
    </div>

    <div v-if="activeWordCount === 0" class="card empty-box">
      <p>No words match your current difficulty filter in this category.</p>
      <button type="button" class="btn-primary" @click="router.push('/settings')">
        Adjust Difficulty Filter
      </button>
    </div>

    <div v-else class="levels-grid">
      <article
        v-for="lvl in sublevels"
        :key="lvl.level"
        class="level-card card"
        @click="router.push(`/spelling/${category.slug}/play/${lvl.level}`)"
      >
        <div class="level-head">
          <div class="level-icon">
            <component :is="lvl.icon" :size="20" />
          </div>
          <span class="badge badge-neutral">
            {{ store.getSublevelMasteryPercent(category.slug, lvl.level) }}% mastery
          </span>
        </div>

        <h2>{{ lvl.title }}</h2>
        <p>{{ lvl.description }}</p>

        <div class="progress-track">
          <div
            class="progress-fill"
            :style="{ width: `${store.getSublevelMasteryPercent(category.slug, lvl.level)}%` }"
          />
        </div>

        <button type="button" class="btn-primary level-play-btn">
          <Play :size="15" /> Start Practice
        </button>
      </article>
    </div>
  </div>

  <div v-else class="card empty-box">
    <p>Category not found.</p>
    <button type="button" class="btn-secondary" @click="router.push('/spelling')">Back</button>
  </div>
</template>

<style scoped>
.top-bar {
  margin-bottom: 0.75rem;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.cat-badge {
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: var(--accent-spelling-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.65rem;
}

.levels-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 1rem;
}

.level-card {
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.level-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.level-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.level-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--accent-spelling-soft);
  color: var(--accent-spelling);
  display: flex;
  align-items: center;
  justify-content: center;
}

.level-card h2 {
  font-size: 1.05rem;
  font-weight: 700;
}

.level-card p {
  font-size: 0.875rem;
  color: var(--text-muted);
  flex: 1;
}

.progress-track {
  height: 7px;
  border-radius: var(--radius-full);
  background: var(--bg-surface-hover);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: var(--accent-spelling);
  border-radius: var(--radius-full);
}

.level-play-btn {
  background: var(--accent-spelling);
}

.level-play-btn:hover {
  background: color-mix(in srgb, var(--accent-spelling) 85%, #000000);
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
