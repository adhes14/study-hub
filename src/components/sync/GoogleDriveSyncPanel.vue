<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Cloud, Eye, EyeOff, HelpCircle, RefreshCw, History } from 'lucide-vue-next'
import { useSyncStore } from '@/stores/syncStore'
import { useToastStore } from '@/stores/toastStore'
import { formatBytes } from '@/services/sync/storageSizeService'
import { loadGoogleIdentityServices } from '@/services/sync/googleDriveClient'
import GoogleClientIdGuideModal from './GoogleClientIdGuideModal.vue'

const sync = useSyncStore()
const toast = useToastStore()

const clientIdDraft = ref(sync.clientId)
const deviceNameDraft = ref(sync.deviceName)
const showClientId = ref(false)
const guideOpen = ref(false)

const statusLabel = computed(() => {
  if (!sync.isConfigured) return 'Not configured'
  if (sync.phase === 'syncing') return 'Syncing…'
  if (sync.dirty) return 'Local changes not synced'
  if (sync.lastSyncedAt) return 'Up to date'
  return 'Never synced'
})

const lastSyncText = computed(() =>
  sync.lastSyncedAt ? new Date(sync.lastSyncedAt).toLocaleString() : 'Never'
)

onMounted(async () => {
  clientIdDraft.value = sync.clientId
  deviceNameDraft.value = sync.deviceName
  void sync.refreshStorageBreakdown()
  if (sync.isConfigured) void loadGoogleIdentityServices().catch(() => undefined)
})

async function saveConfig(): Promise<void> {
  await sync.saveClientId(clientIdDraft.value)
  await sync.saveDeviceName(deviceNameDraft.value)
  if (sync.isConfigured) void loadGoogleIdentityServices().catch(() => undefined)
  toast.success('Google Drive settings saved on this device.')
}

async function handleDisconnect(): Promise<void> {
  const ok = await toast.confirm({
    title: 'Disconnect Google Drive',
    message:
      'This revokes access on this device and resets its sync state. Your local data and your data in Drive are not deleted.',
    confirmLabel: 'Disconnect',
    danger: true
  })
  if (ok) await sync.disconnect()
}

async function handleLoadPrevious(): Promise<void> {
  const ok = await toast.confirm({
    title: 'Load previous cloud backup',
    message: 'This replaces the data on this device with the previous backup stored in Drive.',
    confirmLabel: 'Load backup',
    danger: true
  })
  if (ok) await sync.loadPreviousBackup()
}

function barWidth(bytes: number): string {
  const total = sync.breakdown?.totalBytes || 1
  return `${Math.max(2, (bytes / total) * 100)}%`
}
</script>

<template>
  <section id="google-drive-sync" class="card panel">
    <h3><Cloud :size="18" class="inline-icon" /> Google Drive Sync</h3>
    <p class="hint">
      Back up everything to a hidden app folder in your Google Drive and sync between devices using the same Client ID
      and Google account. Sync only runs when you press the button.
    </p>

    <div class="weight">
      <div class="weight-head">
        <div>
          <div class="weight-label">Data to sync</div>
          <div class="weight-total">{{ formatBytes(sync.breakdown?.totalBytes ?? 0) }}</div>
        </div>
        <button type="button" class="btn-ghost btn-sm" @click="sync.refreshStorageBreakdown()">
          <RefreshCw :size="14" /> Refresh
        </button>
      </div>
      <ul v-if="sync.breakdown" class="breakdown">
        <li v-for="c in sync.breakdown.categories" :key="c.key">
          <div class="row">
            <span>{{ c.label }} <span class="muted">({{ c.items }})</span></span>
            <strong>{{ formatBytes(c.bytes) }}</strong>
          </div>
          <div class="bar"><div class="fill" :style="{ width: barWidth(c.bytes) }" /></div>
        </li>
      </ul>
      <p class="hint">Uploaded size is smaller: the data is compressed into a ZIP.</p>
    </div>

    <div class="field">
      <label for="drive-client-id">Google OAuth Client ID</label>
      <div class="key-row">
        <input
          id="drive-client-id"
          v-model="clientIdDraft"
          :type="showClientId ? 'text' : 'password'"
          placeholder="123456-abc.apps.googleusercontent.com"
        />
        <button type="button" class="btn-secondary btn-sm" @click="showClientId = !showClientId">
          <EyeOff v-if="showClientId" :size="15" />
          <Eye v-else :size="15" />
        </button>
      </div>
    </div>
    <div class="field">
      <label for="drive-device-name">Device name</label>
      <input id="drive-device-name" v-model="deviceNameDraft" placeholder="e.g. Laptop, Phone" />
    </div>
    <div class="btn-row">
      <button type="button" class="btn-primary btn-sm" @click="saveConfig">Save</button>
      <button type="button" class="btn-secondary btn-sm" @click="guideOpen = true">
        <HelpCircle :size="14" /> Setup tutorial
      </button>
    </div>

    <div class="status">
      <span class="badge" :class="{ warn: sync.dirty && sync.isConfigured, ok: !sync.dirty && !!sync.lastSyncedAt }">
        {{ statusLabel }}
      </span>
      <span class="muted">Last sync: {{ lastSyncText }}</span>
    </div>
    <p v-if="sync.lastError" class="error-text">{{ sync.lastError }}</p>

    <div class="btn-row">
      <button type="button" class="btn-primary" :disabled="!sync.isConfigured || sync.isSyncing" @click="sync.sync()">
        <RefreshCw :size="16" :class="{ spin: sync.isSyncing }" /> Sync with Google Drive
      </button>
      <button type="button" class="btn-secondary" :disabled="!sync.isConfigured || sync.isSyncing" @click="handleDisconnect">
        Disconnect
      </button>
    </div>

    <div v-if="sync.isConfigured" class="btn-row">
      <button type="button" class="btn-ghost btn-sm" :disabled="sync.isSyncing" @click="sync.refreshPreviousBackup()">
        <History :size="14" /> Check previous cloud backup
      </button>
      <button
        v-if="sync.previousBackup"
        type="button"
        class="btn-secondary btn-sm"
        :disabled="sync.isSyncing"
        @click="handleLoadPrevious"
      >
        Load backup from {{ new Date(sync.previousBackup.updatedAt).toLocaleString() }}
      </button>
    </div>

    <GoogleClientIdGuideModal :open="guideOpen" @close="guideOpen = false" />
  </section>
</template>

<style scoped>
.panel {
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.hint,
.muted {
  font-size: 0.82rem;
  color: var(--text-muted);
}
.inline-icon {
  display: inline;
  vertical-align: text-bottom;
  color: var(--primary);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.field label {
  font-size: 0.85rem;
  font-weight: 600;
}
.key-row,
.btn-row,
.status {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
}
.weight {
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: 0.9rem;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.weight-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.weight-label {
  font-size: 0.8rem;
  color: var(--text-muted);
}
.weight-total {
  font-size: 1.8rem;
  font-weight: 800;
}
.breakdown {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.row {
  display: flex;
  justify-content: space-between;
  font-size: 0.85rem;
}
.bar {
  height: 5px;
  border-radius: 3px;
  background: var(--bg-surface-hover);
  overflow: hidden;
}
.fill {
  height: 100%;
  background: var(--primary);
}
.badge {
  padding: 0.2rem 0.65rem;
  border-radius: var(--radius-full);
  font-size: 0.78rem;
  font-weight: 700;
  background: var(--bg-surface-hover);
}
.badge.warn {
  color: #b45309;
  background: #fef3c7;
}
.badge.ok {
  color: var(--success);
}
.error-text {
  color: var(--danger);
  font-size: 0.85rem;
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
