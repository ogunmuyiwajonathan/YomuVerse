import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { TitlePage } from './TitlePage'

function renderAt(path: string): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/discover/:id" element={<TitlePage />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('Discover title page top bar', () => {
  it('renders the shared TopBar with the back button and a title', () => {
    const html = renderAt('/discover/1')
    expect(html).toContain('data-testid="top-bar"')
    expect(html).toContain('aria-label="Back to Discover"')
    expect(html).toContain('>Title<')
  })

  it('keeps the loading skeleton below the shared bar, not a custom one', () => {
    const html = renderAt('/discover/1')
    expect(html).toContain('data-testid="title-page-loading"')
    // The old 32 px custom bar is gone: no separate flat "Discover" back bar.
    expect(html).not.toContain('bg-surface px-4')
  })
})
