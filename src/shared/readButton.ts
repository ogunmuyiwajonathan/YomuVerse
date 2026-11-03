import { sortChapters, type DiscoveryChapter } from './discovery'
import { isChapterFinished, lastReadFor, restoreProgress, type ReadingState } from './reading'

/**
 * The one read-button state (FR-RDR-49), shared by Details, the Library "Continue reading" row and
 * Recent so the three screens can never disagree about what "Continue Ch 12" opens.
 *
 * - `start`    — nothing read yet: open the first chapter that is not read.
 * - `continue`  — the remembered chapter is part-read: open it on the saved page.
 * - `next`     — the remembered chapter is finished and an unread chapter follows: open that one.
 * - `again`    — every listed chapter is read: start over from the oldest.
 *
 * The rules come from the owner wording recorded in `STAGES.md` item C: chapter-number order
 * (never the Oldest/Newest toggle), chapter 0 and decimals are real numbers, a chapter with no
 * number is named instead, gaps are skipped, incognito says plain "Read", and the state is keyed by
 * source + title.
 */
export type ReadButtonKind = 'start' | 'continue' | 'next' | 'again'

export interface ReadButtonState {
  readonly kind: ReadButtonKind
  readonly label: string
  /** `null` only when the source lists no chapters at all. */
  readonly chapter: DiscoveryChapter | null
  /** 1-based page to land on; 1 for a fresh chapter. */
  readonly pageIndex: number
}

/** "Ch 12" is what a reader says; a chapter without a number is named instead. */
export function chapterLabel(chapter: DiscoveryChapter): string {
  if (chapter.chapterNumber !== null && Number.isFinite(chapter.chapterNumber)) {
    return `Ch ${chapter.chapterNumber}`
  }
  return chapter.name
}

export function readButtonState(
  chapters: readonly DiscoveryChapter[],
  reading: ReadingState,
  sourceId: string,
  mangaId: number,
  incognito: boolean
): ReadButtonState {
  // Reading order, deliberately independent of the list's sort toggle (rule 1).
  const ascending = sortChapters([...chapters], 'asc')
  const first = ascending[0]
  if (first === undefined) {
    return { kind: 'start', label: 'Read', chapter: null, pageIndex: 1 }
  }

  const isRead = (chapter: DiscoveryChapter): boolean =>
    chapter.isRead || isChapterFinished(reading, sourceId, mangaId, chapter.id)
  const allRead = ascending.every(isRead)

  /** Rule 7: the store already refuses to rewind this pointer past newer progress. */
  const last = lastReadFor(reading, sourceId, mangaId)
  const pointerIndex =
    last === null ? -1 : ascending.findIndex((chapter) => chapter.id === last.chapterId)

  if (pointerIndex !== -1) {
    const current = ascending[pointerIndex]
    const progress = restoreProgress(reading, sourceId, mangaId, current.id)
    if (progress !== null) {
      return {
        kind: 'continue',
        label: incognito ? 'Read' : `Continue ${chapterLabel(current)}`,
        chapter: current,
        pageIndex: progress.pageIndex
      }
    }

    // Rule 3: read chapters are skipped, so a finished Ch 12 with Ch 13 missing opens Ch 14.
    const after = ascending.slice(pointerIndex + 1).find((chapter) => !isRead(chapter))
    if (after !== undefined) {
      return {
        kind: 'next',
        label: incognito ? 'Read' : `Continue ${chapterLabel(after)}`,
        chapter: after,
        pageIndex: 1
      }
    }
  }

  // Rule 3: an unread gap before the pointer is still the next thing to read.
  if (!allRead) {
    const unread = ascending.find((chapter) => !isRead(chapter))
    if (unread !== undefined) {
      return {
        kind: pointerIndex === -1 ? 'start' : 'continue',
        label:
          pointerIndex === -1
            ? 'Read'
            : incognito
              ? 'Read'
              : `Continue ${chapterLabel(unread)}`,
        chapter: unread,
        pageIndex: 1
      }
    }
  }

  // Rule 3: "Read again" only when every listed chapter is read.
  return { kind: 'again', label: incognito ? 'Read' : 'Read again', chapter: first, pageIndex: 1 }
}
