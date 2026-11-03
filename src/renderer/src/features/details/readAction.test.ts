import { describe, expect, it } from 'vitest'

import type { DiscoveryChapter } from '@shared/discovery'
import { EMPTY_READING, finishProgress, saveProgress } from '@shared/reading'
import { readAction } from './readAction'

function chapter(
  id: number,
  chapterNumber: number | null,
  name = `Chapter ${chapterNumber ?? id}`
): DiscoveryChapter {
  return {
    id,
    name,
    chapterNumber,
    isRead: false,
    isDownloaded: false,
    isBookmarked: false,
    uploadDate: null,
    scanlator: null,
    pageCount: 20,
    lastPageRead: 0
  }
}

const MANGA = 1

describe('readAction', () => {
  it('starts at the oldest chapter when nothing has been read', () => {
    const chapters = [chapter(3, 3), chapter(1, 1), chapter(2, 2)]

    expect(readAction(chapters, EMPTY_READING, MANGA)).toEqual({
      kind: 'start',
      label: 'Read',
      chapter: chapters[1],
      pageIndex: 1
    })
  })

  it('offers a plain Read when the source lists no chapters', () => {
    expect(readAction([], EMPTY_READING, MANGA)).toEqual({
      kind: 'start',
      label: 'Read',
      chapter: null,
      pageIndex: 1
    })
  })

  it('continues a part-read chapter on its saved page', () => {
    const chapters = [chapter(1, 1), chapter(2, 2), chapter(3, 3)]
    const reading = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: MANGA,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 7,
      totalPages: 19
    })

    expect(readAction(chapters, reading, MANGA)).toEqual({
      kind: 'continue',
      label: 'Continue Ch 2',
      chapter: chapters[1],
      pageIndex: 7
    })
  })

  it('moves to the next chapter once the remembered one is finished', () => {
    const chapters = [chapter(1, 1), chapter(2, 2), chapter(3, 3)]
    const saved = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: MANGA,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 5,
      totalPages: 19
    })
    const reading = finishProgress(saved, MANGA, 2)

    expect(readAction(chapters, reading, MANGA)).toEqual({
      kind: 'next',
      label: 'Continue Ch 3',
      chapter: chapters[2],
      pageIndex: 1
    })
  })

  it('offers Read again when the remembered chapter was the last one', () => {
    const chapters = [chapter(1, 1), chapter(2, 2)]
    const saved = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: MANGA,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 19,
      totalPages: 19
    })
    const reading = finishProgress(saved, MANGA, 2)

    expect(readAction(chapters, reading, MANGA)).toEqual({
      kind: 'again',
      label: 'Read again',
      chapter: chapters[0],
      pageIndex: 1
    })
  })

  it('falls back to the oldest chapter when the remembered id left the source', () => {
    const chapters = [chapter(10, 10), chapter(11, 11)]
    const reading = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: MANGA,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 4,
      totalPages: 9
    })

    expect(readAction(chapters, reading, MANGA)).toMatchObject({
      kind: 'start',
      label: 'Read',
      chapter: chapters[0],
      pageIndex: 1
    })
  })

  it('names a chapter that carries no number', () => {
    const chapters = [chapter(1, null, 'Prologue'), chapter(2, null, 'Epilogue')]
    const reading = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: MANGA,
      chapterId: 1,
      chapterNumber: null,
      pageIndex: 3,
      totalPages: 8
    })

    expect(readAction(chapters, reading, MANGA).label).toBe('Continue Prologue')
  })

  it('ignores another title’s history', () => {
    const chapters = [chapter(1, 1), chapter(2, 2)]
    const reading = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: 99,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 6,
      totalPages: 10
    })

    expect(readAction(chapters, reading, MANGA).kind).toBe('start')
  })
})
