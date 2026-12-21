/**
 * Persisted library-update state (owner 2026-12-21: the schedule survives restarts).
 *
 * `lastCheckAt` is what makes "check on launch when the last check was over 12 hours ago" work,
 * and the unread counts are the baseline for the "new chapters" notification after a relaunch.
 * One small JSON file in the Data folder, written atomically; a missing or corrupt file is
 * treated as "never checked" rather than an error.
 */

import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const UPDATES_STATE_FILE = 'updates-state.json'

export interface PersistedUpdatesState {
  /** Epoch ms of the last successful online check; null when none has happened yet. */
  readonly lastCheckAt: number | null
  /** mangaId -> unread chapter count at that check. */
  readonly counts: ReadonlyMap<number, number>
  /** Titles that were completed at that check (FR-UPD-02 skip-completed baseline). */
  readonly completed: ReadonlySet<number>
}

export function emptyUpdatesState(): PersistedUpdatesState {
  return { lastCheckAt: null, counts: new Map(), completed: new Set() }
}

interface StoredShape {
  lastCheckAt?: unknown
  counts?: unknown
  completed?: unknown
}

function parse(raw: string): PersistedUpdatesState {
  let parsed: StoredShape
  try {
    parsed = JSON.parse(raw) as StoredShape
  } catch {
    return emptyUpdatesState()
  }
  if (parsed === null || typeof parsed !== 'object') return emptyUpdatesState()
  const lastCheckAt =
    typeof parsed.lastCheckAt === 'number' && Number.isFinite(parsed.lastCheckAt)
      ? parsed.lastCheckAt
      : null
  const counts = new Map<number, number>()
  if (parsed.counts !== null && typeof parsed.counts === 'object') {
    for (const [key, value] of Object.entries(parsed.counts as Record<string, unknown>)) {
      const id = Number(key)
      if (Number.isInteger(id) && id > 0 && typeof value === 'number' && Number.isFinite(value)) {
        counts.set(id, Math.max(0, Math.floor(value)))
      }
    }
  }
  const completed = new Set<number>()
  if (Array.isArray(parsed.completed)) {
    for (const value of parsed.completed) {
      if (typeof value === 'number' && Number.isInteger(value) && value > 0) completed.add(value)
    }
  }
  return { lastCheckAt, counts, completed }
}

/** Read the saved state; never throws (missing/corrupt file = empty state). */
export async function loadUpdatesState(dataDir: string): Promise<PersistedUpdatesState> {
  try {
    const raw = await readFile(join(dataDir, UPDATES_STATE_FILE), 'utf8')
    return parse(raw)
  } catch {
    return emptyUpdatesState()
  }
}

/** Atomic write (temp file then rename), so a crash mid-write never corrupts the baseline. */
export async function saveUpdatesState(
  dataDir: string,
  state: PersistedUpdatesState
): Promise<void> {
  const path = join(dataDir, UPDATES_STATE_FILE)
  const temporary = `${path}.tmp`
  const body = JSON.stringify({
    version: 1,
    lastCheckAt: state.lastCheckAt,
    counts: Object.fromEntries([...state.counts.entries()].map(([id, count]) => [String(id), count])),
    completed: [...state.completed]
  })
  await writeFile(temporary, body, 'utf8')
  await rename(temporary, path)
}
