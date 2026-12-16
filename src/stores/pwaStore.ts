import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export const usePwaStore = defineStore('pwa', () => {
  const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null)
  const isStandalone = ref(false)
  const isIos = ref(false)
  const dismissedBanner = ref(false)
  const showIosGuide = ref(false)

  function detectEnvironment(): void {
    if (typeof window === 'undefined') return
    const standaloneMatch = window.matchMedia?.('(display-mode: standalone)').matches
    const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true
    isStandalone.value = Boolean(standaloneMatch || iosStandalone)

    const ua = window.navigator.userAgent.toLowerCase()
    isIos.value = /iphone|ipad|ipod/.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault()
      deferredPrompt.value = e as BeforeInstallPromptEvent
    })

    window.addEventListener('appinstalled', () => {
      deferredPrompt.value = null
      isStandalone.value = true
    })
  }

  const canShowInstallAction = computed(() => {
    if (isStandalone.value || dismissedBanner.value) return false
    return deferredPrompt.value !== null || isIos.value
  })

  async function triggerInstall(): Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'> {
    if (deferredPrompt.value) {
      await deferredPrompt.value.prompt()
      const choice = await deferredPrompt.value.userChoice
      if (choice.outcome === 'accepted') {
        deferredPrompt.value = null
      }
      return choice.outcome
    }
    if (isIos.value && !isStandalone.value) {
      showIosGuide.value = true
      return 'ios'
    }
    return 'unavailable'
  }

  function dismissBanner(): void {
    dismissedBanner.value = true
  }

  return {
    deferredPrompt,
    isStandalone,
    isIos,
    showIosGuide,
    canShowInstallAction,
    detectEnvironment,
    triggerInstall,
    dismissBanner
  }
})
