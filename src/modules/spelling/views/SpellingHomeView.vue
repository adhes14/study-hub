<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useSpellingStore } from '../spellingStore'
import { SlidersHorizontal, ArrowRight } from 'lucide-vue-next'

const router = useRouter()
const store = useSpellingStore()

onMounted(async () => {
  await store.loadAll()
  await store.applyDecayOnStartup()
})
</script>

<template>
  <div class="spelling-home">
    <div class="page-header">
      <div>
        <h1 class="page-title">Spelling Bee</h1>
        <p class="page-subtitle">
          Master English spelling across 4 progressive scaffolding levels.
        </p>
      </div>
      <button type="button" class="btn-secondary" @click="router.push('/spelling/manage')">
        <SlidersHorizontal :size="16" /> Manage Words & Progress
      </button>
    </div>

    <div class="overview-card card">
      <div>
        <span class="overview-label">Overall Vocabulary Mastery</span>
        <div class="overview-value">{{ store.overallMasteryPercent }}%</div>
      </div>
      <div class="overview-meta">
        <span>{{ store.categories.length }} categories</span>
        <span>•</span>
        <span>{{ store.words.length }} total words</span>
      </div>
    </div>

    <div class="cat-grid">
      <article
        v-for="cat in store.categories"
        :key="cat.slug"
        class="cat-card card"
        @click="router.push(`/spelling/${cat.slug}`)"
      >
        <div class="cat-top">
          <div class="cat-icon" :style="{ backgroundColor: `${cat.color}20`, color: cat.color }">
            {{ cat.icon }}
          </div>
          <div class="cat-info">
            <h2>{{ cat.name }}</h2>
            <span>{{ store.getFilteredWordsForCategory(cat.slug).length }} active words</span>
          </div>
          <ArrowRight :size="18" class="cat-arrow" />
        </div>

        <div class="cat-progress-wrap">
          <div class="cat-progress-head">
            <span>Mastery</span>
            <strong>{{ store.getCategoryMasteryPercent(cat.slug) }}%</strong>
          </div>
          <div class="progress-track">
            <div
              class="progress-fill"
              :style="{
                width: `${store.getCategoryMasteryPercent(cat.slug)}%`,
                backgroundColor: cat.color
              }"
            />
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.overview-card {
  padding: 1.15rem 1.35rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
  border-left: 4px solid var(--accent-spelling);
}

.overview-label {
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.overview-value {
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--accent-spelling);
}

.overview-meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--text-muted);
  font-size: 0.9rem;
  font-weight: 600;
}

.cat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 1rem;
}

.cat-card {
  padding: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.cat-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.cat-top {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.cat-icon {
  width: 46px;
  height: 46px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.45rem;
  flex-shrink: 0;
}

.cat-info {
  flex: 1;
}

.cat-info h2 {
  font-size: 1.08rem;
  font-weight: 700;
}

.cat-info span {
  font-size: 0.82rem;
  color: var(--text-muted);
}

.cat-arrow {
  color: var(--text-muted);
}

.cat-progress-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.cat-progress-head {
  display: flex;
  justify-content: space-between;
  font-size: 0.82rem;
  color: var(--text-muted);
}

.cat-progress-head strong {
  color: var(--text-main);
}

.progress-track {
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--bg-surface-hover);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: var(--radius-full);
  transition: width 0.25s ease;
}
</style>
