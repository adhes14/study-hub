import { describe, expect, it } from 'vitest'
import {
  findCaseInsensitiveRanges,
  normalizeAnchorTarget,
  renderMarkdown
} from '../markdownRenderer'

describe('markdownRenderer', () => {
  it('renders GFM, KaTeX, and Mermaid placeholders safely', () => {
    const md = `# Study Guide\n\nInline $x^2 + y^2 = z^2$ and currency \$10.\n\n\`\`\`mermaid\nflowchart LR\nA-->B\n\`\`\`\n\n<script>alert("xss")</script>`
    const html = renderMarkdown(md)
    expect(html).toContain('<h1 id="study-guide">Study Guide</h1>')
    expect(html).toContain('class="katex"')
    expect(html).toContain('data-mermaid=')
    expect(html).not.toContain('<script>')
  })

  it('normalizes anchors and finds search ranges', () => {
    expect(normalizeAnchorTarget('#Secci%C3%B3n-1')).toBe('seccion-1')
    expect(findCaseInsensitiveRanges('Hello world hello', 'hello')).toEqual([
      { start: 0, end: 5 },
      { start: 12, end: 17 }
    ])
  })
})
