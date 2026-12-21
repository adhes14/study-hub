import { createRouter, createWebHistory } from 'vue-router'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, _from, saved) {
    if (to.hash) return { el: to.hash, behavior: 'smooth' }
    return saved ?? undefined
  },
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: () => import('@/views/DashboardView.vue')
    },
    {
      path: '/flashcards',
      name: 'flashcards-home',
      component: () => import('@/modules/flashcards/views/FlashcardsHomeView.vue')
    },
    {
      path: '/flashcards/:deckId',
      name: 'flashcards-detail',
      component: () => import('@/modules/flashcards/views/DeckDetailView.vue')
    },
    {
      path: '/flashcards/:deckId/study',
      name: 'flashcards-study',
      component: () => import('@/modules/flashcards/views/StudySessionView.vue')
    },
    {
      path: '/flashcards/:deckId/evaluate',
      name: 'flashcards-evaluate',
      component: () => import('@/modules/flashcards/views/EvaluateSessionView.vue')
    },
    {
      path: '/spelling',
      name: 'spelling-home',
      component: () => import('@/modules/spelling/views/SpellingHomeView.vue')
    },
    {
      path: '/spelling/manage',
      name: 'spelling-manage',
      component: () => import('@/modules/spelling/views/SpellingManageView.vue')
    },
    {
      path: '/spelling/:categorySlug',
      name: 'spelling-levels',
      component: () => import('@/modules/spelling/views/SpellingLevelsView.vue')
    },
    {
      path: '/spelling/:categorySlug/play/:sublevel',
      name: 'spelling-play',
      component: () => import('@/modules/spelling/views/SpellingGameView.vue')
    },
    {
      path: '/math',
      name: 'math',
      component: () => import('@/modules/math/views/MathView.vue')
    },
    {
      path: '/numbers',
      name: 'numbers',
      component: () => import('@/modules/numbers/views/NumbersView.vue')
    },
    {
      path: '/notes',
      name: 'notes',
      component: () => import('@/modules/notes/views/NotesView.vue')
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue')
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ]
})
