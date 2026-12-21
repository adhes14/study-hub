<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useSettingsStore, type ThemePreference } from '@/stores/settingsStore'
import { useFlashcardsStore } from '@/modules/flashcards/flashcardsStore'
import { useSpellingStore } from '@/modules/spelling/spellingStore'
import { useNotesStore } from '@/modules/notes/notesStore'
import { useActivityStore } from '@/stores/activityStore'
import { useToastStore } from '@/stores/toastStore'
import { useAudio } from '@/services/audio/useAudio'
import { db } from '@/db/database'
import {
  exportStudyHubZip,
  restoreStudyHubZip,
  importLegacySpellingBeeZip,
  importLegacyFlascardsJson,
  triggerBlobDownload
} from '@/services/backup/backupService'
import GoogleDriveSyncPanel from '@/components/sync/GoogleDriveSyncPanel.vue'
import { Download, Upload, Volume2, Eye, EyeOff, ShieldCheck } from 'lucide-vue-next'

const settingsStore = useSettingsStore()
const flashcardsStore = useFlashcardsStore()
const spellingStore = useSpellingStore()
const notesStore = useNotesStore()
const activityStore = useActivityStore()
const toast = useToastStore()
const audio = useAudio()

const apiKeyDraft = ref('')
const showApiKey = ref(false)
const includeAudioInBackup = ref(true)
const isBusy = ref(false)

const selectedDifficulties = computed(() =>
  settingsStore.spellingDifficultyFilter.split(',').filter(Boolean)
)

onMounted(async () => {
  const row = await db.settings.get('googleTtsApiKey')
  if (typeof row?.value === 'string') {
    apiKeyDraft.value = row.value
  }
})

function toggleDifficulty(diff: 'easy' | 'medium' | 'hard'): void {
  const set = new Set(selectedDifficulties.value)
  if (set.has(diff)) {
    if (set.size === 1) {
      toast.warning('At least one difficulty level must remain active.')
      return
    }
    set.delete(diff)
  } else {
    set.add(diff)
  }
  void settingsStore.setSpellingConfig({ difficultyFilter: Array.from(set).join(',') })
}

async function saveTtsKey(): Promise<void> {
  await settingsStore.saveGoogleTtsApiKey(apiKeyDraft.value)
  toast.success(apiKeyDraft.value.trim() ? 'Google TTS API key saved locally.' : 'Google TTS API key cleared.')
}

function testVoice(): void {
  void audio.speak('StudyHub voice synthesis is ready.', { lang: 'en-US', force: true })
}

async function handleExportZip(): Promise<void> {
  isBusy.value = true
  try {
    const blob = await exportStudyHubZip({ includeAudio: includeAudioInBackup.value })
    const dateStr = new Date().toISOString().slice(0, 10)
    triggerBlobDownload(`studyhub-backup-${dateStr}.zip`, blob)
    toast.success('Full StudyHub backup exported.')
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Export failed.')
  } finally {
    isBusy.value = false
  }
}

async function handleRestoreZip(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return

  const ok = await toast.confirm({
    title: 'Restore StudyHub Backup',
    message: 'Restoring a full backup replaces all current decks, words, notes, and history. Your local Google TTS API key will be preserved.',
    confirmLabel: 'Restore Backup',
    danger: true
  })
  if (!ok) return

  isBusy.value = true
  try {
    const res = await restoreStudyHubZip(file)
    await Promise.all([
      settingsStore.load(),
      flashcardsStore.loadAll(),
      spellingStore.loadAll(),
      notesStore.loadAll(),
      activityStore.loadHistory()
    ])
    toast.success(`Restored ${res.decks} decks, ${res.cards} cards, ${res.words} words, ${res.notes} notes.`)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Restore failed.')
  } finally {
    isBusy.value = false
  }
}

async function handleLegacySpellingImport(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  isBusy.value = true
  try {
    const res = await importLegacySpellingBeeZip(file)
    await spellingStore.loadAll()
    toast.success(
      `Imported from Spelling Bee: ${res.wordsAdded} new words, ${res.progressMerged} progress entries, ${res.audiosAdded} audio clips.`
    )
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Legacy Spelling Bee import failed.')
  } finally {
    isBusy.value = false
  }
}

async function handleLegacyFlascardsImport(event: Event): Promise<void> {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  isBusy.value = true
  try {
    const text = await file.text()
    const res = await importLegacyFlascardsJson(text)
    await flashcardsStore.loadAll()
    toast.success(`Imported ${res.decksAdded} deck(s) and ${res.cardsAdded} card(s) from Flascards.`)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Legacy Flascards JSON import failed.')
  } finally {
    isBusy.value = false
  }
}
</script>

<template>
  <div class="settings-view">
    <div class="page-header">
      <div>
        <h1 class="page-title">Settings & Backup</h1>
        <p class="page-subtitle">Customize appearance, audio engines, spelling rules, and portable backups.</p>
      </div>
    </div>

    <div class="settings-grid">
      <!-- Appearance -->
      <section class="card panel">
        <h3>Appearance</h3>
        <div class="field">
          <label for="theme-select">Color Theme</label>
          <select
            id="theme-select"
            :value="settingsStore.theme"
            @change="settingsStore.setTheme(($event.target as HTMLSelectElement).value as ThemePreference)"
          >
            <option value="system">System Default</option>
            <option value="light">Light Mode</option>
            <option value="dark">Dark Mode</option>
          </select>
        </div>
      </section>

      <!-- Audio & Voice -->
      <section class="card panel">
        <h3>Audio & Voice Synthesis</h3>

        <label class="toggle-row">
          <input
            type="checkbox"
            :checked="settingsStore.sfxEnabled"
            @change="settingsStore.setSfxEnabled(($event.target as HTMLInputElement).checked)"
          />
          <span>Enable UI sound effects (success/error chimes)</span>
        </label>

        <label class="toggle-row">
          <input
            type="checkbox"
            :checked="settingsStore.ttsEnabled"
            @change="settingsStore.setTtsEnabled(($event.target as HTMLInputElement).checked)"
          />
          <span>Enable automatic spoken prompts</span>
        </label>

        <div class="field">
          <label for="tts-rate">Speech Rate ({{ settingsStore.ttsRate.toFixed(2) }}×)</label>
          <input
            id="tts-rate"
            type="range"
            min="0.5"
            max="1.3"
            step="0.05"
            :value="settingsStore.ttsRate"
            @input="settingsStore.setTtsRate(Number(($event.target as HTMLInputElement).value))"
          />
        </div>

        <div class="field">
          <label for="google-tts-key">Optional Google Cloud TTS API Key</label>
          <p class="hint">
            <ShieldCheck :size="14" class="inline-icon" /> Stored locally in IndexedDB only — never included in backups.
          </p>
          <div class="key-row">
            <input
              id="google-tts-key"
              v-model="apiKeyDraft"
              :type="showApiKey ? 'text' : 'password'"
              placeholder="AIza..."
            />
            <button type="button" class="btn-secondary btn-sm" @click="showApiKey = !showApiKey">
              <EyeOff v-if="showApiKey" :size="15" />
              <Eye v-else :size="15" />
            </button>
            <button type="button" class="btn-primary btn-sm" @click="saveTtsKey">Save</button>
          </div>
        </div>

        <div>
          <button type="button" class="btn-secondary btn-sm" @click="testVoice">
            <Volume2 :size="15" /> Test Voice
          </button>
        </div>
      </section>

      <!-- Spelling Bee Settings -->
      <section class="card panel">
        <h3>Spelling Bee Preferences</h3>

        <div class="field">
          <label>Active Difficulty Levels</label>
          <div class="diff-pills">
            <button
              v-for="diff in (['easy', 'medium', 'hard'] as const)"
              :key="diff"
              type="button"
              class="diff-pill"
              :class="{ active: selectedDifficulties.includes(diff) }"
              @click="toggleDifficulty(diff)"
            >
              {{ diff }}
            </button>
          </div>
        </div>

        <div class="nums-row">
          <div class="field">
            <label for="sb-limit">Words per Session</label>
            <input
              id="sb-limit"
              type="number"
              min="3"
              max="30"
              :value="settingsStore.spellingSessionLimit"
              @change="
                settingsStore.setSpellingConfig({
                  sessionLimit: Number(($event.target as HTMLInputElement).value)
                })
              "
            />
          </div>

          <div class="field">
            <label for="sb-decay">Daily Score Decay (pts/day)</label>
            <input
              id="sb-decay"
              type="number"
              min="0"
              max="25"
              :value="settingsStore.spellingDecayPerDay"
              @change="
                settingsStore.setSpellingConfig({
                  decayPerDay: Number(($event.target as HTMLInputElement).value)
                })
              "
            />
          </div>
        </div>
      </section>

      <GoogleDriveSyncPanel />

      <!-- Unified Backup & Legacy Migration -->
      <section class="card panel">
        <h3>Unified Backup & Legacy Migration</h3>
        <p class="hint">
          Export your entire StudyHub workspace as a single portable <code>.zip</code> archive, or import data from previous apps.
        </p>

        <label class="toggle-row">
          <input v-model="includeAudioInBackup" type="checkbox" />
          <span>Include cached TTS audio blobs in ZIP export</span>
        </label>

        <div class="backup-actions">
          <button type="button" class="btn-primary" :disabled="isBusy" @click="handleExportZip">
            <Download :size="16" /> Export StudyHub ZIP
          </button>

          <label class="btn-secondary upload-label">
            <Upload :size="16" /> Restore StudyHub ZIP
            <input type="file" accept=".zip" hidden :disabled="isBusy" @change="handleRestoreZip" />
          </label>
        </div>

        <div class="legacy-box">
          <h4>Import from Legacy Projects</h4>
          <div class="legacy-btns">
            <label class="btn-secondary btn-sm upload-label">
              <Upload :size="14" /> Import Flascards JSON
              <input type="file" accept=".json,application/json" hidden :disabled="isBusy" @change="handleLegacyFlascardsImport" />
            </label>
            <label class="btn-secondary btn-sm upload-label">
              <Upload :size="14" /> Import Spelling Bee ZIP
              <input type="file" accept=".zip" hidden :disabled="isBusy" @change="handleLegacySpellingImport" />
            </label>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1.25rem;
}

.panel {
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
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

.hint {
  font-size: 0.82rem;
  color: var(--text-muted);
}

.inline-icon {
  display: inline;
  vertical-align: text-bottom;
  color: var(--success);
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.9rem;
  cursor: pointer;
}

.toggle-row input {
  width: auto;
}

.key-row {
  display: flex;
  gap: 0.45rem;
}

.diff-pills {
  display: flex;
  gap: 0.5rem;
}

.diff-pill {
  padding: 0.45rem 0.9rem;
  border-radius: var(--radius-full);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-hover);
  text-transform: capitalize;
  font-size: 0.85rem;
  font-weight: 600;
}

.diff-pill.active {
  background: var(--accent-spelling-soft);
  border-color: var(--accent-spelling);
  color: var(--accent-spelling);
}

.nums-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.backup-actions,
.legacy-btns {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.upload-label {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
}

.legacy-box {
  border-top: 1px solid var(--border-color);
  padding-top: 0.9rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.legacy-box h4 {
  font-size: 0.92rem;
}
</style>
