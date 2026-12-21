import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/database'
import {
  readLocalSyncState,
  markLocalDirty,
  resolveConflict,
  restorePreviousBackup,
  syncNow,
  type DriveApi
} from '../driveSyncService'

/** In-memory fake of Drive's appDataFolder. */
function fakeDrive(): DriveApi & { files: Map<string, Blob> } {
  const files = new Map<string, Blob>()
  return {
    files,
    async find(_c, name) {
      return files.has(name) ? { id: name, name } : null
    },
    async downloadJson<T>(_c: string, id: string) {
      return JSON.parse(await files.get(id)!.text()) as T
    },
    async downloadBlob(_c, id) {
      return files.get(id)!
    },
    async upsert(_c, name, blob) {
      files.set(name, blob)
      return { id: name, name }
    }
  }
}

async function wipe(): Promise<void> {
  await Promise.all(db.tables.map((t) => t.clear()))
}

const addDeck = (name: string) => db.decks.add({ name, createdAt: 1, updatedAt: 1 })

describe('driveSyncService', () => {
  beforeEach(wipe)

  it('first sync pushes, second is up to date, edit pushes again with safety backup', async () => {
    const api = fakeDrive()
    await addDeck('A')
    await markLocalDirty()
    expect((await syncNow('cid', api)).status).toBe('pushed')
    expect((await readLocalSyncState()).dirty).toBe(false)
    expect((await syncNow('cid', api)).status).toBe('up_to_date')

    await addDeck('B')
    await markLocalDirty()
    expect((await syncNow('cid', api)).status).toBe('pushed')
    expect(api.files.has('studyhub-sync-prev.zip')).toBe(true)
    expect((await readLocalSyncState()).lastRevision).toBe(2)
  })

  it('a clean device pulls what another device pushed', async () => {
    const api = fakeDrive()
    await addDeck('A')
    await syncNow('cid', api) // device 1 pushes rev 1
    // device 2: fresh DB but already synced to rev 0 and no data => simulate by marking rev=0 clean -> conflict path avoided
    await wipe()
    await db.settings.put({ key: 'syncLastRevision', value: 1 })
    // remote advances (another device pushes rev 2)
    const meta = JSON.parse(await api.files.get('studyhub-sync-meta.json')!.text())
    await api.upsert('cid', 'studyhub-sync-meta.json', new Blob([JSON.stringify({ ...meta, revision: 2, contentHash: 'x' })]), 'application/json')
    const res = await syncNow('cid', api)
    expect(res.status).toBe('pulled')
    expect((await db.decks.toArray()).map((d) => d.name)).toEqual(['A'])
    expect((await readLocalSyncState()).lastRevision).toBe(2)
  })

  it('detects conflict and merges both sides', async () => {
    const api = fakeDrive()
    await addDeck('Shared')
    await syncNow('cid', api) // rev 1
    // other device pushes rev 2 containing extra deck 'Remote'
    const snapshot = await db.decks.toArray()
    await db.decks.add({ name: 'Remote', createdAt: 1, updatedAt: 1 })
    const other = await syncNow('cid', api) // still same device => treated as dirty? mark dirty first
    expect(other.status).toBe('up_to_date')
    await markLocalDirty()
    await syncNow('cid', api) // rev 2 pushed with Remote
    // now simulate this device being at rev 1 with local-only change
    await db.decks.clear()
    await db.decks.bulkAdd(snapshot.map(({ id: _id, ...d }) => d))
    await db.decks.add({ name: 'Local', createdAt: 1, updatedAt: 1 })
    await db.settings.put({ key: 'syncLastRevision', value: 1 })
    await markLocalDirty()

    const res = await syncNow('cid', api)
    expect(res.status).toBe('conflict')

    const merged = await resolveConflict('cid', 'merge', api)
    expect(merged.status).toBe('merged')
    const names = (await db.decks.toArray()).map((d) => d.name).sort()
    expect(names).toEqual(['Local', 'Remote', 'Shared'])
    const st = await readLocalSyncState()
    expect(st.lastRevision).toBe(3)
    expect(st.dirty).toBe(false)
  })

  it('conflict resolution "pull" replaces local data; previous backup restores', async () => {
    const api = fakeDrive()
    await addDeck('Remote')
    await syncNow('cid', api) // rev 1
    await db.decks.add({ name: 'LocalOnly', createdAt: 1, updatedAt: 1 })
    await markLocalDirty()
    await syncNow('cid', api) // rev 2, prev = rev 1 (only Remote)
    await resolveConflict('cid', 'pull', api)
    expect((await db.decks.count())).toBe(2)

    await restorePreviousBackup('cid', api)
    expect((await db.decks.toArray()).map((d) => d.name)).toEqual(['Remote'])
    expect((await readLocalSyncState()).dirty).toBe(true)
  })

  it('never uploads local-only settings', async () => {
    const api = fakeDrive()
    await db.settings.put({ key: 'googleTtsApiKey', value: 'SECRET' })
    await db.settings.put({ key: 'googleDriveClientId', value: 'CID' })
    await addDeck('A')
    await syncNow('cid', api)
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(api.files.get('studyhub-sync-data.zip')!)
    const json = await zip.file('studyhub-backup.json')!.async('text')
    expect(json).not.toContain('SECRET')
    expect(json).not.toContain('googleDriveClientId')
  })
})
