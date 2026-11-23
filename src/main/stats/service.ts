import type Database from 'better-sqlite3'

import type { ReadingEventType, ReadingTimeRequest, StatsEventRequest } from '@shared/stats'

/**
 * FR-RDR-24 / FR-STAT-04: the two tables the schema has carried since v1 finally get a writer.
 *
 * This service is deliberately dumb: it inserts one event or adds seconds to one local day. The
 * incognito decision belongs at the IPC boundary (DAT-02), where the stored setting can be checked
 * even if a stale renderer calls the channel.
 */
export interface StatsService {
  recordEvent(request: StatsEventRequest): void
  addReadingTime(request: ReadingTimeRequest): void
}

export function createStatsService(db: Database.Database): StatsService {
  const insertEvent = db.prepare(
    `INSERT INTO events (ts, type, manga_key, chapter_key, page_index, payload)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
  const addSeconds = db.prepare(
    `INSERT INTO reading_time (day, manga_key, seconds) VALUES (?, ?, ?)
     ON CONFLICT(day, manga_key) DO UPDATE SET seconds = seconds + excluded.seconds`
  )

  return {
    recordEvent(request) {
      insertEvent.run(
        Date.now(),
        request.type,
        request.mangaKey ?? null,
        request.chapterKey ?? null,
        request.pageIndex ?? null,
        request.payload ?? null
      )
    },
    addReadingTime(request) {
      const seconds = Math.round(request.seconds)
      if (!Number.isFinite(seconds) || seconds <= 0) return
      addSeconds.run(request.day, request.mangaKey, seconds)
    }
  }
}

/** The SRS names the reader's two events; kept here so callers don't spell strings twice. */
export const CHAPTER_OPENED: ReadingEventType = 'chapter_opened'
export const CHAPTER_READ: ReadingEventType = 'chapter_read'
