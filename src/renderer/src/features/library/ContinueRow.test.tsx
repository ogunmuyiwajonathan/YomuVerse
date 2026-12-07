/**
 * FR-LIB-12 — the Continue reading strip.
 *
 * The suite runs in vitest's node environment (no DOM library), so the strip is rendered with
 * `renderToStaticMarkup` and the assertions are about the markup the rail hook produces: the strip
 * is one focusable group that owns the drag, and every card inside stays a plain button.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSettings } from '@/store/settings'
import type { LibraryEntry } from '@shared/library'
import { EMPTY_READING, type ReadingState } from '@shared/reading'
import { ContinueRow } from './ContinueRow'

// Same shim as the settings tests: zustand v5's server snapshot is the creation-time state, so
// the real store is served live through useSyncExternalStore instead.
vi.mock('zustand', async () => {
  const React = await import('react')

  type Setter<T> = (partial: Partial<T> | ((state: T) => Partial<T>)) => void

  function create<T extends object>(init: (set: Setter<T>, get: () => T) => T) {
    let state: T
    const listeners = new Set<() => void>()
    const getState = (): T => state
    const setState: Setter<T> = (partial) => {
      const patch = typeof partial === 'function' ? partial(state) : partial
      state = { ...state, ...patch }
      for (const listener of listeners) listener()
    }
    const subscribe = (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
    state = init(setState, getState)
    const getInitialState = (): T => state
    const useBoundStore = <S,>(selector: (current: T) => S): S =>
      React.useSyncExternalStore(
        subscribe,
        () => selector(state),
        () => selector(state)
      )
    return Object.assign(useBoundStore, { setState, getState, subscribe, getInitialState })
  }

  return { create }
})

vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: undefined }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => () => undefined }))
vi.mock('@/lib/useEngineStatus', () => ({ useEngineStatus: () => null }))
vi.mock('@/components/MangaCover', () => ({ MangaCover: () => null }))

const shelf: LibraryEntry = {
  id: 7,
  title: 'Eleceed',
  thumbnailUrl: null,
  unreadCount: 3,
  sourceId: 'src',
  sourceName: 'Manga Demon (EN)',
  status: 'ONGOING',
  inLibraryAt: 1_760_000_000_000,
  categories: [{ id: 1, name: 'Manga Demon (EN)' }],
  latestChapterNumber: 429
}

const reading: ReadingState = {
  chapters: {
    'src:7:11': {
      sourceId: 'src',
      mangaId: 7,
      chapterId: 11,
      chapterNumber: 12,
      pageIndex: 3,
      totalPages: 40,
      updatedAt: '2026-11-15T10:00:00.000Z',
      finished: false
    }
  },
  lastByManga: {
    'src:7': { sourceId: 'src', mangaId: 7, chapterId: 11, chapterNumber: 12 }
  }
}

beforeEach(() => {
  useSettings.setState({ reading: EMPTY_READING, incognito: false })
})

describe('ContinueRow', () => {
  it('renders nothing when the shelf has no history to continue', () => {
    expect(renderToStaticMarkup(<ContinueRow shelf={[shelf]} />)).toBe('')
  })

  it('wraps the cards in one focusable, draggable rail', () => {
    useSettings.setState({ reading })
    const html = renderToStaticMarkup(<ContinueRow shelf={[shelf]} />)

    expect(html).toContain('data-testid="library-continue-rail"')
    expect(html).toMatch(/role="group"/)
    expect(html).toMatch(/tabindex="0"/)
    expect(html).toMatch(/aria-label="Continue reading, 1 title"/)
    // The grab feel is the shared rail's: cursor, no text selection, snapping, hidden scrollbar.
    expect(html).toMatch(/cursor-grab/)
    expect(html).toMatch(/select-none/)
    expect(html).toMatch(/snap-x snap-mandatory/)
    expect(html).toContain('[scrollbar-width:none]')
    // Nothing is being dragged in this snapshot, so the cards stay clickable.
    expect(html).not.toContain('**:pointer-events-none')
  })

  it('keeps every card a plain button that still opens the saved chapter', () => {
    useSettings.setState({ reading })
    const html = renderToStaticMarkup(<ContinueRow shelf={[shelf]} />)

    expect(html).toContain('data-testid="library-continue-7"')
    expect(html).toMatch(/<button[^>]*type="button"/)
    expect(html).toMatch(/aria-label="[^"]*Eleceed"/)
    expect(html).not.toMatch(/data-testid="library-continue-7"[^>]*draggable/)
  })
})
