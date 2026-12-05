import { describe, expect, it } from 'vitest'

import type { DiscoverySource } from './discovery'
import type { LibraryEntry } from './library'
import { hasMissingSource, loadedSourceIds, missingSourceCount } from './libraryAvailability'

function source(id: string, pkgName: string): DiscoverySource {
  return {
    id,
    name: pkgName,
    displayName: pkgName,
    lang: 'en',
    iconUrl: null,
    homeUrl: null,
    contentWarning: 'SAFE',
    supportsLatest: false,
    extension: { pkgName, name: pkgName, lang: 'en' },
    filters: []
  }
}

function entry(id: number, sourceId: string | null): LibraryEntry {
  return {
    id,
    title: `Title ${id}`,
    thumbnailUrl: null,
    unreadCount: 3,
    sourceId,
    sourceName: sourceId === null ? null : 'Source',
    status: 'ONGOING',
    inLibraryAt: 1_700_000_000_000 + id,
    categories: [],
    latestChapterNumber: null
  }
}

const loaded = loadedSourceIds([
  source('0', 'eu.kanade.tachiyomi.source.local'),
  source('2900023289777642714', 'pkg.mangademon'),
  source('1894436225000314286', 'pkg.mangapluscreators')
])

describe('FR-LIB-11 missing extension state', () => {
  it('keys the loaded list by the numeric source id a shelf row carries', () => {
    expect([...loaded].sort()).toEqual([
      '0',
      '1894436225000314286',
      '2900023289777642714'
    ])
  })

  it('marks only a row whose source is no longer loaded', () => {
    expect(hasMissingSource(entry(1, '2900023289777642714'), loaded)).toBe(false)
    expect(hasMissingSource(entry(2, '6247824327199706550'), loaded)).toBe(true)
  })

  it('never brands local manga or a shelf still waiting for the source list', () => {
    expect(hasMissingSource(entry(3, null), loaded)).toBe(false)
    expect(hasMissingSource(entry(4, '6247824327199706550'), null)).toBe(false)
    expect(hasMissingSource(entry(5, null), null)).toBe(false)
  })

  it('counts the unopenable rows, and says nothing while the list is unknown', () => {
    const entries = [
      entry(1, '2900023289777642714'),
      entry(2, '6247824327199706550'),
      entry(3, null),
      entry(4, '9999')
    ]
    expect(missingSourceCount(entries, loaded)).toBe(2)
    expect(missingSourceCount(entries, null)).toBe(0)
  })
})
