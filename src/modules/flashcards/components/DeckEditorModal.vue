<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Deck } from '@/db/database'
import { X } from 'lucide-vue-next'

const props = defineProps<{
  isOpen: boolean
  deckToEdit?: Deck | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'save', payload: { id?: number; name: string; description?: string; ttsLang: string }): void
}>()

const name = ref('')
const description = ref('')
const ttsLang = ref('en-US')

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      if (props.deckToEdit) {
        name.value = props.deckToEdit.name
        description.value = props.deckToEdit.description || ''
        ttsLang.value = props.deckToEdit.ttsLang || 'en-US'
      } else {
        name.value = ''
        description.value = ''
        ttsLang.value = 'en-US'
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
    ttsLang: ttsLang.value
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
              placeholder="e.g., System Design, Spanish Verbs..."
              required
              autofocus
            />
          </div>
          <div class="field">
            <label for="deck-desc">Description (optional)</label>
            <textarea
              id="deck-desc"
              v-model="description"
              rows="3"
              placeholder="Short summary of what this deck covers..."
            />
          </div>
          <div class="field">
            <label for="deck-lang">Voice / TTS Language</label>
            <select id="deck-lang" v-model="ttsLang">
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="es-ES">Spanish (Spain)</option>
              <option value="es-MX">Spanish (Mexico)</option>
            </select>
          </div>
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
</style>
