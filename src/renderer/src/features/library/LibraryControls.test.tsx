import { LIBRARY_FILTERS, type LibraryFilter } from '@shared/libraryView'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LibraryControls } from './LibraryControls'

const COUNTS = Object.fromEntries(LIBRARY_FILTERS.map((option) => [option.value, 0])) as Record<
  LibraryFilter,
  number
>

function render(incognito: boolean, onIncognito: (on: boolean) => void = () => {}): string {
  return renderToStaticMarkup(
    <LibraryControls
      filter="all"
      onFilter={() => {}}
      sort="lastRead"
      onSort={() => {}}
      gridSize="6"
      onGridSize={() => {}}
      counts={COUNTS}
      incognito={incognito}
      onIncognito={onIncognito}
    />
  )
}

/**
 * FR-LIB-08: the chip is a switch, not a link — the shelf has to say plainly whether reading is
 * currently recorded, and its tooltip has to name what is not written.
 */
describe('LibraryControls incognito chip', () => {
  it('is unpressed and offers to read incognito when the flag is off', () => {
    const html = render(false)
    expect(html).toContain('data-testid="library-incognito"')
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('Read incognito: no progress, Recent entry or statistics is written')
  })

  it('is pressed and names what is not written when the flag is on', () => {
    const html = render(true)
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain(
      'Incognito is on: reading writes no progress, Recent entry or statistics'
    )
  })
})
