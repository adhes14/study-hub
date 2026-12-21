import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { registerSW } from 'virtual:pwa-register'
import App from './App.vue'
import { router } from './router'
import { requestPersistentStorage } from './db/database'
import { seedDatabaseIfNeeded } from './db/seed'
import { useSettingsStore } from './stores/settingsStore'
import { usePwaStore } from './stores/pwaStore'
import { useSyncStore } from './stores/syncStore'
import './styles/theme.css'

registerSW({ immediate: true })

async function bootstrap(): Promise<void> {
  const app = createApp(App)
  const pinia = createPinia()

  app.use(pinia)
  app.use(router)

  await requestPersistentStorage()
  await seedDatabaseIfNeeded()

  const settingsStore = useSettingsStore()
  const pwaStore = usePwaStore()
  await settingsStore.load()
  pwaStore.detectEnvironment()
  await useSyncStore().load()

  app.mount('#app')
}

void bootstrap()
