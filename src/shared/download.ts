/**
 * Stage 5: the engine-owned download queue, typed at the app boundary, plus the pure rules the
 * downloads screens need (queue order, next-unread batches, free-space preflight).
 *
 * There is deliberately no second queue here: the engine owns both the files and the state.
 */

import { formatBytes } from '@shared/setup'

export interface DownloadQueueItem {
  readonly position: number
  readonly progress: number
  /** `QUEUED` / `DOWNLOADING` / `FINISHED` / `ERROR` (engine `DownloadState`). */
  readonly state: string
  readonly chapter: {
    readonly id: number
    readonly name: string
    readonly chapterNumber: number | null
    readonly isDownloaded: boolean
    readonly manga: { readonly id: number; readonly title: string }
  }
}

export interface DownloadStatus {
  /** `STARTED` or `STOPPED` (engine `DownloaderState`). */
  readonly state: 'STARTED' | 'STOPPED'
  readonly queue: readonly DownloadQueueItem[]
}

/** A chapter whose files the engine holds — a different fact from "is in our download queue". */
export interface DownloadedChapter {
  readonly id: number
  readonly name: string
  readonly chapterNumber: number | null
  readonly isDownloaded: boolean
  readonly manga: { readonly id: number; readonly title: string }
}

export interface DownloadedChapters {
  readonly totalCount: number
  readonly chapters: readonly DownloadedChapter[]
}

export interface DownloadedGroup {
  readonly mangaId: number
  readonly title: string
  readonly chapters: readonly DownloadedChapter[]
}

/** Group stored chapters by manga for the Downloaded column; both levels sort predictably. */
export function groupDownloaded(chapters: readonly DownloadedChapter[]): DownloadedGroup[] {
  const byManga = new Map<number, DownloadedGroup>()
  for (const chapter of chapters) {
    const existing = byManga.get(chapter.manga.id)
    if (existing) {
      byManga.set(chapter.manga.id, {
        ...existing,
        chapters: [...existing.chapters, chapter]
      })
    } else {
      byManga.set(chapter.manga.id, {
        mangaId: chapter.manga.id,
        title: chapter.manga.title,
        chapters: [chapter]
      })
    }
  }
  return [...byManga.values()]
    .map((group) => ({
      ...group,
      chapters: [...group.chapters].sort(
        (a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0) || a.name.localeCompare(b.name)
      )
    }))
    .sort((a, b) => a.title.localeCompare(b.title))
}

/** FR-DL-02: the largest batch one click may queue; the free-space check runs first. */
export const DOWNLOAD_BATCH_LIMIT = 20

/** FR-DL-07: leave this much room on the drive so a full disk cannot strand the app. */
export const DOWNLOAD_RESERVE_BYTES = 256 * 1024 * 1024

/**
 * Owner ask 2026-11-27: downloads should feel fast. The engine owns the files; the screen's job
 * is to show progress as it happens, so it polls once a second while running and backs off to
 * five seconds when the downloader is paused.
 */
export const DOWNLOAD_POLL_RUNNING_MS = 1000
export const DOWNLOAD_POLL_PAUSED_MS = 5000

export function downloadsPollInterval(state: 'STARTED' | 'STOPPED' | undefined): number {
  return state === 'STARTED' ? DOWNLOAD_POLL_RUNNING_MS : DOWNLOAD_POLL_PAUSED_MS
}

/** A conservative per-chapter guess when the queue has not been measured yet. */
export const CHAPTER_BYTES_ESTIMATE = 20 * 1024 * 1024

export interface FreeSpaceVerdict {
  readonly ok: boolean
  /** Why the batch was refused; undefined when `ok`. */
  readonly message?: string
}

/**
 * FR-DL-07: refuse a batch that cannot fit with a reserve left over. The message names both
 * numbers so the user can act on it instead of reading "not enough space".
 */
export function freeSpaceFor(count: number, freeBytes: number): FreeSpaceVerdict {
  const need = count * CHAPTER_BYTES_ESTIMATE + DOWNLOAD_RESERVE_BYTES
  if (freeBytes >= need) return { ok: true }
  return {
    ok: false,
    message: `Not enough free space: ${count} ${count === 1 ? 'chapter needs' : 'chapters need'} about ${formatBytes(count * CHAPTER_BYTES_ESTIMATE)} plus a ${formatBytes(DOWNLOAD_RESERVE_BYTES)} reserve, and only ${formatBytes(freeBytes)} is free. Free some space or download fewer chapters.`
  }
}

export interface QueueChapterRef {
  readonly id: number
  readonly isRead?: boolean
}

/**
 * FR-DL-02's "next N unread": the first unread chapters in reading order, capped at `count`.
 * Already-downloaded or queued chapters are the caller's business — it hands in the candidates.
 */
export function nextUnread<T extends QueueChapterRef>(chapters: readonly T[], count: number): T[] {
  const out: T[] = []
  for (const chapter of chapters) {
    if (chapter.isRead === true) continue
    out.push(chapter)
    if (out.length >= count) break
  }
  return out
}

/**
 * Where an item lands after a move. The engine takes the target as a zero-based position in the
 * queue *after* the item is taken out, so moving the third item up one is `to = 1`.
 */
export function moveTarget(
  queue: readonly { readonly chapter: { readonly id: number } }[],
  chapterId: number,
  direction: 'up' | 'down'
): number | null {
  const index = queue.findIndex((item) => item.chapter.id === chapterId)
  if (index === -1) return null
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= queue.length) return null
  return target
}

export interface QueueSummary {
  readonly total: number
  readonly downloading: number
  readonly waiting: number
  readonly failed: number
  readonly finished: number
}

/** One pass over the queue for the header line; no labels, so both screen and tests can use it. */
export function summarizeQueue(queue: readonly DownloadQueueItem[]): QueueSummary {
  let downloading = 0
  let waiting = 0
  let failed = 0
  let finished = 0
  for (const item of queue) {
    if (item.state === 'DOWNLOADING') downloading += 1
    else if (item.state === 'FINISHED') finished += 1
    else if (item.state === 'ERROR') failed += 1
    else waiting += 1
  }
  return { total: queue.length, downloading, waiting, failed, finished }
}
