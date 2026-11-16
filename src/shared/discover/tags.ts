/**
 * Tag chips on a title page (owner, 2026-11-15).
 *
 * AniList will happily hand back forty tags; printed in full they push the synopsis and the
 * reading options off the first screen, and none of them is a decision the reader makes here. The
 * first eight say what the title is; the rest are one click away, named by their count instead of
 * hidden silently.
 */
export const TAGS_BEFORE_MORE = 8

/** The tags to print now: all of them once expanded, otherwise the first eight. */
export function visibleTags(tags: readonly string[], expanded: boolean): readonly string[] {
  return expanded || tags.length <= TAGS_BEFORE_MORE ? tags : tags.slice(0, TAGS_BEFORE_MORE)
}

/** How many the "+N more" button is offering. Zero means there is no button. */
export function hiddenTagCount(tags: readonly string[]): number {
  return Math.max(0, tags.length - TAGS_BEFORE_MORE)
}
