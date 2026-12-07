import type { EngineClient } from '@main/engine/client'
import type { DownloadedChapter } from '@shared/download'

/**
 * FR-DL-09: what happens around a chapter without the reader knowing about it.
 *
 * Two triggers, both main-side: a chapter opening (queue the next N unread) and a chapter
 * becoming read (delete its files, keep only the newest N per title). Every action is opt-in
 * and the defaults are off, so a profile that never visits Settings behaves exactly as before.
 */

export interface SmartDownloadsSettings {
  readonly nextWhileReading: number
  readonly autoDeleteAfterRead: boolean
  readonly keepLastPerManga: number
}

export interface SmartReadOutcome {
  readonly deleted: number
  readonly pruned: number
  /** Deletions the engine refused (already gone, mid-write): reported, never hidden. */
  readonly failed: number
}

export type SmartQueueClient = Pick<
  EngineClient,
  'mangaWithChapters' | 'downloadStatus' | 'downloadedChapters' | 'enqueueDownloads'
>

export type SmartReadClient = Pick<EngineClient, 'downloadedChapters' | 'deleteDownloadedChapter'>

/**
 * The chapter and manga ids inside the event keys (`source:manga:chapter` / `source:manga`).
 * Split from the right: a source id is a package name today, but the key format should not
 * depend on a source never containing a colon.
 */
export function idsFromKeys(
  mangaKey: string | undefined,
  chapterKey: string | undefined
): { mangaId: number; chapterId: number } | null {
  if (mangaKey === undefined || chapterKey === undefined) return null
  const mangaPart = mangaKey.split(':').at(-1)
  const chapterPart = chapterKey.split(':').at(-1)
  const mangaId = Number(mangaPart)
  const chapterId = Number(chapterPart)
  if (!Number.isSafeInteger(mangaId) || mangaId <= 0) return null
  if (!Number.isSafeInteger(chapterId) || chapterId <= 0) return null
  return { mangaId, chapterId }
}

/** Reading order: numbered chapters ascending, unnumbered last, ties stable. */
function readingOrder<T extends { chapterNumber?: number | null }>(chapters: readonly T[]): T[] {
  return [...chapters].sort((a, b) => {
    const an = a.chapterNumber ?? null
    const bn = b.chapterNumber ?? null
    if (an === null && bn === null) return 0
    if (an === null) return 1
    if (bn === null) return -1
    return an - bn
  })
}

/**
 * FR-DL-09 (1): after `currentChapterId` opens, queue the next `count` unread chapters in
 * reading order. Already stored or already queued chapters are skipped, so the same chapter
 * opening twice never doubles the queue.
 */
export async function queueNextUnread(
  client: SmartQueueClient,
  mangaId: number,
  currentChapterId: number,
  count: number
): Promise<number> {
  if (count <= 0) return 0
  const { chapters } = await client.mangaWithChapters({
    mangaId,
    fetchManga: false,
    fetchChapters: false
  })
  const ordered = readingOrder(chapters)
  const currentIndex = ordered.findIndex((chapter) => chapter.id === currentChapterId)
  const after = currentIndex >= 0 ? ordered.slice(currentIndex + 1) : ordered

  const stored = new Set((await client.downloadedChapters()).chapters.map((c) => c.id))
  const queued = new Set((await client.downloadStatus()).queue.map((item) => item.chapter.id))

  const picked: number[] = []
  for (const chapter of after) {
    if (picked.length >= count) break
    if (chapter.isRead === true) continue
    if (stored.has(chapter.id) || queued.has(chapter.id)) continue
    picked.push(chapter.id)
  }
  if (picked.length > 0) await client.enqueueDownloads(picked)
  return picked.length
}

/**
 * FR-DL-09 (2)(3): a chapter (or a batch) just became read.
 *
 * Delete-after-read removes exactly the chapters in `chapterIds` that are stored. Keep-last-N
 * then prunes each title one of them belongs to, newest chapter number first; a chapter with no
 * number sorts as the oldest, so a numbered chapter is never dropped in favour of a special.
 * A 0 in either setting does nothing.
 */
export async function afterChaptersRead(
  client: SmartReadClient,
  chapterIds: readonly number[],
  settings: Pick<SmartDownloadsSettings, 'autoDeleteAfterRead' | 'keepLastPerManga'>
): Promise<SmartReadOutcome> {
  const outcome = { deleted: 0, pruned: 0, failed: 0 }
  if (!settings.autoDeleteAfterRead && settings.keepLastPerManga <= 0) return outcome
  if (chapterIds.length === 0) return outcome

  const ids = new Set(chapterIds)
  const stored = (await client.downloadedChapters()).chapters
  const removed = new Set<number>()

  if (settings.autoDeleteAfterRead) {
    for (const chapter of stored) {
      if (!ids.has(chapter.id)) continue
      try {
        await client.deleteDownloadedChapter(chapter.id)
        removed.add(chapter.id)
        outcome.deleted += 1
      } catch {
        outcome.failed += 1
      }
    }
  }

  if (settings.keepLastPerManga > 0) {
    const touched = new Set(
      stored.filter((chapter) => ids.has(chapter.id)).map((chapter) => chapter.manga.id)
    )
    const byManga = new Map<number, DownloadedChapter[]>()
    for (const chapter of stored) {
      if (removed.has(chapter.id)) continue
      const group = byManga.get(chapter.manga.id) ?? []
      group.push(chapter)
      byManga.set(chapter.manga.id, group)
    }
    const newestFirst = (a: DownloadedChapter, b: DownloadedChapter): number => {
      const an = a.chapterNumber ?? -Infinity
      const bn = b.chapterNumber ?? -Infinity
      return bn - an || b.id - a.id
    }
    for (const mangaId of touched) {
      const group = (byManga.get(mangaId) ?? []).slice().sort(newestFirst)
      for (const chapter of group.slice(settings.keepLastPerManga)) {
        try {
          await client.deleteDownloadedChapter(chapter.id)
          outcome.pruned += 1
        } catch {
          outcome.failed += 1
        }
      }
    }
  }

  return outcome
}