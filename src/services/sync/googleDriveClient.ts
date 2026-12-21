/* Minimal Google Identity Services + Drive v3 (appDataFolder) client. Tokens live in memory only. */

const GIS_SRC = 'https://accounts.google.com/gsi/client'
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  error?: string
  error_description?: string
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string
    scope: string
    callback: (resp: TokenResponse) => void
    error_callback?: (err: { type?: string; message?: string }) => void
  }): { requestAccessToken(overrides?: { prompt?: string }): void }
  revoke(token: string, done?: () => void): void
}

declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } }
  }
}

export interface DriveFile {
  id: string
  name: string
  size?: string
  modifiedTime?: string
}

let gisPromise: Promise<void> | null = null
let token: { value: string; expiresAt: number; clientId: string } | null = null

export function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  if (gisPromise) return gisPromise
  gisPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisPromise = null
      reject(new Error('Could not load Google Identity Services. Check your internet connection.'))
    }
    document.head.appendChild(script)
  })
  return gisPromise
}

export function hasValidToken(clientId: string): boolean {
  return !!token && token.clientId === clientId && token.expiresAt > Date.now() + 30_000
}

export async function ensureAccessToken(clientId: string): Promise<string> {
  if (hasValidToken(clientId)) return token!.value
  await loadGoogleIdentityServices()
  return new Promise<string>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google authorization failed.'))
          return
        }
        token = {
          value: resp.access_token,
          expiresAt: Date.now() + Number(resp.expires_in ?? 3600) * 1000,
          clientId
        }
        resolve(resp.access_token)
      },
      error_callback: (err) => {
        reject(new Error(err.type === 'popup_closed' ? 'Google sign-in was cancelled.' : err.message || 'Google sign-in failed.'))
      }
    })
    client.requestAccessToken({ prompt: '' })
  })
}

export function revokeAccess(): void {
  if (token && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token.value)
  }
  token = null
}

async function request(clientId: string, url: string, init: RequestInit = {}): Promise<Response> {
  const accessToken = await ensureAccessToken(clientId)
  const res = await fetch(url, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${accessToken}` }
  })
  if (res.status === 401) token = null
  if (!res.ok) {
    let detail = ''
    try {
      detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? ''
    } catch {
      /* ignore */
    }
    throw new Error(`Google Drive error ${res.status}${detail ? `: ${detail}` : ''}`)
  }
  return res
}

export async function findAppDataFile(clientId: string, name: string): Promise<DriveFile | null> {
  const q = encodeURIComponent(`name='${name}' and trashed=false`)
  const res = await request(
    clientId,
    `${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,size,modifiedTime)&pageSize=10`
  )
  const data = (await res.json()) as { files?: DriveFile[] }
  return data.files?.[0] ?? null
}

export async function downloadJsonFile<T>(clientId: string, fileId: string): Promise<T> {
  const res = await request(clientId, `${API}/files/${fileId}?alt=media`)
  return (await res.json()) as T
}

export async function downloadBlobFile(clientId: string, fileId: string): Promise<Blob> {
  const res = await request(clientId, `${API}/files/${fileId}?alt=media`)
  return res.blob()
}

export async function upsertAppDataFile(
  clientId: string,
  name: string,
  blob: Blob,
  mimeType: string,
  existingFileId?: string
): Promise<DriveFile> {
  const boundary = `studyhub${Math.random().toString(36).slice(2)}`
  const metadata = existingFileId ? { name } : { name, parents: ['appDataFolder'] }
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    blob,
    `\r\n--${boundary}--`
  ])
  const url = existingFileId
    ? `${UPLOAD}/files/${existingFileId}?uploadType=multipart&fields=id,name,size,modifiedTime`
    : `${UPLOAD}/files?uploadType=multipart&fields=id,name,size,modifiedTime`
  const res = await request(clientId, url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  })
  return (await res.json()) as DriveFile
}
