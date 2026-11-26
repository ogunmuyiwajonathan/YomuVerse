import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LocalReaderMessage, LocalReaderView } from './LocalReader'

const noop = (): void => {}

function view(pages: readonly string[], index: number, name = 'layout'): string {
  return renderToStaticMarkup(
    <LocalReaderView archiveId="abc" name={name} pages={pages} index={index} onBack={noop} onStep={noop} />
  )
}

/** The opening tag of the button with this label, so `disabled` can be read per button. */
function buttonTag(html: string, label: string): string {
  const at = html.indexOf(`>${label}</button>`)
  expect(at).toBeGreaterThan(-1)
  return html.slice(html.lastIndexOf('<button', at), at)
}

describe('LocalReaderView (fit and balance contract)', () => {
  const twoPages = ['1.png', '2.png'] as const

  it('fits the page inside a stage that clips instead of scrolling', () => {
    const html = view(twoPages, 0)
    // The stage must be a definite box: a percentage height inside a content-sized row resolves
    // to auto and the page overflows (0.122).
    expect(html).toContain('relative min-h-0 flex-1 overflow-hidden')
    expect(html).toContain('absolute inset-0 flex items-center justify-center p-4 sm:p-6')
    expect(html).toContain('max-h-full max-w-full select-none object-contain')
    expect(html).not.toContain('overflow-y-auto')
    expect(html).not.toContain('overflow-scroll')
  })

  it('holds the chrome at one height at every page', () => {
    const html = view(twoPages, 1)
    expect(html).toContain('flex h-14 shrink-0 items-center')
    expect(html).toContain('grid h-14 grid-cols-3 items-center gap-3 px-4')
    expect(html).toContain('h-0.5 w-full bg-surface-raised')
  })

  it('serves the page from the archive protocol and names its position', () => {
    const html = view(twoPages, 0)
    expect(html).toContain('src="yomu-local://archive/abc/1.png"')
    expect(html).toContain('alt="Page 1 of 2"')
    expect(html).not.toContain('draggable="true"')
  })

  it('disables Previous on the first page and Next on the last', () => {
    const first = view(twoPages, 0)
    expect(buttonTag(first, 'Previous')).toContain('disabled=""')
    expect(buttonTag(first, 'Next')).not.toContain('disabled=""')

    const last = view(twoPages, 1)
    expect(buttonTag(last, 'Next')).toContain('disabled=""')
    expect(buttonTag(last, 'Previous')).not.toContain('disabled=""')
  })

  it('disables both arrows on a single-page archive and still fills the bar', () => {
    const html = view(['only.png'], 0)
    expect(buttonTag(html, 'Previous')).toContain('disabled=""')
    expect(buttonTag(html, 'Next')).toContain('disabled=""')
    expect(html).toContain('1 / 1')
    expect(html).toContain('style="width:100%"')
  })

  it('fills the progress bar from the page position', () => {
    expect(view(twoPages, 0)).toContain('style="width:50%"')
    expect(view(twoPages, 1)).toContain('style="width:100%"')
    expect(view(['a', 'b', 'c', 'd'], 0)).toContain('style="width:25%"')
  })

  it('truncates a long name instead of pushing the back button', () => {
    const long = 'x'.repeat(120)
    const html = view(twoPages, 0, long)
    expect(html).toContain('min-w-0 flex-1 truncate')
    expect(html).toContain(`title="${long}"`)
  })
})

describe('LocalReaderMessage', () => {
  it('shows the message, the next step and a way back', () => {
    const html = renderToStaticMarkup(
      <LocalReaderMessage message="That archive has no pages." hint="It unpacked, but it holds no page images." onBack={noop} />
    )
    expect(html).toContain('That archive has no pages.')
    expect(html).toContain('It unpacked, but it holds no page images.')
    expect(html).toContain('>Go back</button>')
    expect(html).toContain('max-w-md')
  })
})
