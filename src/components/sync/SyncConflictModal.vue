<script setup lang="ts">
import { computed } from 'vue'
import { useSyncStore } from '@/stores/syncStore'
import { formatBytes } from '@/services/sync/storageSizeService'

const sync = useSyncStore()
const conflict = computed(() => sync.conflict)

function fmtDate(ts: number | string | null | undefined): string {
  if (!ts) return 'Unknown'
  return new Date(ts).toLocaleString()
}
</script>

<template>
  <div v-if="conflict" class="modal-overlay" role="dialog" aria-modal="true">
    <div class="modal-content conflict">
      <div class="modal-header">
        <h3>Sync conflict</h3>
      </div>
      <div class="modal-body">
        <p class="muted">
          Both this device and Google Drive have changes the other does not. Choose how to continue. Before anything is
          overwritten in Drive, the current cloud copy is saved as a previous backup.
        </p>
        <div class="compare">
          <div class="col">
            <h4>This device</h4>
            <p>{{ conflict.local.deviceName }}</p>
            <p>Modified: {{ fmtDate(conflict.local.updatedAt) }}</p>
            <p>Size: {{ formatBytes(conflict.local.sizeBytes) }}</p>
            <ul>
              <li>{{ conflict.local.counts.decks }} decks / {{ conflict.local.counts.cards }} cards</li>
              <li>{{ conflict.local.counts.notes }} notes</li>
              <li>{{ conflict.local.counts.words }} words / {{ conflict.local.counts.progress }} progress</li>
              <li>{{ conflict.local.counts.history }} history entries</li>
              <li>{{ conflict.local.counts.audios }} audio clips</li>
            </ul>
          </div>
          <div class="col">
            <h4>Google Drive</h4>
            <p>{{ conflict.remote.deviceName }} (rev {{ conflict.remote.revision }})</p>
            <p>Modified: {{ fmtDate(conflict.remote.updatedAt) }}</p>
            <p>Size: {{ formatBytes(conflict.remote.zipSizeBytes) }}</p>
            <ul>
              <li>{{ conflict.remote.counts.decks }} decks / {{ conflict.remote.counts.cards }} cards</li>
              <li>{{ conflict.remote.counts.notes }} notes</li>
              <li>{{ conflict.remote.counts.words }} words / {{ conflict.remote.counts.progress }} progress</li>
              <li>{{ conflict.remote.counts.history }} history entries</li>
              <li>{{ conflict.remote.counts.audios }} audio clips</li>
            </ul>
          </div>
        </div>
      </div>
      <div class="modal-footer actions">
        <button type="button" class="btn-primary" :disabled="sync.isSyncing" @click="sync.resolve('merge')">
          Smart Merge (Recommended)
        </button>
        <button type="button" class="btn-secondary" :disabled="sync.isSyncing" @click="sync.resolve('pull')">
          Use Google Drive (replace this device)
        </button>
        <button type="button" class="btn-danger" :disabled="sync.isSyncing" @click="sync.resolve('push')">
          Overwrite Google Drive
        </button>
        <button type="button" class="btn-ghost" :disabled="sync.isSyncing" @click="sync.dismissConflict()">Cancel</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.conflict {
  max-width: 640px;
  max-height: 92vh;
  overflow-y: auto;
}
.muted {
  color: var(--text-muted);
  font-size: 0.88rem;
  margin-bottom: 0.9rem;
}
.compare {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.8rem;
}
.col {
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: 0.8rem;
  font-size: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.col ul {
  padding-left: 1rem;
  margin-top: 0.3rem;
}
.actions {
  flex-wrap: wrap;
  gap: 0.5rem;
}
@media (max-width: 520px) {
  .compare {
    grid-template-columns: 1fr;
  }
}
</style>
