/**
 * Backup and restore of the app's own state (FR-DATA-06/07/09, FR-DATA-13).
 *
 * One archive holds everything a move or a disaster needs: the engine's own backup zip,
 * `yomuverse.db` and `settings.json`, wrapped with a manifest. Downloads, caches and cover
 * files are deliberately excluded — they are regenerable, and the SRS says so out loud; the
 * manifest echoes the exclusion list so the UI can repeat it honestly.
 *
 * `data-location.json` (D-07) is never part of an archive and is never written from one: the
 * restore target is *this* app's current data folder, so the location marker simply keeps
 * pointing at it. A foreign archive that happens to carry the file is ignored entry-by-entry —
 * only the four known names are ever read out of a ZIP.
 *
 * Restore is transactional (ROADMAP item 2): the incoming archive is fully validated and
 * staged before anything is touched, current files are moved aside rather than deleted, and a
 * rollback handle is returned so the caller can undo the swap if the engine half fails after
 * the file half succeeded. Every write goes through a temp name + rename.
 *
 * Pruning keeps two independent budgets (FR-DATA-08 + FR-DATA-13): the manual history keeps
 * `settings.storage.keepBackups` (default 5) copies, while automatic copies (scheduled and
 * pre-restore) always keep the newest 3 regardless of that setting.
 */

import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { execFileSync } from 'node:child_process'

import { ZipFormatError, createZip, readZip } from './zip'

export const MANIFEST_ENTRY = 'manifest.json'
export const ENGINE_BACKUP_ENTRY = 'engine-backup.zip'
export const DB_ENTRY = 'yomuverse.db'
export const SETTINGS_ENTRY = 'settings.json'

/** Minimum free bytes required before writing a backup archive, plus headroom. */
export const MIN_BACKUP_FREE_BYTES = 50 * 1024 * 1024

/** Check that `dir` has enough free space for `requiredBytes`. Throws BackupError if not. */
export function checkDiskSpace(dir: string, requiredBytes: number): void {
  const root =
    process.platform === 'win32' ? join(dir.slice(0, 3), '\\') : dir
  try {
    let freeBytes: number
    if (process.platform === 'win32') {
      // fsutil volume diskfree C:\
      const output = execFileSync('fsutil', ['volume', 'diskfree', root], {
        encoding: 'utf8'
      })
      const match = output.match(/free bytes\s*:\s*([\d,]+)/i)
      if (!match) throw new Error('could not parse fsutil output')
      freeBytes = Number(match[1].replace(/,/g, ''))
    } else {
      // df -B1 <path>
      const output = execFileSync('df', ['-B1', root], { encoding: 'utf8' })
      const lines = output.trim().split(/\r?\n/u)
      const parts = lines[lines.length - 1].split(/\s+/)
      freeBytes = Number(parts[3])
    }
    if (freeBytes < requiredBytes) {
      throw new BackupError(
        `insufficient disk space: need ${requiredBytes} bytes, have ${freeBytes} bytes`
      )
    }
  } catch (error) {
    if (error instanceof BackupError) throw error
    // If we cannot query disk space, do not block the backup; writeFile will fail with
    // ENOSPC if the disk is truly full.
  }
}

/** D-07: regenerated from the chosen destination on restore, never copied from an archive. */
export const LOCATION_ENTRY = 'data-location.json'

/** Automatic copies (scheduled + pre-restore) keep this many, whatever `keepBackups` says. */
export const AUTOMATIC_KEEP = 3
export const DEFAULT_MANUAL_KEEP = 5

export const BACKUP_FORMAT_VERSION = 1

export type BackupKind = 'manual' | 'auto' | 'prerestore'

export class BackupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackupError'
  }
}

export interface BackupManifest {
  readonly formatVersion: number
  readonly createdAt: string
  readonly appVersion: string
  readonly kind: BackupKind
  /** What was deliberately left out; the UI shows this so "backup" never over-promises. */
  readonly excluded: readonly string[]
}

export interface BackupRecord {
  /** File name only — what the history list shows and the delete/restore calls take. */
  readonly file: string
  readonly path: string
  readonly bytes: number
  readonly createdAt: Date
  readonly kind: BackupKind
}

/** `yomuverse-YYYYMMDD-HHMMSS-<kind>.zip` — sortable by name, kind readable without opening. */
const OWNED_FILE = /^yomuverse-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(manual|auto|prerestore)\.zip$/

function ownFileParts(file: string): { createdAt: Date; kind: BackupKind } | null {
  const match = OWNED_FILE.exec(basename(file))
  if (match === null) return null
  const [, y, mo, d, h, mi, s, kind] = match
  const createdAt = new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s)
  )
  if (Number.isNaN(createdAt.getTime())) return null
  return { createdAt, kind: kind as BackupKind }
}

function stamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  )
}

function excludedList(): string[] {
  // Regenerable on purpose: re-downloadable library data, not the user's own state.
  return ['downloads/', 'covers/', 'cache/', LOCATION_ENTRY]
}

export function backupFileName(kind: BackupKind, now: Date): string {
  return `yomuverse-${stamp(now)}-${kind}.zip`
}

/**
 * Write one archive and prune both budgets. `engineZip` is the engine's own backup file as
 * returned by its `createBackup` mutation; `dbBytes` must be a consistent snapshot taken while
 * the database was still open (better-sqlite3's online backup API), never a raw file copy of a
 * live WAL database.
 */
export async function createBackup(input: {
  readonly dir: string
  readonly kind: BackupKind
  readonly appVersion: string
  readonly engineZip: Buffer
  readonly dbBytes: Buffer
  readonly settingsBytes: Buffer
  readonly now?: Date
  readonly keepManual?: number
}): Promise<BackupRecord> {
  const now = input.now ?? new Date()
  const manifest: BackupManifest = {
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: now.toISOString(),
    appVersion: input.appVersion,
    kind: input.kind,
    excluded: excludedList()
  }

  const archive = createZip(
    [
      { name: MANIFEST_ENTRY, data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8') },
      { name: ENGINE_BACKUP_ENTRY, data: input.engineZip },
      { name: DB_ENTRY, data: input.dbBytes },
      { name: SETTINGS_ENTRY, data: input.settingsBytes }
    ],
    now
  )

  // Fail fast if the disk cannot hold the archive, before touching the file system.
  checkDiskSpace(input.dir, archive.length + MIN_BACKUP_FREE_BYTES)

  await mkdir(input.dir, { recursive: true })
  const file = backupFileName(input.kind, now)
  const path = join(input.dir, file)
  const temp = `${path}.tmp`
  await writeFile(temp, archive)
  await rename(temp, path)

  const record: BackupRecord = {
    file,
    path,
    bytes: archive.length,
    createdAt: now,
    kind: input.kind
  }

  await pruneBackups({
    dir: input.dir,
    keepManual: input.keepManual ?? DEFAULT_MANUAL_KEEP
  })
  return record
}

/**
 * Drop everything past both budgets. Manual copies keep `keepManual`; automatic copies
 * (scheduled + pre-restore) keep `AUTOMATIC_KEEP` — FR-DATA-13's "regardless of the manual
 * history setting". A file this module does not recognise is never touched.
 */
export async function pruneBackups(input: {
  readonly dir: string
  readonly keepManual?: number
  readonly now?: Date
}): Promise<readonly string[]> {
  const keepManual = input.keepManual ?? DEFAULT_MANUAL_KEEP
  const records = await listBackups(input.dir)
  const deleted: string[] = []

  const manual = records.filter((record) => record.kind === 'manual')
  const automatic = records.filter((record) => record.kind !== 'manual')

  const drop = async (record: BackupRecord): Promise<void> => {
    await rm(record.path, { force: true })
    deleted.push(record.file)
  }

  for (const record of manual.slice(Math.max(0, keepManual))) await drop(record)
  for (const record of automatic.slice(AUTOMATIC_KEEP)) await drop(record)
  return deleted
}

/** Newest first. Files that do not match this app's own pattern are ignored, not adopted. */
export async function listBackups(dir: string): Promise<readonly BackupRecord[]> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return [] // A folder that has never held a backup is an empty history, not an error.
  }

  const records: BackupRecord[] = []
  for (const file of names) {
    const parts = ownFileParts(file)
    if (parts === null) continue
    const path = join(dir, file)
    try {
      const info = await stat(path)
      if (!info.isFile()) continue
      records.push({ file, path, bytes: info.size, createdAt: parts.createdAt, kind: parts.kind })
    } catch {
      continue // Vanished between readdir and stat.
    }
  }
  records.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  return records
}

/** Delete one owned file. A name that is not one of ours (or tries to climb out) is refused. */
export async function deleteBackup(dir: string, file: string): Promise<void> {
  if (ownFileParts(file) === null || file !== basename(file)) {
    throw new BackupError('not a backup from this app')
  }
  await rm(join(dir, file), { force: true })
}

/** Resolved backup folder: the user's choice, else `<dataDir>/backups`. */
export function resolveBackupDir(dataDir: string, configured: string | null): string {
  return configured !== null && configured.trim() !== '' ? configured : join(dataDir, 'backups')
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

export interface RestorePlan {
  readonly manifest: BackupManifest
  readonly engineZip: Buffer
  readonly dbBytes: Buffer
  readonly settingsBytes: Buffer
}

/**
 * Read and fully validate an archive without touching the file system. Everything a restore
 * needs must be present before the first file is swapped — a half-recognised archive fails
 * here, while the current state is still exactly as it was.
 *
 * Only the four known entries are ever returned; `data-location.json` inside a foreign archive
 * is read by nobody (D-07).
 */
export function planRestore(archive: Buffer): RestorePlan {
  let entries: ReturnType<typeof readZip>
  try {
    entries = readZip(archive)
  } catch (error) {
    if (error instanceof ZipFormatError) {
      throw new BackupError(`this file is not a readable backup (${error.message})`)
    }
    throw error
  }

  const byName = new Map(entries.map((entry) => [entry.name, entry.data]))
  const manifestBytes = byName.get(MANIFEST_ENTRY)
  if (manifestBytes === undefined) throw new BackupError('backup has no manifest')

  let manifest: BackupManifest
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8')) as BackupManifest
  } catch {
    throw new BackupError('backup manifest is not readable')
  }
  if (manifest?.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new BackupError(
      `backup was made by a different version of the app (format ${String(manifest?.formatVersion)})`
    )
  }

  const require = (name: string): Buffer => {
    const bytes = byName.get(name)
    if (bytes === undefined) throw new BackupError(`backup is missing ${name}`)
    return bytes
  }

  return {
    manifest,
    engineZip: require(ENGINE_BACKUP_ENTRY),
    dbBytes: require(DB_ENTRY),
    settingsBytes: require(SETTINGS_ENTRY)
  }
}

/**
 * Write the validated payload into a fresh staging folder (same volume as the data folder, so
 * the later swaps are renames). The caller deletes the staging folder when done.
 */
export async function stageRestore(plan: RestorePlan, stagingDir: string): Promise<{
  readonly dbPath: string
  readonly settingsPath: string
  readonly engineZipPath: string
}> {
  await rm(stagingDir, { recursive: true, force: true })
  await mkdir(stagingDir, { recursive: true })
  const dbPath = join(stagingDir, DB_ENTRY)
  const settingsPath = join(stagingDir, SETTINGS_ENTRY)
  const engineZipPath = join(stagingDir, ENGINE_BACKUP_ENTRY)
  await writeFile(dbPath, plan.dbBytes)
  await writeFile(settingsPath, plan.settingsBytes)
  await writeFile(engineZipPath, plan.engineZip)
  return { dbPath, settingsPath, engineZipPath }
}

export interface AppSwap {
  /** Put the pre-restore files back. Used when the engine half fails after this half ran. */
  readonly rollback: () => Promise<void>
}

/**
 * Swap `yomuverse.db` and `settings.json` in place, transactionally.
 *
 * The database must already be closed by the caller: a WAL database whose `-wal`/`-shm`
 * sidecars outlive their main file would be re-adopted by the next open, so those are moved
 * aside with it. Current files are renamed to `*.pre-restore`, never deleted — rollback is
 * another rename. If any step fails, the steps already taken are undone before throwing.
 */
export async function swapAppFiles(input: {
  readonly dataDir: string
  readonly stagedDbPath: string
  readonly stagedSettingsPath: string
}): Promise<AppSwap> {
  const liveDb = join(input.dataDir, DB_ENTRY)
  const liveSettings = join(input.dataDir, SETTINGS_ENTRY)
  const asideDb = `${liveDb}.pre-restore`
  const asideSettings = `${liveSettings}.pre-restore`

  /** Captured by the rollback closure below; whether settings.json existed before the swap. */
  let hadSettings = true

  /**
   * Undo steps run in reverse and must be idempotent: two steps can target the same pair (the
   * move-aside and the move-in), so each one only acts while its aside copy still exists —
   * otherwise the second step would delete what the first just put back.
   */
  const restoreFrom = (aside: string, live: string) => async (): Promise<void> => {
    // No-op when the aside copy is already gone: an earlier undo step restored this pair, and
    // removing `live` here would delete exactly what that step just put back.
    const asideExists = await stat(aside).then(
      () => true,
      () => false
    )
    if (!asideExists) return
    await rm(live, { force: true })
    await rename(aside, live)
  }
  const undo: Array<() => Promise<void>> = []

  try {
    await rm(asideDb, { force: true })
    await rm(`${asideDb}-wal`, { force: true })
    await rm(`${asideDb}-shm`, { force: true })

    // Move the live database (and its sidecars, if the close left any) out of the way first,
    // so a failure here has not yet replaced anything.
    let hadDb = true
    await rename(liveDb, asideDb).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        hadDb = false // First restore into a fresh folder.
        return
      }
      throw error
    })
    if (hadDb) {
      await rename(`${liveDb}-wal`, `${asideDb}-wal`).catch(() => undefined)
      await rename(`${liveDb}-shm`, `${asideDb}-shm`).catch(() => undefined)
      undo.push(restoreFrom(asideDb, liveDb))
    }

    await rename(input.stagedDbPath, liveDb)
    undo.push(restoreFrom(asideDb, liveDb))

    await rename(liveSettings, asideSettings).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        hadSettings = false
        return
      }
      throw error
    })
    if (hadSettings) undo.push(restoreFrom(asideSettings, liveSettings))

    await rename(input.stagedSettingsPath, liveSettings)
    undo.push(restoreFrom(asideSettings, liveSettings))
  } catch (error) {
    for (const undoStep of undo.reverse()) {
      await undoStep().catch(() => undefined) // Best effort: the original error is the report.
    }
    throw error
  }

  return {
    rollback: async () => {
      await rm(liveDb, { force: true })
      await rm(`${liveDb}-wal`, { force: true })
      await rm(`${liveDb}-shm`, { force: true })
      // ENOENT means the swap started from a fresh folder with no database to put back.
      await rename(asideDb, liveDb).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
      })
      await rm(liveSettings, { force: true })
      if (hadSettings) {
        await rename(asideSettings, liveSettings).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error
        })
      }
    }
  }
}

/** Read the live settings file for an archive; absent means the app runs on defaults. */
export async function readSettingsBytes(dataDir: string): Promise<Buffer> {
  try {
    return await readFile(join(dataDir, SETTINGS_ENTRY))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return Buffer.from('{}\n', 'utf8')
    }
    throw error
  }
}
