import { describe, expect, it } from 'vitest'
import {
  countActiveFilters,
  externalSiteUrl,
  formatChapterGap,
  isRemovedSourceMessage,
  missingChapterRanges,
  nextBrowsePage,
  sortChapters,
  type DiscoveryChapter,
  type SourceFilter
} from './discovery'

/**
 * The strings below are the ones the engine actually produced, captured on 2026-10-26 after
 * uninstalling the Akaza Scans extension with its Details page still open.
 */
describe('isRemovedSourceMessage', () => {
  it('recognises the engine’s "Missing source <id>" answer', () => {
    expect(
      isRemovedSourceMessage('engine GraphQL error: Missing source 8513894820944573933')
    ).toBe(true)
  })

  it('recognises the bare NPE a stale id throws', () => {
    expect(isRemovedSourceMessage('java.lang.NullPointerException')).toBe(true)
    expect(isRemovedSourceMessage('NullPointerException')).toBe(true)
    expect(isRemovedSourceMessage('engine GraphQL error: NPE')).toBe(true)
  })

  it('leaves ordinary failures alone', () => {
    expect(isRemovedSourceMessage('Could not connect to asuracomic.net')).toBe(false)
    expect(isRemovedSourceMessage('The source timed out. Retry in a moment.')).toBe(false)
    // Our own copy must never re-trigger the classification that produces it.
    expect(isRemovedSourceMessage('This source is no longer installed.')).toBe(false)
    expect(isRemovedSourceMessage('Missing chapters for this title')).toBe(false)
  })
})

describe('countActiveFilters', () => {
  const filters: readonly SourceFilter[] = [
    { kind: 'select', position: 1, name: 'Status', default: 0, values: ['All', 'Ongoing'] },
    { kind: 'checkbox', position: 2, name: 'Completed only', default: false },
    { kind: 'text', position: 3, name: 'Author', default: '' },
    {
      kind: 'sort',
      position: 4,
      name: 'Sort By',
      default: { index: 0, ascending: true },
      values: ['Latest', 'Title']
    },
    {
      kind: 'group',
      position: 5,
      name: 'Genres',
      children: [{ kind: 'tristate', position: 1, name: 'Action', default: 'IGNORE' }]
    }
  ]

  it('counts nothing when every control is still at its default', () => {
    expect(countActiveFilters(filters, {})).toBe(0)
    // A value written back to its default is not an applied filter.
    expect(countActiveFilters(filters, { '1': 0, '2': false, '3': '' })).toBe(0)
    expect(countActiveFilters(filters, { '4': { index: 0, ascending: true } })).toBe(0)
  })

  it('counts each control the user changed, including group children', () => {
    expect(countActiveFilters(filters, { '1': 1 })).toBe(1)
    expect(countActiveFilters(filters, { '1': 1, '2': true, '3': 'Oda' })).toBe(3)
    expect(countActiveFilters(filters, { '4': { index: 1, ascending: false } })).toBe(1)
    expect(countActiveFilters(filters, { '5.1': 'EXCLUDE' })).toBe(1)
  })
})

describe('nextBrowsePage', () => {
  const page = (number: number, hasNextPage: boolean) => ({
    ok: true as const,
    data: { page: number, hasNextPage, mangas: [] }
  })

  it('asks for the page the source says exists', () => {
    expect(nextBrowsePage(page(1, true))).toBe(2)
    expect(nextBrowsePage(page(7, true))).toBe(8)
  })

  it('stops at the end of the list', () => {
    expect(nextBrowsePage(page(3, false))).toBeUndefined()
    expect(nextBrowsePage(undefined)).toBeUndefined()
  })

  it('stops on a failed page so the failure is never hidden', () => {
    expect(
      nextBrowsePage({ ok: false, error: { kind: 'source_unavailable', message: 'gone' } })
    ).toBeUndefined()
  })
})

describe('sortChapters', () => {
  const chapter = (id: number, chapterNumber: number | null, uploadDate: number | null = null) => ({
    id,
    name: `Chapter ${id}`,
    chapterNumber,
    isRead: false,
    isDownloaded: false,
    isBookmarked: false,
    uploadDate,
    scanlator: null,
    pageCount: 0,
    lastPageRead: 0
  })

  const chapters: readonly DiscoveryChapter[] = [
    chapter(1, 10, 3000),
    chapter(2, null, 1000),
    chapter(3, 2, 500),
    chapter(4, 9.5, 2000),
    chapter(5, 2, 9000)
  ]

  it('orders by chapter number in both directions', () => {
    expect(sortChapters(chapters, 'asc').map((c) => c.id)).toEqual([5, 3, 4, 1, 2])
    expect(sortChapters(chapters, 'desc').map((c) => c.id)).toEqual([1, 4, 5, 3, 2])
  })

  it('keeps an unnumbered chapter last in both directions', () => {
    expect(sortChapters(chapters, 'asc').at(-1)?.id).toBe(2)
    expect(sortChapters(chapters, 'desc').at(-1)?.id).toBe(2)
  })

  it('does not mutate the list it was given', () => {
    sortChapters(chapters, 'asc')
    expect(chapters.map((c) => c.id)).toEqual([1, 2, 3, 4, 5])
  })
})

describe('missingChapterRanges', () => {
  const withNumbers = (numbers: (number | null)[]): DiscoveryChapter[] =>
    numbers.map((chapterNumber, index) => ({
      id: index,
      name: `Chapter ${index}`,
      chapterNumber,
      isRead: false,
      isDownloaded: false,
      isBookmarked: false,
      uploadDate: null,
      scanlator: null,
      pageCount: 0,
      lastPageRead: 0
    }))

  it('reports a run and a single hole', () => {
    expect(missingChapterRanges(withNumbers([1, 2, 5, 6, 7, 9]))).toEqual([
      { from: 3, to: 4 },
      { from: 8, to: 8 }
    ])
  })

  it('ignores fractional chapters, duplicates and unnumbered rows', () => {
    // 2.5 is a bonus chapter: it neither fills the hole at 3 nor creates one.
    expect(missingChapterRanges(withNumbers([1, 2, 2.5, 2.5, null, 4]))).toEqual([
      { from: 3, to: 3 }
    ])
  })

  it('has nothing to say about a complete or empty list', () => {
    expect(missingChapterRanges(withNumbers([1, 2, 3]))).toEqual([])
    expect(missingChapterRanges([])).toEqual([])
  })

  it('formats a single number or a run', () => {
    expect(formatChapterGap({ from: 12, to: 12 })).toBe('12')
    expect(formatChapterGap({ from: 14, to: 16 })).toBe('14–16')
  })
})

describe('externalSiteUrl', () => {
  it('keeps an absolute http(s) site exactly as the extension sent it', () => {
    expect(externalSiteUrl('https://asuracomic.net')).toBe('https://asuracomic.net')
    expect(externalSiteUrl('https://asurascans.com/')).toBe('https://asurascans.com/')
    expect(externalSiteUrl('http://example.org/page?x=1')).toBe('http://example.org/page?x=1')
  })

  it('refuses everything a site link must not be opened as', () => {
    // Untrusted extension data: the dangerous schemes parse into URL objects happily, so the
    // scheme itself is what is checked. A relative path is not a site, and no home page means
    // no link at all rather than a guessed origin.
    expect(externalSiteUrl('asurascans.com')).toBeNull()
    expect(externalSiteUrl('/series/an-example')).toBeNull()
    expect(externalSiteUrl('javascript:alert(1)')).toBeNull()
    expect(externalSiteUrl('file:///C:/Windows')).toBeNull()
    expect(externalSiteUrl('ftp://example.org')).toBeNull()
    expect(externalSiteUrl('')).toBeNull()
    expect(externalSiteUrl(null)).toBeNull()
    expect(externalSiteUrl(undefined)).toBeNull()
  })
})
