import type Database from 'better-sqlite3'

import type { MangaDetails } from '@shared/discovery'

export interface DetailsCache {
  put(details: MangaDetails): void
  get(mangaId: number): MangaDetails | null
}

/**
 * Last-known engine details per title (schema v8). Written whenever the engine
 * answers a details fetch; read back when it cannot (offline, engine down,
 * source unreachable), so downloaded titles still render their metadata,
 * chapter rows and covers without a network (owner, 2026-12-15).
 */
export function createDetailsCache(db: Database.Database): DetailsCache {
  const putStmt = db.prepare(
    `INSERT INTO manga_details_cache (mangaId, sourceId, detailsJson, updatedAt)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(mangaId) DO UPDATE SET
       sourceId = excluded.sourceId,
       detailsJson = excluded.detailsJson,
       updatedAt = excluded.updatedAt`
  )
  const getStmt = db.prepare('SELECT detailsJson FROM manga_details_cache WHERE mangaId = ?')
  return {
    put(details: MangaDetails): void {
      putStmt.run(details.manga.id, details.manga.source?.id ?? null, JSON.stringify(details), Date.now())
    },
    get(mangaId: number): MangaDetails | null {
      const row = getStmt.get(mangaId) as { detailsJson: string } | undefined
      if (row === undefined) return null
      try {
        return JSON.parse(row.detailsJson) as MangaDetails
      } catch {
        return null
      }
    }
  }
}
