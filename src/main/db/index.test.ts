/**
 * Tests for the SQLite entry point, including WAL corruption recovery (FR-DATA-11).
 *
 * Real databases in a temp dir — no Electron, no real Data folder touched.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

describe('openDatabase', () => {
  it('opens a fresh database and applies migrations', async () => {
    const db = await openDatabase(dir)
    expect(listTables(db)).toContain('schema_version')
    db.close()
  })

  it('reopens an existing database without error', async () => {
    const db1 = await openDatabase(dir)
    db1.close()
    const db2 = await openDatabase(dir)
    expect(listTables(db2)).toContain('schema_version')
    db2.close()
  })

  it('recovers from a corrupt WAL file by removing sidecars', async () => {
    // Create and close a normal database
    const db1 = await openDatabase(dir)
    db1.close()

    // Corrupt the WAL file by writing garbage to it
    const walPath = join(dir, DB_FILE + '-wal')
    await writeFile(walPath, Buffer.from('corrupted-wal-data'))

    // Opening should succeed after WAL sidecar removal
    const db2 = await openDatabase(dir)
    expect(listTables(db2)).toContain('schema_version')
    db2.close()
  })
})
