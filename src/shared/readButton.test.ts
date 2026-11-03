import { describe, expect, it } from 'vitest'

import type { DiscoveryChapter } from './discovery'
import { EMPTY_READING, finishProgress, saveProgress, type ReadingState } from './reading'
import { readButtonState } from './readButton'

function chapter(
  id: number,
  chapterNumber: number | null,
  name = `Chapter ${chapterNumber ?? id}`,
  isRead = false
): DiscoveryChapter {
  return {
    id,
    name,
    chapterNumber,
    isRead,
    isDownloaded: false,
    isBookmarked: false,
    uploadDate: null,
    scanlator: null,
    pageCount: 20,
    lastPageRead: 0
  }
}

const SOURCE = '6247824327199706550'
const OTHER_SOURCE = '1111111111111111111'
const MANGA = 1

function read(
  state: ReadingState,
  chapterId: number,
  pageIndex: number,
  chapterNumber: number | null,
  sourceId = SOURCE
): ReadingState {
  return saveProgress(state, {
    sourceId,
    mangaId: MANGA,
    chapterId,
    chapterNumber,
    pageIndex,
    totalPages: 20,
    updatedAt: new Date(2026, 10, 3, 12, 0, pageIndex).toISOString()
  })
}

function done(state: ReadingState, chapterId: number, sourceId = SOURCE): ReadingState {
  return finishProgress(read(state, chapterId, 20, chapterId, sourceId), sourceId, MANGA, chapterId)
}

describe('readButtonState', () => {
  it('offers a plain Read when the source lists no chapters', () => {
    expect(readButtonState([], EMPTY_READING, SOURCE, MANGA, false)).toEqual({
      kind: 'start',
      label: 'Read',
      chapter: null,
      pageIndex: 1
    })
  })

  it('rule 1: follows chapter-number order, never the list sort direction', () => {
    // The list is Newest first; reading order is still 1 → 2 → 3.
    const chapters = [chapter(3, 3), chapter(2, 2), chapter(1, 1)]
    const state = read(EMPTY_READING, 1, 5, 1)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.kind).toBe('continue')
    expect(button.label).toBe('Continue Ch 1')
    expect(button.chapter?.id).toBe(1)
    expect(button.pageIndex).toBe(5)
  })

  it('rule 1: starts at the lowest chapter number, not the first array entry', () => {
    const chapters = [chapter(9, 9), chapter(2, 2), chapter(5, 5)]

    expect(readButtonState(chapters, EMPTY_READING, SOURCE, MANGA, false).chapter?.id).toBe(2)
  })

  it('rule 2: chapter 0 and decimal numbers are real chapters', () => {
    const chapters = [chapter(1, 12.5), chapter(2, 0)]

    const zero = readButtonState(chapters, EMPTY_READING, SOURCE, MANGA, false)
    expect(zero.label).toBe('Read')
    expect(zero.chapter?.chapterNumber).toBe(0)

    const state = read(EMPTY_READING, 2, 3, 0)
    expect(readButtonState(chapters, state, SOURCE, MANGA, false).label).toBe('Continue Ch 0')

    const decimalState = read(EMPTY_READING, 1, 8, 12.5)
    expect(readButtonState(chapters, decimalState, SOURCE, MANGA, false).label).toBe(
      'Continue Ch 12.5'
    )
  })

  it('rule 2: a chapter without a number is named instead of "Ch null"', () => {
    const chapters = [chapter(4, null, 'Oneshot: The Beginning')]
    const state = read(EMPTY_READING, 4, 2, null)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.label).toBe('Continue Oneshot: The Beginning')
    expect(button.label).not.toContain('null')
  })

  it('rule 3: a gap is skipped — finished Ch 10 opens Ch 12 when Ch 11 is missing', () => {
    const chapters = [chapter(10, 10), chapter(12, 12)]
    const state = done(read(EMPTY_READING, 10, 20, 10), 10)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.kind).toBe('next')
    expect(button.label).toBe('Continue Ch 12')
    expect(button.chapter?.id).toBe(12)
    expect(button.pageIndex).toBe(1)
  })

  it('rule 3: says "Read again" only when every chapter is read', () => {
    const chapters = [chapter(1, 1), chapter(2, 2)]
    const state = done(done(read(EMPTY_READING, 1, 20, 1), 1), 2)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.kind).toBe('again')
    expect(button.label).toBe('Read again')
    expect(button.chapter?.id).toBe(1)
    expect(button.pageIndex).toBe(1)
  })

  it('rule 3: a finished last chapter with an unread earlier chapter is not "Read again"', () => {
    const chapters = [chapter(1, 1), chapter(2, 2), chapter(3, 3)]
    // Only Ch 3 was read; Ch 1 and 2 still have to be read.
    const state = done(read(EMPTY_READING, 3, 20, 3), 3)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.kind).not.toBe('again')
    expect(button.chapter?.id).toBe(1)
  })

  it('rule 4: the remembered chapter disappearing falls back to the first unread one', () => {
    const chapters = [chapter(2, 2), chapter(3, 3)]
    const state = read(EMPTY_READING, 1, 4, 1)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.kind).toBe('start')
    expect(button.label).toBe('Read')
    expect(button.chapter?.id).toBe(2)
  })

  it('rule 5: incognito drops the chapter number and says plain Read', () => {
    const chapters = [chapter(1, 1), chapter(2, 2)]
    const state = read(EMPTY_READING, 1, 6, 1)

    const button = readButtonState(chapters, state, SOURCE, MANGA, true)

    expect(button.label).toBe('Read')
    expect(button.chapter?.id).toBe(1)
    expect(button.pageIndex).toBe(6)
  })

  it('rule 6: progress is keyed by source + title, so another source starts fresh', () => {
    const chapters = [chapter(1, 1), chapter(2, 2)]
    const state = read(EMPTY_READING, 1, 9, 1, OTHER_SOURCE)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.kind).toBe('start')
    expect(button.label).toBe('Read')
    expect(button.pageIndex).toBe(1)
  })

  it('rule 7: opening an older chapter does not rewind the most recent pointer', () => {
    const chapters = [chapter(2, 2), chapter(5, 5)]
    // Read Ch 5, then went back to Ch 2: the button still follows Ch 5.
    const state = read(read(EMPTY_READING, 5, 12, 5), 2, 3, 2)

    const button = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(button.label).toBe('Continue Ch 5')
    expect(button.pageIndex).toBe(12)
  })

  it('rule 8: new chapters become "Continue Ch N+1" after the finished latest one', () => {
    const before = [chapter(1, 1), chapter(2, 2)]
    const state = done(done(read(EMPTY_READING, 1, 20, 1), 1), 2)
    expect(readButtonState(before, state, SOURCE, MANGA, false).kind).toBe('again')

    const after = [...before, chapter(3, 3)]
    const button = readButtonState(after, state, SOURCE, MANGA, false)

    expect(button.kind).toBe('next')
    expect(button.label).toBe('Continue Ch 3')
    expect(button.chapter?.id).toBe(3)
  })

  it('rule 9: one function serves Details, the Library row and Recent', () => {
    const chapters = [chapter(1, 1), chapter(2, 2)]
    const state = read(EMPTY_READING, 2, 7, 2)

    const details = readButtonState(chapters, state, SOURCE, MANGA, false)
    const library = readButtonState([...chapters].reverse(), state, SOURCE, MANGA, false)
    const recent = readButtonState(chapters, state, SOURCE, MANGA, false)

    expect(library).toEqual(details)
    expect(recent).toEqual(details)
    expect(details.label).toBe('Continue Ch 2')
  })
})
