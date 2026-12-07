/**
 * Stage 1b slice 1 tests: settings validation (SRS 5.5) + data-dir pointer + store I/O (DAT-03).
 * Pure filesystem tests in a temp dir — no Electron, no real userData touched.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateSettings, DEFAULT_SETTINGS } from './settings.js'
import {
  resolveAppDataDir,
  resolveDataDir,
  setDataDirBoundary,
  writeDataDir,
  createSettingsStore
} from './dataLocation.js'

describe('validateSettings', () => {
  it('accepts the full SRS 5.5 shape unchanged', () => {
    const input = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as unknown
    expect(validateSettings(input)).toEqual(DEFAULT_SETTINGS)
  })

  it('returns defaults for non-objects', () => {
    for (const bad of [undefined, null, 42, 'x', [1, 2]]) {
      expect(validateSettings(bad)).toEqual(DEFAULT_SETTINGS)
    }
  })

  it('heals individual bad keys and drops unknown ones', () => {
    const out = validateSettings({
      sidebarCollapsed: 'yes',
      theme: 'neon',
      fontScale: Number.NaN,
      repos: ['https://a.example/i', 7, null],
      reader: { mode: 'sideways', brightness: 80 },
      extraKey: true
    })
    expect(out.sidebarCollapsed).toBe(false)
    expect(out.theme).toBe('dark')
    expect(out.fontScale).toBe(1.0)
    expect(out.repos).toEqual(['https://a.example/i'])
    expect(out.reader.mode).toBe('webtoon')
    expect(out.reader.brightness).toBe(80)
    expect(out).not.toHaveProperty('extraKey')
  })

  it('keeps valid adult/repo values', () => {
    const out = validateSettings({ showAdultContent: true, adultConfirmedAt: '2026-10-17', repos: ['https://r.example/x'] })
    expect(out.showAdultContent).toBe(true)
    expect(out.adultConfirmedAt).toBe('2026-10-17')
    expect(out.repos).toEqual(['https://r.example/x'])
  })
})

describe('data-dir pointer', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-dataloc-'))
  })

  it('falls back to the default when no pointer exists', async () => {
    await expect(resolveDataDir(dir)).resolves.toBe(dir)
  })

  it('round-trips a custom data dir', async () => {
    await writeDataDir(dir, 'D:\\YomuData')
    await expect(resolveDataDir(dir)).resolves.toBe('D:\\YomuData')
  })

  it('ignores a corrupt pointer', async () => {
    await writeFile(join(dir, 'data-location.json'), '{oops', 'utf8')
    await expect(resolveDataDir(dir)).resolves.toBe(dir)
  })

  /**
   * The test-profile boundary (2026-12-07): a profile's pointer may only name a folder inside the
   * profile. A copied or hand-edited pointer that reaches the real library is ignored, never read.
   */
  describe('profile boundary', () => {
    afterEach(() => {
      setDataDirBoundary(null)
    })

    it('honours a pointer inside the boundary', async () => {
      const inside = join(dir, 'profile', 'data')
      await writeDataDir(dir, inside)
      await expect(resolveDataDir(dir, join(dir, 'profile'))).resolves.toBe(inside)
    })

    it('ignores a pointer that leaves the boundary', async () => {
      await writeDataDir(dir, 'D:\\YomuData')
      const root = join(dir, 'profile')
      await expect(resolveDataDir(dir, root)).resolves.toBe(dir)
    })

    it('carries the boundary through resolveAppDataDir, and a reset clears it', async () => {
      const root = join(dir, 'profile')
      const inside = join(root, 'data')
      await writeDataDir(dir, inside)
      setDataDirBoundary(root)
      await expect(resolveAppDataDir(dir)).resolves.toBe(inside)
      setDataDirBoundary(null)
      await writeDataDir(dir, 'D:\\YomuData')
      await expect(resolveAppDataDir(dir)).resolves.toBe('D:\\YomuData')
    })
  })
})

describe('settings store (DAT-03)', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-settings-'))
  })

  it('loads defaults when nothing is on disk', async () => {
    await expect(createSettingsStore(dir).load()).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('round-trips a patch atomically (no .tmp left behind)', async () => {
    const store = createSettingsStore(dir)
    const saved = await store.save({ sidebarCollapsed: true })
    expect(saved.sidebarCollapsed).toBe(true)
    await expect(store.load()).resolves.toMatchObject({ sidebarCollapsed: true })
    const raw = await readFile(join(dir, 'settings.json'), 'utf8')
    expect(JSON.parse(raw).sidebarCollapsed).toBe(true)
  })

  it('backs up a corrupt file and returns defaults', async () => {
    await writeFile(join(dir, 'settings.json'), '{corrupt', 'utf8')
    const loaded = await createSettingsStore(dir).load()
    expect(loaded).toEqual(DEFAULT_SETTINGS)
    const names = await readdir(dir)
    const bak = names.find((n) => n.startsWith('settings.json.bak-'))
    expect(bak).toBeDefined()
    await expect(readFile(join(dir, bak as string), 'utf8')).resolves.toBe('{corrupt')
    await rm(dir, { recursive: true, force: true })
  })
})
