<script setup lang="ts">
import { ref } from 'vue'
import { useFlashcardsStore } from '../flashcardsStore'
import { useToastStore } from '@/stores/toastStore'
import {
  parseCSV,
  parseJSON,
  exportToJSON,
  downloadFile,
  type ParsedCardItem
} from '../core/io'
import { X, Upload, Download, FileSpreadsheet, FileJson } from 'lucide-vue-next'

const props = defineProps<{
  isOpen: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const store = useFlashcardsStore()
const toast = useToastStore()

const activeTab = ref<'csv' | 'json'>('csv')
const csvText = ref('')
const csvPreview = ref<ParsedCardItem[]>([])
const targetDeckMode = ref<'new' | 'existing'>('new')
const newDeckName = ref('Imported CSV Deck')
const existingDeckId = ref<number | undefined>(undefined)

function handleCsvInput(): void {
  csvPreview.value = parseCSV(csvText.value)
}

function handleCsvFile(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    csvText.value = String(reader.result || '')
    handleCsvInput()
  }
  reader.readAsText(file)
}

async function importCsv(): Promise<void> {
  if (csvPreview.value.length === 0) return
  if (targetDeckMode.value === 'existing' && existingDeckId.value === undefined) {
    toast.warning('Please select a target deck.')
    return
  }
  const count = await store.importCsvIntoDeck(csvPreview.value, {
    existingDeckId: targetDeckMode.value === 'existing' ? existingDeckId.value : undefined,
    newDeckName: targetDeckMode.value === 'new' ? newDeckName.value : undefined
  })
  toast.success(`Imported ${count} card(s) successfully.`)
  csvText.value = ''
  csvPreview.value = []
  emit('close')
}

function exportJsonBackup(): void {
  const decksWithCards = store.decks.map((deck) => ({
    deck,
    cards: store.getCardsForDeck(deck.id!)
  }))
  const content = exportToJSON(decksWithCards)
  const dateStr = new Date().toISOString().slice(0, 10)
  downloadFile(`studyhub-flashcards-${dateStr}.json`, content, 'application/json')
  toast.success('Flashcards JSON exported.')
}

function handleJsonFile(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = async () => {
    try {
      const parsed = parseJSON(String(reader.result || ''))
      const res = await store.importJsonDecks(parsed)
      toast.success(`Imported ${res.decksAdded} deck(s) and ${res.cardsAdded} card(s).`)
      emit('close')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid JSON file.')
    }
  }
  reader.readAsText(file)
}
</script>

<template>
  <div v-if="props.isOpen" class="modal-overlay" role="dialog" aria-modal="true" @click.self="emit('close')">
    <div class="modal-content wide-modal">
      <div class="modal-header">
        <h3>Import & Export Flashcards</h3>
        <button type="button" class="btn-ghost" aria-label="Close" @click="emit('close')">
          <X :size="18" />
        </button>
      </div>

      <div class="tabs-bar">
        <button
          type="button"
          class="tab-btn"
          :class="{ active: activeTab === 'csv' }"
          @click="activeTab = 'csv'"
        >
          <FileSpreadsheet :size="16" /> CSV / TSV Import
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ active: activeTab === 'json' }"
          @click="activeTab = 'json'"
        >
          <FileJson :size="16" /> JSON Decks (incl. Legacy Flascards)
        </button>
      </div>

      <div class="modal-body">
        <template v-if="activeTab === 'csv'">
          <p class="hint">
            Supports comma, semicolon, or tab-separated values: <code>Front,Back,[Score],[Type],[Opt1|Opt2]</code>
          </p>

          <label class="file-drop">
            <Upload :size="16" />
            <span>Choose a .csv / .tsv file or paste below</span>
            <input type="file" accept=".csv,.tsv,.txt" hidden @change="handleCsvFile" />
          </label>

          <textarea
            v-model="csvText"
            rows="5"
            placeholder="What is HTTP GET?,Requests data without modifying it,0,auto"
            @input="handleCsvInput"
          />

          <div v-if="csvPreview.length > 0" class="preview-box">
            <strong>Preview ({{ csvPreview.length }} cards detected):</strong>
            <ul class="preview-list">
              <li v-for="(item, idx) in csvPreview.slice(0, 4)" :key="idx">
                <span class="preview-front">{{ item.front }}</span> → {{ item.back }}
                <span class="badge badge-neutral">{{ item.customTestType || 'auto' }}</span>
              </li>
              <li v-if="csvPreview.length > 4" class="hint">
                ...and {{ csvPreview.length - 4 }} more
              </li>
            </ul>
          </div>

          <div class="target-row">
            <label class="radio-opt">
              <input v-model="targetDeckMode" type="radio" value="new" />
              <span>Create new deck</span>
            </label>
            <label class="radio-opt">
              <input v-model="targetDeckMode" type="radio" value="existing" />
              <span>Add to existing deck</span>
            </label>
          </div>

          <input
            v-if="targetDeckMode === 'new'"
            v-model="newDeckName"
            type="text"
            placeholder="New deck name"
          />
          <select v-else v-model="existingDeckId">
            <option :value="undefined" disabled>Select a deck...</option>
            <option v-for="deck in store.decks" :key="deck.id" :value="deck.id">
              {{ deck.name }}
            </option>
          </select>
        </template>

        <template v-else>
          <div class="json-section">
            <h4>Export All Flashcard Decks</h4>
            <p class="hint">Download all decks and cards as a portable JSON file.</p>
            <button type="button" class="btn-secondary" @click="exportJsonBackup">
              <Download :size="16" /> Export Flashcards JSON
            </button>
          </div>

          <div class="json-section">
            <h4>Import JSON (StudyHub or Legacy Flascards)</h4>
            <p class="hint">
              Works with both new StudyHub exports and legacy <code>flascards</code> JSON files.
            </p>
            <label class="file-drop">
              <Upload :size="16" />
              <span>Select JSON file to import</span>
              <input type="file" accept=".json,application/json" hidden @change="handleJsonFile" />
            </label>
          </div>
        </template>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn-secondary" @click="emit('close')">Close</button>
        <button
          v-if="activeTab === 'csv'"
          type="button"
          class="btn-primary"
          :disabled="csvPreview.length === 0"
          @click="importCsv"
        >
          Import {{ csvPreview.length }} Card(s)
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wide-modal {
  max-width: 640px;
}

.tabs-bar {
  display: flex;
  border-bottom: 1px solid var(--border-color);
  padding: 0 1.25rem;
  gap: 0.5rem;
}

.tab-btn {
  padding: 0.75rem 0.9rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--text-muted);
  border-bottom: 2px solid transparent;
}

.tab-btn.active {
  color: var(--accent-flashcards);
  border-bottom-color: var(--accent-flashcards);
}

.hint {
  font-size: 0.84rem;
  color: var(--text-muted);
}

.file-drop {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.85rem;
  border: 1.5px dashed var(--border-color);
  border-radius: var(--radius-md);
  cursor: pointer;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--primary);
  background: var(--bg-surface-hover);
}

.file-drop:hover {
  border-color: var(--primary);
}

.preview-box {
  background: var(--bg-surface-hover);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: 0.75rem 0.9rem;
  font-size: 0.85rem;
}

.preview-list {
  margin-top: 0.4rem;
  padding-left: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.preview-front {
  font-weight: 600;
}

.target-row {
  display: flex;
  gap: 1.25rem;
}

.radio-opt {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.radio-opt input {
  width: auto;
}

.json-section {
  padding: 1rem;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
}

.json-section h4 {
  font-size: 0.975rem;
}
</style>
