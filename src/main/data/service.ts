/**
 * Settings service (Stage 1b, SYS-10 + DAT-03 + SRS 5).
 *
 * One place the app resolves "where is the Data folder?" and reads/writes `settings.json`.
 * Pure enough to unit-test: it takes the default `userData` dir instead of importing
 * Electron's `app`, so tests can point it at a temp dir.
 *
 * Resolution order (SRS 5, `data-location.json`):
 *   default userData  →  pointer file's `dataDir` when present and valid  →  else default.
 */

import { resolveAppDataDir, createSettingsStore, type SettingsStore } from './dataLocation.js'
import type { Settings } from '@shared/settings'

export interface SettingsService {
  /** The resolved Data folder for this run. */
  dataDir(): Promise<string>
  get(): Promise<Settings>
  set(patch: Partial<Settings>): Promise<Settings>
}

export function createSettingsService(defaultUserData: string): SettingsService {
  let dirPromise: Promise<string> | null = null
  let store: SettingsStore | null = null

  const resolve = async (): Promise<{ dir: string; store: SettingsStore }> => {
    dirPromise ??= resolveAppDataDir(defaultUserData)
    const dir = await dirPromise
    store ??= createSettingsStore(dir)
    return { dir, store }
  }

  return {
    async dataDir(): Promise<string> {
      return (await resolve()).dir
    },
    async get(): Promise<Settings> {
      return (await resolve()).store.load()
    },
    async set(patch: Partial<Settings>): Promise<Settings> {
      return (await resolve()).store.save(patch)
    }
  }
}
