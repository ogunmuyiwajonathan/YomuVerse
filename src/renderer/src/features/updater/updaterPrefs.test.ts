import { describe, expect, it } from 'vitest'

import {
  DEFAULT_UPDATER_PREFS,
  UPDATER_COUNT_MAX,
  UPDATER_PREFS_KEY,
  readUpdaterPrefs,
  resetSkippedVersion,
  writeUpdaterPrefs,
  type StorageLike
} from './updaterPrefs'

const BAD_KEY = `${UPDATER_PREFS_KEY}.bad`

/** A localStorage stand-in that can also fail writes, like a full quota would. */
class MemoryStorage implements StorageLike {
  readonly writes: Array<{ key: string; value: string }> = []
  failWrites = false
  private readonly data = new Map<string, string>()

  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('quota exceeded')
    this.writes.push({ key, value })
    this.data.set(key, value)
  }

  seed(key: string, value: string): void {
    this.data.set(key, value)
  }
}

function storage(): MemoryStorage {
  return new MemoryStorage()
}

describe('updaterPrefs', () => {
  it('round-trips every persisted field', () => {
    const store = storage()
    const written = writeUpdaterPrefs(
      {
        iconSpot: { edge: 'bottom', along: 0.4 },
        skippedVersion: '0.1.0',
        lastNotifiedVersion: '0.0.9',
        lastCardShownVersion: '0.1.0',
        cardShownCount: 2,
        dismissedCount: 1,
        lastCheckedAt: '2026-12-02T10:00:00.000Z',
        lastRunVersion: '0.0.1'
      },
      store
    )

    expect(readUpdaterPrefs(store)).toEqual(written)
    expect(written.iconSpot).toEqual({ edge: 'bottom', along: 0.4 })
  })

  it('starts from defaults when nothing is stored', () => {
    expect(readUpdaterPrefs(storage())).toEqual(DEFAULT_UPDATER_PREFS)
  })

  it('falls back to defaults and keeps one .bad copy of corrupt JSON', () => {
    const store = storage()
    store.seed(UPDATER_PREFS_KEY, '{not json')

    expect(readUpdaterPrefs(store)).toEqual(DEFAULT_UPDATER_PREFS)
    expect(store.getItem(BAD_KEY)).toBe('{not json')

    // A second read must not rewrite the evidence, and must still return defaults.
    expect(readUpdaterPrefs(store)).toEqual(DEFAULT_UPDATER_PREFS)
    expect(store.writes.filter((write) => write.key === BAD_KEY)).toHaveLength(1)
  })

  it('treats a non-object value as defaults and backs nothing up', () => {
    const store = storage()
    store.seed(UPDATER_PREFS_KEY, JSON.stringify([1, 2, 3]))

    expect(readUpdaterPrefs(store)).toEqual(DEFAULT_UPDATER_PREFS)
    expect(store.getItem(BAD_KEY)).toBeNull()
  })

  it('drops one bad field while its valid siblings survive', () => {
    const store = storage()
    store.seed(
      UPDATER_PREFS_KEY,
      JSON.stringify({
        iconSpot: { edge: 'right', along: 1 },
        skippedVersion: '0.1.0',
        lastNotifiedVersion: 'not-a-version',
        lastCardShownVersion: '0.1.0',
        cardShownCount: 'two',
        dismissedCount: 4,
        lastCheckedAt: 'yesterday',
        lastRunVersion: 'not-a-version'
      })
    )

    const prefs = readUpdaterPrefs(store)
    expect(prefs.iconSpot).toEqual({ edge: 'right', along: 1 })
    expect(prefs.skippedVersion).toBe('0.1.0')
    expect(prefs.lastNotifiedVersion).toBeNull()
    expect(prefs.lastCardShownVersion).toBe('0.1.0')
    expect(prefs.cardShownCount).toBe(0)
    expect(prefs.dismissedCount).toBe(4)
    expect(prefs.lastCheckedAt).toBeNull()
    expect(prefs.lastRunVersion).toBeNull()
  })

  it('rejects an unknown edge without losing a valid version', () => {
    const store = storage()
    store.seed(
      UPDATER_PREFS_KEY,
      JSON.stringify({ iconSpot: { edge: 'middle', along: 0.5 }, skippedVersion: '0.1.0' })
    )

    const prefs = readUpdaterPrefs(store)
    expect(prefs.iconSpot).toBeNull()
    expect(prefs.skippedVersion).toBe('0.1.0')
  })

  it('rejects a NaN or out-of-range along', () => {
    const store = storage()
    expect(writeUpdaterPrefs({ iconSpot: { edge: 'left', along: Number.NaN } }, store).iconSpot).toBeNull()
    expect(writeUpdaterPrefs({ iconSpot: { edge: 'left', along: 2 } }, store).iconSpot).toBeNull()
    expect(writeUpdaterPrefs({ iconSpot: { edge: 'left', along: 0.5 } }, store).iconSpot).toEqual({
      edge: 'left',
      along: 0.5
    })
  })

  it('rejects negative and fractional counts', () => {
    const store = storage()
    store.seed(UPDATER_PREFS_KEY, JSON.stringify({ cardShownCount: -3, dismissedCount: 2.9 }))

    const prefs = readUpdaterPrefs(store)
    expect(prefs.cardShownCount).toBe(0)
    expect(prefs.dismissedCount).toBe(2)
  })

  it('caps counters at the stored maximum', () => {
    const store = storage()
    store.seed(UPDATER_PREFS_KEY, JSON.stringify({ dismissedCount: 5000 }))

    expect(readUpdaterPrefs(store).dismissedCount).toBe(UPDATER_COUNT_MAX)
  })

  it('merges a write over what is on disk and keeps untouched fields', () => {
    const store = storage()
    writeUpdaterPrefs({ skippedVersion: '0.1.0', dismissedCount: 2 }, store)

    const merged = writeUpdaterPrefs({ lastCardShownVersion: '0.1.0' }, store)
    expect(merged.skippedVersion).toBe('0.1.0')
    expect(merged.dismissedCount).toBe(2)
    expect(merged.lastCardShownVersion).toBe('0.1.0')
    expect(readUpdaterPrefs(store)).toEqual(merged)
  })

  it('returns the merged value even when the storage rejects the write', () => {
    const store = storage()
    writeUpdaterPrefs({ dismissedCount: 1 }, store)
    store.failWrites = true

    const merged = writeUpdaterPrefs({ skippedVersion: '0.1.0' }, store)
    expect(merged.skippedVersion).toBe('0.1.0')
    expect(merged.dismissedCount).toBe(1)
  })

  it('works with no storage at all (Node/SSR)', () => {
    expect(readUpdaterPrefs(undefined)).toEqual(DEFAULT_UPDATER_PREFS)
    expect(writeUpdaterPrefs({ dismissedCount: 3 }, undefined).dismissedCount).toBe(3)
  })

  it('resetSkippedVersion clears only the skip', () => {
    const store = storage()
    writeUpdaterPrefs({ skippedVersion: '0.1.0', dismissedCount: 2 }, store)

    const prefs = resetSkippedVersion(store)
    expect(prefs.skippedVersion).toBeNull()
    expect(prefs.dismissedCount).toBe(2)
    expect(readUpdaterPrefs(store).skippedVersion).toBeNull()
  })
})
