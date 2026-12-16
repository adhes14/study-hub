import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { db, stripReactive, type PracticeHistoryRecord, type StudyModule } from '@/db/database'

function startOfDayTs(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export const useActivityStore = defineStore('activity', () => {
  const history = ref<PracticeHistoryRecord[]>([])
  const loading = ref(false)

  async function loadHistory(): Promise<void> {
    loading.value = true
    try {
      history.value = await db.practiceHistory.orderBy('timestamp').reverse().toArray()
    } finally {
      loading.value = false
    }
  }

  async function recordSession(entry: {
    module: StudyModule
    subtype: string
    total: number
    correct: number
    details?: Record<string, unknown>
  }): Promise<PracticeHistoryRecord> {
    const accuracy = entry.total > 0 ? Math.round((entry.correct / entry.total) * 100) : 0
    const record: PracticeHistoryRecord = stripReactive({
      module: entry.module,
      subtype: entry.subtype,
      total: entry.total,
      correct: entry.correct,
      accuracy,
      details: entry.details,
      timestamp: Date.now()
    })
    const id = await db.practiceHistory.add(record)
    const saved = { ...record, id }
    history.value.unshift(saved)
    return saved
  }

  async function clearModuleHistory(module: StudyModule): Promise<void> {
    await db.practiceHistory.where('module').equals(module).delete()
    history.value = history.value.filter((item) => item.module !== module)
  }

  const todayStats = computed(() => {
    const todayStart = startOfDayTs(Date.now())
    const todayItems = history.value.filter((h) => h.timestamp >= todayStart)
    const questions = todayItems.reduce((sum, h) => sum + h.total, 0)
    const correct = todayItems.reduce((sum, h) => sum + h.correct, 0)
    return {
      sessions: todayItems.length,
      questions,
      correct,
      accuracy: questions > 0 ? Math.round((correct / questions) * 100) : 0
    }
  })

  const currentStreakDays = computed(() => {
    if (history.value.length === 0) return 0
    const activeDays = new Set(history.value.map((h) => startOfDayTs(h.timestamp)))
    let streak = 0
    const cursor = new Date()
    cursor.setHours(0, 0, 0, 0)

    // Allow streak to continue if user hasn't practiced today yet but practiced yesterday
    if (!activeDays.has(cursor.getTime())) {
      cursor.setDate(cursor.getDate() - 1)
      if (!activeDays.has(cursor.getTime())) return 0
    }

    while (activeDays.has(cursor.getTime())) {
      streak++
      cursor.setDate(cursor.getDate() - 1)
    }
    return streak
  })

  const overallAccuracy = computed(() => {
    const totals = history.value.reduce(
      (acc, item) => {
        acc.total += item.total
        acc.correct += item.correct
        return acc
      },
      { total: 0, correct: 0 }
    )
    return totals.total > 0 ? Math.round((totals.correct / totals.total) * 100) : 0
  })

  const last7DaysActivity = computed(() => {
    const days: Array<{ label: string; count: number; accuracy: number }> = []
    const now = new Date()
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now)
      d.setDate(now.getDate() - i)
      d.setHours(0, 0, 0, 0)
      const dayStart = d.getTime()
      const dayEnd = dayStart + 86_400_000
      const items = history.value.filter((h) => h.timestamp >= dayStart && h.timestamp < dayEnd)
      const total = items.reduce((s, x) => s + x.total, 0)
      const correct = items.reduce((s, x) => s + x.correct, 0)
      days.push({
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        count: total,
        accuracy: total > 0 ? Math.round((correct / total) * 100) : 0
      })
    }
    return days
  })

  return {
    history,
    loading,
    loadHistory,
    recordSession,
    clearModuleHistory,
    todayStats,
    currentStreakDays,
    overallAccuracy,
    last7DaysActivity
  }
})
