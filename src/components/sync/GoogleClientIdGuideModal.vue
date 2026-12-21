<script setup lang="ts">
import { computed } from 'vue'
import { Copy, X } from 'lucide-vue-next'
import { useToastStore } from '@/stores/toastStore'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const toast = useToastStore()
const origin = computed(() => window.location.origin)

async function copyOrigin(): Promise<void> {
  try {
    await navigator.clipboard.writeText(origin.value)
    toast.success('Origin copied to clipboard.')
  } catch {
    toast.error('Could not copy. Select the text manually.')
  }
}
</script>

<template>
  <div v-if="open" class="modal-overlay" role="dialog" aria-modal="true" @click.self="emit('close')">
    <div class="modal-content guide">
      <div class="modal-header">
        <h3>How to get a Google Client ID</h3>
        <button type="button" class="btn-ghost btn-sm" aria-label="Close" @click="emit('close')">
          <X :size="16" />
        </button>
      </div>
      <div class="modal-body">
        <ol>
          <li>
            Open the
            <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud Console</a>
            and create a project (e.g. "StudyHub").
          </li>
          <li>
            Go to <strong>APIs &amp; Services → Library</strong>, search for
            <strong>Google Drive API</strong> and click <strong>Enable</strong>.
          </li>
          <li>
            Go to <strong>APIs &amp; Services → OAuth consent screen</strong> (or "Google Auth Platform"). Choose
            <strong>External</strong>, fill in the app name and your email, and add the
            <strong>scope</strong> <code>.../auth/drive.appdata</code>. Under <strong>Test users</strong>, add your own
            Google account (and the one used on your other device).
          </li>
          <li>
            Go to <strong>Credentials → Create credentials → OAuth client ID</strong> and choose
            <strong>Web application</strong>.
          </li>
          <li>
            Under <strong>Authorized JavaScript origins</strong>, add this app's origin:
            <div class="origin-row">
              <code>{{ origin }}</code>
              <button type="button" class="btn-secondary btn-sm" @click="copyOrigin"><Copy :size="14" /> Copy</button>
            </div>
            <span class="muted">Add every URL you use (e.g. your hosted site and <code>http://localhost:5173</code>). Leave redirect URIs empty.</span>
          </li>
          <li>
            Click <strong>Create</strong>, copy the <strong>Client ID</strong> (ends with
            <code>.apps.googleusercontent.com</code>) and paste it in StudyHub.
          </li>
          <li>
            On your second device, paste the <strong>same Client ID</strong> and sign in with the
            <strong>same Google account</strong>.
          </li>
        </ol>
        <p class="muted">
          Your data is stored in a hidden app folder in your Google Drive that only this Client ID can access. The Client
          ID is not a secret, but it is kept only on this device and is never uploaded.
        </p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn-primary" @click="emit('close')">Got it</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.guide {
  max-width: 600px;
  max-height: 90vh;
  overflow-y: auto;
}
ol {
  padding-left: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  font-size: 0.92rem;
  line-height: 1.5;
}
.origin-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.4rem 0;
  flex-wrap: wrap;
}
.muted {
  color: var(--text-muted);
  font-size: 0.85rem;
}
</style>
