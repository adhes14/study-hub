const isSpeechSupported =
  typeof window !== 'undefined' && 'speechSynthesis' in window

let cachedVoices: SpeechSynthesisVoice[] = []

function refreshVoices(): void {
  if (!isSpeechSupported) return
  cachedVoices = window.speechSynthesis.getVoices()
}

if (isSpeechSupported) {
  refreshVoices()
  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = refreshVoices
  }
}

function pickBestVoice(lang: string): SpeechSynthesisVoice | undefined {
  if (cachedVoices.length === 0) refreshVoices()
  const baseLang = lang.split('-')[0].toLowerCase()
  return (
    cachedVoices.find((v) => v.lang.toLowerCase() === lang.toLowerCase() && v.name.includes('Google')) ||
    cachedVoices.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
    cachedVoices.find((v) => v.lang.toLowerCase().startsWith(baseLang)) ||
    cachedVoices[0]
  )
}

export function stopSpeech(): void {
  if (!isSpeechSupported) return
  window.speechSynthesis.cancel()
}

export interface SpeechCallbacks {
  onStart?: () => void
  onEnd?: () => void
  onError?: () => void
}

export function speakViaSynthesis(
  text: string,
  options: { lang?: string; rate?: number } & SpeechCallbacks = {}
): boolean {
  if (!isSpeechSupported || !text.trim()) {
    options.onEnd?.()
    return false
  }

  const lang = options.lang ?? 'en-US'
  const rate = options.rate ?? 0.85

  window.speechSynthesis.cancel()

  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = rate

  const voice = pickBestVoice(lang)
  if (voice) {
    utterance.voice = voice
  }

  utterance.onstart = () => options.onStart?.()
  utterance.onend = () => options.onEnd?.()
  utterance.onerror = () => options.onError?.()

  window.speechSynthesis.speak(utterance)
  return true
}

export function isWebSpeechAvailable(): boolean {
  return isSpeechSupported
}
