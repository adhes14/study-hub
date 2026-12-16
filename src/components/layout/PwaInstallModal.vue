<script setup lang="ts">
import { usePwaStore } from '@/stores/pwaStore'
import { Share, PlusSquare, X } from 'lucide-vue-next'

const pwaStore = usePwaStore()
</script>

<template>
  <div
    v-if="pwaStore.showIosGuide"
    class="modal-overlay"
    role="dialog"
    aria-modal="true"
    @click.self="pwaStore.showIosGuide = false"
  >
    <div class="modal-content ios-modal">
      <div class="modal-header">
        <h3>Install StudyHub on iOS</h3>
        <button
          type="button"
          class="btn-ghost"
          aria-label="Close"
          @click="pwaStore.showIosGuide = false"
        >
          <X :size="18" />
        </button>
      </div>
      <div class="modal-body">
        <p class="ios-intro">
          Install StudyHub to your home screen for full-screen offline access:
        </p>
        <ol class="ios-steps">
          <li>
            Tap the <Share :size="16" class="inline-icon" /> <strong>Share</strong> button in Safari.
          </li>
          <li>
            Scroll down and choose <PlusSquare :size="16" class="inline-icon" />
            <strong>Add to Home Screen</strong>.
          </li>
          <li>Tap <strong>Add</strong> in the top-right corner.</li>
        </ol>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn-primary" @click="pwaStore.showIosGuide = false">
          Got it
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ios-modal {
  max-width: 440px;
}

.ios-intro {
  color: var(--text-muted);
  font-size: 0.925rem;
}

.ios-steps {
  padding-left: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  font-size: 0.95rem;
}

.inline-icon {
  display: inline;
  vertical-align: text-bottom;
  color: var(--primary);
}
</style>
