import { describe, expect, it } from 'vitest'

import { buildCommands, parseQuery, rankCommands } from './commandPalette'
import { resolveShortcuts } from './shortcuts'

const input = {
  incognito: false,
  sidebarCollapsed: false,
  library: [
    { id: 11, title: 'A Certain Manga', sourceName: 'MangaDex', thumbnailUrl: 'http://cover/11' },
    { id: 12, title: 'Other Title', sourceName: 'Local', thumbnailUrl: null }
  ]
}

function manyTitles(count: number) {
  return {
    ...input,
    library: Array.from({ length: count }, (_, index) => ({
      id: 100 + index,
      title: `Manga ${index + 1}`,
      sourceName: 'MangaDex',
      thumbnailUrl: null
    }))
  }
}

describe('buildCommands', () => {
  it('indexes screens first, then actions, then titles and sources', () => {
    const items = buildCommands(input)
    const screens = items.filter((entry) => entry.kind === 'screen')
    const actions = items.filter((entry) => entry.kind === 'action')
    const titles = items.filter((entry) => entry.kind === 'manga')
    const sources = items.filter((entry) => entry.kind === 'source')

    expect(screens.map((entry) => entry.path)).toContain('/library')
    expect(screens.map((entry) => entry.path)).toContain('/settings')
    expect(actions.map((entry) => entry.run)).toEqual([
      'toggleSidebar',
      'toggleIncognito',
      'openLogs',
      'searchAllSources',
      'createBackup',
      'pauseDownloads'
    ])
    expect(titles.map((entry) => entry.mangaId)).toEqual([11, 12])
    expect(titles[0]?.thumbnailUrl).toBe('http://cover/11')
    expect(sources.map((entry) => entry.label)).toEqual(['MangaDex', 'Local'])
    expect(items[0]?.kind).toBe('screen')
  })

  it('names actions for the state they will leave behind', () => {
    const off = buildCommands(input).find((entry) => entry.run === 'toggleIncognito')
    const on = buildCommands({ ...input, incognito: true }).find((entry) => entry.run === 'toggleIncognito')
    expect(off?.label).toBe('Turn on incognito')
    expect(on?.label).toBe('Turn off incognito')

    const expanded = buildCommands(input).find((entry) => entry.run === 'toggleSidebar')
    const collapsed = buildCommands({ ...input, sidebarCollapsed: true }).find(
      (entry) => entry.run === 'toggleSidebar'
    )
    expect(expanded?.label).toBe('Collapse sidebar')
    expect(collapsed?.label).toBe('Expand sidebar')
  })

  it('disables Pause downloads only when the engine says nothing is downloading', () => {
    const idle = buildCommands({ ...input, downloading: false }).find(
      (entry) => entry.run === 'pauseDownloads'
    )
    const busy = buildCommands({ ...input, downloading: true }).find(
      (entry) => entry.run === 'pauseDownloads'
    )
    expect(idle?.disabledReason).toBe('Nothing downloading')
    expect(busy?.disabledReason).toBeUndefined()
  })
})

describe('parseQuery', () => {
  it('peels one prefix and nothing more', () => {
    expect(parseQuery('> pause')).toEqual({ prefix: '>', text: 'pause' })
    expect(parseQuery('/ down')).toEqual({ prefix: '/', text: 'down' })
    expect(parseQuery('@ man')).toEqual({ prefix: '@', text: 'man' })
    expect(parseQuery('>@ both')).toEqual({ prefix: '>', text: '@ both' })
    expect(parseQuery('plain')).toEqual({ prefix: '', text: 'plain' })
  })
})

describe('rankCommands', () => {
  const items = buildCommands(input)

  it('matches a fuzzy subsequence: "dwn" reaches Downloads', () => {
    const first = rankCommands(items, 'dwn')[0]?.items[0]?.item
    expect(first?.label).toBe('Downloads')
  })

  it('prefers a prefix over a scattered match', () => {
    const sections = rankCommands(items, 'set')
    const flat = sections.flatMap((section) => section.items.map((row) => row.item.label))
    expect(flat[0]).toBe('Settings')
  })

  it('finds the screens someone actually means by catalogue, sources and repos', () => {
    const labels = (query: string) =>
      rankCommands(items, query).flatMap((section) => section.items.map((row) => row.item.label))

    expect(labels('catalogue')).toContain('Catalogue')
    expect(labels('catalogue')).toContain('Discover')
    expect(labels('repos')).toContain('Extension repos')
    expect(labels('sources')).toContain('Sources')
  })

  it('finds actions and titles by the words someone would type', () => {
    const run = rankCommands(items, 'pause all')[0]?.items[0]?.item.run
    expect(run).toBe('pauseDownloads')
    expect(rankCommands(items, 'backup')[0]?.items[0]?.item.run).toBe('createBackup')
    expect(rankCommands(items, 'certain')[0]?.items[0]?.item.mangaId).toBe(11)
    expect(rankCommands(items, 'mangadex').some((section) => section.group === 'sources')).toBe(true)
  })

  it('honours the type prefixes', () => {
    const kinds = (query: string) =>
      rankCommands(items, query).flatMap((section) => section.items.map((row) => row.item.kind))

    expect(kinds('> down').every((kind) => kind === 'action')).toBe(true)
    expect(kinds('/ down').every((kind) => kind === 'screen')).toBe(true)
    expect(kinds('@ manga').every((kind) => kind === 'source')).toBe(true)
  })

  it('a bare prefix lists that group instead of the empty state', () => {
    const actions = rankCommands(items, '>').flatMap((section) => section.items.map((row) => row.item))
    const screens = rankCommands(items, '/').flatMap((section) => section.items.map((row) => row.item))
    expect(actions.length).toBeGreaterThan(0)
    expect(actions.every((item) => item.kind === 'action')).toBe(true)
    expect(screens.length).toBeGreaterThan(0)
    expect(screens.every((item) => item.kind === 'screen')).toBe(true)
  })

  it('caps each group while typing, and an expanded group shows the rest', () => {
    const capped = rankCommands(buildCommands(manyTitles(12)), 'manga')
    const titles = capped.find((section) => section.group === 'titles')
    expect(titles?.items).toHaveLength(5)
    expect(titles?.hidden).toBe(7)

    const expanded = rankCommands(buildCommands(manyTitles(12)), 'manga', {
      expandedGroups: new Set(['titles'])
    })
    expect(expanded.find((section) => section.group === 'titles')?.items).toHaveLength(12)
    expect(expanded.find((section) => section.group === 'titles')?.hidden).toBe(0)
  })

  it('returns no sections for a blank or unmatched query', () => {
    expect(rankCommands(items, '   ')).toEqual([])
    expect(rankCommands(items, 'zzzzzz')).toEqual([])
  })

  it('carries the matched indices for the highlight', () => {
    const row = rankCommands(items, 'down')[0]?.items[0]
    expect(row?.item.label).toBe('Downloads')
    expect(row?.indices).toEqual([0, 1, 2, 3])
  })
})

describe('Ctrl+K stays the palette opener (FR-CMD-01)', () => {
  it('is still the one chord', () => {
    const quickSearch = resolveShortcuts({}).find((entry) => entry.id === 'nav.quickSearch')
    expect(quickSearch).toMatchObject({ ctrl: true, shift: false, alt: false, key: 'k' })
  })
})
