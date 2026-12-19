<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useActivityStore } from '@/stores/activityStore'
import { useFlashcardsStore } from '@/modules/flashcards/flashcardsStore'
import { useSpellingStore } from '@/modules/spelling/spellingStore'
import { useNotesStore } from '@/modules/notes/notesStore'
import {
  Flame,
  Target,
  CheckCircle2,
  Layers,
  SpellCheck,
  Calculator,
  Hash,
  FileText,
  ArrowRight
} from 'lucide-vue-next'

const router = useRouter()
const activityStore = useActivityStore()
const flashcardsStore = useFlashcardsStore()
const spellingStore = useSpellingStore()
const notesStore = useNotesStore()

onMounted(async () => {
  await Promise.all([
    activityStore.loadHistory(),
    flashcardsStore.loadAll(),
    spellingStore.loadAll(),
    notesStore.loadAll()
  ])
  await spellingStore.applyDecayOnStartup()
})

const maxDayCount = computed(() =>
  Math.max(1, ...activityStore.last7DaysActivity.map((d) => d.count))
)

const moduleCards = computed(() => [
  {
    to: '/flashcards',
    title: 'Flashcards',
    description: '3D study & SM-2 spaced repetition quizzes.',
    stat: `${flashcardsStore.decks.length} decks • ${flashcardsStore.cards.length} cards`,
    badge:
      flashcardsStore.dueCardsCount > 0
        ? `${flashcardsStore.dueCardsCount} due today`
        : `${flashcardsStore.averageScore}% mastery`,
    icon: Layers,
    accent: 'var(--accent-flashcards)',
    soft: 'var(--accent-flashcards-soft)'
  },
  {
    to: '/spelling',
    title: 'Spelling Bee',
    description: '4 progressive levels from letter tiles to audio dictation.',
    stat: `${spellingStore.words.length} words • ${spellingStore.categories.length} categories`,
    badge: `${spellingStore.overallMasteryPercent}% mastery`,
    icon: SpellCheck,
    accent: 'var(--accent-spelling)',
    soft: 'var(--accent-spelling-soft)'
  },
  {
    to: '/math',
    title: 'Math Practice',
    description: 'Arithmetic drills (+, −, ×, ÷ with remainders).',
    stat: `${activityStore.history.filter((h) => h.module === 'math').length} completed runs`,
    badge: '1–5 digits',
    icon: Calculator,
    accent: 'var(--accent-math)',
    soft: 'var(--accent-math-soft)'
  },
  {
    to: '/numbers',
    title: 'English Numbers',
    description: 'Read, listen, and spell numbers from 0 to 999,999.',
    stat: `${activityStore.history.filter((h) => h.module === 'numbers').length} completed runs`,
    badge: 'Voice + Text',
    icon: Hash,
    accent: 'var(--accent-numbers)',
    soft: 'var(--accent-numbers-soft)'
  },
  {
    to: '/notes',
    title: 'Markdown Notes',
    description: 'Offline study library with KaTeX, code & Mermaid.',
    stat: `${notesStore.documents.length} saved notes`,
    badge: '100% offline',
    icon: FileText,
    accent: 'var(--accent-notes)',
    soft: 'var(--accent-notes-soft)'
  }
])
</script>

<template>
  <div class="dashboard">
    <div class="page-header">
      <div>
        <h1 class="page-title">Welcome back to StudyHub</h1>
        <p class="page-subtitle">Your unified offline studio for flashcards, spelling, math, numbers, and notes.</p>
      </div>
    </div>

    <!-- Top KPI Strip -->
    <div class="kpi-grid">
      <div class="card kpi-card">
        <div class="kpi-icon streak"><Flame :size="20" /></div>
        <div>
          <span class="kpi-label">Study Streak</span>
          <div class="kpi-value">{{ activityStore.currentStreakDays }} day(s)</div>
        </div>
      </div>

      <div class="card kpi-card">
        <div class="kpi-icon today"><CheckCircle2 :size="20" /></div>
        <div>
          <span class="kpi-label">Today's Practice</span>
          <div class="kpi-value">
            {{ activityStore.todayStats.questions }} items ({{ activityStore.todayStats.sessions }} runs)
          </div>
        </div>
      </div>

      <div class="card kpi-card">
        <div class="kpi-icon acc"><Target :size="20" /></div>
        <div>
          <span class="kpi-label">Overall Accuracy</span>
          <div class="kpi-value">{{ activityStore.overallAccuracy }}%</div>
        </div>
      </div>
    </div>

    <!-- 5 Module Launch Cards -->
    <section class="section">
      <h2 class="section-title">Learning Modules</h2>
      <div class="modules-grid">
        <article
          v-for="mod in moduleCards"
          :key="mod.to"
          class="card module-card"
          @click="router.push(mod.to)"
        >
          <div class="mod-top">
            <div class="mod-icon" :style="{ backgroundColor: mod.soft, color: mod.accent }">
              <component :is="mod.icon" :size="22" />
            </div>
            <span class="badge badge-neutral">{{ mod.badge }}</span>
          </div>
          <h3>{{ mod.title }}</h3>
          <p class="mod-desc">{{ mod.description }}</p>
          <div class="mod-footer">
            <span class="mod-stat">{{ mod.stat }}</span>
            <ArrowRight :size="16" :style="{ color: mod.accent }" />
          </div>
        </article>
      </div>
    </section>

    <!-- Bottom Analytics & Recent Activity -->
    <div class="analytics-grid">
      <section class="card panel">
        <h3>Last 7 Days Activity</h3>
        <div class="bars-row">
          <div v-for="day in activityStore.last7DaysActivity" :key="day.label" class="bar-col">
            <div class="bar-track">
              <div
                class="bar-fill"
                :style="{ height: `${Math.max(day.count > 0 ? 12 : 0, Math.round((day.count / maxDayCount) * 100))}%` }"
                :title="`${day.count} items (${day.accuracy}% accuracy)`"
              />
            </div>
            <span class="bar-count">{{ day.count }}</span>
            <span class="bar-label">{{ day.label }}</span>
          </div>
        </div>
      </section>

      <section class="card panel">
        <h3>Recent Sessions</h3>
        <p v-if="activityStore.history.length === 0" class="empty-msg">
          Complete a session in any module to see your study log here.
        </p>
        <div v-else class="recent-list">
          <div v-for="item in activityStore.history.slice(0, 6)" :key="item.id" class="recent-row">
            <div>
              <strong class="cap">{{ item.module }}</strong>
              <span class="recent-sub"> — {{ item.subtype }}</span>
              <div class="recent-date">{{ new Date(item.timestamp).toLocaleString() }}</div>
            </div>
            <span class="badge" :class="item.accuracy >= 70 ? 'badge-high' : 'badge-mid'">
              {{ item.correct }}/{{ item.total }} ({{ item.accuracy }}%)
            </span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.9rem;
  margin-bottom: 1.75rem;
}

.kpi-card {
  padding: 1rem 1.2rem;
  display: flex;
  align-items: center;
  gap: 0.9rem;
}

.kpi-icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.kpi-icon.streak {
  background: var(--warning-bg);
  color: var(--warning);
}

.kpi-icon.today {
  background: var(--success-bg);
  color: var(--success);
}

.kpi-icon.acc {
  background: var(--primary-light);
  color: var(--primary);
}

.kpi-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.kpi-value {
  font-size: 1.15rem;
  font-weight: 800;
}

.section {
  margin-bottom: 1.75rem;
}

.section-title {
  font-size: 1.1rem;
  font-weight: 700;
  margin-bottom: 0.85rem;
}

.modules-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 1rem;
}

.module-card {
  padding: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.module-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.mod-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.mod-icon {
  width: 42px;
  height: 42px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.module-card h3 {
  font-size: 1.08rem;
  font-weight: 700;
}

.mod-desc {
  font-size: 0.86rem;
  color: var(--text-muted);
  flex: 1;
}

.mod-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 0.6rem;
  border-top: 1px solid var(--border-color);
}

.mod-stat {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-muted);
}

.analytics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 1rem;
}

.panel {
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.bars-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 0.5rem;
  align-items: end;
  height: 150px;
}

.bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  height: 100%;
}

.bar-track {
  flex: 1;
  width: 100%;
  max-width: 28px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface-hover);
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}

.bar-fill {
  width: 100%;
  background: var(--primary);
  border-radius: var(--radius-sm);
  transition: height 0.25s ease;
}

.bar-count {
  font-size: 0.72rem;
  font-weight: 700;
}

.bar-label {
  font-size: 0.72rem;
  color: var(--text-muted);
}

.empty-msg {
  color: var(--text-muted);
  font-size: 0.9rem;
}

.recent-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.recent-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.6rem;
  padding: 0.6rem 0.8rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
  font-size: 0.86rem;
}

.cap {
  text-transform: capitalize;
}

.recent-sub {
  color: var(--text-muted);
}

.recent-date {
  font-size: 0.74rem;
  color: var(--text-muted);
}
</style>
