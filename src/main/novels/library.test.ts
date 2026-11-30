/**
 * Novel library flag (schema v5) — following is separate from having files.
 *
 * Owner spec 2026-11-27: "A novel in the library is something you follow… a novel can be in
 * both, either, or neither." Removing a novel from the library must therefore keep the row, its
 * chapters and its history, so the same book stays readable from Downloads and re-adding it is
 * one click rather than a re-import.
 *
 * Real SQLite in :memory:, synthetic fixtures only.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { MIGRATIONS, runMigrations } from '../db/migrations.js'
import { createNovelService } from './service'

let dir: string
let db: Database.Database
let service: ReturnType<typeof createNovelService>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-lib-'))
  db = new Database(':memory:')
  runMigrations(db)
  service = createNovelService({ db, novelsDir: dir })
})

afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

function addNovel(title: string, sourceHash: string | null = null): number {
  const result = service.createNovel({
    source: 'local',
    title,
    author: null,
    thumbnail: null,
    status: 'UNKNOWN',
    categoryIds: '',
    sourceHash,
    addedAt: Date.now(),
    updatedAt: Date.now()
  })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.id
}

function addChapter(novelId: number, number: number): number {
  const result = service.createChapter(novelId, {
    number,
    title: `Chapter ${number}`,
    path: join(dir, `chapter-${number}.html`),
    wordCount: 1200,
    updatedAt: Date.now()
  })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.id
}

function markRead(novelId: number, chapterId: number): void {
  const result = service.setHistory({
    novelId,
    chapterId,
    ratio: 0.5,
    paragraphIndex: 4,
    updatedAt: new Date().toISOString(),
    finished: false
  })
  if (!result.ok) throw new Error(result.error.message)
}

describe('novels.inLibrary — schema v5', () => {
  it('marks a new novel as followed', () => {
    const id = addNovel('Followed by default')
    const entry = service.getNovel(id)
    expect(entry?.inLibrary).toBe(true)
  })

  it('defaults existing v4 rows to followed when the migration runs', () => {
    // Stand up a database at v4 only, write a row the way the old code did, then upgrade.
    const old = new Database(':memory:')
    runMigrations(old, { migrations: MIGRATIONS.filter((m) => m.version <= 4) })
    old
      .prepare(
        `INSERT INTO novels (source, title, author, thumbnail, status, categoryIds, source_hash, addedAt, updatedAt)
         VALUES ('local', 'Already on the shelf', NULL, NULL, 'UNKNOWN', '', NULL, ?, ?)`
      )
      .run(Date.now(), Date.now())
    const upgraded = runMigrations(old)
    // The list grows (v6 arrived for screenshots after this test was written), so assert the
    // upgrade ran to the end of it rather than hard-coding one version number.
    expect(upgraded.to).toBe(MIGRATIONS[MIGRATIONS.length - 1]?.version)
    const row = old.prepare('SELECT inLibrary FROM novels').get() as { inLibrary: number }
    expect(row.inLibrary).toBe(1)
    old.close()
  })

  it('stops listing a removed novel on the shelf but keeps it in the full list', () => {
    const kept = addNovel('Stays')
    const removed = addNovel('Removed')

    const result = service.setNovelInLibrary(removed, false)
    if (!result.ok) throw new Error(result.error.message)
    expect(result.data.inLibrary).toBe(false)

    const shelf = service.listNovels({ inLibraryOnly: true }).map((row) => row.id)
    expect(shelf).toEqual([kept])
    const all = service.listNovels().map((row) => row.id)
    expect(all).toEqual(expect.arrayContaining([kept, removed]))
  })

  it('keeps chapters and reading history through a removal', () => {
    const id = addNovel('Readable after removal')
    const chapter = addChapter(id, 1)
    addChapter(id, 2)
    markRead(id, chapter)

    const removed = service.setNovelInLibrary(id, false)
    if (!removed.ok) throw new Error(removed.error.message)

    expect(service.listChapters(id)).toHaveLength(2)
    const history = service.listHistory(id)
    expect(history).toHaveLength(1)
    expect(history[0]?.chapterId).toBe(chapter)
    expect(history[0]?.ratio).toBeCloseTo(0.5)
  })

  it('puts a removed novel back on the shelf without losing anything', () => {
    const id = addNovel('Comes back')
    addChapter(id, 1)
    service.setNovelInLibrary(id, false)

    const restored = service.setNovelInLibrary(id, true)
    if (!restored.ok) throw new Error(restored.error.message)
    expect(restored.data.inLibrary).toBe(true)
    expect(service.listNovels({ inLibraryOnly: true }).map((row) => row.id)).toEqual([id])
    expect(service.listChapters(id)).toHaveLength(1)
  })

  it('is idempotent — removing twice keeps one row and the same answer', () => {
    const id = addNovel('Twice')
    expect(service.setNovelInLibrary(id, false).ok).toBe(true)
    const again = service.setNovelInLibrary(id, false)
    if (!again.ok) throw new Error(again.error.message)
    expect(again.data.inLibrary).toBe(false)
    expect(db.prepare('SELECT COUNT(*) AS n FROM novels').get()).toEqual({ n: 1 })
  })

  it('answers not_found for a novel that is gone', () => {
    const result = service.setNovelInLibrary(9999, false)
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('expected a failure')
    expect(result.error.kind).toBe('not_found')
  })

  it('still dedupes a removed novel by source hash', () => {
    const id = addNovel('Removed but on disk', 'hash-abc')
    service.setNovelInLibrary(id, false)

    // A re-import of the same bytes must land on the existing row, not a second copy.
    const found = service.findBySourceHash('hash-abc')
    expect(found?.id).toBe(id)
    expect(found?.inLibrary).toBe(false)
  })
})
