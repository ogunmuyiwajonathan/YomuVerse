import type Database from 'better-sqlite3'

import type { MangaDetails } from '@shared/discovery'

export interface DetailsCache {
  put(details: MangaDetails): void
  get(mangaId: number): MangaDetails | null
  /** Drop one title's cached details (used when its last downloaded chapter is removed). */
  delete(mangaId: number): void
  /** Every title id currently cached. */
  listIds(): number[]
  /**
   * Keep only the given titles (owner 2026-12-21: details offline is for downloaded titles only).
   * Returns how many rows were removed.
   */
  keepOnly(mangaIds: ReadonlySet<number>): number
}

/**
 * Last-known engine details per title (schema v8). Written only for titles that have at least one
 * stored downloaded chapter (owner 2026-12-21) and read back when the engine or source cannot
 * answer offline, so downloaded titles keep their metadata, chapter rows and covers.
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
  const deleteStmt = db.prepare('DELETE FROM manga_details_cache WHERE mangaId = ?')
  const listStmt = db.prepare('SELECT mangaId FROM manga_details_cache')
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
    },
    delete(mangaId: number): void {
      deleteStmt.run(mangaId)
    },
    listIds(): number[] {
      const rows = listStmt.all() as { mangaId: number }[]
      return rows.map((row) => row.mangaId)
    },
    keepOnly(mangaIds: ReadonlySet<number>): number {
      const ids = this.listIds()
      let removed = 0
      for (const id of ids) {
        if (mangaIds.has(id)) continue
        deleteStmt.run(id)
        removed += 1
      }
      return removed
    }
  }
}
