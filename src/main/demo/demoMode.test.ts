import { afterEach, describe, expect, it, vi } from 'vitest'

import { demoMode } from './demoMode'

afterEach(() => {
  demoMode.exit()
  vi.useRealTimers()
})

describe('demoMode (FR-UI-09 automatic tour)', () => {
  it('starts preloaded: sources and a shelf are ready, demo repo present, one extension left to install', () => {
    demoMode.enter()
    expect(demoMode.isActive()).toBe(true)
    expect(demoMode.sources().length).toBeGreaterThan(0)
    expect(demoMode.libraryList().length).toBeGreaterThan(0)
    // Harbor Lights stays off the shelf so the title page's Add to library has something to add.
    expect(demoMode.libraryList().map((e) => e.id)).not.toContain(900201)
    const view = demoMode.extensionsView()
    expect(view.repos.map((r) => r.name)).toContain('Demo repository')
    expect(view.extensions.length).toBeGreaterThan(0)
    expect(view.extensions.some((e) => e.isInstalled)).toBe(true)
    expect(view.extensions.some((e) => !e.isInstalled)).toBe(true)
  })

  it('installing an extension makes its sources browsable with demo titles and chapters', () => {
    demoMode.enter()
    const alpha = demoMode.extensionsView().extensions.find((e) => !e.isInstalled)
    expect(alpha).toBeDefined()
    const before = demoMode.sources().length
    demoMode.act(alpha!.pkgName, 'install')
    expect(demoMode.sources().length).toBeGreaterThan(before)

    const sources = demoMode.sources()
    expect(sources.length).toBeGreaterThan(0)
    const page = demoMode.browse({ sourceId: sources[0]!.id, kind: 'POPULAR', page: 1 })
    expect(page.mangas.length).toBeGreaterThan(0)
    const first = page.mangas[0]!
    expect(first.thumbnailUrl?.startsWith('data:image/svg+xml')).toBe(true)

    const details = demoMode.details(first.id)
    expect(details).not.toBeNull()
    expect(details!.chapters.length).toBeGreaterThan(0)
    expect(details!.manga.inLibrary).toBe(false)
  })

  it('search filters demo titles by query', () => {
    demoMode.enter()
    const alpha = demoMode.extensionsView().extensions[0]!
    demoMode.act(alpha.pkgName, 'install')
    const sourceId = demoMode.sources()[0]!.id
    const hits = demoMode.browse({ sourceId, kind: 'SEARCH', page: 1, query: 'Harbor' })
    expect(hits.mangas.map((m) => m.title)).toEqual(['Harbor Lights'])
  })

  it('library toggles stay in memory and snapshot/restore rebuilds state', () => {
    demoMode.enter()
    const alpha = demoMode.extensionsView().extensions[0]!
    demoMode.act(alpha.pkgName, 'install')
    const titleId = demoMode.browse({ sourceId: demoMode.sources()[0]!.id, kind: 'POPULAR', page: 1 })
      .mangas[0]!.id

    demoMode.librarySet(titleId, true)
    expect(demoMode.libraryList().map((e) => e.id)).toContain(titleId)
    expect(demoMode.details(titleId)!.manga.inLibrary).toBe(true)

    const snapshot = demoMode.snapshot()
    demoMode.librarySet(titleId, false)
    expect(demoMode.libraryList().map((e) => e.id)).not.toContain(titleId)

    demoMode.restore(snapshot)
    expect(demoMode.libraryList().map((e) => e.id)).toContain(titleId)
    expect(demoMode.sources().length).toBeGreaterThan(0)
  })

  it('downloads progress in memory and finish into the downloaded set', () => {
    vi.useFakeTimers()
    demoMode.enter()
    const alpha = demoMode.extensionsView().extensions[0]!
    demoMode.act(alpha.pkgName, 'install')
    const titleId = demoMode.browse({ sourceId: demoMode.sources()[0]!.id, kind: 'POPULAR', page: 1 })
      .mangas[0]!.id
    const chapterId = demoMode.details(titleId)!.chapters[0]!.id

    demoMode.enqueue(chapterId)
    expect(demoMode.status().queue[0]?.state).toBe('QUEUED')

    vi.advanceTimersByTime(4000)
    const item = demoMode.status().queue[0]
    expect(item?.state).toBe('FINISHED')
    expect(item?.progress).toBe(100)
    expect(demoMode.downloaded().chapters.map((c) => c.id)).toContain(chapterId)
  })

  it('exit tears everything down: the tour\'s own changes are gone and the fresh seed is back', () => {
    demoMode.enter()
    const titleId = demoMode.browse({ sourceId: demoMode.sources()[0]!.id, kind: 'POPULAR', page: 1 })
      .mangas[0]!.id
    const chapterId = demoMode.details(titleId)!.chapters[0]!.id
    demoMode.librarySet(titleId, true)
    demoMode.addRepo('https://demo.example/repo.json')
    demoMode.enqueue(chapterId)

    demoMode.exit()

    expect(demoMode.isActive()).toBe(false)
    // The seed itself is back (preloaded shelf and sources), without the tour's own additions.
    expect(demoMode.libraryList().length).toBeGreaterThan(0)
    expect(demoMode.libraryList().map((e) => e.id)).not.toContain(titleId)
    expect(demoMode.sources().length).toBeGreaterThan(0)
    expect(demoMode.status().queue).toEqual([])
    expect(demoMode.extensionsView().repos.map((r) => r.indexUrl)).toEqual(['demo://repository'])
  })

  it('snapshot is plain JSON with no file paths (nothing persisted to disk by construction)', () => {
    demoMode.enter()
    const snapshot = demoMode.snapshot()
    expect(snapshot).not.toContain(':\\')
    expect(() => demoMode.restore(snapshot)).not.toThrow()
  })
})
