/**
 * Manga details cache (owner, 2026-12-15): downloaded titles must keep their
 * cover/author/status/description/chapters offline for the Downloads title
 * page and search surfaces.
 */
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import type { MangaDetails } from '@shared/discovery.js'
import { runMigrations } from './migrations.js'
import { createDetailsCache } from './detailsCache.js'

function fixture(title: string): MangaDetails {
  return {
    manga: {
      id: 7,
      title,
      thumbnailUrl: 'cover.jpg',
      description: 'A description',
      author: 'An Author',
      artist: null,
      status: 'ONGOING',
      genre: ['Drama'],
      inLibrary: true,
      unreadCount: 2,
      categories: [],
      source: {
        id: 'eu.kanade.tachiyomi.source.local',
        name: 'Local source',
        displayName: 'Local source',
        lang: 'en',
        contentWarning: 'NONE',
        homeUrl: null
      }
    },
    chapters: [{ id: 70, name: 'Chapter 1', number: 1 }]
  } as unknown as MangaDetails
}

describe('manga details cache', () => {
  it('round-trips put -> get and overwrites with the newest copy', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const cache = createDetailsCache(db)

    expect(cache.get(7)).toBeNull()
    cache.put(fixture('First'))
    expect(cache.get(7)?.manga.title).toBe('First')
    expect(cache.get(7)?.manga.source?.id).toBe('eu.kanade.tachiyomi.source.local')

    cache.put(fixture('Second'))
    expect(cache.get(7)?.manga.title).toBe('Second')
    expect(cache.get(999)).toBeNull()
    db.close()
  })

  it('tolerates a corrupt cached payload instead of throwing', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const cache = createDetailsCache(db)
    cache.put(fixture('Kept'))
    db.prepare('UPDATE manga_details_cache SET detailsJson = ? WHERE mangaId = 7').run('{not json')
    expect(cache.get(7)).toBeNull()
    db.close()
  })

  it('prunes titles that no longer have downloaded chapters (owner 2026-12-21)', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const cache = createDetailsCache(db)
    const other = fixture('Other')
    const second = { ...other, manga: { ...other.manga, id: 8 } } as MangaDetails
    cache.put(fixture('First'))
    cache.put(second)
    expect(cache.listIds().sort((a, b) => a - b)).toEqual([7, 8])

    cache.delete(7)
    expect(cache.get(7)).toBeNull()
    expect(cache.get(8)?.manga.title).toBe('Other')

    cache.put(fixture('First'))
    expect(cache.keepOnly(new Set([8]))).toBe(1)
    expect(cache.listIds()).toEqual([8])
    expect(cache.keepOnly(new Set([8]))).toBe(0)
    db.close()
  })
})
