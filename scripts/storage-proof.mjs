// scripts/storage-proof.mjs -- runtime proof for Stage 1b storage.
//
// Reads the database the RUNNING app created, using an independent connection, and records
// what is actually in the file: the tables and indexes from `sqlite_master`, the recorded
// schema version, and the pragmas that prove WAL is on. This is deliberately outside the app,
// so the evidence does not depend on the app's own code being correct.
import Database from 'better-sqlite3'
import { mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dataDir = process.env.YOMU_DATA_DIR
  ?? join(process.env.APPDATA ?? '', 'YomuVerse')
const dbFile = join(dataDir, 'yomuverse.db')
const out = process.env.YOMU_EVIDENCE ?? 'docs/evidence/storage'

if (!existsSync(dbFile)) {
  console.error(`no database at ${dbFile} - launch the app first`)
  process.exit(1)
}

const db = new Database(dbFile, { readonly: true, fileMustExist: true })

const objects = db
  .prepare("SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
  .all()
const tables = objects.filter((o) => o.type === 'table').map((o) => o.name)
const indexes = objects.filter((o) => o.type === 'index').map((o) => o.name)
const journalMode = db.pragma('journal_mode', { simple: true })
const schemaVersion = db.prepare('SELECT MAX(version) AS v FROM schema_version').get().v
const appliedAt = db.prepare('SELECT applied_at FROM schema_version ORDER BY version DESC LIMIT 1').get()

const report = {
  dbFile,
  sizeBytes: statSync(dbFile).size,
  walPresent: existsSync(`${dbFile}-wal`),
  journalMode: String(journalMode).toLowerCase(),
  schemaVersion,
  appliedAt: appliedAt?.applied_at ?? null,
  tables,
  indexes,
  sqliteVersion: db.prepare('SELECT sqlite_version() AS v').get().v
}

db.close()

mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'sqlite-proof.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))