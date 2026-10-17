/**
 * Stage 1b slice 2 tests: the settings service resolves the Data folder and round-trips
 * `settings.json` through IPC-shaped calls (SYS-10, DAT-03, SRS 5 `data-location.json`).
 */
import { describe, expect, it, beforeEach } from 'vitest'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSettingsService } from './service.js'
import { DEFAULT_SETTINGS } from '@shared/settings'

describe('createSettingsService', () => {
  let userData: string
  beforeEach(async () => {
    userData = await mkdtemp(join(tmpdir(), 'yomu-service-'))
  })

  it('resolves to default userData when no pointer exists', async () => {
    const svc = createSettingsService(userData)
    await expect(svc.dataDir()).resolves.toBe(userData)
    await expect(svc.get()).resolves.toEqual(DEFAULT_SETTINGS)
  })

  it('follows the data-location.json pointer to a custom Data folder', async () => {
    const custom = await mkdtemp(join(tmpdir(), 'yomu-data-'))
    await writeFile(
      join(userData, 'data-location.json'),
      JSON.stringify({ dataDir: custom }),
      'utf8'
    )
    const svc = createSettingsService(userData)
    await expect(svc.dataDir()).resolves.toBe(custom)
    const saved = await svc.set({ sidebarCollapsed: true })
    expect(saved.sidebarCollapsed).toBe(true)
    // The write landed in the custom folder, not in userData.
    const raw = await readFile(join(custom, 'settings.json'), 'utf8')
    expect(JSON.parse(raw).sidebarCollapsed).toBe(true)
    await rm(custom, { recursive: true, force: true })
  })

  it('merges patches and persists them across service instances', async () => {
    const first = createSettingsService(userData)
    await first.set({ theme: 'light' })
    await first.set({ sidebarCollapsed: true })
    const second = createSettingsService(userData)
    await expect(second.get()).resolves.toMatchObject({
      theme: 'light',
      sidebarCollapsed: true,
      reader: DEFAULT_SETTINGS.reader
    })
  })

  it('heals an invalid patch instead of throwing', async () => {
    const svc = createSettingsService(userData)
    const saved = await svc.set({ theme: 'neon' as never, fontScale: -5 })
    expect(saved.theme).toBe('dark')
    expect(saved.fontScale).toBe(-5) // numeric and finite: kept verbatim
  })
})
