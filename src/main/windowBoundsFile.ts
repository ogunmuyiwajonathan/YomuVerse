/**
 * Stage 7 (FR-NAV-13): persisted window geometry.
 *
 * A tiny file under the Data folder, deliberately separate from settings.json: the save happens on
 * every resize/move, and a corrupt or partial write must never take the settings store with it.
 */

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { WindowRect } from './windowMemory'

const FILE = 'window-bounds.json'

export async function loadWindowBounds(dataDir: string): Promise<WindowRect | null> {
  try {
    const raw = await readFile(join(dataDir, FILE), 'utf8')
    const value: unknown = JSON.parse(raw)
    if (value === null || typeof value !== 'object') return null
    const rect = value as Record<string, unknown>
    const { x, y, width, height } = rect
    if ([x, y, width, height].some((v) => typeof v !== 'number' || !Number.isFinite(v))) return null
    return { x: x as number, y: y as number, width: width as number, height: height as number }
  } catch {
    return null
  }
}

export async function saveWindowBounds(dataDir: string, rect: WindowRect): Promise<void> {
  await writeFile(join(dataDir, FILE), JSON.stringify(rect), 'utf8')
}
