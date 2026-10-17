/**
 * Stage 1b tests: rotating logs, max N x maxBytes, in the Data folder.
 * Real files in a temp dir; the clock is injected so timestamps are deterministic.
 */
import { describe, expect, it, beforeEach } from 'vitest'
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRotatingLogger } from './logger.js'

const fixedNow = (): Date => new Date(2026, 9, 17, 12, 0, 0, 0)

describe('createRotatingLogger', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-log-'))
  })

  it('creates the Data folder when missing and writes a timestamped line', async () => {
    const nested = join(dir, 'logs')
    const logger = createRotatingLogger({ dir: nested, now: fixedNow })

    logger.info('engine ready on port 4571')

    expect(logger.file()).toBe(join(nested, 'app.log'))
    const text = await readFile(logger.file(), 'utf8')
    expect(text).toBe('2026-10-17 12:00:00.000 [INFO] engine ready on port 4571\n')
  })

  it('appends rather than truncating', async () => {
    const logger = createRotatingLogger({ dir, now: fixedNow })
    logger.info('first')
    logger.error('second')
    const lines = (await readFile(logger.file(), 'utf8')).trimEnd().split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('[ERROR] second')
  })

  it('rotates once the current file would exceed maxBytes', async () => {
    const logger = createRotatingLogger({ dir, maxBytes: 120, maxFiles: 5, now: fixedNow })
    for (let i = 1; i <= 6; i++) logger.info(`line ${i}`)

    const files = await readdir(dir)
    expect(files).toContain('app.log')
    expect(files).toContain('app.1.log')
    const rotatedText = await readFile(join(dir, 'app.1.log'), 'utf8')
    expect(rotatedText).toContain('line 1')
  })

  it('keeps at most maxFiles files and drops the oldest content', async () => {
    const logger = createRotatingLogger({ dir, maxBytes: 60, maxFiles: 3, now: fixedNow })
    for (let i = 1; i <= 30; i++) logger.info(`line ${i}`)

    const files = (await readdir(dir)).filter((f) => f.startsWith('app'))
    expect(files).toHaveLength(3)

    const all = (
      await Promise.all(files.map((f) => readFile(join(dir, f), 'utf8')))
    ).join('')
    expect(all).toContain('line 30') // newest survives
    expect(all).not.toContain('line 1\n') // oldest is gone
  })

  it('never throws when the target is unwritable', async () => {
    // A file where the logger expects a directory: every write fails, nothing may throw.
    const blocked = join(dir, 'blocked')
    await writeFile(blocked, 'not a directory', 'utf8')
    const logger = createRotatingLogger({ dir: blocked, now: fixedNow })

    expect(() => logger.info('still fine')).not.toThrow()
    expect(logger.files()).toEqual([])

    await rm(dir, { recursive: true, force: true })
  })
})
