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

/**
 * One manga tile on the single-page Downloads screen. Counts are chapter counts, not queue rows:
 * a chapter that is both stored and in a FINISHED queue entry is counted once.
 */
export interface DownloadMangaCard {
  readonly mangaId: number
  readonly title: string
  readonly thumbnailUrl: string | null
  readonly downloaded: number
  readonly queued: number
  readonly downloading: number
  readonly failed: number
  readonly total: number
  /** Mean progress of the chapters currently downloading, or null when nothing is in flight. */
  readonly progress: number | null
}

export function groupDownloadCards(
  queue: readonly DownloadQueueItem[],
  stored: readonly DownloadedChapter[],
  covers: ReadonlyMap<number, string | null>
): DownloadMangaCard[] {
  interface Bucket {
    title: string
    downloaded: Set<number>
    queued: Set<number>
    downloading: Set<number>
    failed: Set<number>
    all: Set<number>
    activeTotal: number
    activeCount: number
  }
  const buckets = new Map<number, Bucket>()
  const bucketFor = (mangaId: number, title: string): Bucket => {
    let bucket = buckets.get(mangaId)
    if (!bucket) {
      bucket = {
        title,
        downloaded: new Set(),
        queued: new Set(),
        downloading: new Set(),
        failed: new Set(),
        all: new Set(),
        activeTotal: 0,
        activeCount: 0
      }
      buckets.set(mangaId, bucket)
    }
    return bucket
  }

  for (const chapter of stored) {
    const bucket = bucketFor(chapter.manga.id, chapter.manga.title)
    if (!chapter.isDownloaded) continue
    bucket.downloaded.add(chapter.id)
    bucket.all.add(chapter.id)
  }
  for (const item of queue) {
    const id = item.chapter.id
    const bucket = bucketFor(item.chapter.manga.id, item.chapter.manga.title)
    bucket.all.add(id)
    if (item.state === 'DOWNLOADING') {
      bucket.downloading.add(id)
      bucket.activeTotal += item.progress
      bucket.activeCount += 1
    } else if (item.state === 'QUEUED') bucket.queued.add(id)
    else if (item.state === 'ERROR') bucket.failed.add(id)
    else if (item.state === 'FINISHED' || item.chapter.isDownloaded) bucket.downloaded.add(id)
  }

  return [...buckets.entries()]
    .map(([mangaId, bucket]) => ({
      mangaId,
      title: bucket.title,
      thumbnailUrl: covers.get(mangaId) ?? null,
      downloaded: bucket.downloaded.size,
      queued: bucket.queued.size,
      downloading: bucket.downloading.size,
      failed: bucket.failed.size,
      total: bucket.all.size,
      progress: bucket.activeCount > 0 ? Math.round(bucket.activeTotal / bucket.activeCount) : null
    }))
    .sort(
      (a, b) =>
        b.downloading + b.queued + b.failed - (a.downloading + a.queued + a.failed) ||
        b.downloaded - a.downloaded ||
        a.title.localeCompare(b.title)
    )
}

export type DownloadChapterState =
  | 'downloaded'
  | 'downloading'
  | 'queued'
  /** Taken out of the queue by a scoped pause; only this screen can put it back. */
  | 'paused'
  | 'failed'
  | 'available'

/** One row in a manga's chapter list: queue state wins, then stored files, then the catalogue. */
export interface DownloadChapterRow {
  readonly id: number
  readonly name: string
  readonly chapterNumber: number | null
  readonly state: DownloadChapterState
  readonly progress: number | null
  readonly isRead: boolean
}

export function mergeDownloadChapters(
  queue: readonly DownloadQueueItem[],
  stored: readonly DownloadedChapter[],
  details: readonly { readonly id: number; readonly name: string; readonly chapterNumber: number | null; readonly isRead?: boolean }[]
): DownloadChapterRow[] {
  const byId = new Map<number, DownloadChapterRow>()
  const put = (row: DownloadChapterRow): void => {
    byId.set(row.id, row)
  }

  for (const chapter of details) {
    put({
      id: chapter.id,
      name: chapter.name,
      chapterNumber: chapter.chapterNumber,
      state: 'available',
      progress: null,
      isRead: chapter.isRead ?? false
    })
  }
  for (const chapter of stored) {
    const existing = byId.get(chapter.id)
    put({
      id: chapter.id,
      name: existing?.name ?? chapter.name,
      chapterNumber: existing?.chapterNumber ?? chapter.chapterNumber,
      state: 'downloaded',
      progress: null,
      isRead: existing?.isRead ?? false
    })
  }
  for (const item of queue) {
    const existing = byId.get(item.chapter.id)
    const state: DownloadChapterState =
      item.state === 'DOWNLOADING'
        ? 'downloading'
        : item.state === 'ERROR'
          ? 'failed'
          : item.state === 'QUEUED'
            ? 'queued'
            : 'downloaded'
    put({
      id: item.chapter.id,
      name: existing?.name ?? item.chapter.name,
      chapterNumber: existing?.chapterNumber ?? item.chapter.chapterNumber,
      state,
      progress: state === 'downloading' ? Math.round(item.progress) : null,
      isRead: existing?.isRead ?? false
    })
  }

  return [...byId.values()].sort(
    (a, b) =>
      (a.chapterNumber ?? Number.MAX_SAFE_INTEGER) - (b.chapterNumber ?? Number.MAX_SAFE_INTEGER) ||
      a.name.localeCompare(b.name)
  )
}

/**
 * One chapter's download state for a list that is not the Downloads screen.
 *
 * The queue is the newest fact — the catalogue's `isDownloaded` only changes when the chapter list
 * is refetched — so it wins; then anything stored; then the catalogue's own flag.
 */
export function chapterDownloadState(
  isDownloaded: boolean,
  queueState: string | null,
  isStored = false
): DownloadChapterState {
  if (queueState === 'DOWNLOADING') return 'downloading'
  if (queueState === 'QUEUED') return 'queued'
  if (queueState === 'ERROR') return 'failed'
  if (isDownloaded || isStored || queueState === 'FINISHED') return 'downloaded'
  return 'available'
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
