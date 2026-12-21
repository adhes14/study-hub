import { db } from '@/db/database'
import {
  applyBackupToDb,
  buildStudyHubBackup,
  countBackup,
  parseStudyHubZip,
  serializeBackupToZip,
  type BackupCounts,
  type ParsedBackup
} from '@/services/backup/backupService'
import { runWithoutDirtyTracking } from './changeTracker'
import { mergeStudyHubBackups } from './syncMerge'
import * as drive from './googleDriveClient'

export const SYNC_DATA_FILE = 'studyhub-sync-data.zip'
export const SYNC_META_FILE = 'studyhub-sync-meta.json'
export const SYNC_PREV_FILE = 'studyhub-sync-prev.zip'
export const SYNC_PREV_META_FILE = 'studyhub-sync-prev-meta.json'

export interface SyncMeta {
  schemaVersion: 1
  revision: number
  updatedAt: string
  deviceId: string
  deviceName: string
  contentHash: string
  zipSizeBytes: number
  counts: BackupCounts
}

export interface LocalSyncState {
  deviceId: string
  deviceName: string
  lastRevision: number
  lastSyncedAt: number | null
  lastHash: string | null
  dirty: boolean
  localUpdatedAt: number | null
}

export interface ConflictContext {
  remote: SyncMeta
  local: { counts: BackupCounts; updatedAt: number | null; deviceName: string; sizeBytes: number }
}

export type SyncStatus = 'up_to_date' | 'pushed' | 'pulled' | 'merged'
export type SyncResult = { status: SyncStatus } | { status: 'conflict'; conflict: ConflictContext }
export type ConflictStrategy = 'merge' | 'pull' | 'push'

/** Subset of the Drive client used by the sync logic (replaceable in tests). */
export interface DriveApi {
  find(clientId: string, name: string): Promise<drive.DriveFile | null>
  downloadJson<T>(clientId: string, fileId: string): Promise<T>
  downloadBlob(clientId: string, fileId: string): Promise<Blob>
  upsert(
    clientId: string,
    name: string,
    blob: Blob,
    mime: string,
    existingId?: string
  ): Promise<drive.DriveFile>
}

export const realDriveApi: DriveApi = {
  find: drive.findAppDataFile,
  downloadJson: drive.downloadJsonFile,
  downloadBlob: drive.downloadBlobFile,
  upsert: drive.upsertAppDataFile
}

// ---------- local sync state (stored in local-only settings) ----------

export async function readLocalSyncState(): Promise<LocalSyncState> {
  const rows = await db.settings.toArray()
  const map = new Map(rows.map((r) => [r.key, r.value]))
  let deviceId: unknown = map.get("syncDeviceId")
  if (typeof deviceId !== 'string' || !deviceId) {
    deviceId = crypto.randomUUID()
    await db.settings.put({ key: 'syncDeviceId', value: deviceId })
  }
  const num = (k: string): number | null => (typeof map.get(k) === 'number' ? (map.get(k) as number) : null)
  const storedName = map.get('syncDeviceName')
  return {
    deviceId: deviceId as string,
    deviceName: typeof storedName === 'string' && storedName ? storedName : 'This device',
    lastRevision: num('syncLastRevision') ?? 0,
    lastSyncedAt: num('syncLastSyncedAt'),
    lastHash: typeof map.get('syncLastContentHash') === 'string' ? (map.get('syncLastContentHash') as string) : null,
    dirty: map.get('syncDirty') === true,
    localUpdatedAt: num('syncLocalUpdatedAt')
  }
}

export async function markLocalDirty(): Promise<void> {
  await db.settings.bulkPut([
    { key: 'syncDirty', value: true },
    { key: 'syncLocalUpdatedAt', value: Date.now() }
  ])
}

async function markSynced(
  revision: number,
  hash: string,
  startLocalUpdatedAt: number | null,
  forceClean = false
): Promise<void> {
  const current = await readLocalSyncState()
  // If the user edited something while syncing, keep the dirty flag.
  const editedDuringSync = !forceClean && current.localUpdatedAt !== startLocalUpdatedAt
  await db.settings.bulkPut([
    { key: 'syncLastRevision', value: revision },
    { key: 'syncLastSyncedAt', value: Date.now() },
    { key: 'syncLastContentHash', value: hash },
    { key: 'syncDirty', value: editedDuringSync }
  ])
}

// ---------- hashing ----------

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`
}

function fallbackHash(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return `f${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`
}

export async function computeContentHash(parsed: ParsedBackup): Promise<string> {
  const { audioCache: _ignored, ...tables } = parsed.payload.tables
  const audio = parsed.audioRecords
    .map((a) => `${a.text}|${a.lang}|${a.status}|${a.blob?.size ?? 0}`)
    .sort()
  const text = stableStringify({ tables, audio })
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  return fallbackHash(text)
}

// ---------- remote helpers ----------

async function fetchMeta(
  clientId: string,
  api: DriveApi,
  name = SYNC_META_FILE
): Promise<SyncMeta | null> {
  const file = await api.find(clientId, name)
  return file ? api.downloadJson<SyncMeta>(clientId, file.id) : null
}

async function pullRemote(clientId: string, api: DriveApi): Promise<ParsedBackup> {
  const file = await api.find(clientId, SYNC_DATA_FILE)
  if (!file) throw new Error('Remote sync data file is missing in Google Drive.')
  return parseStudyHubZip(await api.downloadBlob(clientId, file.id))
}

async function pushLocal(
  clientId: string,
  api: DriveApi,
  state: LocalSyncState,
  remoteMeta: SyncMeta | null
): Promise<SyncMeta> {
  const parsed = await buildStudyHubBackup()
  const hash = await computeContentHash(parsed)
  const zip = await serializeBackupToZip(parsed)
  const dataFile = await api.find(clientId, SYNC_DATA_FILE)

  // Safety snapshot of whatever is currently in Drive before overwriting it.
  if (dataFile && remoteMeta) {
    const previous = await api.downloadBlob(clientId, dataFile.id)
    const prevFile = await api.find(clientId, SYNC_PREV_FILE)
    await api.upsert(clientId, SYNC_PREV_FILE, previous, 'application/zip', prevFile?.id)
    const prevMetaFile = await api.find(clientId, SYNC_PREV_META_FILE)
    await api.upsert(
      clientId,
      SYNC_PREV_META_FILE,
      new Blob([JSON.stringify(remoteMeta)], { type: 'application/json' }),
      'application/json',
      prevMetaFile?.id
    )
  }

  // Optimistic concurrency: abort if someone else pushed while we were preparing.
  const latest = await fetchMeta(clientId, api)
  if ((latest?.revision ?? 0) !== (remoteMeta?.revision ?? 0)) {
    throw new Error('Google Drive was updated by another device during sync. Please sync again.')
  }

  await api.upsert(clientId, SYNC_DATA_FILE, zip, 'application/zip', dataFile?.id)
  const meta: SyncMeta = {
    schemaVersion: 1,
    revision: (remoteMeta?.revision ?? 0) + 1,
    updatedAt: new Date().toISOString(),
    deviceId: state.deviceId,
    deviceName: state.deviceName,
    contentHash: hash,
    zipSizeBytes: zip.size,
    counts: countBackup(parsed)
  }
  const metaFile = await api.find(clientId, SYNC_META_FILE)
  await api.upsert(
    clientId,
    SYNC_META_FILE,
    new Blob([JSON.stringify(meta)], { type: 'application/json' }),
    'application/json',
    metaFile?.id
  )
  await markSynced(meta.revision, hash, state.localUpdatedAt)
  return meta
}

async function pullAndApply(clientId: string, api: DriveApi, meta: SyncMeta): Promise<void> {
  const remote = await pullRemote(clientId, api)
  await runWithoutDirtyTracking(() => applyBackupToDb(remote))
  await markSynced(meta.revision, meta.contentHash, null, true)
}

// ---------- public API ----------

export async function syncNow(clientId: string, api: DriveApi = realDriveApi): Promise<SyncResult> {
  const state = await readLocalSyncState()
  const remote = await fetchMeta(clientId, api)

  if (!remote) {
    await pushLocal(clientId, api, state, null)
    return { status: 'pushed' }
  }

  if (remote.revision === state.lastRevision) {
    if (!state.dirty) return { status: 'up_to_date' }
    const hash = await computeContentHash(await buildStudyHubBackup())
    if (hash === remote.contentHash) {
      await markSynced(remote.revision, hash, state.localUpdatedAt)
      return { status: 'up_to_date' }
    }
    await pushLocal(clientId, api, state, remote)
    return { status: 'pushed' }
  }

  // Drive moved on since our last sync.
  if (state.lastRevision > 0 && !state.dirty && remote.revision > state.lastRevision) {
    await pullAndApply(clientId, api, remote)
    return { status: 'pulled' }
  }

  const local = await buildStudyHubBackup()
  const localHash = await computeContentHash(local)
  if (localHash === remote.contentHash) {
    await markSynced(remote.revision, localHash, state.localUpdatedAt)
    return { status: 'up_to_date' }
  }

  const zip = await serializeBackupToZip(local)
  return {
    status: 'conflict',
    conflict: {
      remote,
      local: {
        counts: countBackup(local),
        updatedAt: state.localUpdatedAt,
        deviceName: state.deviceName,
        sizeBytes: zip.size
      }
    }
  }
}

export async function resolveConflict(
  clientId: string,
  strategy: ConflictStrategy,
  api: DriveApi = realDriveApi
): Promise<SyncResult> {
  const state = await readLocalSyncState()
  const remote = await fetchMeta(clientId, api)
  if (!remote) {
    await pushLocal(clientId, api, state, null)
    return { status: 'pushed' }
  }

  if (strategy === 'pull') {
    await pullAndApply(clientId, api, remote)
    return { status: 'pulled' }
  }

  if (strategy === 'merge') {
    const [local, remoteData] = await Promise.all([buildStudyHubBackup(), pullRemote(clientId, api)])
    const merged = mergeStudyHubBackups(local, remoteData)
    await runWithoutDirtyTracking(() => applyBackupToDb(merged))
    await pushLocal(clientId, api, state, remote)
    return { status: 'merged' }
  }

  await pushLocal(clientId, api, state, remote)
  return { status: 'pushed' }
}

export async function getPreviousBackupMeta(
  clientId: string,
  api: DriveApi = realDriveApi
): Promise<SyncMeta | null> {
  return fetchMeta(clientId, api, SYNC_PREV_META_FILE)
}

/** Loads the Drive safety snapshot into the local DB and flags it so the next sync uploads it. */
export async function restorePreviousBackup(
  clientId: string,
  api: DriveApi = realDriveApi
): Promise<void> {
  const file = await api.find(clientId, SYNC_PREV_FILE)
  if (!file) throw new Error('No previous cloud backup found.')
  const parsed = await parseStudyHubZip(await api.downloadBlob(clientId, file.id))
  await runWithoutDirtyTracking(() => applyBackupToDb(parsed))
  await markLocalDirty()
}
