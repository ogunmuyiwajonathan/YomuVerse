/**
 * Stage 1b slice 2 tests: the SQLite schema and migration runner (SRS 5.3, FR-DATA-11).
 *
 * Real databases in a temp dir — no Electron, no real Data folder touched. The upgrade and
 * failure paths run against a synthetic two-step migration list, so the runner is tested
 * without inventing a v2 that the SRS does not define yet.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import {
  runMigrations,
  currentVersion,
  MIGRATIONS,
  EXPECTED_TABLES,
  CURRENT_SCHEMA_VERSION,
  type Migration
} from './migrations.js'
import { openDatabase, listTables, DB_FILE } from './index.js'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-db-'))
})

afterEach(async () => {
  // WAL leaves -wal/-shm beside the database; retry so a failed test that skipped its
  // close() does not turn into a confusing EBUSY instead of the real assertion.
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

describe('v1 schema', () => {
  it('applies cleanly to a fresh database and records the version', () => {
    const db = new Database(':memory:')
    const result = runMigrations(db)

    expect(result.from).toBe(0)
    expect(result.to).toBe(CURRENT_SCHEMA_VERSION)
    expect(result.applied).toHaveLength(MIGRATIONS.length)
    expect(currentVersion(db)).toBe(CURRENT_SCHEMA_VERSION)
    db.close()
  })

  it('creates every table the SRS lists', () => {
    const db = new Database(':memory:')
    runMigrations(db)

    const tables = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .all() as { name: string }[]
    ).map((r) => r.name)

    for (const expected of EXPECTED_TABLES) expect(tables).toContain(expected)
    db.close()
  })

  it('creates the indexes the SRS lists', () => {
    const db = new Database(':memory:')
    runMigrations(db)

    const indexes = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'")
        .all() as { name: string }[]
    ).map((r) => r.name)

    expect(indexes).toEqual(
      expect.arrayContaining(['idx_bookmarks_manga', 'idx_events_ts', 'idx_events_manga'])
    )
    db.close()
  })

  it('accepts rows in each table', () => {
    const db = new Database(':memory:')
    runMigrations(db)

    db.prepare('INSERT INTO favourites (manga_key, title, added_at) VALUES (?, ?, ?)').run(
      'm1',
      'Title',
      1
    )
    db.prepare(
      'INSERT INTO bookmarks (manga_key, chapter_key, page_index, created_at) VALUES (?, ?, ?, ?)'
    ).run('m1', 'c1', 3, 1)
    db.prepare(
      'INSERT INTO reader_prefs (manga_key, mode, direction, updated_at) VALUES (?, ?, ?, ?)'
    ).run('m1', 'webtoon', 'rtl', 1)
    db.prepare('INSERT INTO events (ts, type, manga_key) VALUES (?, ?, ?)').run(1, 'chapter_opened', 'm1')
    db.prepare('INSERT INTO reading_time (day, manga_key, seconds) VALUES (?, ?, ?)').run(
      '2026-10-17',
      'm1',
      60
    )

    expect((db.prepare('SELECT COUNT(*) c FROM favourites').get() as { c: number }).c).toBe(1)
    expect((db.prepare('SELECT COUNT(*) c FROM bookmarks').get() as { c: number }).c).toBe(1)
    expect((db.prepare('SELECT COUNT(*) c FROM events').get() as { c: number }).c).toBe(1)
    db.close()
  })

  it('enforces the composite primary key on reading_time', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    db.prepare('INSERT INTO reading_time (day, manga_key, seconds) VALUES (?, ?, ?)').run(
      '2026-10-17',
      'm1',
      60
    )
    expect(() =>
      db
        .prepare('INSERT INTO reading_time (day, manga_key, seconds) VALUES (?, ?, ?)')
        .run('2026-10-17', 'm1', 30)
    ).toThrow()
    db.close()
  })
})

describe('runMigrations', () => {
  it('is idempotent: a second run applies nothing', () => {
    const db = new Database(':memory:')
    runMigrations(db)
    const second = runMigrations(db)

    expect(second.applied).toEqual([])
    expect(second.from).toBe(second.to)
    db.close()
  })

  it('applies only the steps newer than the recorded version', () => {
    const db = new Database(':memory:')
    const steps: Migration[] = [
      { version: 1, name: 'one', statements: ['CREATE TABLE a (x INTEGER)'] },
      { version: 2, name: 'two', statements: ['CREATE TABLE b (x INTEGER)'] },
      { version: 3, name: 'three', statements: ['CREATE TABLE c (x INTEGER)'] }
    ]

    // Pretend v1 already ran, but without actually creating table `a`.
    db.exec('CREATE TABLE schema_version (version INTEGER NOT NULL, applied_at INTEGER NOT NULL)')
    db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (1, 0)').run()

    const result = runMigrations(db, { migrations: steps })

    expect(result.from).toBe(1)
    expect(result.applied).toEqual(['2-two', '3-three'])
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]
    ).map((r) => r.name)
    // v1 is not re-run, so its table is still absent.
    expect(tables).not.toContain('a')
    expect(tables).toContain('b')
    db.close()
  })

  it('rolls back a failing step and keeps a pre-migration copy', async () => {
    const db = new Database(join(dir, 'yomuverse.db'))
    const good: Migration[] = [{ version: 1, name: 'one', statements: ['CREATE TABLE a (x INTEGER)'] }]
    runMigrations(db, { migrations: good, backupDir: dir })

    const broken: Migration[] = [
      ...good,
      {
        version: 2,
        name: 'broken',
        // `CREATE TABLE` then invalid SQL: the transaction must undo both.
        statements: ['CREATE TABLE b (x INTEGER)', 'THIS IS NOT SQL']
      }
    ]

    expect(() => runMigrations(db, { migrations: broken, backupDir: dir })).toThrow(
      /migration 2 \("broken"\) failed/
    )

    // The failed step left nothing behind and the version did not move.
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]
    ).map((r) => r.name)
    expect(tables).not.toContain('b')
    expect(currentVersion(db)).toBe(1)

    const files = await readdir(dir)
    const backups = files.filter((f) => f.includes('pre-migration'))
    expect(backups.length).toBeGreaterThan(0)

    // The copy must be a real, readable database, not an empty file.
    const copy = new Database(join(dir, backups[backups.length - 1]))
    const copied = copy
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='a'")
      .all()
    expect(copied.length).toBe(1)
    copy.close()
    db.close()
  })

  it('names the failure and the copy in the error message', () => {
    const db = new Database(join(dir, 'yomuverse.db'))
    const steps: Migration[] = [
      { version: 1, name: 'one', statements: ['CREATE TABLE a (x INTEGER)'] }
    ]
    runMigrations(db, { migrations: steps, backupDir: dir })

    try {
      runMigrations(db, {
        migrations: [...steps, { version: 2, name: 'two', statements: ['NOPE'] }],
        backupDir: dir
      })
      throw new Error('should have thrown')
    } catch (error) {
      expect(String(error)).toContain('pre-migration copy')
      expect(String(error)).toContain('yomuverse.pre-migration')
    }
    db.close()
  })

  it('does not touch the backup for a fresh database', async () => {
    const db = new Database(join(dir, 'yomuverse.db'))
    runMigrations(db, { backupDir: dir })
    const files = await readdir(dir)
    expect(files.filter((f) => f.includes('pre-migration'))).toEqual([])
    db.close()
  })
})

describe('openDatabase', () => {
  it('creates the file in the data dir and reports the tables', async () => {
    const db = await openDatabase(dir)

    expect(listTables(db)).toEqual(expect.arrayContaining([...EXPECTED_TABLES]))
    const files = await readdir(dir)
    expect(files).toContain(DB_FILE)
    db.close()
  })

  it('turns WAL on', async () => {
    const db = await openDatabase(dir)
    const mode = db.pragma('journal_mode', { simple: true })
    expect(String(mode).toLowerCase()).toBe('wal')
    db.close()
  })

  it('is a no-op migration on reopen', async () => {
    const first = await openDatabase(dir)
    const tablesFirst = listTables(first)
    first.close()

    const second = await openDatabase(dir)
    expect(listTables(second)).toEqual(tablesFirst)
    expect(currentVersion(second)).toBe(CURRENT_SCHEMA_VERSION)
    second.close()
  })

  it('keeps data across reopen', async () => {
    const first = await openDatabase(dir)
    first
      .prepare('INSERT INTO favourites (manga_key, title, added_at) VALUES (?, ?, ?)')
      .run('m1', 'Kept', 1)
    first.close()

    const second = await openDatabase(dir)
    const row = second.prepare('SELECT title FROM favourites WHERE manga_key = ?').get('m1')
    expect(row).toEqual({ title: 'Kept' })
    second.close()
  })

  it('defaults to the real migration list', async () => {
    const db = await openDatabase(dir)
    expect(currentVersion(db)).toBe(CURRENT_SCHEMA_VERSION)
    expect(MIGRATIONS).toHaveLength(CURRENT_SCHEMA_VERSION)
    db.close()
  })
})
