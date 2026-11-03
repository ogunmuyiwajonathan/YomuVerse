import { sortChapters, type DiscoveryChapter } from '@shared/discovery'
import { lastReadFor, restoreProgress, type ReadingState } from '@shared/reading'

/**
 * What the title-level button on Details should say and open (FR-RDR-24/25, FR-DET-03).
 *
 * - `start`   — nothing read yet, or the remembered chapter is no longer listed: open the oldest.
 * - `continue`— a chapter is part-read: open it on the saved page.
 * - `next`    — the remembered chapter was finished and a later one exists: open that one.
 * - `again`   — everything listed has been finished: start over from the oldest.
 */
export type ReadActionKind = 'start' | 'continue' | 'next' | 'again'

export interface ReadAction {
  readonly kind: ReadActionKind
  readonly label: string
  /** `null` only when the source lists no chapters at all. */
  readonly chapter: DiscoveryChapter | null
  /** 1-based page to land on; 1 for a fresh chapter. */
  readonly pageIndex: number
}

/** "Ch 12" is what a reader says; a chapter without a number is named instead. */
function chapterLabel(chapter: DiscoveryChapter): string {
  if (chapter.chapterNumber !== null) return `Ch ${chapter.chapterNumber}`
  return chapter.name
}

export function readAction(
  chapters: readonly DiscoveryChapter[],
  reading: ReadingState,
  mangaId: number
): ReadAction {
  // Reading order, deliberately independent of the list's sort toggle.
  const ascending = sortChapters([...chapters], 'asc')
  const first = ascending[0]
  if (first === undefined) {
    return { kind: 'start', label: 'Read', chapter: null, pageIndex: 1 }
  }

  const start: ReadAction = { kind: 'start', label: 'Read', chapter: first, pageIndex: 1 }
  const last = lastReadFor(reading, mangaId)
  if (last === null) return start

  const index = ascending.findIndex((chapter) => chapter.id === last.chapterId)
  // The source changed its chapter list since the save; the remembered id is gone.
  if (index === -1) return start

  const current = ascending[index]
  const progress = restoreProgress(reading, mangaId, current.id)
  if (progress !== null) {
    return {
      kind: 'continue',
      label: `Continue ${chapterLabel(current)}`,
      chapter: current,
      pageIndex: progress.pageIndex
    }
  }

  const next = ascending[index + 1]
  if (next !== undefined) {
    return {
      kind: 'next',
      label: `Continue ${chapterLabel(next)}`,
      chapter: next,
      pageIndex: 1
    }
  }

  return { kind: 'again', label: 'Read again', chapter: first, pageIndex: 1 }
}
