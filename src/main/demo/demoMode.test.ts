import { afterEach, describe, expect, it, vi } from 'vitest'

import { demoMode } from './demoMode'

afterEach(() => {
  demoMode.exit()
  vi.useRealTimers()
})

describe('demoMode (FR-UI-09 automatic tour)', () => {
  it('starts empty: no sources installed, demo repo present', () => {
    demoMode.enter()
    expect(demoMode.isActive()).toBe(true)
    expect(demoMode.sources()).toEqual([])
    const view = demoMode.extensionsView()
    expect(view.repos.map((r) => r.name)).toContain('Demo repository')
    expect(view.extensions.length).toBeGreaterThan(0)
    expect(view.extensions.every((e) => !e.isInstalled)).toBe(true)
  })

  it('installing an extension makes its sources browsable with demo titles and chapters', () => {
    demoMode.enter()
    const alpha = demoMode.extensionsView().extensions[0]
    expect(alpha).toBeDefined()
    demoMode.act(alpha!.pkgName, 'install')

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
    expect(demoMode.libraryList().map((e) => e.id)).toEqual([titleId])
    expect(demoMode.details(titleId)!.manga.inLibrary).toBe(true)

    const snapshot = demoMode.snapshot()
    demoMode.librarySet(titleId, false)
    expect(demoMode.libraryList()).toEqual([])

    demoMode.restore(snapshot)
    expect(demoMode.libraryList().map((e) => e.id)).toEqual([titleId])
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

  it('exit tears everything down: nothing installed, shelved or queued survives', () => {
    demoMode.enter()
    const alpha = demoMode.extensionsView().extensions[0]!
    demoMode.act(alpha.pkgName, 'install')
    const titleId = demoMode.browse({ sourceId: demoMode.sources()[0]!.id, kind: 'POPULAR', page: 1 })
      .mangas[0]!.id
    demoMode.librarySet(titleId, true)
    demoMode.addRepo('https://demo.example/repo.json')

    demoMode.exit()

    expect(demoMode.isActive()).toBe(false)
    expect(demoMode.sources()).toEqual([])
    expect(demoMode.libraryList()).toEqual([])
    expect(demoMode.status().queue).toEqual([])
    // Exit resets to the fresh seed: the bundled Demo repository is back, the one the tour added is gone.
    expect(demoMode.extensionsView().repos.map((r) => r.indexUrl)).toEqual(['demo://repository'])
    expect(demoMode.extensionsView().extensions.every((e) => !e.isInstalled)).toBe(true)
  })

  it('snapshot is plain JSON with no file paths (nothing persisted to disk by construction)', () => {
    demoMode.enter()
    const snapshot = demoMode.snapshot()
    expect(snapshot).not.toContain(':\\')
    expect(() => demoMode.restore(snapshot)).not.toThrow()
  })
})
