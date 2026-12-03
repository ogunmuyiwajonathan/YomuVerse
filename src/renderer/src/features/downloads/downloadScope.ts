/**
 * Per-manga scoping for the Downloads screen.
 *
 * The engine owns one global queue and one global downloader switch, so a control that acts on a
 * single manga cannot call `stopDownloader`: that would stop every title. The scoped pause takes
 * this manga's chapters out of the queue instead — the only per-chapter operation the engine
 * offers — and remembers them here, and the scoped start puts them back.
 *
 * The registry is module state on purpose: it survives moving between the list and a manga, and it
 * is gone after a restart, at which point those chapters simply read as "not downloaded" again.
 */
import type { DiscoveryResult } from '@shared/discovery'
import type { DownloadChapterRow, DownloadQueueItem } from '@shared/download'

export interface MangaQueueIds {
  /** `QUEUED` entries: waiting for the downloader, so the scoped clear may drop them. */
  readonly waiting: readonly number[]
  /** `DOWNLOADING` entries: in flight right now. */
  readonly downloading: readonly number[]
}

/** This manga's chapter ids per queue state; `FINISHED` / `ERROR` are not waiting work. */
export function mangaQueueIds(
  queue: readonly DownloadQueueItem[],
  mangaId: number
): MangaQueueIds {
  const waiting: number[] = []
  const downloading: number[] = []
  for (const item of queue) {
    if (item.chapter.manga.id !== mangaId) continue
    if (item.state === 'DOWNLOADING') downloading.push(item.chapter.id)
    else if (item.state === 'QUEUED') waiting.push(item.chapter.id)
  }
  return { waiting, downloading }
}

const EMPTY: readonly number[] = Object.freeze([])
const pausedByManga = new Map<number, readonly number[]>()

/** Chapters of this manga that the scoped pause took out of the queue. */
export function pausedChapters(mangaId: number): readonly number[] {
  return pausedByManga.get(mangaId) ?? EMPTY
}

export function rememberPaused(mangaId: number, ids: readonly number[]): void {
  if (ids.length === 0) return
  const next = new Set(pausedChapters(mangaId))
  for (const id of ids) next.add(id)
  pausedByManga.set(mangaId, [...next])
}

/** Forget every paused chapter of this manga, or only `ids` when given. */
export function forgetPaused(mangaId: number, ids?: readonly number[]): void {
  if (ids === undefined) {
    pausedByManga.delete(mangaId)
    return
  }
  const drop = new Set(ids)
  const next = pausedChapters(mangaId).filter((id) => !drop.has(id))
  if (next.length === 0) pausedByManga.delete(mangaId)
  else pausedByManga.set(mangaId, next)
}

/** Tests only: the registry is session state, not a store. */
export function resetPausedRegistry(): void {
  pausedByManga.clear()
}

/** The engine calls a single-chapter action needs. Both download screens pass `window.api`. */
export interface ChapterQueueApi {
  readonly downloadsDequeue: (chapterId: number) => Promise<DiscoveryResult<void>>
  readonly downloadsEnqueue: (chapterId: number) => Promise<DiscoveryResult<void>>
  readonly downloadsReorder: (chapterId: number, to: number) => Promise<DiscoveryResult<void>>
}

export interface ChapterOpResult {
  readonly ok: boolean
  /** The engine's own wording, for the toast; absent when it worked. */
  readonly message?: string
}

/**
 * Pause one chapter: take it out of the queue and remember it, which is what makes the row read
 * "Paused" and gives Resume something to put back. The engine has no paused state of its own and
 * its downloader switch is global, so this is the only per-chapter pause that exists.
 *
 * The record is written only after the engine accepted the dequeue — a refused call leaves the
 * chapter queued and the row honest.
 */
export async function pauseChapter(
  api: ChapterQueueApi,
  mangaId: number,
  chapterId: number
): Promise<ChapterOpResult> {
  const result = await api.downloadsDequeue(chapterId)
  if (!result.ok) return { ok: false, message: result.error.message }
  rememberPaused(mangaId, [chapterId])
  return { ok: true }
}

/** Put a paused chapter back at the end of the queue, forgetting the paused record once it lands. */
export async function resumeChapter(
  api: ChapterQueueApi,
  mangaId: number,
  chapterId: number
): Promise<ChapterOpResult> {
  const result = await api.downloadsEnqueue(chapterId)
  if (!result.ok) return { ok: false, message: result.error.message }
  forgetPaused(mangaId, [chapterId])
  return { ok: true }
}

/** Move a queued chapter to the front, so it downloads next instead of after the backlog. */
export async function queueChapterFirst(
  api: ChapterQueueApi,
  chapterId: number
): Promise<ChapterOpResult> {
  const result = await api.downloadsReorder(chapterId, 0)
  if (!result.ok) return { ok: false, message: result.error.message }
  return { ok: true }
}

/**
 * Mark this manga's paused chapters on its rows.
 *
 * The engine has no paused state, so a paused chapter simply vanishes from the queue and would
 * otherwise read as "not downloaded" — the row would drop out of the list entirely. A row that is
 * queued, downloading or stored keeps that answer: the queue is the newer fact.
 */
export function applyPaused(
  rows: readonly DownloadChapterRow[],
  mangaId: number
): readonly DownloadChapterRow[] {
  const paused = new Set(pausedChapters(mangaId))
  if (paused.size === 0) return rows
  return rows.map((row) =>
    row.state === 'available' && paused.has(row.id) ? { ...row, state: 'paused' as const } : row
  )
}
