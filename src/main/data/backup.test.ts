import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  AUTOMATIC_KEEP,
  BACKUP_FORMAT_VERSION,
  BackupError,
  DB_ENTRY,
  ENGINE_BACKUP_ENTRY,
  LOCATION_ENTRY,
  MANIFEST_ENTRY,
  SETTINGS_ENTRY,
  createBackup,
  deleteBackup,
  listBackups,
  planRestore,
  pruneBackups,
  readSettingsBytes,
  resolveBackupDir,
  stageRestore,
  swapAppFiles
} from './backup'
import { createZip, readZip } from './zip'

const ENGINE_ZIP = Buffer.from('engine-backup-payload', 'utf8')
const DB_BYTES = Buffer.from('sqlite-format-placeholder', 'utf8')
const SETTINGS = Buffer.from('{"schemaVersion":1}\n', 'utf8')

let dirs: string[] = []

async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
  dirs = []
})

async function makeBackup(
  dir: string,
  overrides: Partial<Parameters<typeof createBackup>[0]> = {}
): Promise<Awaited<ReturnType<typeof createBackup>>> {
  return createBackup({
    dir,
    kind: 'manual',
    appVersion: '1.0.0',
    engineZip: ENGINE_ZIP,
    dbBytes: DB_BYTES,
    settingsBytes: SETTINGS,
    ...overrides
  })
}

describe('createBackup', () => {
  it('writes one archive holding manifest, engine backup, database and settings', async () => {
    const dir = await tempDir('yomu-backup-')
    const record = await makeBackup(dir)

    expect(record.file).toMatch(/^yomuverse-\d{8}-\d{6}-manual\.zip$/)
    expect(record.kind).toBe('manual')

    const entries = readZip(await readFile(record.path))
    const byName = new Map(entries.map((entry) => [entry.name, entry.data]))
    expect([...byName.keys()].sort()).toEqual(
      [DB_ENTRY, ENGINE_BACKUP_ENTRY, MANIFEST_ENTRY, SETTINGS_ENTRY].sort()
    )
    expect(byName.get(ENGINE_BACKUP_ENTRY)!.equals(ENGINE_ZIP)).toBe(true)
    expect(byName.get(DB_ENTRY)!.equals(DB_BYTES)).toBe(true)
    expect(byName.get(SETTINGS_ENTRY)!.equals(SETTINGS)).toBe(true)

    const manifest = JSON.parse(byName.get(MANIFEST_ENTRY)!.toString('utf8'))
    expect(manifest.formatVersion).toBe(BACKUP_FORMAT_VERSION)
    expect(manifest.kind).toBe('manual')
    // The exclusions are declared, so the UI can say what a backup does not contain.
    expect(manifest.excluded).toContain(LOCATION_ENTRY)
    expect(manifest.excluded).toContain('downloads/')
  })

  it('never puts data-location.json into the archive (D-07)', async () => {
    const dir = await tempDir('yomu-backup-')
    const record = await makeBackup(dir)
    const names = readZip(await readFile(record.path)).map((entry) => entry.name)
    expect(names).not.toContain(LOCATION_ENTRY)
  })

  it('prunes the manual history to keepBackups', async () => {
    const dir = await tempDir('yomu-backup-')
    for (let i = 0; i < 7; i++) {
      await makeBackup(dir, { now: new Date(2026, 10, 9, 10, i, 0) })
    }
    const records = await listBackups(dir)
    expect(records.length).toBe(5) // DEFAULT_MANUAL_KEEP
    // The survivors are the newest five, stamped 10:02..10:06.
    expect(records.map((record) => record.createdAt.getMinutes())).toEqual([6, 5, 4, 3, 2])
  })
})

describe('listBackups / pruneBackups / deleteBackup', () => {
  it('lists newest first with kind and byte size', async () => {
    const dir = await tempDir('yomu-backup-')
    await makeBackup(dir, { now: new Date(2026, 10, 9, 9, 0, 0) })
    await makeBackup(dir, { kind: 'auto', now: new Date(2026, 10, 9, 10, 0, 0) })
    await makeBackup(dir, { now: new Date(2026, 10, 9, 11, 0, 0) })

    const records = await listBackups(dir)
    expect(records.map((record) => record.kind)).toEqual(['manual', 'auto', 'manual'])
    expect(records[0].bytes).toBeGreaterThan(0)
    expect(records[0].createdAt.getHours()).toBe(11)
  })

  it('ignores files this app did not create', async () => {
    const dir = await tempDir('yomu-backup-')
    await writeFile(join(dir, 'someone-elses.zip'), 'not ours')
    await writeFile(join(dir, 'yomuverse-not-a-stamp-manual.zip'), 'malformed name')
    expect(await listBackups(dir)).toEqual([])
  })

  it('keeps manual and automatic budgets separate (FR-DATA-13)', async () => {
    const dir = await tempDir('yomu-backup-')
    for (let i = 0; i < 5; i++) {
      await makeBackup(dir, { now: new Date(2026, 10, 9, 8, i, 0) })
    }
    for (let i = 0; i < 5; i++) {
      await makeBackup(dir, { kind: 'auto', now: new Date(2026, 10, 9, 9, i, 0) })
    }
    // Creating the last auto already pruned: manual keeps 5, automatic keeps 3.
    const records = await listBackups(dir)
    expect(records.filter((record) => record.kind === 'manual').length).toBe(5)
    expect(records.filter((record) => record.kind !== 'manual').length).toBe(AUTOMATIC_KEEP)
    // The automatic survivors are the NEWEST three.
    const autoHours = records
      .filter((record) => record.kind !== 'manual')
      .map((record) => record.createdAt.getHours())
    expect(autoHours).toEqual([9, 9, 9])
    const autoMinutes = records
      .filter((record) => record.kind !== 'manual')
      .map((record) => record.createdAt.getMinutes())
    expect(autoMinutes).toEqual([4, 3, 2])
  })

  it('pruneBackups drops only what each budget exceeds, never a foreign file', async () => {
    const dir = await tempDir('yomu-backup-')
    for (let i = 0; i < 6; i++) {
      // keepManual is high during creation so the self-prune does not run: this test wants to
      // see the explicit prune handle the whole batch.
      await makeBackup(dir, { now: new Date(2026, 10, 9, 7, i, 0), keepManual: 99 })
    }
    expect((await listBackups(dir)).length).toBe(6)
    const foreign = join(dir, 'keepme.zip')
    await writeFile(foreign, 'x')

    const deleted = await pruneBackups({ dir, keepManual: 2 })
    expect(deleted.length).toBe(4) // 6 manual → 2 kept
    expect((await listBackups(dir)).length).toBe(2)
    await expect(stat(foreign)).resolves.toBeTruthy()
  })

  it('a small keepBackups does not shrink the automatic three', async () => {
    const dir = await tempDir('yomu-backup-')
    for (let i = 0; i < 3; i++) {
      await makeBackup(dir, { kind: 'auto', now: new Date(2026, 10, 9, 6, i, 0) })
    }
    await pruneBackups({ dir, keepManual: 1 })
    expect((await listBackups(dir)).filter((record) => record.kind === 'auto').length).toBe(3)
  })

  it('deleteBackup removes one owned file and refuses anything else', async () => {
    const dir = await tempDir('yomu-backup-')
    const record = await makeBackup(dir)
    await deleteBackup(dir, record.file)
    expect(await listBackups(dir)).toEqual([])

    await expect(deleteBackup(dir, '../settings.json')).rejects.toThrow(BackupError)
    await expect(deleteBackup(dir, 'not-ours.zip')).rejects.toThrow(/not a backup/)
    await expect(deleteBackup(join(dir, 'sub'), 'x.zip')).rejects.toThrow(BackupError)
  })

  it('resolveBackupDir prefers the configured folder and falls back under Data', () => {
    expect(resolveBackupDir('/data', null)).toBe(join('/data', 'backups'))
    expect(resolveBackupDir('/data', '  ')).toBe(join('/data', 'backups'))
    expect(resolveBackupDir('/data', 'D:\\backups-here')).toBe('D:\\backups-here')
  })

  it('readSettingsBytes returns defaults when settings.json does not exist yet', async () => {
    const dir = await tempDir('yomu-backup-')
    expect((await readSettingsBytes(dir)).toString('utf8')).toBe('{}\n')
    await writeFile(join(dir, SETTINGS_ENTRY), SETTINGS)
    expect((await readSettingsBytes(dir)).equals(SETTINGS)).toBe(true)
  })
})

describe('planRestore', () => {
  function manifest(overrides: Record<string, unknown> = {}) {
    return {
      formatVersion: BACKUP_FORMAT_VERSION,
      createdAt: '2026-11-09T10:00:00.000Z',
      appVersion: '1.0.0',
      kind: 'manual',
      excluded: [LOCATION_ENTRY],
      ...overrides
    }
  }

  it('reads a well-formed archive into a plan', () => {
    const archive = createZip([
      { name: MANIFEST_ENTRY, data: Buffer.from(JSON.stringify(manifest())) },
      { name: ENGINE_BACKUP_ENTRY, data: ENGINE_ZIP },
      { name: DB_ENTRY, data: DB_BYTES },
      { name: SETTINGS_ENTRY, data: SETTINGS }
    ])
    const plan = planRestore(archive)
    expect(plan.engineZip.equals(ENGINE_ZIP)).toBe(true)
    expect(plan.dbBytes.equals(DB_BYTES)).toBe(true)
    expect(plan.settingsBytes.equals(SETTINGS)).toBe(true)
    expect(plan.manifest.kind).toBe('manual')
  })

  it('refuses bytes that are not an archive', () => {
    expect(() => planRestore(Buffer.from('hello', 'utf8'))).toThrow(/not a readable backup/)
  })

  it('refuses an archive without a manifest', () => {
    const archive = createZip([
      { name: DB_ENTRY, data: DB_BYTES },
      { name: SETTINGS_ENTRY, data: SETTINGS },
      { name: ENGINE_BACKUP_ENTRY, data: ENGINE_ZIP }
    ])
    expect(() => planRestore(archive)).toThrow(/no manifest/)
  })

  it('refuses a manifest from another format version', () => {
    const archive = createZip([
      { name: MANIFEST_ENTRY, data: Buffer.from(JSON.stringify(manifest({ formatVersion: 99 }))) },
      { name: ENGINE_BACKUP_ENTRY, data: ENGINE_ZIP },
      { name: DB_ENTRY, data: DB_BYTES },
      { name: SETTINGS_ENTRY, data: SETTINGS }
    ])
    expect(() => planRestore(archive)).toThrow(/different version/)
  })

  it('refuses an archive that is missing the database', () => {
    const archive = createZip([
      { name: MANIFEST_ENTRY, data: Buffer.from(JSON.stringify(manifest())) },
      { name: ENGINE_BACKUP_ENTRY, data: ENGINE_ZIP },
      { name: SETTINGS_ENTRY, data: SETTINGS }
    ])
    expect(() => planRestore(archive)).toThrow(/missing yomuverse.db/)
  })

  it('reads past a data-location.json a foreign archive may carry (D-07)', () => {
    const archive = createZip([
      { name: MANIFEST_ENTRY, data: Buffer.from(JSON.stringify(manifest())) },
      { name: ENGINE_BACKUP_ENTRY, data: ENGINE_ZIP },
      { name: DB_ENTRY, data: DB_BYTES },
      { name: SETTINGS_ENTRY, data: SETTINGS },
      { name: LOCATION_ENTRY, data: Buffer.from('C:\\somewhere-else', 'utf8') }
    ])
    const plan = planRestore(archive)
    // The plan has no slot for it: nothing downstream can write it.
    expect(Object.keys(plan).sort()).toEqual(['dbBytes', 'engineZip', 'manifest', 'settingsBytes'])
  })
})

describe('stageRestore + swapAppFiles', () => {
  async function stagedPair(dataDir: string) {
    const staging = join(dataDir, '.restore-staging')
    const record = await makeBackup(dataDir)
    const plan = planRestore(await readFile(record.path))
    const staged = await stageRestore(plan, staging)
    return { record, plan, staged, staging }
  }

  it('stages all three files and leaves the live folder untouched', async () => {
    const dataDir = await tempDir('yomu-data-')
    await writeFile(join(dataDir, DB_ENTRY), Buffer.from('old-db', 'utf8'))
    await writeFile(join(dataDir, SETTINGS_ENTRY), Buffer.from('{"old":true}', 'utf8'))

    const { staged } = await stagedPair(dataDir)
    expect((await readFile(staged.dbPath)).toString('utf8')).toBe('sqlite-format-placeholder')
    expect((await readFile(join(dataDir, DB_ENTRY))).toString('utf8')).toBe('old-db')
  })

  it('swaps both files in and rollback puts the originals back', async () => {
    const dataDir = await tempDir('yomu-data-')
    const oldDb = Buffer.from('old-db', 'utf8')
    const oldSettings = Buffer.from('{"old":true}', 'utf8')
    await writeFile(join(dataDir, DB_ENTRY), oldDb)
    await writeFile(join(dataDir, SETTINGS_ENTRY), oldSettings)

    const { staged } = await stagedPair(dataDir)
    const swap = await swapAppFiles({
      dataDir,
      stagedDbPath: staged.dbPath,
      stagedSettingsPath: staged.settingsPath
    })

    expect((await readFile(join(dataDir, DB_ENTRY))).equals(DB_BYTES)).toBe(true)
    expect((await readFile(join(dataDir, SETTINGS_ENTRY))).equals(SETTINGS)).toBe(true)
    // The originals were moved aside, not thrown away.
    expect((await readFile(`${join(dataDir, DB_ENTRY)}.pre-restore`)).equals(oldDb)).toBe(true)

    await swap.rollback()
    expect((await readFile(join(dataDir, DB_ENTRY))).equals(oldDb)).toBe(true)
    expect((await readFile(join(dataDir, SETTINGS_ENTRY))).equals(oldSettings)).toBe(true)
  })

  it('restores into a folder with no settings.json and rolls back cleanly', async () => {
    const dataDir = await tempDir('yomu-data-')
    await writeFile(join(dataDir, DB_ENTRY), Buffer.from('old-db', 'utf8'))

    const { staged } = await stagedPair(dataDir)
    const swap = await swapAppFiles({
      dataDir,
      stagedDbPath: staged.dbPath,
      stagedSettingsPath: staged.settingsPath
    })
    expect(await readFile(join(dataDir, SETTINGS_ENTRY))).toBeTruthy()

    await swap.rollback()
    expect((await readFile(join(dataDir, DB_ENTRY))).toString('utf8')).toBe('old-db')
    // Settings did not exist before, so rollback must not invent one.
    await expect(stat(join(dataDir, SETTINGS_ENTRY))).rejects.toThrow()
  })

  it('moves WAL sidecars aside with the database', async () => {
    const dataDir = await tempDir('yomu-data-')
    await writeFile(join(dataDir, DB_ENTRY), Buffer.from('old-db', 'utf8'))
    await writeFile(join(dataDir, `${DB_ENTRY}-wal`), Buffer.from('wal', 'utf8'))
    await writeFile(join(dataDir, `${DB_ENTRY}-shm`), Buffer.from('shm', 'utf8'))

    const { staged } = await stagedPair(dataDir)
    await swapAppFiles({
      dataDir,
      stagedDbPath: staged.dbPath,
      stagedSettingsPath: staged.settingsPath
    })

    // The new database must not inherit the old database's WAL.
    await expect(stat(join(dataDir, `${DB_ENTRY}-wal`))).rejects.toThrow()
    await expect(stat(`${join(dataDir, DB_ENTRY)}.pre-restore-wal`)).resolves.toBeTruthy()
  })

  it('a failed swap leaves the original files in place', async () => {
    const dataDir = await tempDir('yomu-data-')
    const oldDb = Buffer.from('old-db', 'utf8')
    await writeFile(join(dataDir, DB_ENTRY), oldDb)
    await writeFile(join(dataDir, SETTINGS_ENTRY), Buffer.from('{"old":true}', 'utf8'))

    // Staged settings path points at nothing: the database swap will have happened already,
    // so the failure exercises the undo path after a partial swap.
    await expect(
      swapAppFiles({
        dataDir,
        stagedDbPath: join(dataDir, 'does-not-exist.db'),
        stagedSettingsPath: join(dataDir, 'nope.json')
      })
    ).rejects.toThrow()

    expect((await readFile(join(dataDir, DB_ENTRY))).equals(oldDb)).toBe(true)
    expect((await readFile(join(dataDir, SETTINGS_ENTRY))).toString('utf8')).toBe('{"old":true}')
    // The aside copy must have been consumed by the undo, not left dangling.
    await expect(stat(`${join(dataDir, DB_ENTRY)}.pre-restore`)).rejects.toThrow()
  })
})

describe('archive hygiene end to end', () => {
  it('a full create → plan → stage → swap round trip carries real bytes', async () => {
    const dataDir = await tempDir('yomu-data-')
    const backupDir = join(dataDir, 'backups')
    await mkdir(backupDir, { recursive: true })

    const engineZip = randomBytes(60_000) // Incompressible: exercises the store path too.
    const dbBytes = randomBytes(4096)
    const settingsBytes = Buffer.from('{"theme":"dark"}\n', 'utf8')
    await writeFile(join(dataDir, DB_ENTRY), Buffer.from('previous', 'utf8'))
    await writeFile(join(dataDir, SETTINGS_ENTRY), Buffer.from('{"theme":"light"}', 'utf8'))

    const record = await createBackup({
      dir: backupDir,
      kind: 'prerestore',
      appVersion: '1.0.0',
      engineZip,
      dbBytes,
      settingsBytes
    })

    const plan = planRestore(await readFile(record.path))
    expect(plan.engineZip.equals(engineZip)).toBe(true)
    expect(plan.dbBytes.equals(dbBytes)).toBe(true)

    const staged = await stageRestore(plan, join(dataDir, '.staging'))
    const swap = await swapAppFiles({
      dataDir,
      stagedDbPath: staged.dbPath,
      stagedSettingsPath: staged.settingsPath
    })
    expect((await readFile(join(dataDir, DB_ENTRY))).equals(dbBytes)).toBe(true)
    expect((await readFile(join(dataDir, SETTINGS_ENTRY))).equals(settingsBytes)).toBe(true)

    await swap.rollback()
    expect((await readFile(join(dataDir, DB_ENTRY))).toString('utf8')).toBe('previous')
    expect((await readFile(join(dataDir, SETTINGS_ENTRY))).toString('utf8')).toBe('{"theme":"light"}')

    // Nothing in the archive was data-location.json; the live folder still has no such file.
    const names = readZip(await readFile(record.path)).map((entry) => entry.name)
    expect(names).not.toContain(LOCATION_ENTRY)
  })
})
