/**
 * Schema migrations (Stage 1b / SRS 5.3, FR-DATA-11).
 *
 * The migration list is injected rather than hard-coded at the call site so the runner can
 * be tested against a synthetic two-step upgrade, including the failure path, without
 * inventing a fake v2 in the real schema.
 *
 * Contract (FR-DATA-11): migrations run on startup, a failed migration **aborts startup with
 * a clear message** and **keeps a pre-migration copy** of the database beside it. Nothing is
 * applied outside a transaction, so a half-applied migration cannot exist.
 */

import type { Database } from 'better-sqlite3'

export interface Migration {
  readonly version: number
  readonly name: string
  readonly statements: readonly string[]
}

/** SRS 5.3 verbatim. */
const SCHEMA_V1: readonly string[] = [
  // `IF NOT EXISTS` is not in the SRS text, but the runner creates `schema_version` itself in
  // order to read the current version. Without it the first migration always fails with
  // "table schema_version already exists".
  `CREATE TABLE IF NOT EXISTS schema_version (
     version    INTEGER NOT NULL,
     applied_at INTEGER NOT NULL
   )`,
  `CREATE TABLE favourites (
     manga_key TEXT PRIMARY KEY,
     title     TEXT,
     added_at  INTEGER NOT NULL
   )`,
  `CREATE TABLE bookmarks (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     manga_key   TEXT NOT NULL,
     chapter_key TEXT NOT NULL,
     page_index  INTEGER NOT NULL,
     note        TEXT,
     created_at  INTEGER NOT NULL
   )`,
  `CREATE INDEX idx_bookmarks_manga ON bookmarks(manga_key)`,
  `CREATE TABLE reader_prefs (
     manga_key        TEXT PRIMARY KEY,
     mode             TEXT,      -- 'webtoon' | 'horizontal' | 'paged'
     direction        TEXT,      -- 'ltr' | 'rtl'
     fit              TEXT,      -- 'width' | 'height' | 'original'
     zoom             REAL,
     autoscroll_speed INTEGER,   -- 1..10
     updated_at       INTEGER NOT NULL
   )`,
  `CREATE TABLE events (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     ts          INTEGER NOT NULL,
     type        TEXT NOT NULL,  -- see SRS 5.4
     manga_key   TEXT,
     chapter_key TEXT,
     page_index  INTEGER,
     payload     TEXT            -- small JSON, optional
   )`,
  `CREATE INDEX idx_events_ts ON events(ts)`,
  `CREATE INDEX idx_events_manga ON events(manga_key, ts)`,
  `CREATE TABLE reading_time (
     day       TEXT NOT NULL,    -- YYYY-MM-DD, local time
     manga_key TEXT NOT NULL,
     seconds   INTEGER NOT NULL,
     PRIMARY KEY (day, manga_key)
   )`
]

/** Stage A: novel tables, local-first and manga-independent. */
export const SCHEMA_V2: readonly string[] = [
  `CREATE TABLE novels (
     id          INTEGER PRIMARY KEY,
     source      TEXT NOT NULL,
     title       TEXT NOT NULL,
     author      TEXT,
     thumbnail   TEXT,
     status      TEXT,
     categoryIds TEXT,
     addedAt     INTEGER NOT NULL,
     updatedAt   INTEGER NOT NULL
   )`,
  `CREATE TABLE novel_chapters (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     novelId     INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
     number      INTEGER NOT NULL,
     title       TEXT,
     path        TEXT NOT NULL,
     wordCount   INTEGER,
     updatedAt   INTEGER NOT NULL
   )`,
  `CREATE INDEX idx_novel_chapters_novel ON novel_chapters(novelId)`,
  `CREATE TABLE novel_history (
     novelId    INTEGER NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
     chapterId  INTEGER NOT NULL,
     pageIndex  INTEGER NOT NULL DEFAULT 0,
     totalPages INTEGER NOT NULL DEFAULT 1,
     updatedAt  TEXT NOT NULL,
     finished   INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (novelId, chapterId)
   )`,
  `CREATE TABLE novel_categories (
     id    INTEGER PRIMARY KEY AUTOINCREMENT,
     name  TEXT NOT NULL,
     color TEXT
   )`,
  `CREATE TABLE novel_sources (
     id      TEXT PRIMARY KEY,
     name    TEXT NOT NULL,
     kind    TEXT NOT NULL,
     enabled INTEGER NOT NULL DEFAULT 1
   )`
]

/** v3: import dedupe — remember each imported file's SHA-256 (NOVEL.md open question 5).
 *  NULL for rows imported before v3, so they simply never match a hash lookup. */
export const SCHEMA_V3: readonly string[] = [
  'ALTER TABLE novels ADD COLUMN source_hash TEXT',
  'CREATE INDEX idx_novels_source_hash ON novels(source_hash)'
]

/** v4: reader position — a scroll ratio plus the first visible paragraph index
 *  (FR-NOV-07). `pageIndex`/`totalPages` stay for rows written before v4 and for
 *  the history screen's legacy fallback; the reader no longer writes them. */
export const SCHEMA_V4: readonly string[] = [
  'ALTER TABLE novel_history ADD COLUMN ratio REAL NOT NULL DEFAULT 0',
  'ALTER TABLE novel_history ADD COLUMN paragraphIndex INTEGER NOT NULL DEFAULT -1'
]

/** v5: following is separate from having files — `Remove from library` keeps the chapters and
 *  the download on disk, and the Novels Downloads tab keeps listing what is stored, so the
 *  novels row survives and only this flag drops (owner spec, 2026-11-27). Every row that
 *  exists today was added by following or importing, so the default is 1. */
export const SCHEMA_V5: readonly string[] = [
  'ALTER TABLE novels ADD COLUMN inLibrary INTEGER NOT NULL DEFAULT 1'
]

/** v6: local manga screenshots — page images captured in the reader, with no engine dependency. */
export const SCHEMA_V6: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS screenshots (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    mangaId       INTEGER,
    mangaTitle    TEXT NOT NULL,
    chapterId     INTEGER,
    chapterTitle  TEXT NOT NULL,
    pageNumber    INTEGER NOT NULL,
    sourceUrl     TEXT,
    filePath      TEXT NOT NULL,
    bytes         INTEGER NOT NULL,
    createdAt     INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_screenshots_created ON screenshots(createdAt DESC)'
]

/** v7: novel shelf favourites and a persisted manual card order. */
export const SCHEMA_V7: readonly string[] = [
  'ALTER TABLE novels ADD COLUMN favourite INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE novels ADD COLUMN sortOrder INTEGER NOT NULL DEFAULT 0',
  'CREATE INDEX IF NOT EXISTS idx_novels_sort_order ON novels(sortOrder)'
]

/** v8: offline manga-details cache — the last engine details per title, so downloaded
 *  titles (Downloads page, palette, search) render fully with no network (owner, 2026-12-15). */
export const SCHEMA_V8: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS manga_details_cache (
    mangaId     INTEGER PRIMARY KEY,
    sourceId    TEXT,
    detailsJson TEXT NOT NULL,
    updatedAt   INTEGER NOT NULL
  )`
]

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: 'initial schema', statements: SCHEMA_V1 },
  { version: 2, name: 'novels section', statements: SCHEMA_V2 },
  { version: 3, name: 'novel import dedupe', statements: SCHEMA_V3 },
  { version: 4, name: 'novel reader position', statements: SCHEMA_V4 },
  { version: 5, name: 'novel library flag', statements: SCHEMA_V5 },
  { version: 6, name: 'reader screenshots', statements: SCHEMA_V6 },
  { version: 7, name: 'novel favourites and shelf order', statements: SCHEMA_V7 },
  { version: 8, name: 'manga details cache', statements: SCHEMA_V8 }
]

export const CURRENT_SCHEMA_VERSION = 8

/** Every table the app expects to exist once migrations have run. */
export const EXPECTED_TABLES: readonly string[] = [
  'schema_version',
  'favourites',
  'bookmarks',
  'reader_prefs',
  'events',
  'reading_time',
  'novels',
  'novel_chapters',
  'novel_history',
  'novel_categories',
  'novel_sources',
  'screenshots',
  'manga_details_cache'
]

export interface RunMigrationsOptions {
  readonly migrations?: readonly Migration[]
  /**
   * Directory for the pre-migration copy. Omit (or pass null) to skip the copy, which is what
   * an in-memory database wants.
   */
  readonly backupDir?: string | null
}

export interface RunMigrationsResult {
  readonly from: number
  readonly to: number
  readonly applied: readonly string[]
  /** Absolute path of the pre-migration copy, when one was taken. */
  readonly backupPath: string | null
}

function ensureVersionTable(db: Database): void {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_version (
       version    INTEGER NOT NULL,
       applied_at INTEGER NOT NULL
     )`
  )
}

/** The highest applied version, or 0 for a database that has never been migrated. */
export function currentVersion(db: Database): number {
  ensureVersionTable(db)
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_version').get() as
    | { v: number | null }
    | undefined
  return row?.v ?? 0
}

/**
 * `VACUUM INTO` makes a consistent copy without stopping the database, and is atomic enough
 * for a backup taken moments before a migration. The path is quoted because it comes from
 * the user's chosen Data folder and may contain an apostrophe.
 */
function takeBackup(db: Database, dir: string, stamp: number): string {
  const file = `${dir}/yomuverse.pre-migration-${stamp}.db`
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`)
  return file
}

/**
 * Apply every migration newer than the recorded version, in ascending order.
 *
 * Throws with the failing version and name in the message. The caller is expected to abort
 * startup (FR-DATA-11); the pre-migration copy is left on disk for recovery.
 */
export function runMigrations(db: Database, options: RunMigrationsOptions = {}): RunMigrationsResult {
  const migrations = [...(options.migrations ?? MIGRATIONS)].sort((a, b) => a.version - b.version)
  const from = currentVersion(db)
  const pending = migrations.filter((m) => m.version > from)

  if (pending.length === 0) {
    return { from, to: from, applied: [], backupPath: null }
  }

  // Nothing existed to preserve on a fresh database, so only back up a real upgrade.
  let backupPath: string | null = null
  if (options.backupDir && from > 0) {
    backupPath = takeBackup(db, options.backupDir, Date.now())
  }

  const applied: string[] = []
  for (const migration of pending) {
    db.exec('BEGIN')
    try {
      for (const statement of migration.statements) db.exec(statement)
      db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').run(
        migration.version,
        Date.now()
      )
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(
        `YomuVerse database migration ${migration.version} ("${migration.name}") failed: ${reason}` +
          (backupPath ? `. A pre-migration copy was kept at ${backupPath}` : ''),
        { cause: error }
      )
    }
    applied.push(`${migration.version}-${migration.name}`)
  }

  return { from, to: pending[pending.length - 1].version, applied, backupPath }
}