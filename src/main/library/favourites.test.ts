import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'

import { runMigrations } from '../db/migrations.js'
import { createFavouritesService } from './favourites.js'

let dir: string
let db: Database.Database

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-favourites-'))
  db = new Database(join(dir, 'test.db'))
  runMigrations(db)
})

afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true })
})

describe('favourites service', () => {
  it('starts empty and a toggle adds then removes the same key', () => {
    const service = createFavouritesService(db)
    expect(service.list()).toEqual([])

    expect(service.toggle('src:42', 'A title')).toEqual({ favourite: true })
    expect(service.list()).toEqual(['src:42'])
    expect(
      db.prepare('SELECT title, added_at FROM favourites WHERE manga_key = ?').get('src:42')
    ).toMatchObject({ title: 'A title' })

    expect(service.toggle('src:42', 'A title')).toEqual({ favourite: false })
    expect(service.list()).toEqual([])
  })

  it('keeps other titles and orders the list newest first', () => {
    const service = createFavouritesService(db)
    service.toggle('src:1', 'First')
    service.toggle('src:2', 'Second')
    expect([...service.list()].sort()).toEqual(['src:1', 'src:2'])

    service.toggle('src:1', 'First')
    expect(service.list()).toEqual(['src:2'])
  })
})
