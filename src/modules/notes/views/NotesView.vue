<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useNotesStore } from '../notesStore'
import { useToastStore } from '@/stores/toastStore'
import type { MarkdownDocument } from '@/db/database'
import MarkdownViewer from '../components/MarkdownViewer.vue'
import {
  Plus,
  Upload,
  Search,
  Pencil,
  Trash2,
  ChevronUp,
  ChevronDown,
  FileText,
  X,
  Menu
} from 'lucide-vue-next'

const store = useNotesStore()
const toast = useToastStore()

const selectedId = ref<number | null>(null)
const listFilter = ref('')
const docSearch = ref('')
const matchCount = ref(0)
const activeMatchIdx = ref(0)
const isDragging = ref(false)
const mobileListOpen = ref(false)

// Editor modal
const showEditor = ref(false)
const editingId = ref<number | undefined>(undefined)
const editorTitle = ref('')
const editorContent = ref('')

// Rename inline
const renamingId = ref<number | null>(null)
const renameDraft = ref('')

const filteredDocs = computed(() => {
  const q = listFilter.value.trim().toLowerCase()
  return store.documents.filter((d) => !q || d.title.toLowerCase().includes(q))
})

const activeDoc = computed(
  () => store.documents.find((d) => d.id === selectedId.value) ?? store.documents[0] ?? null
)

onMounted(async () => {
  await store.loadAll()
  if (store.documents.length > 0 && selectedId.value === null) {
    selectedId.value = store.documents[0].id ?? null
  }
})

function selectDoc(doc: MarkdownDocument): void {
  selectedId.value = doc.id ?? null
  mobileListOpen.value = false
  docSearch.value = ''
  matchCount.value = 0
}

function openCreateModal(): void {
  editingId.value = undefined
  editorTitle.value = ''
  editorContent.value = '# New Study Note\n\nWrite your notes here...\n'
  showEditor.value = true
}

function openEditModal(doc: MarkdownDocument): void {
  editingId.value = doc.id
  editorTitle.value = doc.title
  editorContent.value = doc.content
  showEditor.value = true
}

async function saveNote(): Promise<void> {
  if (!editorTitle.value.trim()) return
  const id = await store.saveDocument({
    id: editingId.value,
    title: editorTitle.value.trim(),
    content: editorContent.value
  })
  selectedId.value = id
  showEditor.value = false
  toast.success(editingId.value ? 'Note updated.' : 'Note created.')
}

function startRename(doc: MarkdownDocument): void {
  renamingId.value = doc.id ?? null
  renameDraft.value = doc.title
}

async function commitRename(id: number): Promise<void> {
  if (renameDraft.value.trim()) {
    await store.renameDocument(id, renameDraft.value)
  }
  renamingId.value = null
}

async function handleDelete(doc: MarkdownDocument): Promise<void> {
  if (doc.id === undefined) return
  const ok = await toast.confirm({
    title: 'Delete Note',
    message: `Delete "${doc.title}" permanently?`,
    confirmLabel: 'Delete',
    danger: true
  })
  if (!ok) return
  await store.deleteDocument(doc.id)
  if (selectedId.value === doc.id) {
    selectedId.value = store.documents[0]?.id ?? null
  }
  toast.info('Note deleted.')
}

async function importFiles(files: FileList | null): Promise<void> {
  if (!files || files.length === 0) return
  let imported = 0
  for (const file of Array.from(files)) {
    if (!/\.(md|markdown|txt)$/i.test(file.name)) continue
    const content = await file.text()
    const title = file.name.replace(/\.(md|markdown|txt)$/i, '')
    const id = await store.saveDocument({
      title,
      filename: file.name,
      content
    })
    selectedId.value = id
    imported++
  }
  if (imported > 0) {
    toast.success(`Imported ${imported} Markdown note(s).`)
  } else {
    toast.warning('Select .md, .markdown, or .txt files.')
  }
}

function handleDrop(e: DragEvent): void {
  isDragging.value = false
  void importFiles(e.dataTransfer?.files ?? null)
}
</script>

<template>
  <div
    class="notes-view"
    @dragover.prevent="isDragging = true"
    @dragleave.prevent="isDragging = false"
    @drop.prevent="handleDrop"
  >
    <div class="page-header">
      <div>
        <h1 class="page-title">Markdown Notes</h1>
        <p class="page-subtitle">Offline study library with KaTeX math, syntax highlighting, and Mermaid diagrams.</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn-secondary mobile-list-btn" @click="mobileListOpen = !mobileListOpen">
          <Menu :size="16" /> Notes ({{ store.documents.length }})
        </button>
        <label class="btn-secondary upload-btn">
          <Upload :size="16" /> Import .md
          <input type="file" accept=".md,.markdown,.txt" multiple hidden @change="importFiles(($event.target as HTMLInputElement).files)" />
        </label>
        <button type="button" class="btn-primary notes-btn" @click="openCreateModal">
          <Plus :size="16" /> New Note
        </button>
      </div>
    </div>

    <div v-if="isDragging" class="drop-overlay">
      <Upload :size="36" />
      <p>Drop .md or .txt files here to import</p>
    </div>

    <div class="notes-layout">
      <!-- Sidebar List -->
      <aside class="notes-sidebar card" :class="{ 'is-open': mobileListOpen }">
        <div class="sidebar-top">
          <input v-model="listFilter" type="search" placeholder="Filter notes..." />
          <button type="button" class="btn-ghost btn-sm mobile-close" @click="mobileListOpen = false">
            <X :size="16" />
          </button>
        </div>

        <div v-if="filteredDocs.length === 0" class="empty-list">No notes found.</div>

        <div v-else class="doc-list">
          <div
            v-for="doc in filteredDocs"
            :key="doc.id"
            class="doc-item"
            :class="{ active: activeDoc?.id === doc.id }"
            @click="selectDoc(doc)"
          >
            <FileText :size="16" class="doc-icon" />
            <div class="doc-meta">
              <input
                v-if="renamingId === doc.id"
                v-model="renameDraft"
                type="text"
                class="rename-input"
                @click.stop
                @keyup.enter="commitRename(doc.id!)"
                @blur="commitRename(doc.id!)"
              />
              <span v-else class="doc-title">{{ doc.title }}</span>
            </div>
            <div class="doc-actions" @click.stop>
              <button type="button" class="btn-ghost btn-sm" aria-label="Rename" @click="startRename(doc)">
                <Pencil :size="13" />
              </button>
              <button type="button" class="btn-ghost btn-sm" aria-label="Delete" @click="handleDelete(doc)">
                <Trash2 :size="13" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <!-- Reader Area -->
      <section class="notes-reader card">
        <template v-if="activeDoc">
          <div class="reader-toolbar">
            <div class="doc-heading">
              <h2>{{ activeDoc.title }}</h2>
              <span class="doc-updated">Updated {{ new Date(activeDoc.updatedAt).toLocaleDateString() }}</span>
            </div>
            <div class="reader-controls">
              <div class="in-doc-search">
                <Search :size="15" />
                <input v-model="docSearch" type="search" placeholder="Find in note..." />
                <span v-if="docSearch.trim()" class="match-count">
                  {{ matchCount > 0 ? `${(activeMatchIdx % matchCount) + 1}/${matchCount}` : '0' }}
                </span>
                <button
                  v-if="matchCount > 0"
                  type="button"
                  class="btn-ghost btn-sm"
                  aria-label="Previous match"
                  @click="activeMatchIdx = (activeMatchIdx - 1 + matchCount) % matchCount"
                >
                  <ChevronUp :size="14" />
                </button>
                <button
                  v-if="matchCount > 0"
                  type="button"
                  class="btn-ghost btn-sm"
                  aria-label="Next match"
                  @click="activeMatchIdx = (activeMatchIdx + 1) % matchCount"
                >
                  <ChevronDown :size="14" />
                </button>
              </div>
              <button type="button" class="btn-secondary btn-sm" @click="openEditModal(activeDoc)">
                <Pencil :size="14" /> Edit
              </button>
            </div>
          </div>

          <div class="reader-body">
            <MarkdownViewer
              :content="activeDoc.content"
              :search-query="docSearch"
              :active-match-index="activeMatchIdx"
              @search-results="(total) => { matchCount = total; activeMatchIdx = 0 }"
            />
          </div>
        </template>

        <div v-else class="empty-reader">
          <FileText :size="40" />
          <p>Create a new note or import a <code>.md</code> file to start reading offline.</p>
        </div>
      </section>
    </div>

    <!-- Note Editor Modal -->
    <div v-if="showEditor" class="modal-overlay" role="dialog" aria-modal="true" @click.self="showEditor = false">
      <div class="modal-content editor-modal">
        <div class="modal-header">
          <h3>{{ editingId ? 'Edit Note' : 'New Markdown Note' }}</h3>
          <button type="button" class="btn-ghost" @click="showEditor = false"><X :size="18" /></button>
        </div>
        <div class="modal-body">
          <div class="field">
            <label for="note-title">Title</label>
            <input id="note-title" v-model="editorTitle" type="text" placeholder="Note title..." />
          </div>
          <div class="field">
            <label for="note-content">Markdown Content</label>
            <textarea
              id="note-content"
              v-model="editorContent"
              rows="12"
              class="mono-textarea"
              placeholder="# Heading..."
            />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" @click="showEditor = false">Cancel</button>
          <button type="button" class="btn-primary notes-btn" :disabled="!editorTitle.trim()" @click="saveNote">
            Save Note
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
}

.notes-btn {
  background: var(--accent-notes);
}

.notes-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent-notes) 85%, #000000);
}

.notes-layout {
  display: grid;
  grid-template-columns: 270px 1fr;
  gap: 1.25rem;
  align-items: start;
}

.notes-sidebar {
  padding: 0.9rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  position: sticky;
  top: 1rem;
}

.sidebar-top {
  display: flex;
  gap: 0.4rem;
}

.mobile-list-btn,
.mobile-close {
  display: none;
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-height: 65vh;
  overflow-y: auto;
}

.doc-item {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.55rem 0.65rem;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.doc-item:hover {
  background: var(--bg-surface-hover);
}

.doc-item.active {
  background: var(--accent-notes-soft);
  color: var(--accent-notes);
}

.doc-icon {
  flex-shrink: 0;
}

.doc-meta {
  flex: 1;
  min-width: 0;
}

.doc-title {
  display: block;
  font-size: 0.88rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.doc-actions {
  display: flex;
  opacity: 0.75;
}

.notes-reader {
  padding: 1.4rem 1.6rem;
  min-width: 0;
}

.reader-toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.85rem;
  padding-bottom: 1rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px solid var(--border-color);
}

.doc-heading h2 {
  font-size: 1.25rem;
}

.doc-updated {
  font-size: 0.78rem;
  color: var(--text-muted);
}

.reader-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.in-doc-search {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.2rem 0.5rem;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--bg-surface-hover);
}

.in-doc-search input {
  border: none;
  background: transparent;
  padding: 0.3rem;
  width: 145px;
  font-size: 0.85rem;
}

.in-doc-search input:focus {
  box-shadow: none;
}

.match-count {
  font-size: 0.75rem;
  color: var(--text-muted);
  font-weight: 600;
}

.empty-list,
.empty-reader {
  padding: 2rem;
  text-align: center;
  color: var(--text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
}

.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 150;
  background: rgba(13, 148, 136, 0.22);
  backdrop-filter: blur(4px);
  border: 3px dashed var(--accent-notes);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  font-size: 1.2rem;
  font-weight: 700;
}

.editor-modal {
  max-width: 720px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.field label {
  font-size: 0.85rem;
  font-weight: 600;
}

.mono-textarea {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88rem;
}

@media (max-width: 880px) {
  .notes-layout {
    grid-template-columns: 1fr;
  }

  .mobile-list-btn {
    display: inline-flex;
  }

  .notes-sidebar {
    display: none;
    position: static;
  }

  .notes-sidebar.is-open {
    display: flex;
  }

  .mobile-close {
    display: inline-flex;
  }
}
</style>
