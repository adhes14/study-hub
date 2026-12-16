import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { db } from '@/db/database'
import { hasGoogleTtsApiKey } from '@/services/audio/googleTts'

export type ThemePreference = 'light' | 'dark' | 'system'

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<ThemePreference>('system')
  const systemDark = ref(
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  )

  const sfxEnabled = ref(true)
  const ttsEnabled = ref(true)
  const ttsRate = ref(0.85)

  const spellingDifficultyFilter = ref<string>('easy,medium,hard')
  const spellingSessionLimit = ref<number>(10)
  const spellingDecayPerDay = ref<number>(5)

  const hasGoogleKey = ref(false)
  const loaded = ref(false)

  const resolvedTheme = computed<'light' | 'dark'>(() => {
    if (theme.value === 'system') {
      return systemDark.value ? 'dark' : 'light'
    }
    return theme.value
  })

  function applyThemeToDom(): void {
    if (typeof document === 'undefined') return
    document.documentElement.setAttribute('data-theme', resolvedTheme.value)
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedTheme.value === 'dark' ? '#0f172a' : '#2563eb')
    }
  }

  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', (e) => {
      systemDark.value = e.matches
      applyThemeToDom()
    })
  }

  async function load(): Promise<void> {
    const rows = await db.settings.toArray()
    const map = new Map<string, unknown>(rows.map((r) => [r.key, r.value]))

    const savedTheme = map.get('theme')
    if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') {
      theme.value = savedTheme
    }
    if (typeof map.get('sfxEnabled') === 'boolean') sfxEnabled.value = map.get('sfxEnabled') as boolean
    if (typeof map.get('ttsEnabled') === 'boolean') ttsEnabled.value = map.get('ttsEnabled') as boolean
    if (typeof map.get('ttsRate') === 'number') ttsRate.value = map.get('ttsRate') as number
    if (typeof map.get('spellingDifficultyFilter') === 'string') {
      spellingDifficultyFilter.value = map.get('spellingDifficultyFilter') as string
    }
    if (typeof map.get('spellingSessionLimit') === 'number') {
      spellingSessionLimit.value = map.get('spellingSessionLimit') as number
    }
    if (typeof map.get('spellingDecayPerDay') === 'number') {
      spellingDecayPerDay.value = map.get('spellingDecayPerDay') as number
    }

    hasGoogleKey.value = await hasGoogleTtsApiKey()
    applyThemeToDom()
    loaded.value = true
  }

  async function setTheme(next: ThemePreference): Promise<void> {
    theme.value = next
    applyThemeToDom()
    await db.settings.put({ key: 'theme', value: next })
  }

  async function toggleLightDark(): Promise<void> {
    const next: ThemePreference = resolvedTheme.value === 'dark' ? 'light' : 'dark'
    await setTheme(next)
  }

  async function setSfxEnabled(val: boolean): Promise<void> {
    sfxEnabled.value = val
    await db.settings.put({ key: 'sfxEnabled', value: val })
  }

  async function setTtsEnabled(val: boolean): Promise<void> {
    ttsEnabled.value = val
    await db.settings.put({ key: 'ttsEnabled', value: val })
  }

  async function setTtsRate(val: number): Promise<void> {
    const clamped = Math.min(1.5, Math.max(0.5, val))
    ttsRate.value = clamped
    await db.settings.put({ key: 'ttsRate', value: clamped })
  }

  async function setSpellingConfig(opts: {
    difficultyFilter?: string
    sessionLimit?: number
    decayPerDay?: number
  }): Promise<void> {
    if (opts.difficultyFilter !== undefined) {
      spellingDifficultyFilter.value = opts.difficultyFilter
      await db.settings.put({ key: 'spellingDifficultyFilter', value: opts.difficultyFilter })
    }
    if (opts.sessionLimit !== undefined) {
      const clamped = Math.min(30, Math.max(3, opts.sessionLimit))
      spellingSessionLimit.value = clamped
      await db.settings.put({ key: 'spellingSessionLimit', value: clamped })
    }
    if (opts.decayPerDay !== undefined) {
      const clamped = Math.min(25, Math.max(0, opts.decayPerDay))
      spellingDecayPerDay.value = clamped
      await db.settings.put({ key: 'spellingDecayPerDay', value: clamped })
    }
  }

  async function saveGoogleTtsApiKey(apiKey: string): Promise<void> {
    const trimmed = apiKey.trim()
    if (!trimmed) {
      await db.settings.delete('googleTtsApiKey')
      hasGoogleKey.value = false
    } else {
      await db.settings.put({ key: 'googleTtsApiKey', value: trimmed })
      hasGoogleKey.value = true
    }
  }

  return {
    theme,
    resolvedTheme,
    sfxEnabled,
    ttsEnabled,
    ttsRate,
    spellingDifficultyFilter,
    spellingSessionLimit,
    spellingDecayPerDay,
    hasGoogleKey,
    loaded,
    load,
    setTheme,
    toggleLightDark,
    setSfxEnabled,
    setTtsEnabled,
    setTtsRate,
    setSpellingConfig,
    saveGoogleTtsApiKey
  }
})
