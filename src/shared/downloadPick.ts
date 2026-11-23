/**
 * The owner's "Download all … or pick which" chooser, as pure rules.
 *
 * The engine queues chapters one batch at a time (`downloadsEnqueueMany`), and FR-DL-02 caps a
 * single click's batch, so "all" of a 300-chapter series is several batches, not one giant call.
 * These helpers decide *which* ids a mode means and *how* to split them; the screen only wires the
 * result to the queue. Reading order is preserved everywhere so a batch downloads in the order a
 * reader would read it.
 */

export type DownloadPickMode = 'all' | 'unread' | 'selected'

export interface PickableChapter {
  readonly id: number
  readonly isRead: boolean
}

/** The ids a mode selects, in the order the rows arrived (reading order). */
export function pickChapterIds(
  rows: readonly PickableChapter[],
  mode: DownloadPickMode,
  selectedIds: readonly number[] = []
): number[] {
  const chosen =
    mode === 'all'
      ? rows
      : mode === 'unread'
        ? rows.filter((row) => !row.isRead)
        : rows.filter((row) => selectedIds.includes(row.id))
  return chosen.map((row) => row.id)
}

/** How many chapters a mode would queue — the number each chooser option prints. */
export function pickCount(
  rows: readonly PickableChapter[],
  mode: DownloadPickMode,
  selectedIds: readonly number[] = []
): number {
  return pickChapterIds(rows, mode, selectedIds).length
}

/** Split ids into batches of at most `limit`, preserving order; never an empty batch. */
export function batchIds(ids: readonly number[], limit: number): number[][] {
  const size = Math.max(1, Math.floor(limit))
  const out: number[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}
