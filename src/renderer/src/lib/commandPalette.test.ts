import { describe, expect, it } from 'vitest'

import { buildCommands, filterCommands } from './commandPalette'
import { resolveShortcuts } from './shortcuts'

const input = {
  incognito: false,
  sidebarCollapsed: false,
  library: [
    { id: 11, title: 'A Certain Manga', sourceName: 'MangaDex' },
    { id: 12, title: 'Other Title', sourceName: 'Local' }
  ]
}

describe('buildCommands', () => {
  it('lists every screen first, then shell actions, then shelf titles', () => {
    const items = buildCommands(input)
    const screens = items.filter((i) => i.kind === 'screen')
    const actions = items.filter((i) => i.kind === 'action')
    const titles = items.filter((i) => i.kind === 'manga')

    expect(screens.length).toBeGreaterThanOrEqual(12)
    expect(screens.map((i) => i.path)).toContain('/library')
    expect(screens.map((i) => i.path)).toContain('/settings')
    expect(actions.map((i) => i.run)).toEqual([
      'toggleSidebar',
      'toggleIncognito',
      'openLogs',
      'searchAllSources',
      'createBackup',
      'pauseDownloads'
    ])
    expect(titles.map((i) => i.mangaId)).toEqual([11, 12])
    expect(items[0].kind).toBe('screen')
    expect(items[screens.length].kind).toBe('action')
  })

  it('names actions for the state they will leave behind', () => {
    const off = buildCommands(input).find((i) => i.run === 'toggleIncognito')
    const on = buildCommands({ ...input, incognito: true }).find((i) => i.run === 'toggleIncognito')
    expect(off?.label).toBe('Turn on incognito')
    expect(on?.label).toBe('Turn off incognito')

    const expanded = buildCommands(input).find((i) => i.run === 'toggleSidebar')
    const collapsed = buildCommands({ ...input, sidebarCollapsed: true }).find((i) => i.run === 'toggleSidebar')
    expect(expanded?.label).toBe('Collapse sidebar')
    expect(collapsed?.label).toBe('Expand sidebar')
  })
})

describe('Create backup and Pause all downloads (FR-CMD-04)', () => {
  it('are actions found by the words someone would type for them', () => {
    const items = buildCommands(input)

    expect(filterCommands(items, 'backup')[0]?.run).toBe('createBackup')
    expect(filterCommands(items, 'pause all')[0]?.run).toBe('pauseDownloads')
  })
})

describe('filterCommands', () => {
  const items = buildCommands(input)

  it('starts with the first screens on an empty query and honours the limit', () => {
    expect(filterCommands(items, '', 3).map((i) => i.label)).toEqual(['Library', 'Discover', 'Updates'])
    expect(filterCommands(items, '   ')).toHaveLength(9)
  })

  it('finds screens, actions and shelf titles by different words', () => {
    expect(filterCommands(items, 'settings')[0]?.path).toBe('/settings')
    expect(filterCommands(items, 'incog')[0]?.run).toBe('toggleIncognito')
    expect(filterCommands(items, 'mangadex')[0]?.mangaId).toBe(11)
    expect(filterCommands(items, 'Certain')[0]?.mangaId).toBe(11)
    expect(filterCommands(items, 'logs')[0]?.run).toBe('openLogs')
  })

  it('requires every term and keeps build order for ties', () => {
    expect(filterCommands(items, 'data folder')[0]?.run).toBe('openLogs')
    expect(filterCommands(items, 'incognito nonexistent')).toEqual([])
    const goResults = filterCommands(items, 'go').slice(0, 4)
    // 'Categories' contains the letters "go"; the first four are still screens in build order
    // among equal-scoring rows, and the registry order is preserved for ties.
    expect(goResults.every((i) => i.kind === 'screen')).toBe(true)
    expect(goResults.map((i) => i.label)).toContain('Library')
    expect(goResults.map((i) => i.label)).toContain('Categories')
  })
})

describe('Search all sources (FR-BRW-10)', () => {
  it('is one action in the registry, not a screen and not a shortcut', () => {
    const item = buildCommands(input).find((i) => i.run === 'searchAllSources')

    expect(item).toMatchObject({
      id: 'action:search-all-sources',
      kind: 'action',
      label: 'Search all sources'
    })
    expect(item?.path).toBeUndefined()
    expect(item?.mangaId).toBeUndefined()
  })

  it('is found by the words someone would type for it', () => {
    const items = buildCommands(input)

    expect(filterCommands(items, 'search all')[0]?.run).toBe('searchAllSources')
    expect(filterCommands(items, 'global search')[0]?.run).toBe('searchAllSources')
    expect(filterCommands(items, 'all sources')[0]?.run).toBe('searchAllSources')
  })

  it('reaches Library and Downloads through their screen rows, not duplicated actions', () => {
    const screens = buildCommands(input)
      .filter((i) => i.kind === 'screen')
      .map((i) => i.path)

    expect(screens).toContain('/library')
    expect(screens).toContain('/downloads')
  })

  it('leaves Ctrl+K on the palette opener (FR-CMD-01)', () => {
    const quickSearch = resolveShortcuts({}).find((s) => s.id === 'nav.quickSearch')

    expect(quickSearch).toMatchObject({ ctrl: true, shift: false, alt: false, key: 'k' })
  })
})
