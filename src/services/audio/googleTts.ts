import { db } from '@/db/database'

export const DEFAULT_VOICES_BY_LANG: Record<string, string[]> = {
  'en-US': ['en-US-Neural2-F', 'en-US-Neural2-A', 'en-US-Standard-C'],
  'es-ES': ['es-ES-Neural2-A', 'es-ES-Standard-A'],
  'es-MX': ['es-US-Neural2-A', 'es-US-Standard-A']
}

const API_ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize'

export interface GoogleTtsResult {
  blob: Blob
  voiceName: string
  format: string
}

export async function hasGoogleTtsApiKey(): Promise<boolean> {
  const row = await db.settings.get('googleTtsApiKey')
  return typeof row?.value === 'string' && row.value.trim().length > 0
}

export async function fetchGoogleTtsAudio(
  text: string,
  lang = 'en-US',
  voicePriority?: string[]
): Promise<GoogleTtsResult> {
  const row = await db.settings.get('googleTtsApiKey')
  const apiKey = typeof row?.value === 'string' ? row.value.trim() : ''
  if (!apiKey) {
    throw new Error('NO_API_KEY')
  }

  const voices =
    voicePriority ??
    DEFAULT_VOICES_BY_LANG[lang] ??
    DEFAULT_VOICES_BY_LANG['en-US']

  let lastError: Error | null = null

  for (const voiceName of voices) {
    try {
      const url = `${API_ENDPOINT}?key=${encodeURIComponent(apiKey)}`
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: { text },
          voice: {
            languageCode: lang,
            name: voiceName
          },
          audioConfig: {
            audioEncoding: 'MP3',
            speakingRate: 0.85
          }
        })
      })

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '')
        const statusMessage = `Google TTS HTTP ${response.status}${errorBody ? ` - ${errorBody}` : ''}`
        if (response.status === 401 || response.status === 403) {
          throw new Error(`AUTH_ERROR: ${statusMessage}`)
        }
        if (response.status === 429) {
          throw new Error(`QUOTA_ERROR: ${statusMessage}`)
        }
        throw new Error(`API_ERROR: ${statusMessage}`)
      }

      const data = (await response.json()) as { audioContent?: string }
      if (!data.audioContent) {
        throw new Error('API_ERROR: Response missing audioContent')
      }

      const binaryString = atob(data.audioContent)
      const bytes = new Uint8Array(binaryString.length)
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i)
      }

      const blob = new Blob([bytes], { type: 'audio/mpeg' })
      return { blob, voiceName, format: 'audio/mp3' }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err))
      lastError = error
      if (error.message.startsWith('AUTH_ERROR')) {
        throw error
      }
      if (error.name === 'TypeError') {
        lastError = new Error(`NETWORK_ERROR: ${error.message}`)
      }
    }
  }

  throw lastError ?? new Error('API_ERROR: All voices failed')
}
