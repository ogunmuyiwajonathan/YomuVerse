import { describe, expect, it } from 'vitest'

import {
  EMPTY_READING,
  MAX_CHAPTERS,
  chapterKey,
  clearProgress,
  finishProgress,
  isChapterFinished,
  lastKey,
  lastReadFor,
  mergeReading,
  removeMangaProgress,
  restoreProgress,
  saveProgress,
  validateReading,
  withDisplayInfo
} from './reading'

const AT = '2026-11-03T10:00:00.000Z'
const SRC = 'source'

function save(
  page: number,
  total = 20,
  chapterId = 2,
  mangaId = 1,
  sourceId = SRC
): ReturnType<typeof saveProgress> {
  return saveProgress(EMPTY_READING, {
    sourceId,
    mangaId,
    chapterId,
    chapterNumber: chapterId,
    pageIndex: page,
    totalPages: total,
    updatedAt: AT
  })
}

describe('saveProgress', () => {
  it('records the page, clamps it into range and remembers the last chapter', () => {
    const state = save(7)

    expect(state.chapters[chapterKey(SRC, 1, 2)]).toMatchObject({
      sourceId: SRC,
      pageIndex: 7,
      totalPages: 20,
      finished: false,
      updatedAt: AT
    })
    expect(lastReadFor(state, SRC, 1)).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2
    })
  })

  it('clamps a page below 1 and above the last page', () => {
    expect(save(0).chapters[chapterKey(SRC, 1, 2)]?.pageIndex).toBe(1)
    expect(save(99).chapters[chapterKey(SRC, 1, 2)]?.pageIndex).toBe(20)
  })

  it('keys by source + manga + chapter, so two sources never collide', () => {
    const first = save(4, 20, 7, 1, 'source-a')
    const both = saveProgress(first, {
      sourceId: 'source-b',
      mangaId: 1,
      chapterId: 7,
      chapterNumber: 7,
      pageIndex: 15,
      totalPages: 20,
      updatedAt: AT
    })

    expect(Object.keys(both.chapters).sort()).toEqual([
      chapterKey('source-a', 1, 7),
      chapterKey('source-b', 1, 7)
    ])
    expect(restoreProgress(both, 'source-a', 1, 7)?.pageIndex).toBe(4)
    expect(restoreProgress(both, 'source-b', 1, 7)?.pageIndex).toBe(15)
  })

  it('keeps the most recently opened pointer and refuses to rewind past a newer chapter', () => {
    const newer = save(3, 20, 5, 1)
    const older = saveProgress(newer, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 9,
      totalPages: 20,
      updatedAt: AT
    })

    // Ch 2 keeps its own progress entry…
    expect(restoreProgress(older, SRC, 1, 2)?.pageIndex).toBe(9)
    // …but the "most recent" pointer still follows Ch 5.
    expect(lastReadFor(older, SRC, 1)?.chapterId).toBe(5)
  })

  it('keeps the chapter name on the chapter record', () => {
    const state = saveProgress(EMPTY_READING, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: null,
      chapterName: 'Prologue',
      pageIndex: 1,
      totalPages: 12,
      updatedAt: AT
    })

    expect(state.chapters[chapterKey(SRC, 1, 2)]?.chapterName).toBe('Prologue')
  })

  it('stores display info with the progress on the last-read pointer', () => {
    const state = saveProgress(EMPTY_READING, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      chapterName: 'Side Story',
      pageIndex: 7,
      totalPages: 20,
      title: 'Manga One',
      coverPath: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans',
      nextChapterId: 3,
      nextChapterLabel: 'Ch 3',
      updatedAt: AT
    })

    expect(state.chapters[chapterKey(SRC, 1, 2)]?.chapterName).toBe('Side Story')
    expect(lastReadFor(state, SRC, 1)).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      chapterName: 'Side Story',
      title: 'Manga One',
      coverPath: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans',
      nextChapterId: 3,
      nextChapterLabel: 'Ch 3'
    })
  })

  it('leaves display fields out when they are not provided', () => {
    const state = save(7)

    expect(state.chapters[chapterKey(SRC, 1, 2)]?.chapterName).toBeUndefined()
    expect(lastReadFor(state, SRC, 1)).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2
    })
  })

  it('keeps stored display fields when a later save omits them', () => {
    const first = saveProgress(EMPTY_READING, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      chapterName: 'Prologue',
      pageIndex: 3,
      totalPages: 20,
      title: 'Manga One',
      coverPath: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans',
      updatedAt: AT
    })

    const next = saveProgress(first, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 9,
      totalPages: 20,
      updatedAt: AT
    })

    expect(lastReadFor(next, SRC, 1)).toMatchObject({
      title: 'Manga One',
      coverPath: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans',
      chapterName: 'Prologue'
    })
  })

  it('does not carry a finished chapter next pointer onto a new chapter', () => {
    const finished = saveProgress(EMPTY_READING, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 20,
      totalPages: 20,
      nextChapterId: 3,
      nextChapterLabel: 'Ch 3',
      updatedAt: AT
    })

    const next = saveProgress(finished, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 4,
      chapterNumber: 4,
      pageIndex: 1,
      totalPages: 20,
      updatedAt: AT
    })

    expect(lastReadFor(next, SRC, 1)).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 4,
      chapterNumber: 4
    })
  })

  it('keeps at most MAX_CHAPTERS entries, finished ones first to go', () => {
    let state = EMPTY_READING
    for (let id = 1; id <= MAX_CHAPTERS + 5; id += 1) {
      state = saveProgress(state, {
        sourceId: SRC,
        mangaId: 1,
        chapterId: id,
        chapterNumber: id,
        pageIndex: 2,
        totalPages: 20,
        updatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, id)).toISOString()
      })
    }

    expect(Object.keys(state.chapters)).toHaveLength(MAX_CHAPTERS)
    // The oldest ids went first.
    expect(state.chapters[chapterKey(SRC, 1, 1)]).toBeUndefined()
    expect(state.chapters[chapterKey(SRC, 1, MAX_CHAPTERS + 5)]).toBeDefined()
  })
})

describe('finishProgress, restoreProgress, clearProgress', () => {
  it('marks the chapter finished at its last page and refuses to resume it', () => {
    const finished = finishProgress(save(9), SRC, 1, 2)

    expect(isChapterFinished(finished, SRC, 1, 2)).toBe(true)
    expect(finished.chapters[chapterKey(SRC, 1, 2)]?.pageIndex).toBe(20)
    expect(restoreProgress(finished, SRC, 1, 2)).toBeNull()
  })

  it('does not resume a chapter that is already on its last page', () => {
    expect(restoreProgress(save(20), SRC, 1, 2)).toBeNull()
  })

  it('does not resume an unknown chapter', () => {
    expect(restoreProgress(EMPTY_READING, SRC, 1, 2)).toBeNull()
  })

  it('forgets the entry on clear and leaves other chapters alone', () => {
    const state = { ...save(5), chapters: { ...save(5).chapters, ...save(3, 20, 4).chapters } }
    const cleared = clearProgress(state, SRC, 1, 2)

    expect(cleared.chapters[chapterKey(SRC, 1, 2)]).toBeUndefined()
    expect(cleared.chapters[chapterKey(SRC, 1, 4)]).toBeDefined()
  })
})

describe('mergeReading', () => {
  it('keeps whichever copy of a chapter was written later', () => {
    const older = saveProgress(EMPTY_READING, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 3,
      totalPages: 20,
      updatedAt: '2026-11-03T09:00:00.000Z'
    })
    const newer = saveProgress(EMPTY_READING, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 8,
      totalPages: 20,
      updatedAt: '2026-11-03T11:00:00.000Z'
    })

    expect(mergeReading(newer, older).chapters[chapterKey(SRC, 1, 2)]?.pageIndex).toBe(8)
    expect(mergeReading(older, newer).chapters[chapterKey(SRC, 1, 2)]?.pageIndex).toBe(8)
  })

  it('keeps the in-memory last-read pointer when the disk copy is older', () => {
    const memory = save(6)
    const disk = {
      chapters: {},
      lastByManga: {
        [lastKey(SRC, 1)]: { sourceId: SRC, mangaId: 1, chapterId: 1, chapterNumber: 1 }
      }
    }

    expect(mergeReading(memory, disk).lastByManga[lastKey(SRC, 1)]).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2
    })
  })
})

describe('legacy rows written before source keying', () => {
  const legacy = validateReading({
    chapters: {
      '1:2': {
        sourceId: '',
        mangaId: 1,
        chapterId: 2,
        pageIndex: 5,
        totalPages: 20,
        updatedAt: AT
      }
    },
    lastByManga: { '1': { chapterId: 2, chapterNumber: 2 } }
  })

  it('loads an old numeric row into the new shape with an empty source', () => {
    expect(restoreProgress(legacy, '', 1, 2)?.pageIndex).toBe(5)
    expect(lastReadFor(legacy, '', 1)?.chapterId).toBe(2)
  })

  it('lets a real source adopt it instead of showing the title as unread', () => {
    expect(restoreProgress(legacy, 'source-a', 1, 2)?.pageIndex).toBe(5)
    expect(lastReadFor(legacy, 'source-a', 1)?.chapterId).toBe(2)
  })

  it('prefers a real-source row over the legacy one', () => {
    const saved = saveProgress(legacy, {
      sourceId: 'source-a',
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 11,
      totalPages: 20,
      updatedAt: AT
    })

    expect(restoreProgress(saved, 'source-a', 1, 2)?.pageIndex).toBe(11)
    expect(restoreProgress(saved, 'source-b', 1, 2)?.pageIndex).toBe(5)
  })

  it('finishes and clears the legacy row wherever it lives', () => {
    const finished = finishProgress(legacy, 'source-a', 1, 2)
    expect(isChapterFinished(finished, 'source-a', 1, 2)).toBe(true)

    const cleared = clearProgress(legacy, 'source-a', 1, 2)
    expect(cleared.chapters[chapterKey('', 1, 2)]).toBeUndefined()
  })
})

describe('validateReading', () => {
  it('returns the empty state for garbage', () => {
    expect(validateReading(null)).toEqual(EMPTY_READING)
    expect(validateReading('nope')).toEqual(EMPTY_READING)
    expect(validateReading({ chapters: 5 })).toEqual(EMPTY_READING)
  })

  it('drops unusable chapter rows and keeps the good ones', () => {
    const state = validateReading({
      chapters: {
        'old-key': {
          sourceId: SRC,
          mangaId: 1,
          chapterId: 2,
          pageIndex: 4,
          totalPages: 12,
          updatedAt: AT
        },
        broken: { mangaId: 1 },
        '1:9': {
          sourceId: SRC,
          mangaId: 1,
          chapterId: 9,
          pageIndex: 2,
          totalPages: 5,
          updatedAt: 'not a date'
        }
      },
      lastByManga: {
        [lastKey(SRC, 1)]: { sourceId: SRC, mangaId: 1, chapterId: 2, chapterNumber: 2 },
        '2': { chapterId: 2, chapterNumber: 2 },
        '3': { chapterId: 'x' }
      }
    })

    expect(Object.keys(state.chapters)).toEqual([chapterKey(SRC, 1, 2)])
    expect(state.chapters[chapterKey(SRC, 1, 2)]?.pageIndex).toBe(4)
    expect(state.lastByManga[lastKey(SRC, 1)]).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2
    })
    // A row without a manga id still migrates from its numeric legacy key…
    expect(state.lastByManga[lastKey('', 2)]).toEqual({
      sourceId: '',
      mangaId: 2,
      chapterId: 2,
      chapterNumber: 2
    })
    // …and a row with no usable id is dropped without taking the others with it.
    expect(Object.keys(state.lastByManga)).toHaveLength(2)
  })

  it('keeps valid optional display fields on last-read rows', () => {
    const state = validateReading({
      chapters: {},
      lastByManga: {
        [lastKey(SRC, 1)]: {
          sourceId: SRC,
          mangaId: 1,
          chapterId: 2,
          chapterNumber: 2,
          title: 'Manga One',
          coverPath: 'http://127.0.0.1:4571/cover/1',
          sourceName: 'Asura Scans',
          nextChapterId: 3,
          nextChapterLabel: 'Ch 3'
        }
      }
    })

    expect(state.lastByManga[lastKey(SRC, 1)]).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      title: 'Manga One',
      coverPath: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans',
      nextChapterId: 3,
      nextChapterLabel: 'Ch 3'
    })
  })

  it('drops bad optional display fields without dropping the row', () => {
    const state = validateReading({
      chapters: {},
      lastByManga: {
        [lastKey(SRC, 1)]: {
          sourceId: SRC,
          mangaId: 1,
          chapterId: 2,
          chapterNumber: 2,
          title: 123,
          coverPath: null,
          sourceName: {},
          nextChapterId: -1,
          nextChapterLabel: 5
        }
      }
    })

    expect(state.lastByManga[lastKey(SRC, 1)]).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2
    })
  })

  it('keeps an old last-read row that has no display fields', () => {
    const state = validateReading({
      chapters: {},
      lastByManga: { '1': { chapterId: 2, chapterNumber: 2 } }
    })

    expect(state.lastByManga[lastKey('', 1)]).toEqual({
      sourceId: '',
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2
    })
  })
})

describe('removeMangaProgress', () => {
  it('forgets the pointer and every chapter position for one title + source', () => {
    let state = save(4, 20, 2, 1)
    state = saveProgress(state, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 3,
      chapterNumber: 3,
      pageIndex: 1,
      totalPages: 20,
      updatedAt: AT
    })
    state = saveProgress(state, {
      sourceId: 'other',
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 1,
      totalPages: 20,
      updatedAt: AT
    })

    const next = removeMangaProgress(state, SRC, 1)

    expect(next.lastByManga[lastKey(SRC, 1)]).toBeUndefined()
    expect(next.chapters[chapterKey(SRC, 1, 2)]).toBeUndefined()
    expect(next.chapters[chapterKey(SRC, 1, 3)]).toBeUndefined()
    // Another source's copy of the title is its own history and stays.
    expect(next.lastByManga[lastKey('other', 1)]).toBeDefined()
    expect(next.chapters[chapterKey('other', 1, 2)]).toBeDefined()
  })

  it('removes the legacy keys too, so a merged row cannot reappear', () => {
    const legacy = save(5, 20, 2, 1, '')
    const state = saveProgress(legacy, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 7,
      totalPages: 20,
      updatedAt: AT
    })

    const next = removeMangaProgress(state, SRC, 1)

    expect(next.lastByManga[lastKey('', 1)]).toBeUndefined()
    expect(next.chapters[chapterKey('', 1, 2)]).toBeUndefined()
    expect(next.lastByManga[lastKey(SRC, 1)]).toBeUndefined()
  })

  it('returns the same state when there is nothing to remove', () => {
    expect(removeMangaProgress(EMPTY_READING, SRC, 9)).toBe(EMPTY_READING)
  })
})

describe('withDisplayInfo', () => {
  it('fills only the missing display fields and keeps the rest of the pointer', () => {
    const state = save(7)
    const next = withDisplayInfo(state, {
      [lastKey(SRC, 1)]: {
        title: 'Manga One',
        coverPath: 'http://127.0.0.1:4571/cover/1',
        sourceName: 'Asura Scans'
      }
    })

    expect(lastReadFor(next, SRC, 1)).toEqual({
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      title: 'Manga One',
      coverPath: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans'
    })
  })

  it('never overwrites a value that is already stored, and skips unknown rows', () => {
    const state = saveProgress(EMPTY_READING, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 1,
      totalPages: 10,
      title: 'Kept',
      updatedAt: AT
    })

    const next = withDisplayInfo(state, {
      [lastKey(SRC, 1)]: { title: 'New' },
      'missing:key': { title: 'Ignored' }
    })

    expect(lastReadFor(next, SRC, 1)?.title).toBe('Kept')
  })

  it('returns the same state when nothing changes', () => {
    expect(withDisplayInfo(EMPTY_READING, {})).toBe(EMPTY_READING)
  })
})
