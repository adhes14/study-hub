<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Card, TestType } from '@/db/database'
import {
  getAnswerWordCount,
  MAX_TEXT_ANSWER_WORDS,
  normalizeTrueFalseAnswer
} from '../core/evaluator'
import { parseTagsInput } from '../core/io'
import { X, Plus, Trash2 } from 'lucide-vue-next'

const props = defineProps<{
  isOpen: boolean
  deckId: number
  cardToEdit?: Card | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'save',
    payload: {
      id?: number
      deckId: number
      front: string
      back: string
      score: number
      customTestType: TestType
      options?: string[]
      notes?: string
      hint?: string
      tags?: string[]
    }
  ): void
}>()

const front = ref('')
const back = ref('')
const score = ref(0)
const customTestType = ref<TestType>('auto')
const mcOptions = ref<string[]>(['', ''])
const notes = ref('')
const hint = ref('')
const tagsInput = ref('')

const parsedTags = computed(() => parseTagsInput(tagsInput.value))
const backWordCount = computed(() => getAnswerWordCount(back.value))
const isTextAnswerTooLong = computed(
  () => customTestType.value === 'text' && backWordCount.value > MAX_TEXT_ANSWER_WORDS
)

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      if (props.cardToEdit) {
        front.value = props.cardToEdit.front
        back.value = props.cardToEdit.back
        score.value = props.cardToEdit.score
        customTestType.value = props.cardToEdit.customTestType || 'auto'
        mcOptions.value =
          props.cardToEdit.options && props.cardToEdit.options.length > 0
            ? [...props.cardToEdit.options]
            : ['', '']
        notes.value = props.cardToEdit.notes || ''
        hint.value = props.cardToEdit.hint || ''
        tagsInput.value = (props.cardToEdit.tags || []).join(', ')
      } else {
        front.value = ''
        back.value = ''
        score.value = 0
        customTestType.value = 'auto'
        mcOptions.value = ['', '']
        notes.value = ''
        hint.value = ''
        tagsInput.value = ''
      }
    }
  }
)

watch(customTestType, (next) => {
  if (next === 'true_false') {
    back.value = normalizeTrueFalseAnswer(back.value || 'True')
  }
})

function addOption(): void {
  mcOptions.value.push('')
}

function removeOption(idx: number): void {
  mcOptions.value.splice(idx, 1)
}

function handleSubmit(): void {
  if (!front.value.trim() || !back.value.trim()) return

  const cleanedOptions =
    customTestType.value === 'multiple_choice'
      ? mcOptions.value.map((o) => o.trim()).filter(Boolean)
      : undefined
  const cleanedTags = parseTagsInput(tagsInput.value)

  emit('save', {
    id: props.cardToEdit?.id,
    deckId: props.deckId,
    front: front.value.trim(),
    back: back.value.trim(),
    score: Math.max(0, Math.min(100, Number(score.value) || 0)),
    customTestType: customTestType.value,
    options: cleanedOptions && cleanedOptions.length > 0 ? cleanedOptions : undefined,
    notes: notes.value.trim() || undefined,
    hint: hint.value.trim() || undefined,
    tags: cleanedTags.length > 0 ? cleanedTags : undefined
  })
}
</script>

<template>
  <div v-if="isOpen" class="modal-overlay" role="dialog" aria-modal="true" @click.self="emit('close')">
    <div class="modal-content">
      <div class="modal-header">
        <h3>{{ cardToEdit ? 'Edit Card' : 'Add New Card' }}</h3>
        <button type="button" class="btn-ghost" aria-label="Close" @click="emit('close')">
          <X :size="18" />
        </button>
      </div>
      <form @submit.prevent="handleSubmit">
        <div class="modal-body">
          <div class="field">
            <label for="card-front">Front (Prompt / Question)</label>
            <textarea
              id="card-front"
              v-model="front"
              rows="2"
              placeholder="Word, question, or concept..."
              required
              autofocus
            />
          </div>

          <div class="field">
            <label for="card-type">Evaluation Mode</label>
            <select id="card-type" v-model="customTestType">
              <option value="auto">Auto (Smart selection based on answer length)</option>
              <option value="multiple_choice">Multiple Choice</option>
              <option value="true_false">True / False</option>
              <option value="text">Written Answer (1–3 words, ideally 1)</option>
              <option value="cloze">Cloze (Fill in the blank)</option>
            </select>
          </div>

          <div v-if="customTestType === 'true_false'" class="field">
            <label>Correct Answer</label>
            <div class="tf-row">
              <button
                type="button"
                class="tf-pill"
                :class="{ active: back === 'True' }"
                @click="back = 'True'"
              >
                True
              </button>
              <button
                type="button"
                class="tf-pill"
                :class="{ active: back === 'False' }"
                @click="back = 'False'"
              >
                False
              </button>
            </div>
          </div>

          <div v-else class="field">
            <label for="card-back">Back (Expected Answer)</label>
            <textarea
              id="card-back"
              v-model="back"
              rows="3"
              placeholder="Answer or definition... (use ' / ' or ';' for multiple valid answers)"
              required
            />
            <p class="hint">
              Tip: separate synonyms with <code> / </code> or <code>;</code> (e.g. <code>car / automobile</code>).
            </p>
            <p v-if="customTestType === 'text'" class="hint" :class="{ 'hint-warning': isTextAnswerTooLong }">
              <template v-if="isTextAnswerTooLong">
                Primary answer has {{ backWordCount }} words (max {{ MAX_TEXT_ANSWER_WORDS }}). During evaluation it will automatically switch to Cloze.
              </template>
              <template v-else>
                Written answers work best with 1 word (max {{ MAX_TEXT_ANSWER_WORDS }} words). Longer answers automatically switch to Cloze.
              </template>
            </p>
          </div>

          <div v-if="customTestType === 'multiple_choice'" class="field">
            <div class="options-header">
              <label>Custom Distractor Options (optional)</label>
              <button type="button" class="btn-ghost btn-sm" @click="addOption">
                <Plus :size="14" /> Add Option
              </button>
            </div>
            <p class="hint">
              Leave blank to auto-pick distractors from other cards in this deck.
            </p>
            <div v-for="(_, idx) in mcOptions" :key="idx" class="option-row">
              <input
                v-model="mcOptions[idx]"
                type="text"
                :placeholder="`Option ${idx + 1}`"
              />
              <button
                v-if="mcOptions.length > 2"
                type="button"
                class="btn-ghost btn-sm"
                aria-label="Remove option"
                @click="removeOption(idx)"
              >
                <Trash2 :size="15" />
              </button>
            </div>
          </div>

          <div class="field">
            <label for="card-hint">Custom Hint (optional)</label>
            <input
              id="card-hint"
              v-model="hint"
              type="text"
              placeholder="Mnemonic, verb tense, or clue shown on request..."
            />
          </div>

          <div class="field">
            <label for="card-notes">Explanation / Example (optional)</label>
            <textarea
              id="card-notes"
              v-model="notes"
              rows="2"
              placeholder="Shown after flipping or submitting an answer..."
            />
          </div>

          <div class="field">
            <label for="card-tags">Tags (optional, comma-separated)</label>
            <input
              id="card-tags"
              v-model="tagsInput"
              type="text"
              placeholder="e.g., verbs, travel, exam-1"
            />
            <div v-if="parsedTags.length > 0" class="tag-preview">
              <span v-for="tag in parsedTags" :key="tag" class="badge badge-neutral">#{{ tag }}</span>
            </div>
          </div>

          <div class="field">
            <label for="card-score">Initial Mastery Score (0–100)</label>
            <input id="card-score" v-model.number="score" type="number" min="0" max="100" />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" @click="emit('close')">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="!front.trim() || !back.trim()">
            {{ cardToEdit ? 'Save Card' : 'Add Card' }}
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

.hint {
  font-size: 0.8rem;
  color: var(--text-muted);
}

.hint-warning {
  color: var(--warning);
  font-weight: 600;
}

.hint code {
  background: var(--bg-surface-hover);
  padding: 0.05rem 0.3rem;
  border-radius: 4px;
  font-size: 0.78rem;
}

.tag-preview {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.15rem;
}

.tf-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.6rem;
}

.tf-pill {
  padding: 0.65rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface-hover);
  font-weight: 600;
}

.tf-pill.active {
  background: var(--primary-light);
  color: var(--primary-text);
  border-color: var(--primary);
}

.options-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.option-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
</style>
