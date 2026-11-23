import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { FIT_OPTIONS } from './fitOptions'
import { ReaderFitMenu } from './ReaderFitMenu'

function render(open: boolean, fit: 'width' | 'height' | 'original' = 'width'): string {
  return renderToStaticMarkup(
    <ReaderFitMenu
      fit={fit}
      open={open}
      onToggle={() => {}}
      onChange={() => {}}
      menuRef={createRef<HTMLDivElement>()}
    />
  )
}

describe('ReaderFitMenu (FR-RDR-04/53)', () => {
  it('names the current fit and says whether the menu is open', () => {
    const html = render(false, 'height')
    expect(html).toContain('aria-label="Page fit: Height"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('data-testid="reader-fit-button"')
    expect(html).not.toContain('reader-fit-menu')
  })

  it('offers the same three fits the settings panel shows', () => {
    expect(FIT_OPTIONS.map((option) => option.value)).toEqual(['width', 'height', 'original'])
    const html = render(true)
    expect(html).toContain('data-testid="reader-fit-menu"')
    expect(html).toContain('aria-checked="true"')
    for (const option of FIT_OPTIONS) {
      expect(html).toContain(`data-testid="reader-fit-${option.value}"`)
    }
  })

  it('is a group, so the dropdown has one accessible name', () => {
    const html = render(false)
    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Fit mode"')
  })
})
