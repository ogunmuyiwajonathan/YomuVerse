/**
 * Update preferences that survive a restart (FR-ABOUT-05f/05l/05o).
 *
 * Session-only flags (`dismissedThisLaunch`, `openedOnce`, `updatedTo`) deliberately stay out:
 * "Later" hides the icon until the next launch and the launch card gets its two shows again,
 * which is exactly what the policy's session flags mean (FR-ABOUT-05o). Everything here is
 * untrusted localStorage, so each field is validated on read rather than trusting the object.
 */

import type { IconSpot } from '@shared/updater/policy'

export interface UpdaterPrefs {
  iconSpot: IconSpot | null
  skippedVersion: string | null
  lastNotifiedVersion: string | null
  lastCardShownVersion: string | null
  cardShownCount: number
  dismissedCount: number
  lastCheckedAt: string | null
  /** The version that last launched; a mismatch is what shows the post-update card (FR-ABOUT-05n). */
  lastRunVersion: string | null
}

/** The storage surface the prefs layer needs: a fake in tests, `undefined` in Node/SSR. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const UPDATER_PREFS_KEY = 'yomuverse.updater'

/** A runaway counter cannot grow the stored value without bound. */
export const UPDATER_COUNT_MAX = 999

export const DEFAULT_UPDATER_PREFS: UpdaterPrefs = {
  iconSpot: null,
  skippedVersion: null,
  lastNotifiedVersion: null,
  lastCardShownVersion: null,
  cardShownCount: 0,
  dismissedCount: 0,
  lastCheckedAt: null,
  lastRunVersion: null
}

const BAD_KEY = `${UPDATER_PREFS_KEY}.bad`

/** A version has to look like semver before it can gate a skip or a show count (FR-ABOUT-05o). */
const VERSION_PATTERN = /^\d+\.\d+\.\d+/

const EDGES: readonly IconSpot['edge'][] = ['left', 'right', 'top', 'bottom']

/**
 * Read `localStorage` lazily, never at module scope: the store is imported by Node tests that have
 * no DOM, and a sandboxed context can throw on access.
 */
function defaultStorage(): StorageLike | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    // Preferences are not worth crashing the app over; treat an inaccessible store as empty.
    return undefined
  }
}

function asVersion(value: unknown): string | null {
  return typeof value === 'string' && VERSION_PATTERN.test(value) ? value : null
}

function asCount(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback
  return Math.min(UPDATER_COUNT_MAX, Math.floor(value))
}

function asTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return Number.isNaN(Date.parse(value)) ? null : value
}

function asSpot(value: unknown): IconSpot | null {
  if (value === null || typeof value !== 'object') return null
  const candidate = value as { edge?: unknown; along?: unknown }
  if (!EDGES.includes(candidate.edge as IconSpot['edge'])) return null
  if (typeof candidate.along !== 'number' || !Number.isFinite(candidate.along)) return null
  if (candidate.along < 0 || candidate.along > 1) return null
  return { edge: candidate.edge as IconSpot['edge'], along: candidate.along }
}

/**
 * Validate an untrusted object field by field. Junk never throws and never clears a good sibling,
 * because one corrupt counter must not lose the user's saved icon position.
 */
function parsePrefs(raw: unknown): UpdaterPrefs {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_UPDATER_PREFS }
  }
  const stored = raw as Record<string, unknown>
  return {
    iconSpot: asSpot(stored.iconSpot),
    skippedVersion: asVersion(stored.skippedVersion),
    lastNotifiedVersion: asVersion(stored.lastNotifiedVersion),
    lastCardShownVersion: asVersion(stored.lastCardShownVersion),
    cardShownCount: asCount(stored.cardShownCount, DEFAULT_UPDATER_PREFS.cardShownCount),
    dismissedCount: asCount(stored.dismissedCount, DEFAULT_UPDATER_PREFS.dismissedCount),
    lastCheckedAt: asTimestamp(stored.lastCheckedAt),
    lastRunVersion: asVersion(stored.lastRunVersion)
  }
}

export function readUpdaterPrefs(storage: StorageLike | undefined = defaultStorage()): UpdaterPrefs {
  if (storage === undefined) return { ...DEFAULT_UPDATER_PREFS }

  let raw: string | null
  try {
    raw = storage.getItem(UPDATER_PREFS_KEY)
  } catch {
    // An unreadable store is treated as empty; there is nothing to recover from it.
    return { ...DEFAULT_UPDATER_PREFS }
  }
  if (raw === null) return { ...DEFAULT_UPDATER_PREFS }

  try {
    return parsePrefs(JSON.parse(raw))
  } catch {
    // Keep the unparseable value once so the failure can be inspected later, without overwriting it.
    try {
      if (storage.getItem(BAD_KEY) !== raw) storage.setItem(BAD_KEY, raw)
    } catch {
      // The backup is best-effort; a locked store must not break the read.
    }
    return { ...DEFAULT_UPDATER_PREFS }
  }
}

/**
 * Merge a patch over what is on disk (read-modify-write) and validate the result, so a junk patch
 * cannot store a value that the next read would reject.
 */
export function writeUpdaterPrefs(
  patch: Partial<UpdaterPrefs>,
  storage: StorageLike | undefined = defaultStorage()
): UpdaterPrefs {
  const current = readUpdaterPrefs(storage)
  // A patch carrying a malformed spot must not wipe a good stored one: validate it with the same
  // `asSpot` the read path uses and fall back to the position already on disk (FR-ABOUT-05f).
  const iconSpot =
    patch.iconSpot === undefined ? current.iconSpot : (asSpot(patch.iconSpot) ?? current.iconSpot)
  const merged = parsePrefs({
    iconSpot,
    skippedVersion:
      patch.skippedVersion !== undefined ? patch.skippedVersion : current.skippedVersion,
    lastNotifiedVersion:
      patch.lastNotifiedVersion !== undefined
        ? patch.lastNotifiedVersion
        : current.lastNotifiedVersion,
    lastCardShownVersion:
      patch.lastCardShownVersion !== undefined
        ? patch.lastCardShownVersion
        : current.lastCardShownVersion,
    cardShownCount:
      patch.cardShownCount !== undefined ? patch.cardShownCount : current.cardShownCount,
    dismissedCount:
      patch.dismissedCount !== undefined ? patch.dismissedCount : current.dismissedCount,
    lastCheckedAt: patch.lastCheckedAt !== undefined ? patch.lastCheckedAt : current.lastCheckedAt,
    lastRunVersion:
      patch.lastRunVersion !== undefined ? patch.lastRunVersion : current.lastRunVersion
  })

  if (storage !== undefined) {
    try {
      storage.setItem(UPDATER_PREFS_KEY, JSON.stringify(merged))
    } catch {
      // A failed preference write is not worth interrupting the user.
    }
  }
  return merged
}

/** The Settings row's "notify me again" path: forget the skip and nothing else. */
export function resetSkippedVersion(storage?: StorageLike): UpdaterPrefs {
  return writeUpdaterPrefs({ skippedVersion: null }, storage)
}
