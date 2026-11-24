/**
 * Stage 6 (FR-UPD-05): the Updates badge count.
 *
 * The badge answers "how many titles have new chapters for me?" — a count of titles with unread
 * chapters, not a sum of chapter counts (which would show a huge number on a long shelf). The
 * library rows already carry `unreadCount` from the engine, so this is a cheap pass over the
 * `['library']` cache with no per-title chapter fetch on every shell render.
 */

import type { LibraryEntry } from '@shared/library'

/** How many library titles currently have at least one unread chapter. */
export function countTitlesWithUpdates(entries: readonly LibraryEntry[] | undefined): number {
  if (!entries) return 0
  return entries.reduce((total, entry) => total + (entry.unreadCount > 0 ? 1 : 0), 0)
}
