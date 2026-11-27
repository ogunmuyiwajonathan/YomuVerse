import { describe, expect, it } from 'vitest'

import { chapterTextToHtml, escapeNovelText } from './novelHubHtml'

describe('NovelHub text -> HTML', () => {
  it('escapes every HTML-significant character', () => {
    expect(escapeNovelText(`<script>alert("x") & 'y'</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;'
    )
  })

  it('wraps blank-line paragraphs and keeps single newlines as breaks', () => {
    const html = chapterTextToHtml('First line\nsecond line\n\nSecond para', 'Chapter 1')
    expect(html).toContain('<p>First line<br />second line</p>')
    expect(html).toContain('<p>Second para</p>')
    expect(html).toContain('<title>Chapter 1</title>')
  })

  it('never emits script, style, remote images or links from source text', () => {
    const html = chapterTextToHtml('<img src="https://x/y">\n\n<style>body{}</style><script>x()</script>')
    expect(html).not.toMatch(/<(img|script|style)\b/i)
    expect(html).toContain('&lt;img')
  })

  it('returns an empty body for empty text', () => {
    expect(chapterTextToHtml('   ', null)).toContain('<body></body>')
  })
})
