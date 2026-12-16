import { speakViaSynthesis } from './speech'

export function playLetterAudio(letter: string): Promise<void> {
  const lower = letter.toLowerCase()
  if (!/^[a-z]$/.test(lower)) {
    return Promise.resolve()
  }

  const audio = new Audio(`${import.meta.env.BASE_URL}audio/letters/${lower}.mp3`)
  const playPromise = audio.play()

  if (!playPromise) {
    return Promise.resolve()
  }

  return playPromise.catch(() => {
    speakViaSynthesis(letter.toUpperCase(), { lang: 'en-US', rate: 0.9 })
  })
}

export interface LetterSequenceHandle {
  promise: Promise<void>
  cancel: () => void
}

export function playLetterSequence(word: string, intervalMs = 1750): LetterSequenceHandle {
  const timers: ReturnType<typeof setTimeout>[] = []
  let cancelled = false

  const promise = new Promise<void>((resolve) => {
    let delay = 0
    for (const ch of word) {
      if (ch === ' ') {
        delay += intervalMs
      } else if (/^[a-z]$/i.test(ch)) {
        const timer = setTimeout(() => {
          if (!cancelled) void playLetterAudio(ch)
        }, delay)
        timers.push(timer)
        delay += intervalMs
      }
    }
    const endTimer = setTimeout(() => resolve(), delay)
    timers.push(endTimer)
  })

  const cancel = () => {
    cancelled = true
    timers.forEach((t) => clearTimeout(t))
  }

  return { promise, cancel }
}
