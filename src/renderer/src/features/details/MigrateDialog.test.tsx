import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { MangaDetails } from '@shared/discovery'

import { MigrateDialog } from './MigrateDialog'

// The component reads the bridge at render time; effects (the only code that would call it)
// never run in a static render. This project has no jsdom, so a bare stub is enough.
beforeAll(() => {
  vi.stubGlobal('window', { api: {}, addEventListener() {}, removeEventListener() {} })
})
afterAll(() => {
  vi.unstubAllGlobals()
})

const details: MangaDetails = {
  manga: {
    id: 7,
    title: 'Overgeared',
    thumbnailUrl: null,
    description: null,
    author: null,
    artist: null,
    status: 'ONGOING',
    genre: [],
    inLibrary: true,
    unreadCount: 0,
    categories: [],
    source: {
      id: 'src-a',
      name: 'Source A',
      displayName: 'Source A',
      lang: 'en',
      contentWarning: 'SAFE',
      homeUrl: null
    }
  },
  chapters: [
    {
      id: 70,
      name: 'Chapter 1',
      chapterNumber: 1,
      isRead: true,
      isDownloaded: false,
      isBookmarked: false,
      uploadDate: null,
      scanlator: null,
      pageCount: 20,
      lastPageRead: 0
    }
  ]
}

function render(open = true): string {
  return renderToStaticMarkup(
    <MigrateDialog open={open} onOpenChange={() => {}} details={details} onMigrated={() => {}} />
  )
}

describe('MigrateDialog (FR-DET-12)', () => {
  it('renders nothing when closed', () => {
    expect(render(false)).toBe('')
  })

  it('is a labelled modal that names the title and its source', () => {
    const html = render()
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('Migrate source')
    expect(html).toContain('Overgeared')
    expect(html).toContain('Source A')
    expect(html).toContain('1 · Pick the new source')
  })

  it('says what to do when no other source is installed', () => {
    expect(render()).toContain('No other source is installed. Add one in Extensions first.')
  })

  it('offers Cancel, and no destructive control before the preview', () => {
    const html = render()
    expect(html).toContain('Cancel')
    expect(html).not.toContain('data-testid="migrate-confirm"')
  })
})
