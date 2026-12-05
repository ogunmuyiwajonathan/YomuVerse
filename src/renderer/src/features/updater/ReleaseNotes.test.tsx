import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ReleaseNotes } from './ReleaseNotes'

/**
 * FR-ABOUT-05h: the panel renders a GitHub release body. These assertions pin the block mapping
 * (headings start at h4, one `ul` per bullet run, a fence becomes `pre > code`) and — the security
 * half — that inline markdown becomes React children, never raw HTML, with an unsafe href kept as
 * visible text.
 */
function render(markdown: string): string {
  return renderToStaticMarkup(<ReleaseNotes markdown={markdown} />)
}

describe('ReleaseNotes', () => {
  it('maps release headings to h4/h5/h6 and never emits an h1', () => {
    const html = render('# Fresh\n\n## Section\n\n### Detail\n')

    expect(html).toMatch(/<h4[^>]*>Fresh<\/h4>/)
    expect(html).toMatch(/<h5[^>]*>Section<\/h5>/)
    expect(html).toMatch(/<h6[^>]*>Detail<\/h6>/)
    expect(html).not.toContain('<h1')
  })

  it('renders bold, inline code and a safe link as React children', () => {
    const html = render(
      'Built **bolder** notes with `yarn dev` and [the guide](https://example.com/a?b=1).'
    )

    expect(html).toContain('<strong')
    expect(html).toContain('bolder')
    expect(html).toContain('<code')
    expect(html).toContain('yarn dev')
    expect(html).toContain('href="https://example.com/a?b=1"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noreferrer noopener"')
    expect(html).toContain('text-accent')
    // The markdown delimiters are the renderer's business, not the reader's.
    expect(html).not.toContain('**bolder**')
  })

  it('keeps a javascript: link as plain text with no href', () => {
    const html = render('[click me](javascript:alert(1))')

    expect(html).not.toContain('href=')
    expect(html).not.toContain('<a')
    expect(html).toContain('[click me](javascript:alert(1))')
  })

  it('renders a bullet run as one list with one item per line', () => {
    const html = render('- one\n- two\n- three\n')

    expect(html.match(/<ul/g)).toHaveLength(1)
    expect(html.match(/<li/g)).toHaveLength(3)
    expect(html).toContain('one')
    expect(html).toContain('three')
  })

  it('renders a fenced block as pre > code', () => {
    const html = render('```\nconst version = 1\n```\n')

    expect(html).toContain('<pre')
    expect(html).toContain('rounded-card')
    expect(html).toContain('<code')
    expect(html).toContain('const version = 1')
  })

  it('renders nothing for an empty or whitespace-only body', () => {
    expect(render('')).toBe('')
    expect(render('   \n\n  \n')).toBe('')
  })

  it('leaves no raw bold markers in the output', () => {
    const html = render('**bold** and **again**')

    expect(html).toContain('bold')
    expect(html).not.toContain('**')
  })
})
