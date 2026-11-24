import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// The tooltip is a portal and has its own behavioural tests; here only the static structure of
// the left cluster matters.
vi.mock('@/components/RailTooltip', () => ({ RailTooltip: () => null }))

import { ReaderBarLeft, type ReaderBarLeftProps } from './ReaderBarLeft'

const TITLE = 'A very long manga title that must give way'

function render(overrides: Partial<ReaderBarLeftProps> = {}): string {
  return renderToStaticMarkup(
    <ReaderBarLeft
      title={TITLE}
      subtitle="Ch. 12 · 20 pages"
      chapterMenu={null}
      chapterMenuOpen={false}
      chapterMenuDisabled={false}
      onToggleChapterMenu={() => {}}
      onBack={() => {}}
      incognito={false}
      fullscreen={false}
      onToggleFullscreen={() => {}}
      hideFullscreen={false}
      {...overrides}
    />
  )
}

describe('ReaderBarLeft (FR-RDR-53)', () => {
  it('is the container that gives way, and the title carries the full accessible name', () => {
    const html = render()
    expect(html).toContain('@container flex min-w-0 flex-1 items-center gap-3')
    expect(html).toContain('max-width:calc(50% - 88px)')
    expect(html).toContain('data-testid="reader-title"')
    expect(html).toContain(`aria-label="${TITLE}"`)
    expect(html).toContain('min-w-0 truncate text-sm font-semibold')
    expect(html).toContain('max-width:40ch;min-width:12ch')
  })

  it('keeps the full fullscreen label unless the chip forces the key hint', () => {
    const off = render()
    expect(off).toContain('aria-label="Fullscreen (F)"')
    expect(off).toContain('@max-[276px]:hidden')
    expect(off).toContain('hidden @max-[276px]:inline')
    expect(off).toContain('Full screen')
    expect(off).not.toContain('reader-incognito-pill')

    const on = render({ incognito: true })
    expect(on).toContain('@max-[368px]:hidden')
    expect(on).toContain('hidden @max-[368px]:inline')
  })

  it('shows the chip as a dot with a privacy aria-label, and the chapter line last', () => {
    const html = render({ incognito: true })
    expect(html).toContain('data-testid="reader-incognito-pill"')
    expect(html).toContain('aria-label="Incognito: history is not saved"')
    expect(html).toContain('size-1.5 rounded-full bg-accent')
    expect(html).toContain('@max-[306px]:hidden')
    expect(html).toContain('@max-[236px]:hidden')
    expect(html).toContain('Ch. 12 · 20 pages')
  })

  it('names the exit state, and both label spans are always present', () => {
    const html = render({ fullscreen: true })
    expect(html).toContain('aria-label="Exit fullscreen (F)"')
    expect(html).toContain('Exit full screen')
    expect(html).toContain('font-mono')
  })

  it('drops the Full screen button entirely in auto-hide mode (FR-RDR-37)', () => {
    const html = render({ hideFullscreen: true })
    expect(html).not.toContain('data-testid="reader-fullscreen"')
    expect(html).not.toContain('Fullscreen (F)')
    expect(html).toContain('data-testid="reader-title"')
  })
})
