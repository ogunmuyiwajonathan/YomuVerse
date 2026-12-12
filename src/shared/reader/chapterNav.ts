/**
 * FR-RDR-37: chapter-order navigation for the reader's top-bar arrows.
 *
 * The Details list can be shown Oldest-first or Newest-first, but reading order is always the
 * chapter NUMBER, decimals included. Chapters without a number cannot be placed in the sequence
 * and keep the source's own order at the end, mirroring `sortChapters` in `discovery.ts`.
 */

export interface ChapterRef {
  readonly id: number
  readonly number: number | null
  readonly name: string
  /** Stored offline; absent on refs built before the reader needed it (older route state). */
  readonly isDownloaded?: boolean
}

export interface ChapterTargets {
  readonly previous: ChapterRef | null
  readonly next: ChapterRef | null
}

/** `Ch 12.5`, or the chapter's own title when the source gave no number. */
export function chapterLabel(chapter: ChapterRef): string {
  return chapter.number !== null && Number.isFinite(chapter.number)
    ? `Ch ${chapter.number}`
    : chapter.name
}

/** Numbered chapters ascending; unnumbered ones keep their source order, last. */
export function orderChapters(chapters: readonly ChapterRef[]): ChapterRef[] {
  const numbered = (chapter: ChapterRef): number | null =>
    chapter.number !== null && Number.isFinite(chapter.number) ? chapter.number : null
  // Array#sort is stable, so equal keys and unnumbered chapters stay in source order.
  return [...chapters].sort((a, b) => {
    const an = numbered(a)
    const bn = numbered(b)
    if (an === null && bn === null) return 0
    if (an === null) return 1
    if (bn === null) return -1
    return an - bn
  })
}

/**
 * The chapters on either side of `currentId` in reading order. A gap skips straight to the next
 * chapter that exists; both sides are null when the current chapter is not in the list.
 */
export function chapterTargets(
  chapters: readonly ChapterRef[],
  currentId: number | null
): ChapterTargets {
  const ordered = orderChapters(chapters)
  const index = currentId === null ? -1 : ordered.findIndex((chapter) => chapter.id === currentId)
  if (index < 0) return { previous: null, next: null }
  return {
    previous: ordered[index - 1] ?? null,
    next: ordered[index + 1] ?? null
  }
}
