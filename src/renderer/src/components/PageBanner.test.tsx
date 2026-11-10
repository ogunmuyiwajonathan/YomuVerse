import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PageBanner } from './PageBanner'

const TAGLINE = 'Sources add the catalogue; repos keep them current.'

/** The decorative layer ends where the caption block begins. */
function splitBanner(html: string): { art: string; caption: string } {
  const artStart = html.indexOf('data-testid="page-banner-art"')
  // `page-banner-art` cannot match this marker: the next character after `banner` is `-`.
  const captionStart = html.indexOf('data-testid="page-banner"')
  expect(artStart).toBeGreaterThan(-1)
  expect(captionStart).toBeGreaterThan(artStart)
  return { art: html.slice(artStart, captionStart), caption: html.slice(captionStart) }
}

describe('PageBanner (blended header artwork)', () => {
  const html = renderToStaticMarkup(<PageBanner tagline={TAGLINE} />)
  const { art, caption } = splitBanner(html)

  it('renders the artwork as a decorative image', () => {
    expect(art).toContain('<img')
    expect(art).toContain('alt=""')
    expect(art).toContain('aria-hidden="true"')
    expect(art).toContain('draggable="false"')
    expect(art).toContain('object-cover')
    expect(art).toContain('object-[65%_30%]')
  })

  it('fades the art into the page with theme gradients, not a hard edge', () => {
    expect(art).toContain('bg-gradient-to-b')
    expect(art).toContain('via-bg/35')
    expect(art).toContain('to-bg')
    expect(art).toContain('from-bg/85')
    expect(art).not.toContain('border-b')
  })

  it('keeps the art framing and the copy scrim zoom-stable', () => {
    // A fixed minimum art width and a fixed-width left scrim keep the same pixels behind the
    // header at 80 %, 100 % and 150 %: a percentage scrim collapses when zoom narrows the screen.
    expect(art).toContain('min-w-[1280px]')
    expect(art).toContain('w-[900px]')
    expect(art).toContain('brightness-[0.78]')
  })

  it('keeps the tagline outside the aria-hidden layer', () => {
    expect(art).not.toContain(TAGLINE)
    expect(art).not.toContain('text-[13px]')
    expect(caption).toContain(TAGLINE)
    expect(caption).toContain('text-[13px]')
  })

  it('still reserves the header height when a screen omits its tagline', () => {
    const bare = renderToStaticMarkup(<PageBanner />)
    expect(bare).toContain('data-testid="page-banner-art"')
    expect(bare).toContain('pt-12')
    expect(bare).not.toContain(TAGLINE)
  })

  it('lets a screen line the caption up with its own content column', () => {
    const recent = renderToStaticMarkup(
      <PageBanner tagline={TAGLINE} contentWidth="max-w-[960px]" />
    )
    expect(recent).toContain('max-w-[960px]')
    expect(recent).not.toContain('max-w-5xl')
  })
})
