import { describe, expect, it } from 'vitest'

import { chapterLabel, chapterTargets, orderChapters, type ChapterRef } from './chapterNav'

const chapter = (id: number, number: number | null, name = `Chapter ${id}`): ChapterRef => ({
  id,
  number,
  name
})

describe('chapter navigation (FR-RDR-37)', () => {
  it('moves by chapter number, decimals included', () => {
    const list = [chapter(1, 0), chapter(2, 1), chapter(3, 12.5), chapter(4, 13)]

    expect(chapterTargets(list, 3)).toEqual({
      previous: chapter(2, 1),
      next: chapter(4, 13)
    })
    expect(chapterTargets(list, 2).next).toEqual(chapter(3, 12.5))
  })

  it('skips a gap to the next chapter that exists', () => {
    const list = [chapter(1, 0), chapter(2, 1), chapter(5, 4), chapter(6, 5)]

    expect(chapterTargets(list, 2).next).toEqual(chapter(5, 4))
    expect(chapterTargets(list, 5).previous).toEqual(chapter(2, 1))
  })

  it('does not follow the Details Oldest/Newest toggle', () => {
    const oldestFirst = [chapter(1, 0), chapter(2, 1), chapter(3, 2)]
    const newestFirst = [...oldestFirst].reverse()

    expect(chapterTargets(newestFirst, 2)).toEqual(chapterTargets(oldestFirst, 2))
    expect(orderChapters(newestFirst).map((entry) => entry.id)).toEqual([1, 2, 3])
  })

  it('has no previous on the first chapter and no next on the last', () => {
    const list = [chapter(1, 0), chapter(2, 1), chapter(3, 2)]

    expect(chapterTargets(list, 1)).toEqual({ previous: null, next: chapter(2, 1) })
    expect(chapterTargets(list, 3)).toEqual({ previous: chapter(2, 1), next: null })
    expect(chapterTargets(list, 99)).toEqual({ previous: null, next: null })
  })

  it('keeps unnumbered chapters in source order after the numbered run', () => {
    const list = [chapter(1, 0), chapter(9, null, 'Bonus strip'), chapter(2, 1)]

    expect(orderChapters(list).map((entry) => entry.id)).toEqual([1, 2, 9])
    expect(chapterTargets(list, 2)).toEqual({
      previous: chapter(1, 0),
      next: chapter(9, null, 'Bonus strip')
    })
  })

  it('names a target by number, or by its title when it has none', () => {
    expect(chapterLabel(chapter(1, 12.5))).toBe('Ch 12.5')
    expect(chapterLabel(chapter(2, 0))).toBe('Ch 0')
    expect(chapterLabel(chapter(3, null, 'Side story'))).toBe('Side story')
  })
})
