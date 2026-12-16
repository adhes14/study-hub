<script setup lang="ts">
import { useToastStore } from '@/stores/toastStore'
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-vue-next'

const toastStore = useToastStore()
</script>

<template>
  <div class="toast-stack" aria-live="polite">
    <div
      v-for="toast in toastStore.toasts"
      :key="toast.id"
      class="toast-item"
      :class="`toast-${toast.kind}`"
    >
      <CheckCircle2 v-if="toast.kind === 'success'" :size="18" />
      <AlertCircle v-else-if="toast.kind === 'error'" :size="18" />
      <AlertTriangle v-else-if="toast.kind === 'warning'" :size="18" />
      <Info v-else :size="18" />
      <span class="toast-text">{{ toast.text }}</span>
      <button
        type="button"
        class="toast-close"
        aria-label="Close notification"
        @click="toastStore.remove(toast.id)"
      >
        <X :size="14" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  top: 1rem;
  right: 1rem;
  z-index: 250;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-width: min(360px, calc(100vw - 2rem));
}

.toast-item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.75rem 0.9rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-color);
  background: var(--bg-surface);
  color: var(--text-main);
  box-shadow: var(--shadow-lg);
  font-size: 0.875rem;
  font-weight: 500;
  animation: toastSlide 0.18s ease-out;
}

.toast-success {
  border-color: var(--success-border);
  background: var(--success-bg);
  color: var(--success);
}

.toast-error {
  border-color: var(--danger-border);
  background: var(--danger-bg);
  color: var(--danger);
}

.toast-warning {
  border-color: var(--warning-border);
  background: var(--warning-bg);
  color: var(--warning);
}

.toast-info {
  border-color: var(--border-color);
}

.toast-text {
  flex: 1;
  color: var(--text-main);
}

.toast-close {
  padding: 0.2rem;
  color: var(--text-muted);
  border-radius: var(--radius-sm);
}

.toast-close:hover {
  color: var(--text-main);
  background: var(--bg-surface-hover);
}

@keyframes toastSlide {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 767px) {
  .toast-stack {
    top: calc(var(--mobile-header-height) + 0.5rem);
    right: 0.75rem;
    left: 0.75rem;
    max-width: none;
  }
}
</style>
