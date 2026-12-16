import { reactive, ref } from 'vue'
import { db } from '@/db/database'
import { fetchGoogleTtsAudio, hasGoogleTtsApiKey } from './googleTts'

interface QueueItem {
  text: string
  lang: string
}

const queue: QueueItem[] = []
const enqueuedSet = reactive(new Set<string>())
const isProcessing = ref(false)
const currentJob = ref<QueueItem | null>(null)

const QUEUE_DELAY_MS = 1000

function makeKey(text: string, lang: string): string {
  return `${text.toLowerCase()}||${lang}`
}

async function processLoop(): Promise<void> {
  if (isProcessing.value) return
  isProcessing.value = true

  while (queue.length > 0) {
    const item = queue.shift()
    if (!item) continue
    const normalizedText = item.text.trim().toLowerCase()
    const key = makeKey(normalizedText, item.lang)
    currentJob.value = { text: normalizedText, lang: item.lang }

    try {
      const existing = await db.audioCache
        .where('[text+lang]')
        .equals([normalizedText, item.lang])
        .first()

      if (existing && existing.status === 'ready') {
        enqueuedSet.delete(key)
        continue
      }

      const { blob, voiceName, format } = await fetchGoogleTtsAudio(normalizedText, item.lang)

      if (existing?.id !== undefined) {
        await db.audioCache.update(existing.id, {
          voiceName,
          format,
          blob,
          status: 'ready',
          createdAt: Date.now(),
          lastPlayedAt: null
        })
      } else {
        await db.audioCache.add({
          text: normalizedText,
          lang: item.lang,
          voiceName,
          format,
          blob,
          status: 'ready',
          createdAt: Date.now(),
          lastPlayedAt: null
        })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // Do not mark failed if simply no API key is configured
      if (!msg.startsWith('NO_API_KEY')) {
        try {
          const existing = await db.audioCache
            .where('[text+lang]')
            .equals([normalizedText, item.lang])
            .first()
          if (existing?.id !== undefined) {
            await db.audioCache.update(existing.id, { status: 'failed' })
          } else {
            await db.audioCache.add({
              text: normalizedText,
              lang: item.lang,
              voiceName: null,
              format: null,
              blob: null,
              status: 'failed',
              createdAt: Date.now(),
              lastPlayedAt: null
            })
          }
        } catch {
          // Ignore secondary DB failure
        }
      }
    } finally {
      enqueuedSet.delete(key)
      currentJob.value = null
      if (queue.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, QUEUE_DELAY_MS))
      }
    }
  }

  isProcessing.value = false
}

export function useAudioDownloadQueue() {
  async function enqueueDownload(text: string, lang = 'en-US'): Promise<void> {
    const normalizedText = text.trim().toLowerCase()
    if (!normalizedText) return
    if (!(await hasGoogleTtsApiKey())) return

    const key = makeKey(normalizedText, lang)
    if (enqueuedSet.has(key)) return

    enqueuedSet.add(key)
    queue.push({ text: normalizedText, lang })

    if (!isProcessing.value) {
      void processLoop()
    }
  }

  async function retryFailed(): Promise<number> {
    if (!(await hasGoogleTtsApiKey())) return 0
    const failed = await db.audioCache.where('status').equals('failed').toArray()
    let count = 0
    for (const record of failed) {
      await enqueueDownload(record.text, record.lang)
      count++
    }
    return count
  }

  return {
    enqueueDownload,
    retryFailed,
    enqueuedSet,
    isProcessing,
    currentJob,
    getPendingCount: () => queue.length
  }
}
