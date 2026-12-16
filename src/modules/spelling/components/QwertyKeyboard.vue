<script setup lang="ts">
import { Delete, CornerDownLeft, Space } from 'lucide-vue-next'

defineProps<{
  hasSpace?: boolean
  submitDisabled?: boolean
}>()

const emit = defineEmits<{
  (e: 'key', char: string): void
  (e: 'backspace'): void
  (e: 'submit'): void
}>()

const rows = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm']
]
</script>

<template>
  <div class="qwerty-wrap" role="group" aria-label="On-screen keyboard">
    <div v-for="(row, idx) in rows" :key="idx" class="key-row">
      <button
        v-for="ch in row"
        :key="ch"
        type="button"
        class="key-btn"
        @click="emit('key', ch)"
      >
        {{ ch.toUpperCase() }}
      </button>
    </div>
    <div class="key-row action-row">
      <button v-if="hasSpace" type="button" class="key-btn key-wide" @click="emit('key', ' ')">
        <Space :size="16" /> Space
      </button>
      <button type="button" class="key-btn key-action" aria-label="Backspace" @click="emit('backspace')">
        <Delete :size="17" /> Delete
      </button>
      <button
        type="button"
        class="key-btn key-submit"
        :disabled="submitDisabled"
        @click="emit('submit')"
      >
        <CornerDownLeft :size="16" /> Check
      </button>
    </div>
  </div>
</template>

<style scoped>
.qwerty-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  user-select: none;
  margin-top: 0.5rem;
}

.key-row {
  display: flex;
  justify-content: center;
  gap: 0.35rem;
}

.key-btn {
  flex: 1;
  max-width: 46px;
  height: 44px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface-hover);
  border: 1px solid var(--border-color);
  font-weight: 700;
  font-size: 0.92rem;
  color: var(--text-main);
}

.key-btn:active {
  transform: translateY(1px);
  background: var(--accent-spelling-soft);
  border-color: var(--accent-spelling);
}

.action-row {
  margin-top: 0.15rem;
}

.key-wide,
.key-action,
.key-submit {
  max-width: 150px;
  padding: 0 0.9rem;
  font-size: 0.85rem;
}

.key-submit {
  background: var(--accent-spelling);
  border-color: var(--accent-spelling);
  color: #ffffff;
}

.key-submit:active {
  background: var(--accent-spelling);
  opacity: 0.92;
}
</style>
