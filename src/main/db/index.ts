/**
 * SQLite entry point (Stage 1b, SRS 5).
 *
 * `yomuverse.db` lives in the resolved Data folder, next to `settings.json`, so a backup or
 * a folder move carries everything (FR-DATA-06). Pure enough to test: it takes a directory,
 * never Electron's `app`.
 */

import { mkdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { runMigrations, type Migration } from './migrations.js'

export const DB_FILE = 'yomuverse.db'

export interface OpenDatabaseOptions {
  /** Override for tests; production uses MIGRATIONS. */
  readonly migrations?: readonly Migration[]
  /** Set false to skip the pre-migration copy. */
  readonly backup?: boolean
}

const WAL_SUFFIXES = ['-wal', '-shm']

async function removeWalSidecars(dataDir: string): Promise<void> {
  for (const suffix of WAL_SUFFIXES) {
    try {
      await unlink(join(dataDir, DB_FILE + suffix))
    } catch {
      // Ignore missing sidecars
    }
  }
}

/** Error messages that indicate WAL corruption and warrant a sidecar removal + retry. */
const WAL_CORRUPTION_ERRORS = [
  'database disk image is malformed',
  'file is not a database',
  'file is encrypted or is not a database',
  'database or disk is full',
  'I/O error'
]

function isWalCorruption(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return WAL_CORRUPTION_ERRORS.some((m) => message.toLowerCase().includes(m.toLowerCase()))
}

/**
 * Open (creating if needed) the database and bring it up to the current schema.
 *
 * WAL is on because the renderer never touches this file, but the sidecar, the logger and
 * later background update checks may; WAL keeps a reader from blocking a writer.
 *
 * If the WAL sidecars are corrupt (crash mid-write), the first open may fail. Remove the
 * sidecars and retry once — the main database file itself is intact in that case.
 */
export async function openDatabase(
  dataDir: string,
  options: OpenDatabaseOptions = {}
): Promise<Database.Database> {
  await mkdir(dataDir, { recursive: true })
  const dbPath = join(dataDir, DB_FILE)

  let db: Database.Database
  try {
    db = new Database(dbPath)
  } catch (error) {
    if (isWalCorruption(error)) {
      await removeWalSidecars(dataDir)
      db = new Database(dbPath)
    } else {
      throw error
    }
  }

  db.pragma('journal_mode = WAL')
  db.pragma('synchronous = NORMAL')
  db.pragma('foreign_keys = ON')
  // A busy timeout beats failing a write outright if a second handle is mid-transaction.
  db.pragma('busy_timeout = 5000')

  runMigrations(db, {
    migrations: options.migrations,
    backupDir: options.backup === false ? null : dataDir
  })

  return db
}

/** The tables actually present, sorted. Used by the startup log and by tests. */
export function listTables(db: Database.Database): string[] {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as { name: string }[]
  return rows.map((r) => r.name)
}