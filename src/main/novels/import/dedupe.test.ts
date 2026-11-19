/**
 * Import dedupe (NOVEL.md open question 5): the same bytes must never create
 * a second library row — the second import reports the existing novel instead.
 *
 * Synthetic TXT fixtures written at test time only; no real books in the repo.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { runMigrations } from '../../db/migrations.js'
import { createNovelService } from '../service'
import { importNovelFile, type ImportProgressEvent } from './index'

const BOOK_ONE = `My Synthetic Novel

Chapter 1
The first chapter of a tiny synthetic book written for this test.

Chapter 2
The second chapter continues the made-up story with more words.
`

const BOOK_TWO = `Another Synthetic Novel

Chapter 1
Completely different bytes, so this file is not a duplicate at all.
`

let dir: string
let db: Database.Database
let service: ReturnType<typeof createNovelService>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-import-'))
  db = new Database(':memory:')
  runMigrations(db)
  service = createNovelService({ db, novelsDir: dir })
})

afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

describe('import dedupe', () => {
  it('re-importing the same file reports a duplicate and adds no row', async () => {
    const file = join(dir, 'book-one.txt')
    await writeFile(file, BOOK_ONE, 'utf8')

    const events: ImportProgressEvent[] = []
    const first = await importNovelFile(file, service, (event) => events.push(event))
    expect(first.wasDuplicate).toBe(false)
    expect(service.listNovels()).toHaveLength(1)

    const importsBefore = (await readdir(join(dir, 'imports'))).length
    const second = await importNovelFile(file, service, (event) => events.push(event))
    expect(second.wasDuplicate).toBe(true)
    expect(second.novelId).toBe(first.novelId)
    expect(second.title).toBe(first.title)
    expect(service.listNovels()).toHaveLength(1)
    // The duplicate path returns before parsing or copying anything.
    expect((await readdir(join(dir, 'imports'))).length).toBe(importsBefore)
    expect(
      events.some((event) => event.kind === 'file-done' && event.message === 'Already in your library')
    ).toBe(true)
  })

  it('different content still imports as its own novel', async () => {
    const one = join(dir, 'book-one.txt')
    const two = join(dir, 'book-two.txt')
    await writeFile(one, BOOK_ONE, 'utf8')
    await writeFile(two, BOOK_TWO, 'utf8')

    const first = await importNovelFile(one, service, () => {})
    const second = await importNovelFile(two, service, () => {})
    expect(first.wasDuplicate).toBe(false)
    expect(second.wasDuplicate).toBe(false)
    expect(second.novelId).not.toBe(first.novelId)
    expect(service.listNovels()).toHaveLength(2)
  })

  it('two identical files in one selection only land once', async () => {
    const a = join(dir, 'copy-a.txt')
    const b = join(dir, 'copy-b.txt')
    await writeFile(a, BOOK_ONE, 'utf8')
    await writeFile(b, BOOK_ONE, 'utf8')

    const first = await importNovelFile(a, service, () => {})
    const second = await importNovelFile(b, service, () => {})
    expect(first.wasDuplicate).toBe(false)
    expect(second.wasDuplicate).toBe(true)
    expect(second.novelId).toBe(first.novelId)
    expect(service.listNovels()).toHaveLength(1)
  })
})
