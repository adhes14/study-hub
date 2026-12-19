<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Deck } from '@/db/database'
import { X } from 'lucide-vue-next'

const LANGUAGE_OPTIONS = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'es-ES', label: 'Spanish (Spain)' },
  { value: 'es-MX', label: 'Spanish (Mexico)' },
  { value: 'fr-FR', label: 'French' },
  { value: 'de-DE', label: 'German' },
  { value: 'it-IT', label: 'Italian' },
  { value: 'pt-BR', label: 'Portuguese (Brazil)' }
]

const props = defineProps<{
  isOpen: boolean
  deckToEdit?: Deck | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'save',
    payload: {
      id?: number
      name: string
      description?: string
      ttsLang: string
      frontTtsLang: string
      backTtsLang: string
      autoPlayTts: boolean
    }
  ): void
}>()

const name = ref('')
const description = ref('')
const frontTtsLang = ref('en-US')
const backTtsLang = ref('en-US')
const autoPlayTts = ref(false)

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      if (props.deckToEdit) {
        name.value = props.deckToEdit.name
        description.value = props.deckToEdit.description || ''
        frontTtsLang.value = props.deckToEdit.frontTtsLang || props.deckToEdit.ttsLang || 'en-US'
        backTtsLang.value =
          props.deckToEdit.backTtsLang || props.deckToEdit.ttsLang || frontTtsLang.value
        autoPlayTts.value = Boolean(props.deckToEdit.autoPlayTts)
      } else {
        name.value = ''
        description.value = ''
        frontTtsLang.value = 'en-US'
        backTtsLang.value = 'en-US'
        autoPlayTts.value = false
      }
    }
  }
)

function handleSubmit(): void {
  if (!name.value.trim()) return
  emit('save', {
    id: props.deckToEdit?.id,
    name: name.value.trim(),
    description: description.value.trim() || undefined,
    ttsLang: frontTtsLang.value,
    frontTtsLang: frontTtsLang.value,
    backTtsLang: backTtsLang.value,
    autoPlayTts: autoPlayTts.value
  })
}
</script>

<template>
  <div v-if="isOpen" class="modal-overlay" role="dialog" aria-modal="true" @click.self="emit('close')">
    <div class="modal-content">
      <div class="modal-header">
        <h3>{{ deckToEdit ? 'Edit Deck' : 'Create New Deck' }}</h3>
        <button type="button" class="btn-ghost" aria-label="Close" @click="emit('close')">
          <X :size="18" />
        </button>
      </div>
      <form @submit.prevent="handleSubmit">
        <div class="modal-body">
          <div class="field">
            <label for="deck-name">Deck Name</label>
            <input
              id="deck-name"
              v-model="name"
              type="text"
              placeholder="e.g., English Vocabulary, System Design..."
              required
              autofocus
            />
          </div>
          <div class="field">
            <label for="deck-desc">Description (optional)</label>
            <textarea
              id="deck-desc"
              v-model="description"
              rows="2"
              placeholder="Short summary of what this deck covers..."
            />
          </div>
          <div class="lang-grid">
            <div class="field">
              <label for="deck-front-lang">Front Audio Language</label>
              <select id="deck-front-lang" v-model="frontTtsLang">
                <option v-for="opt in LANGUAGE_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
            </div>
            <div class="field">
              <label for="deck-back-lang">Back Audio Language</label>
              <select id="deck-back-lang" v-model="backTtsLang">
                <option v-for="opt in LANGUAGE_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
            </div>
          </div>
          <label class="toggle-row">
            <input v-model="autoPlayTts" type="checkbox" />
            <span>Auto-play audio when showing cards in this deck</span>
          </label>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" @click="emit('close')">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="!name.trim()">
            {{ deckToEdit ? 'Save Changes' : 'Create Deck' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.field label {
  font-size: 0.875rem;
  font-weight: 600;
}

.lang-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 0.75rem;
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.875rem;
  cursor: pointer;
  padding: 0.55rem 0.75rem;
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
}

.toggle-row input[type='checkbox'] {
  width: 1rem;
  height: 1rem;
  accent-color: var(--primary);
}
</style>
