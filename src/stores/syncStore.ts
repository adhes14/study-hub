import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { db } from '@/db/database'
import { installChangeTracker } from '@/services/sync/changeTracker'
import * as drive from '@/services/sync/googleDriveClient'
import {
  getPreviousBackupMeta,
  markLocalDirty,
  readLocalSyncState,
  resolveConflict,
  restorePreviousBackup,
  syncNow,
  type ConflictContext,
  type ConflictStrategy,
  type SyncMeta,
  type SyncResult
} from '@/services/sync/driveSyncService'
import {
  calculateSyncStorageBreakdown,
  type SyncStorageBreakdown
} from '@/services/sync/storageSizeService'
import { useSettingsStore } from './settingsStore'
import { useActivityStore } from './activityStore'
import { useToastStore } from './toastStore'
import { useFlashcardsStore } from '@/modules/flashcards/flashcardsStore'
import { useSpellingStore } from '@/modules/spelling/spellingStore'
import { useNotesStore } from '@/modules/notes/notesStore'

export type SyncPhase = 'idle' | 'syncing' | 'error'

export const useSyncStore = defineStore('sync', () => {
  const clientId = ref('')
  const deviceName = ref('This device')
  const deviceId = ref('')
  const dirty = ref(false)
  const lastSyncedAt = ref<number | null>(null)
  const lastRevision = ref(0)
  const phase = ref<SyncPhase>('idle')
  const lastError = ref<string | null>(null)
  const conflict = ref<ConflictContext | null>(null)
  const previousBackup = ref<SyncMeta | null>(null)
  const breakdown = ref<SyncStorageBreakdown | null>(null)
  const loaded = ref(false)

  const isConfigured = computed(() => clientId.value.trim().length > 0)
  const isSyncing = computed(() => phase.value === 'syncing')

  async function refreshLocalState(): Promise<void> {
    const state = await readLocalSyncState()
    deviceId.value = state.deviceId
    deviceName.value = state.deviceName
    dirty.value = state.dirty
    lastSyncedAt.value = state.lastSyncedAt
    lastRevision.value = state.lastRevision
  }

  async function refreshStorageBreakdown(): Promise<void> {
    breakdown.value = await calculateSyncStorageBreakdown()
  }

  async function load(): Promise<void> {
    const row = await db.settings.get('googleDriveClientId')
    clientId.value = typeof row?.value === 'string' ? row.value : ''
    await refreshLocalState()
    installChangeTracker(() => {
      void markLocalDirty().then(refreshLocalState)
    })
    loaded.value = true
  }

  async function saveClientId(value: string): Promise<void> {
    const trimmed = value.trim()
    if (trimmed !== clientId.value) drive.revokeAccess()
    clientId.value = trimmed
    if (trimmed) await db.settings.put({ key: 'googleDriveClientId', value: trimmed })
    else await db.settings.delete('googleDriveClientId')
  }

  async function saveDeviceName(value: string): Promise<void> {
    const trimmed = value.trim() || 'This device'
    deviceName.value = trimmed
    await db.settings.put({ key: 'syncDeviceName', value: trimmed })
  }

  async function reloadAppStores(): Promise<void> {
    await Promise.all([
      useSettingsStore().load(),
      useFlashcardsStore().loadAll(),
      useSpellingStore().loadAll(),
      useNotesStore().loadAll(),
      useActivityStore().loadHistory()
    ])
  }

  async function finish(result: SyncResult): Promise<SyncResult> {
    const toast = useToastStore()
    if (result.status === 'conflict') {
      conflict.value = result.conflict
    } else {
      conflict.value = null
      if (result.status === 'pulled' || result.status === 'merged') await reloadAppStores()
      const msg: Record<string, string> = {
        up_to_date: 'Already up to date with Google Drive.',
        pushed: 'Uploaded your data to Google Drive.',
        pulled: 'Downloaded the latest data from Google Drive.',
        merged: 'Merged both devices and synced with Google Drive.'
      }
      toast.success(msg[result.status])
      previousBackup.value = await getPreviousBackupMeta(clientId.value).catch(() => null)
    }
    await refreshLocalState()
    await refreshStorageBreakdown()
    return result
  }

  async function run(task: () => Promise<SyncResult>): Promise<SyncResult | null> {
    if (!isConfigured.value || isSyncing.value) return null
    phase.value = 'syncing'
    lastError.value = null
    try {
      const result = await finish(await task())
      phase.value = 'idle'
      return result
    } catch (err) {
      phase.value = 'error'
      lastError.value = err instanceof Error ? err.message : 'Sync failed.'
      useToastStore().error(lastError.value)
      return null
    }
  }

  const sync = (): Promise<SyncResult | null> => run(() => syncNow(clientId.value))
  const resolve = (strategy: ConflictStrategy): Promise<SyncResult | null> =>
    run(() => resolveConflict(clientId.value, strategy))

  function dismissConflict(): void {
    conflict.value = null
  }

  async function refreshPreviousBackup(): Promise<void> {
    if (!isConfigured.value || !drive.hasValidToken(clientId.value)) return
    previousBackup.value = await getPreviousBackupMeta(clientId.value).catch(() => null)
  }

  async function loadPreviousBackup(): Promise<void> {
    phase.value = 'syncing'
    try {
      await restorePreviousBackup(clientId.value)
      await reloadAppStores()
      await refreshLocalState()
      await refreshStorageBreakdown()
      phase.value = 'idle'
      useToastStore().success('Previous cloud backup loaded. Sync again to upload it.')
    } catch (err) {
      phase.value = 'error'
      lastError.value = err instanceof Error ? err.message : 'Restore failed.'
      useToastStore().error(lastError.value)
    }
  }

  async function disconnect(): Promise<void> {
    drive.revokeAccess()
    previousBackup.value = null
    conflict.value = null
    await db.settings.bulkDelete([
      'syncLastRevision',
      'syncLastSyncedAt',
      'syncLastContentHash',
      'syncDirty',
      'syncLocalUpdatedAt'
    ])
    await refreshLocalState()
    phase.value = 'idle'
  }

  return {
    clientId,
    deviceName,
    deviceId,
    dirty,
    lastSyncedAt,
    lastRevision,
    phase,
    lastError,
    conflict,
    previousBackup,
    breakdown,
    loaded,
    isConfigured,
    isSyncing,
    load,
    saveClientId,
    saveDeviceName,
    refreshStorageBreakdown,
    sync,
    resolve,
    dismissConflict,
    refreshPreviousBackup,
    loadPreviousBackup,
    disconnect
  }
})
