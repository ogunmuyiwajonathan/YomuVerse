import { describe, expect, it } from 'vitest'

import { continueEntries, continueMeta, continuePercent, CONTINUE_ROW_LIMIT } from './libraryContinue'
import type { LibraryEntry } from './library'
import { EMPTY_READING, finishProgress, saveProgress, type ReadingState } from './reading'

const shelfRow = (id: number, title: string): LibraryEntry => ({
  id,
  title,
  thumbnailUrl: null,
  unreadCount: 0,
  sourceId: 'src-1',
  sourceName: 'Source One',
  status: 'ONGOING',
  inLibraryAt: null,
  categories: [],
  latestChapterNumber: null
})

/** Saves one chapter read, which is how a real title reaches Recent and this row. */
function read(
  state: ReadingState,
  mangaId: number,
  chapter: { id: number; number: number; page?: number; total?: number },
  updatedAt: string,
  extra: { nextChapterId?: number; nextChapterLabel?: string } = {}
): ReadingState {
  return saveProgress(state, {
    sourceId: 'src-1',
    mangaId,
    chapterId: chapter.id,
    chapterNumber: chapter.number,
    pageIndex: chapter.page ?? 1,
    totalPages: chapter.total ?? 1,
    updatedAt,
    ...extra
  })
}

describe('continueEntries', () => {
  it('shows nothing on an empty shelf', () => {
    const reading = read(EMPTY_READING, 1, { id: 11, number: 1 }, '2026-11-16T09:00:00.000Z')
    expect(continueEntries([], reading)).toEqual([])
  })

  it('shows nothing for a shelved title that was never opened', () => {
    expect(continueEntries([shelfRow(1, 'Solo Leveling')], EMPTY_READING)).toEqual([])
  })

  it('ignores history for titles that are not on the shelf', () => {
    const reading = read(EMPTY_READING, 1, { id: 11, number: 1 }, '2026-11-16T09:00:00.000Z')
    expect(continueEntries([shelfRow(2, 'Other')], reading)).toEqual([])
  })

  it('continues the saved chapter at the saved page', () => {
    const reading = read(
      EMPTY_READING,
      1,
      { id: 11, number: 12, page: 3, total: 31 },
      '2026-11-16T09:00:00.000Z'
    )
    const [card] = continueEntries([shelfRow(1, 'Solo Leveling')], reading)
    expect(card.shelf.title).toBe('Solo Leveling')
    expect(card.target).toMatchObject({ label: 'Continue Ch 12', chapterId: 11, pageIndex: 3 })
    expect(continueMeta(card)).toBe('Ch 12 · 3 / 31')
    expect(continuePercent(card)).toBe(10)
  })

  it('offers the next chapter once the saved one is finished', () => {
    const reading = finishProgress(
      read(EMPTY_READING, 1, { id: 11, number: 12, page: 31, total: 31 }, '2026-11-16T09:00:00.000Z', {
        nextChapterId: 12,
        nextChapterLabel: 'Ch 13'
      }),
      'src-1',
      1,
      11
    )
    const [card] = continueEntries([shelfRow(1, 'Solo Leveling')], reading)
    expect(card.target).toMatchObject({ label: 'Continue Ch 13', chapterId: 12, pageIndex: 1 })
    expect(continueMeta(card)).toBe('Ch 12 · Finished')
  })

  it('orders by the most recent read and caps the row', () => {
    let reading = EMPTY_READING
    for (let id = 1; id <= CONTINUE_ROW_LIMIT + 2; id += 1) {
      reading = read(reading, id, { id: id * 10, number: 1 }, `2026-11-16T0${id}:00:00.000Z`)
    }
    const shelf = Array.from({ length: CONTINUE_ROW_LIMIT + 2 }, (_, index) =>
      shelfRow(index + 1, `Title ${index + 1}`)
    )
    const cards = continueEntries(shelf, reading)
    expect(cards).toHaveLength(CONTINUE_ROW_LIMIT)
    expect(cards.map((card) => card.shelf.id)).toEqual([7, 6, 5, 4, 3])
  })

  it('shows one card per title when two sources hold progress for it', () => {
    let reading = read(EMPTY_READING, 1, { id: 11, number: 4 }, '2026-11-16T09:00:00.000Z')
    reading = saveProgress(reading, {
      sourceId: 'src-2',
      mangaId: 1,
      chapterId: 12,
      chapterNumber: 9,
      pageIndex: 2,
      totalPages: 20,
      updatedAt: '2026-11-16T11:00:00.000Z'
    })
    const cards = continueEntries([shelfRow(1, 'Solo Leveling')], reading)
    expect(cards).toHaveLength(1)
    // The later read wins, which is what the reader last did.
    expect(cards[0].target.label).toBe('Continue Ch 9')
  })

  it('says a plain Read while incognito is on', () => {
    const reading = read(EMPTY_READING, 1, { id: 11, number: 12 }, '2026-11-16T09:00:00.000Z')
    const [card] = continueEntries([shelfRow(1, 'Solo Leveling')], reading, 5, true)
    expect(card.target.label).toBe('Read')
  })
})
