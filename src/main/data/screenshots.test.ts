/** Screenshot storage tests: real SQLite in :memory:, files in a temp dir, no Electron. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'

import { runMigrations } from '../db/migrations.js'
import { createScreenshotService } from './screenshots'

let dir: string
let db: Database.Database
let service: ReturnType<typeof createScreenshotService>

const meta = {
  mangaId: 229,
  mangaTitle: 'Example',
  chapterId: 9601,
  chapterTitle: 'Chapter 1',
  pageNumber: 3,
  sourceUrl: 'https://example.invalid/manga/229'
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-shots-'))
  db = new Database(':memory:')
  runMigrations(db)
  service = createScreenshotService(db, dir)
})

afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

describe('screenshot service', () => {
  it('saves a page image and lists it newest first with a full file path', async () => {
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
    const saved = await service.save({ ...meta, bytes: png })
    expect(saved.bytes).toBe(png.byteLength)
    expect(saved.mangaTitle).toBe('Example')
    expect(saved.filePath.startsWith(dir)).toBe(true)
    expect(saved.filePath.endsWith('.png')).toBe(true)

    const second = await service.save({ ...meta, pageNumber: 4, bytes: png })
    const list = service.list()
    expect(list.map((row) => row.id)).toEqual([second.id, saved.id])
    expect(Buffer.from(await readFile(list[0]!.filePath)).equals(png)).toBe(true)
  })

  it('deletes the row and the image together', async () => {
    const saved = await service.save({ ...meta, bytes: Buffer.from([1, 2, 3]) })
    expect(await service.remove(saved.id)).toBe(true)
    expect(service.list()).toEqual([])
    expect(await service.remove(saved.id)).toBe(false)
  })

  it('refuses empty bytes', async () => {
    await expect(service.save({ ...meta, bytes: new Uint8Array(0) })).rejects.toThrow(
      'cannot be empty'
    )
  })

  it('keeps local book screenshots without a source url', async () => {
    const saved = await service.save({
      ...meta,
      mangaId: null,
      chapterId: null,
      sourceUrl: null,
      bytes: Buffer.from([9, 9, 9])
    })
    expect(saved.sourceUrl).toBeNull()
    expect(saved.mangaId).toBeNull()
  })
})
