// Shared singleton AudioContext synthesizer for offline UI sound effects

let sharedCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (sharedCtx) {
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {})
    }
    return sharedCtx
  }
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextClass) return null
  sharedCtx = new AudioContextClass()
  return sharedCtx
}

export function playSuccessSfx(enabled = true): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime

  const osc1 = ctx.createOscillator()
  const gain1 = ctx.createGain()
  osc1.type = 'sine'
  osc1.frequency.setValueAtTime(523.25, now) // C5
  osc1.frequency.exponentialRampToValueAtTime(659.25, now + 0.14) // E5
  gain1.gain.setValueAtTime(0.14, now)
  gain1.gain.exponentialRampToValueAtTime(0.008, now + 0.28)
  osc1.connect(gain1)
  gain1.connect(ctx.destination)

  const osc2 = ctx.createOscillator()
  const gain2 = ctx.createGain()
  osc2.type = 'sine'
  osc2.frequency.setValueAtTime(783.99, now + 0.11) // G5
  osc2.frequency.exponentialRampToValueAtTime(1046.5, now + 0.28) // C6
  gain2.gain.setValueAtTime(0.001, now)
  gain2.gain.setValueAtTime(0.14, now + 0.11)
  gain2.gain.exponentialRampToValueAtTime(0.008, now + 0.42)
  osc2.connect(gain2)
  gain2.connect(ctx.destination)

  osc1.start(now)
  osc1.stop(now + 0.29)
  osc2.start(now + 0.11)
  osc2.stop(now + 0.43)
}

export function playErrorSfx(enabled = true): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'triangle'
  osc.frequency.setValueAtTime(140, now)
  osc.frequency.linearRampToValueAtTime(85, now + 0.24)

  gain.gain.setValueAtTime(0.18, now)
  gain.gain.exponentialRampToValueAtTime(0.008, now + 0.24)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + 0.25)
}

export function playClickSfx(enabled = true): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return

  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(340, now)
  osc.frequency.exponentialRampToValueAtTime(460, now + 0.07)

  gain.gain.setValueAtTime(0.08, now)
  gain.gain.exponentialRampToValueAtTime(0.008, now + 0.07)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + 0.08)
}

export function playCompleteSfx(enabled = true): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return

  const notes = [523.25, 659.25, 783.99, 1046.5] // C5 E5 G5 C6
  const now = ctx.currentTime

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.09
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, start)
    gain.gain.setValueAtTime(0.12, start)
    gain.gain.exponentialRampToValueAtTime(0.008, start + 0.28)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + 0.29)
  })
}
