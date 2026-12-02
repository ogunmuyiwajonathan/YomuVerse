import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TopBar } from './TopBar'

/**
 * The caption buttons are owned by Windows, so a long title must never grow past the space left
 * between Back and the reserve. These assertions pin the whole flex chain that makes CSS ellipsis
 * possible, plus the drag/no-drag split that keeps the frameless window draggable.
 */
describe('TopBar title truncation', () => {
  const html = renderToStaticMarkup(
    <TopBar
      title="That Time I Got Reincarnated as a Slime and Became the Strongest Demon Lord in Another World Volume 12"
      leading={<button type="button">Back</button>}
    >
      <button type="button">Action</button>
    </TopBar>
  )

  it('keeps the title on one line with a CSS ellipsis and a native tooltip', () => {
    expect(html).toContain('title="That Time I Got Reincarnated')
    expect(html).toMatch(/<h1[^>]*class="[^"]*\btruncate\b[^"]*"/)
    expect(html).toMatch(/<h1[^>]*class="[^"]*whitespace-nowrap[^"]*"/)
    expect(html).toMatch(/<h1[^>]*class="[^"]*overflow-hidden[^"]*"/)
    expect(html).toMatch(/<h1[^>]*class="[^"]*text-ellipsis[^"]*"/)
    expect(html).not.toMatch(/<h1[^>]*overflow-visible/)
  })

  it('gives the title a bounded, shrinkable region between Back and the controls', () => {
    expect(html).toMatch(/class="app-drag flex min-w-0 flex-1 max-w-\[min\(100%,900px\)\] pr-2"/)
    expect(html).toMatch(/class="app-no-drag flex shrink-0 items-center gap-2"/)
  })

  it('keeps the existing font size and the draggable title surface', () => {
    expect(html).toContain('text-[1.375rem]')
    expect(html).toContain('leading-7')
    expect(html).toContain('font-semibold')
    expect(html).toMatch(/<header[^>]*class="app-drag/)
  })
})
