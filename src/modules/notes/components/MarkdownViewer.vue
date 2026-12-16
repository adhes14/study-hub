<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import 'katex/dist/katex.min.css'
import '@/styles/markdown.css'
import {
  renderMarkdown,
  normalizeAnchorTarget,
  findCaseInsensitiveRanges
} from '../core/markdownRenderer'

const props = defineProps<{
  content: string
  searchQuery?: string
  activeMatchIndex?: number
}>()

const emit = defineEmits<{
  (e: 'search-results', total: number): void
}>()

const containerRef = ref<HTMLElement | null>(null)
let themeObserver: MutationObserver | null = null
let resizeObserver: ResizeObserver | null = null
let tableScrollCleanups: Array<() => void> = []

const renderedHtml = computed(() => renderMarkdown(props.content))

async function renderMermaidDiagrams(): Promise<void> {
  const el = containerRef.value
  if (!el) return

  const nodes = el.querySelectorAll<HTMLElement>('.mermaid-diagram[data-mermaid]')
  if (nodes.length === 0) return

  const mermaid = (await import('mermaid')).default
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark'

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: isDark ? 'dark' : 'default'
  })

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    const encoded = node.getAttribute('data-mermaid')
    if (!encoded) continue
    const code = decodeURIComponent(encoded)
    try {
      const id = `studyhub-mermaid-${Date.now()}-${i}`
      const { svg } = await mermaid.render(id, code)
      node.innerHTML = svg
    } catch {
      node.innerHTML = `<pre class="mermaid-fallback">${code.replace(/</g, '&lt;')}</pre>`
    }
  }
}

function setupTableScrollIndicators(): void {
  tableScrollCleanups.forEach((fn) => fn())
  tableScrollCleanups = []
  resizeObserver?.disconnect()

  const el = containerRef.value
  if (!el) return

  const containers = el.querySelectorAll<HTMLElement>('.table-container')
  if (containers.length === 0) return

  const updateContainer = (container: HTMLElement) => {
    const wrapper = container.querySelector<HTMLElement>('.table-wrapper')
    if (!wrapper) return
    const maxScroll = wrapper.scrollWidth - wrapper.clientWidth
    container.classList.toggle('can-scroll-left', wrapper.scrollLeft > 2)
    container.classList.toggle('can-scroll-right', maxScroll > 2 && wrapper.scrollLeft < maxScroll - 2)
  }

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      containers.forEach(updateContainer)
    })
  }

  containers.forEach((container) => {
    const wrapper = container.querySelector<HTMLElement>('.table-wrapper')
    if (!wrapper) return
    const onScroll = () => updateContainer(container)
    wrapper.addEventListener('scroll', onScroll, { passive: true })
    tableScrollCleanups.push(() => wrapper.removeEventListener('scroll', onScroll))
    resizeObserver?.observe(wrapper)
    updateContainer(container)
  })
}

function clearSearchMarks(): void {
  const el = containerRef.value
  if (!el) return
  const marks = el.querySelectorAll('mark.md-search-hit')
  marks.forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    parent.replaceChild(document.createTextNode(mark.textContent || ''), mark)
    parent.normalize()
  })
}

function applySearchHighlights(): void {
  const el = containerRef.value
  if (!el) return
  clearSearchMarks()

  const query = (props.searchQuery || '').trim()
  if (!query) {
    emit('search-results', 0)
    return
  }

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      if (parent.closest('.katex, .mermaid-diagram, script, style')) {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    }
  })

  const textNodes: Text[] = []
  let cur = walker.nextNode()
  while (cur) {
    textNodes.push(cur as Text)
    cur = walker.nextNode()
  }

  const allMarks: HTMLElement[] = []
  for (const textNode of textNodes) {
    const value = textNode.nodeValue || ''
    const ranges = findCaseInsensitiveRanges(value, query)
    if (ranges.length === 0) continue

    const frag = document.createDocumentFragment()
    let cursor = 0
    for (const r of ranges) {
      if (r.start > cursor) {
        frag.appendChild(document.createTextNode(value.slice(cursor, r.start)))
      }
      const mark = document.createElement('mark')
      mark.className = 'md-search-hit'
      mark.textContent = value.slice(r.start, r.end)
      frag.appendChild(mark)
      allMarks.push(mark)
      cursor = r.end
    }
    if (cursor < value.length) {
      frag.appendChild(document.createTextNode(value.slice(cursor)))
    }
    textNode.parentNode?.replaceChild(frag, textNode)
  }

  emit('search-results', allMarks.length)
  highlightActiveMatch(allMarks)
}

function highlightActiveMatch(existingMarks?: HTMLElement[]): void {
  const el = containerRef.value
  if (!el) return
  const marks = existingMarks ?? Array.from(el.querySelectorAll<HTMLElement>('mark.md-search-hit'))
  if (marks.length === 0) return

  marks.forEach((m) => m.classList.remove('is-active'))
  const idx = ((props.activeMatchIndex ?? 0) % marks.length + marks.length) % marks.length
  const target = marks[idx]
  if (target) {
    target.classList.add('is-active')
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

function handleBodyClick(event: MouseEvent): void {
  const anchor = (event.target as HTMLElement | null)?.closest('a')
  if (!anchor) return
  const href = anchor.getAttribute('href') || ''
  if (!href.startsWith('#')) return
  event.preventDefault()

  const targetNorm = normalizeAnchorTarget(href)
  const el = containerRef.value
  if (!el) return
  const headings = el.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')
  for (const h of headings) {
    if (normalizeAnchorTarget(h.id) === targetNorm) {
      h.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
  }
}

async function hydrateContent(): Promise<void> {
  await nextTick()
  await renderMermaidDiagrams()
  setupTableScrollIndicators()
  applySearchHighlights()
}

watch(() => props.content, () => void hydrateContent())
watch(() => props.searchQuery, () => applySearchHighlights())
watch(() => props.activeMatchIndex, () => highlightActiveMatch())

onMounted(() => {
  void hydrateContent()
  if (typeof MutationObserver !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      void renderMermaidDiagrams()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })
  }
})

onUnmounted(() => {
  themeObserver?.disconnect()
  resizeObserver?.disconnect()
  tableScrollCleanups.forEach((fn) => fn())
})
</script>

<template>
  <div
    ref="containerRef"
    class="markdown-body"
    @click="handleBodyClick"
    v-html="renderedHtml"
  />
</template>
