/**
 * Data-folder pointer (Stage 1b, SRS 5: `data-location.json`).
 *
 * The pointer file always lives in Electron's default `userData` path and holds
 * `{ "dataDir": "<path>" }`. Machine-local; never included in a backup (FR-DATA-06/07).
 * Pure functions taking explicit paths — no `app` dependency, unit-testable.
 */

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { SETTINGS_FILE, validateSettings, DEFAULT_SETTINGS, type Settings } from './settings.js'

export const DATA_LOCATION_FILE = 'data-location.json'

/** Read the data dir from the pointer file; falls back to `defaultUserData`. */
export async function resolveDataDir(defaultUserData: string): Promise<string> {
  try {
    const raw = await readFile(join(defaultUserData, DATA_LOCATION_FILE), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      typeof (parsed as Record<string, unknown>)['dataDir'] === 'string'
    ) {
      return (parsed as Record<string, string>)['dataDir'] ?? defaultUserData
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
