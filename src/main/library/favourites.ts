import type Database from 'better-sqlite3'

/**
 * FR-DET-03 / Stage 4 Done-when: the Favourites heart.
 *
 * The shelf is owned by the engine, so a favourite cannot be an engine category: it would be
 * rewritten on the next sync. This small table is local, keyed by the same `source:manga` string
 * progress and events use, and the Library filter reads the keys back from it.
 */
export interface FavouriteToggle {
  readonly favourite: boolean
}

export interface FavouritesService {
  list(): readonly string[]
  toggle(mangaKey: string, title: string): FavouriteToggle
}

export function createFavouritesService(db: Database.Database): FavouritesService {
  const listRows = db.prepare('SELECT manga_key AS key FROM favourites ORDER BY added_at DESC, manga_key')
  const find = db.prepare('SELECT manga_key AS key FROM favourites WHERE manga_key = ?')
  const add = db.prepare('INSERT INTO favourites (manga_key, title, added_at) VALUES (?, ?, ?)')
  const remove = db.prepare('DELETE FROM favourites WHERE manga_key = ?')

  return {
    list() {
      return (listRows.all() as { key: string }[]).map((row) => row.key)
    },
    toggle(mangaKey, title) {
      const exists = find.get(mangaKey) !== undefined
      if (exists) remove.run(mangaKey)
      else add.run(mangaKey, title, Date.now())
      return { favourite: !exists }
    }
  }
}
