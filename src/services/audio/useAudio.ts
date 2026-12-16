import { ref } from 'vue'
import { db } from '@/db/database'
import { speakViaSynthesis, stopSpeech } from './speech'
import { useAudioDownloadQueue } from './downloadQueue'
import { playLetterAudio, playLetterSequence } from './letterAudio'
import { playClickSfx, playErrorSfx, playSuccessSfx, playCompleteSfx } from './sfx'

export type CachedAudioState = 'ready' | 'pending' | 'failed' | 'missing'

const speaking = ref(false)
let activeElement: HTMLAudioElement | null = null
let activeObjectUrl: string | null = null

function cleanupActiveAudio(): void {
  stopSpeech()
  if (activeElement) {
    activeElement.pause()
    activeElement.removeAttribute('src')
    activeElement.load()
    activeElement = null
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl)
    activeObjectUrl = null
  }
  speaking.value = false
}

export function useAudio() {
  const downloadQueue = useAudioDownloadQueue()

  async function isTtsEnabled(): Promise<{ enabled: boolean; rate: number }> {
    const [enabledRow, rateRow] = await Promise.all([
      db.settings.get('ttsEnabled'),
      db.settings.get('ttsRate')
    ])
    return {
      enabled: enabledRow ? Boolean(enabledRow.value) : true,
      rate: typeof rateRow?.value === 'number' ? rateRow.value : 0.85
    }
  }

  async function isSfxEnabled(): Promise<boolean> {
    const row = await db.settings.get('sfxEnabled')
    return row ? Boolean(row.value) : true
  }

  async function speak(
    text: string,
    options: { lang?: string; rate?: number; skipCache?: boolean; force?: boolean } = {}
  ): Promise<void> {
    const cleaned = text.trim()
    if (!cleaned) return

    const prefs = await isTtsEnabled()
    if (!prefs.enabled && !options.force) return

    const lang = options.lang ?? 'en-US'
    const rate = options.rate ?? prefs.rate
    const normalizedKey = cleaned.toLowerCase()

    cleanupActiveAudio()

    const fallback = () => {
      speakViaSynthesis(cleaned, {
        lang,
        rate,
        onStart: () => {
          speaking.value = true
        },
        onEnd: () => {
          speaking.value = false
        },
        onError: () => {
          speaking.value = false
        }
      })
    }

    if (options.skipCache || cleaned.length > 120) {
      fallback()
      return
    }

    try {
      const record = await db.audioCache
        .where('[text+lang]')
        .equals([normalizedKey, lang])
        .first()

      if (record && record.status === 'ready' && record.blob) {
        const url = URL.createObjectURL(record.blob)
        activeObjectUrl = url
        const audio = new Audio(url)
        activeElement = audio

        audio.onended = () => cleanupActiveAudio()
        audio.onerror = () => {
          cleanupActiveAudio()
          fallback()
        }

        try {
          await audio.play()
          speaking.value = true
          if (record.id !== undefined) {
            db.audioCache.update(record.id, { lastPlayedAt: Date.now() }).catch(() => {})
          }
          return
        } catch {
          cleanupActiveAudio()
          fallback()
          void downloadQueue.enqueueDownload(normalizedKey, lang)
          return
        }
      }

      fallback()
      void downloadQueue.enqueueDownload(normalizedKey, lang)
    } catch {
      fallback()
    }
  }

  async function getAudioStatus(text: string, lang = 'en-US'): Promise<CachedAudioState> {
    const normalized = text.trim().toLowerCase()
    const key = `${normalized}||${lang}`
    if (downloadQueue.enqueuedSet.has(key)) return 'pending'
    try {
      const record = await db.audioCache
        .where('[text+lang]')
        .equals([normalized, lang])
        .first()
      if (!record) return 'missing'
      return record.status
    } catch {
      return 'missing'
    }
  }

  async function sfxClick(): Promise<void> {
    playClickSfx(await isSfxEnabled())
  }

  async function sfxSuccess(): Promise<void> {
    playSuccessSfx(await isSfxEnabled())
  }

  async function sfxError(): Promise<void> {
    playErrorSfx(await isSfxEnabled())
  }

  async function sfxComplete(): Promise<void> {
    playCompleteSfx(await isSfxEnabled())
  }

  return {
    speaking,
    speak,
    stopAll: cleanupActiveAudio,
    playLetter: playLetterAudio,
    playLetterSequence,
    getAudioStatus,
    enqueueDownload: downloadQueue.enqueueDownload,
    retryFailedDownloads: downloadQueue.retryFailed,
    sfxClick,
    sfxSuccess,
    sfxError,
    sfxComplete
  }
}
