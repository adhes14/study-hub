<script setup lang="ts">
import { useToastStore } from '@/stores/toastStore'
import { AlertTriangle } from 'lucide-vue-next'

const toastStore = useToastStore()
</script>

<template>
  <div
    v-if="toastStore.confirmState.open"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    @click.self="toastStore.resolveConfirm(false)"
  >
    <div class="modal-content confirm-dialog">
      <div class="modal-header">
        <div class="confirm-title-row">
          <AlertTriangle
            v-if="toastStore.confirmState.options.danger"
            :size="20"
            class="confirm-danger-icon"
          />
          <h3>{{ toastStore.confirmState.options.title }}</h3>
        </div>
      </div>
      <div class="modal-body">
        <p class="confirm-message">{{ toastStore.confirmState.options.message }}</p>
      </div>
      <div class="modal-footer">
        <button
          type="button"
          class="btn-secondary"
          @click="toastStore.resolveConfirm(false)"
        >
          {{ toastStore.confirmState.options.cancelLabel ?? 'Cancel' }}
        </button>
        <button
          type="button"
          :class="toastStore.confirmState.options.danger ? 'btn-danger' : 'btn-primary'"
          @click="toastStore.resolveConfirm(true)"
        >
          {{ toastStore.confirmState.options.confirmLabel ?? 'Confirm' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.confirm-dialog {
  max-width: 440px;
}

.confirm-title-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.confirm-danger-icon {
  color: var(--danger);
}

.confirm-message {
  color: var(--text-muted);
  font-size: 0.95rem;
  line-height: 1.55;
}
</style>
