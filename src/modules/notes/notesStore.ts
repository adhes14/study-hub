import { defineStore } from 'pinia'
import { ref } from 'vue'
import { db, type MarkdownDocument } from '@/db/database'

export const useNotesStore = defineStore('notes', () => {
  const documents = ref<MarkdownDocument[]>([])
  const loading = ref(false)

  async function loadAll(): Promise<void> {
    loading.value = true
    try {
      documents.value = await db.documents.orderBy('updatedAt').reverse().toArray()
    } finally {
      loading.value = false
    }
  }

  async function saveDocument(payload: {
    id?: number
    title: string
    filename?: string
    content: string
  }): Promise<number> {
    const now = Date.now()
    const cleanTitle = payload.title.trim() || 'Untitled Note'
    if (payload.id !== undefined) {
      await db.documents.update(payload.id, {
        title: cleanTitle,
        content: payload.content,
        updatedAt: now
      })
      await loadAll()
      return payload.id
    }
    const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'note'
    const id = await db.documents.add({
      title: cleanTitle,
      filename: payload.filename || `${slug}.md`,
      content: payload.content,
      createdAt: now,
      updatedAt: now
    })
    await loadAll()
    return id
  }

  async function renameDocument(id: number, newTitle: string): Promise<void> {
    const trimmed = newTitle.trim()
    if (!trimmed) return
    await db.documents.update(id, { title: trimmed, updatedAt: Date.now() })
    await loadAll()
  }

  async function deleteDocument(id: number): Promise<void> {
    await db.documents.delete(id)
    documents.value = documents.value.filter((d) => d.id !== id)
  }

  return {
    documents,
    loading,
    loadAll,
    saveDocument,
    renameDocument,
    deleteDocument
  }
})
