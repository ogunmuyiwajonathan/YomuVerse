/**
 * Data-folder pointer (Stage 1b, SRS 5: `data-location.json`).
 *
 * The pointer file always lives in Electron's default `userData` path and holds
 * `{ "dataDir": "<path>" }`. Machine-local; never included in a backup (FR-DATA-06/07).
 * Pure functions taking explicit paths — no `app` dependency, unit-testable.
 */

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { isInsideDir } from '../profile.js'
import { SETTINGS_FILE, validateSettings, DEFAULT_SETTINGS, type Settings } from './settings.js'

export const DATA_LOCATION_FILE = 'data-location.json'

/**
 * The one folder this launch may write in, when it is a throwaway test profile. Set once at
 * startup (before any window exists); null means the normal, unrestricted app. Kept here so
 * every reader goes through `resolveAppDataDir` and no call site can forget the boundary.
 */
let dataDirBoundary: string | null = null

export function setDataDirBoundary(boundary: string | null): void {
  dataDirBoundary = boundary
}

/** `resolveDataDir` for the running app: `app.getPath('userData')` plus the profile boundary. */
export function resolveAppDataDir(defaultUserData: string): Promise<string> {
  return resolveDataDir(defaultUserData, dataDirBoundary)
}

/**
 * Read the data dir from the pointer file; falls back to `defaultUserData`.
 *
 * `boundary` is the one folder a throwaway test profile may write in. A pointer that names
 * anything outside it is ignored — a copied or stale `data-location.json` must never send a test
 * run into the real library.
 */
export async function resolveDataDir(
  defaultUserData: string,
  boundary: string | null = null
): Promise<string> {
  try {
    const raw = await readFile(join(defaultUserData, DATA_LOCATION_FILE), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      typeof (parsed as Record<string, unknown>)['dataDir'] === 'string'
    ) {
      const pointed = (parsed as Record<string, string>)['dataDir'] ?? defaultUserData
      if (boundary !== null && !isInsideDir(boundary, pointed)) return defaultUserData
      return pointed
    }
    return defaultUserData
  } catch {
    return defaultUserData
  }
}

/** Persist the pointer. Atomic write-then-rename, same contract as settings. */
export async function writeDataDir(defaultUserData: string, dataDir: string): Promise<void> {
  const file = join(defaultUserData, DATA_LOCATION_FILE)
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  await writeFile(tmp, JSON.stringify({ dataDir }, null, 2), 'utf8')
  await rename(tmp, file)
}

export interface SettingsStore {
  load(): Promise<Settings>
  save(patch: Partial<Settings>): Promise<Settings>
}

/**
 * File-backed settings store for one data dir. Load validates (DAT-03); an unparseable
 * file is backed up beside the original and defaults are returned.
 */
export function createSettingsStore(dataDir: string): SettingsStore {
  const file = join(dataDir, SETTINGS_FILE)
  return {
    async load(): Promise<Settings> {
      let raw: string
      try {
        raw = await readFile(file, 'utf8')
      } catch {
        return validateSettings(undefined)
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(raw) as unknown
      } catch {
        await mkdir(dirname(file), { recursive: true })
        await writeFile(`${file}.bak-${Date.now()}`, raw, 'utf8')
        return validateSettings(undefined)
      }
      return validateSettings(parsed)
    },
    async save(patch: Partial<Settings>): Promise<Settings> {
      const current = await this.load()
      const next = validateSettings({ ...current, ...patch })
      await mkdir(dirname(file), { recursive: true })
      const tmp = `${file}.tmp`
      await writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
      await rename(tmp, file)
      return next
    }
  }
}

export { DEFAULT_SETTINGS }
