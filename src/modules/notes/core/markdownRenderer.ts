import { Marked, Renderer, type Tokens } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js'
import katex from 'katex'

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function decodeBasicHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
}

export function slugifyHeading(text: string): string {
  const plain = decodeBasicHtmlEntities(text.replace(/<[^>]*>/g, ''))
    .toLowerCase()
    .trim()

  return plain
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function normalizeAnchorTarget(slug: string): string {
  const withoutHash = slug.replace(/^#/, '')
  let decoded = withoutHash
  try {
    decoded = decodeURIComponent(withoutHash)
  } catch {
    decoded = withoutHash
  }

  return decoded
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function findCaseInsensitiveRanges(
  text: string,
  query: string
): Array<{ start: number; end: number }> {
  if (!text || !query) return []

  const lowerText = text.toLowerCase()
  const lowerQuery = query.toLowerCase()
  if (!lowerQuery) return []

  const ranges: Array<{ start: number; end: number }> = []
  let searchFrom = 0

  while (searchFrom <= lowerText.length - lowerQuery.length) {
    const idx = lowerText.indexOf(lowerQuery, searchFrom)
    if (idx === -1) break
    ranges.push({ start: idx, end: idx + lowerQuery.length })
    searchFrom = idx + lowerQuery.length
  }

  return ranges
}

function createMarkedInstance(headingCounts: Map<string, number>): Marked {
  return new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      heading({ tokens, depth }: Tokens.Heading): string {
        const inlineHtml = this.parser.parseInline(tokens)
        const baseSlug = slugifyHeading(inlineHtml) || 'section'
        const count = headingCounts.get(baseSlug) ?? 0
        headingCounts.set(baseSlug, count + 1)
        const id = count === 0 ? baseSlug : `${baseSlug}-${count}`
        return `<h${depth} id="${escapeHtml(id)}">${inlineHtml}</h${depth}>\n`
      },
      table(token: Tokens.Table): string {
        const tableHtml = Renderer.prototype.table.call(this, token)
        return `<div class="table-container"><div class="table-wrapper" tabindex="0" role="region" aria-label="Scrollable table">${tableHtml}</div></div>\n`
      },
      code({ text, lang }: Tokens.Code): string {
        const language = (lang || '').trim().toLowerCase()

        if (language === 'mermaid') {
          const encoded = encodeURIComponent(text)
          return `<div class="mermaid-diagram" data-mermaid="${encoded}"><pre class="mermaid-fallback">${escapeHtml(text)}</pre></div>\n`
        }

        let highlighted: string
        if (language && hljs.getLanguage(language)) {
          highlighted = hljs.highlight(text, { language }).value
        } else {
          highlighted = hljs.highlightAuto(text).value
        }

        const langLabel = language ? `<span class="code-lang-badge">${escapeHtml(language)}</span>` : ''
        const langClass = language ? ` language-${escapeHtml(language)}` : ''
        return `<div class="code-block-wrapper">${langLabel}<pre class="code-block"><code class="hljs${langClass}">${highlighted}</code></pre></div>\n`
      }
    }
  })
}

export function renderMarkdown(markdown: string): string {
  if (!markdown) return ''

  const headingCounts = new Map<string, number>()
  const markedInstance = createMarkedInstance(headingCounts)

  const codePlaceholders: string[] = []
  let protectedText = markdown.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codePlaceholders.length
    codePlaceholders.push(match)
    return `@@CODE_BLOCK_${idx}@@`
  })

  const mathPlaceholders: string[] = []

  protectedText = protectedText.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => {
    const idx = mathPlaceholders.length
    const rendered = katex.renderToString(expr.trim(), {
      displayMode: true,
      throwOnError: false,
      strict: false
    })
    mathPlaceholders.push(`<div class="katex-block">${rendered}</div>`)
    return `@@MATH_BLOCK_${idx}@@`
  })

  protectedText = protectedText.replace(
    /(^|[^\\$])\$([^\s$][^$\n]*?[^\s$]|\S)\$/g,
    (full, prefix: string, expr: string) => {
      if (/^\d+([.,]\d+)?$/.test(expr.trim())) {
        return full
      }
      const idx = mathPlaceholders.length
      const rendered = katex.renderToString(expr.trim(), {
        displayMode: false,
        throwOnError: false,
        strict: false
      })
      mathPlaceholders.push(rendered)
      return `${prefix}@@MATH_INLINE_${idx}@@`
    }
  )

  const restoredForMarkdown = protectedText.replace(
    /@@CODE_BLOCK_(\d+)@@/g,
    (_, idx) => codePlaceholders[Number(idx)]
  )

  let rawHtml = markedInstance.parse(restoredForMarkdown, { async: false }) as string

  rawHtml = rawHtml
    .replace(/@@MATH_BLOCK_(\d+)@@/g, (_, idx) => mathPlaceholders[Number(idx)])
    .replace(/@@MATH_INLINE_(\d+)@@/g, (_, idx) => mathPlaceholders[Number(idx)])

  if (typeof window !== 'undefined' && DOMPurify.isSupported) {
    return DOMPurify.sanitize(rawHtml, {
      USE_PROFILES: { html: true, mathMl: true, svg: true },
      ADD_ATTR: [
        'id',
        'data-mermaid',
        'target',
        'rel',
        'aria-hidden',
        'aria-label',
        'role',
        'tabindex',
        'align',
        'xmlns',
        'encoding',
        'style'
      ]
    })
  }

  return rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
}
