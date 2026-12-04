import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CARD_MAX_SHOWS,
  RECONNECT_DEBOUNCE_MS,
  iconDimmed,
  iconVisible,
  primaryAction,
  shouldShowLaunchCard,
  type LaunchContext
} from '@shared/updater/policy'
import type { UpdaterPhase, UpdaterRelease } from '@shared/updater/types'
import { UPDATER_PREFS_KEY, type StorageLike } from '@/features/updater/updaterPrefs'
import {
  MOCK_CHECK_MS,
  MOCK_STEP_PERCENT,
  MOCK_TICK_MS,
  resetUpdaterStoreForTests,
  useUpdaterStore
} from './updater'

class MemoryStorage implements StorageLike {
  private readonly data = new Map<string, string>()

  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }

  seed(key: string, value: string): void {
    this.data.set(key, value)
  }

  readJson(): Record<string, unknown> {
    const raw = this.getItem(UPDATER_PREFS_KEY)
    return raw === null ? {} : (JSON.parse(raw) as Record<string, unknown>)
  }
}

const RELEASE: UpdaterRelease = {
  version: '0.1.0',
  currentVersion: '0.0.1',
  publishedAt: '2026-12-04T09:00:00.000Z',
  sizeBytes: 84_000_000,
  notes: '## What is new\n\n- A bullet',
  critical: false,
  url: null
}

const IDLE_CTX: LaunchContext = {
  online: true,
  tourActive: false,
  wizardActive: false,
  splashVisible: false,
  inReader: false,
  otherPopupOpen: false,
  onMainPage: true
}

function store() {
  return useUpdaterStore.getState()
}

let storage: MemoryStorage

beforeEach(() => {
  vi.useFakeTimers()
  storage = new MemoryStorage()
  resetUpdaterStoreForTests(storage)
})

afterEach(() => {
  // Reset first (with the fake clock still installed) so every timer and pending promise is dropped.
  resetUpdaterStoreForTests()
  vi.useRealTimers()
})

describe('updater store: hydrate', () => {
  it('restores the persisted spot, skip, counters and last check', () => {
    storage.seed(
      UPDATER_PREFS_KEY,
      JSON.stringify({
        iconSpot: { edge: 'left', along: 0.25 },
        skippedVersion: '0.1.0',
        lastNotifiedVersion: '0.1.0',
        lastCardShownVersion: '0.1.0',
        cardShownCount: 1,
        dismissedCount: 3,
        lastCheckedAt: '2026-12-01T00:00:00.000Z'
      })
    )

    store().hydrate()

    const s = store()
    expect(s.iconSpot).toEqual({ edge: 'left', along: 0.25 })
    expect(s.skippedVersion).toBe('0.1.0')
    expect(s.cardShownCount).toBe(1)
    expect(s.dismissedCount).toBe(3)
    expect(s.lastCheckedAt).toBe('2026-12-01T00:00:00.000Z')
  })

  it('is idempotent: a second call keeps the skip and does not double-count', () => {
    storage.seed(UPDATER_PREFS_KEY, JSON.stringify({ skippedVersion: '0.1.0', dismissedCount: 2 }))

    store().hydrate()
    store().later()
    store().hydrate()

    const s = store()
    expect(s.skippedVersion).toBe('0.1.0')
    expect(s.dismissedCount).toBe(3)
  })

  it('persists a snapped icon spot', () => {
    store().setIconSpot({ edge: 'top', along: 0.5 })

    expect(store().iconSpot).toEqual({ edge: 'top', along: 0.5 })
    expect(storage.readJson().iconSpot).toEqual({ edge: 'top', along: 0.5 })
  })
})

describe('updater store: check', () => {
  it('stays offline and never starts the mock when there is no connection', async () => {
    store().setOnline(false)
    await store().check()

    expect(store().phase).toBe('offline')
    expect(store().release).toBeNull()
    expect(store().lastCheckedAt).toBeNull()
    // No 400 ms timer was armed, so the mock was never reached.
    expect(vi.getTimerCount()).toBe(0)
  })

  it('goes checking -> available and persists lastCheckedAt', async () => {
    const pending = store().check()
    expect(store().phase).toBe('checking')

    await vi.advanceTimersByTimeAsync(MOCK_CHECK_MS)
    await pending

    const s = store()
    expect(s.phase).toBe('available')
    expect(s.release?.version).toBe('0.1.0')
    expect(s.release?.currentVersion).toBe('0.0.1')
    expect(s.release?.notes).toContain('##')
    expect(s.lastCheckedAt).not.toBeNull()
    expect(storage.readJson().lastCheckedAt).toBe(s.lastCheckedAt)
  })

  it('is inert while a download is running, paused or finished', async () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()
    vi.advanceTimersByTime(MOCK_TICK_MS)
    const runningProgress = store().progress

    await store().check()
    expect(store().phase).toBe('downloading')
    expect(store().progress).toBe(runningProgress)
    expect(vi.getTimerCount()).toBe(1)

    // Paused by a dropped connection: a check must not turn it into a plain "offline".
    store().setOnline(false)
    expect(store().waitingForConnection).toBe(true)
    await store().check()
    expect(store().phase).toBe('downloading')
    expect(store().waitingForConnection).toBe(true)

    // Finished: ready survives a check too, because Restart is still pending.
    store().devSet({ phase: 'ready', release: RELEASE, progress: 100 })
    await store().check()
    expect(store().phase).toBe('ready')
    expect(store().progress).toBe(100)
  })
})

describe('updater store: automatic checks', () => {
  it('checkAuto skips while the interval has not elapsed', async () => {
    storage.seed(UPDATER_PREFS_KEY, JSON.stringify({ lastCheckedAt: new Date().toISOString() }))
    store().hydrate()

    await store().checkAuto()

    expect(store().phase).toBe('idle')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('checkAuto runs once the interval has elapsed', async () => {
    storage.seed(UPDATER_PREFS_KEY, JSON.stringify({ lastCheckedAt: '2020-01-01T00:00:00.000Z' }))
    store().hydrate()

    const pending = store().checkAuto()
    expect(store().phase).toBe('checking')
    await vi.advanceTimersByTimeAsync(MOCK_CHECK_MS)
    await pending

    expect(store().phase).toBe('available')
  })

  it('reconnect runs exactly one debounced silent check', async () => {
    store().setOnline(false)
    expect(store().phase).toBe('offline')

    store().setOnline(true)
    // A repeated online event must not arm a second timer.
    store().setOnline(true)
    expect(vi.getTimerCount()).toBe(1)

    await vi.advanceTimersByTimeAsync(RECONNECT_DEBOUNCE_MS + MOCK_CHECK_MS)
    expect(store().phase).toBe('available')
    const checkedAt = store().lastCheckedAt
    expect(checkedAt).not.toBeNull()

    // No second check fires later.
    await vi.advanceTimersByTimeAsync(RECONNECT_DEBOUNCE_MS * 2)
    expect(store().lastCheckedAt).toBe(checkedAt)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('updater store: download', () => {
  it('advances to ready and a second download does not add a timer', () => {
    store().devSet({ phase: 'available', release: RELEASE })

    store().download()
    expect(store().phase).toBe('downloading')
    expect(store().progress).toBe(0)

    vi.advanceTimersByTime(MOCK_TICK_MS)
    expect(store().progress).toBe(MOCK_STEP_PERCENT)
    expect(vi.getTimerCount()).toBe(1)

    // A second press while downloading must not create a second interval.
    store().download()
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(MOCK_TICK_MS)
    expect(store().progress).toBe(MOCK_STEP_PERCENT * 2)
  })

  it('reaches ready with progress 100', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()

    vi.advanceTimersByTime(MOCK_TICK_MS * Math.ceil(100 / MOCK_STEP_PERCENT))

    expect(store().phase).toBe('ready')
    expect(store().progress).toBe(100)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps downloading when the panel closes', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().openPanel()
    store().download()
    store().closePanel()

    vi.advanceTimersByTime(MOCK_TICK_MS)

    expect(store().phase).toBe('downloading')
    expect(store().progress).toBe(MOCK_STEP_PERCENT)
  })

  it('cancel returns to available with no progress', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()
    vi.advanceTimersByTime(MOCK_TICK_MS * 2)

    store().cancelDownload()

    expect(store().phase).toBe('available')
    expect(store().progress).toBeNull()
    expect(store().error).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('pauses and keeps the progress when the connection drops mid-download', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()
    vi.advanceTimersByTime(MOCK_TICK_MS * 2)
    const before = store().progress

    store().setOnline(false)

    const s = store()
    expect(s.waitingForConnection).toBe(true)
    expect(s.phase).toBe('downloading')
    expect(s.progress).toBe(before)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not auto-resume when the connection returns', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()
    vi.advanceTimersByTime(MOCK_TICK_MS)
    store().setOnline(false)
    const before = store().progress

    store().setOnline(true)

    const s = store()
    expect(s.waitingForConnection).toBe(true)
    expect(s.phase).toBe('downloading')
    expect(s.progress).toBe(before)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('restarts from the beginning when the user retries after reconnecting', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()
    vi.advanceTimersByTime(MOCK_TICK_MS * 3)
    store().setOnline(false)
    store().setOnline(true)

    store().download()

    expect(store().phase).toBe('downloading')
    expect(store().progress).toBe(0)
    expect(store().waitingForConnection).toBe(false)
    expect(vi.getTimerCount()).toBe(1)
  })
})

describe('updater store: restart', () => {
  it('refuses while chapters are downloading', () => {
    store().devSet({ phase: 'ready', release: RELEASE, progress: 100 })
    store().setDownloadsInProgress(2)

    expect(store().restart()).toBe(false)
    expect(store().phase).toBe('ready')
    expect(store().release).not.toBeNull()
  })

  it('does nothing unless the download is ready', () => {
    store().devSet({ phase: 'available', release: RELEASE })

    expect(store().restart()).toBe(false)
    expect(store().updatedTo).toBeNull()
    expect(store().release).not.toBeNull()
  })

  it('keeps a finished download ready when the connection drops', () => {
    store().devSet({ phase: 'ready', release: RELEASE, progress: 100 })

    store().setOnline(false)

    const s = store()
    expect(s.phase).toBe('ready')
    expect(s.progress).toBe(100)
    expect(s.release).not.toBeNull()
    expect(s.online).toBe(false)
    expect(primaryAction(s.state())).toBe('restart')
  })

  it('records the new version, closes the prompts and leaves the download count alone', () => {
    store().devSet({ phase: 'ready', release: RELEASE, progress: 100 })
    store().openPanel()
    store().markCardShown()
    expect(store().cardOpen).toBe(true)
    store().setDownloadsInProgress(0)

    expect(store().restart()).toBe(true)

    const s = store()
    expect(s.updatedTo).toBe(RELEASE.version)
    expect(s.release).toBeNull()
    expect(s.progress).toBeNull()
    expect(s.phase).toBe('idle')
    expect(s.downloadsInProgress).toBe(0)
    expect(s.panelOpen).toBe(false)
    expect(s.cardOpen).toBe(false)
  })
})

describe('updater store: prompts', () => {
  it('later hides the icon for this launch and counts every call', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    expect(iconVisible(store().state())).toBe(true)

    store().later()
    expect(iconVisible(store().state())).toBe(false)
    expect(store().dismissedCount).toBe(1)

    store().later()
    expect(store().dismissedCount).toBe(2)
    expect(storage.readJson().dismissedCount).toBe(2)
  })

  it('skip stores the version, silences the card, and a newer release clears the skip', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().markCardShown()
    store().skipThisVersion()

    const skipped = store().state()
    expect(skipped.skippedVersion).toBe(RELEASE.version)
    expect(iconDimmed(skipped)).toBe(true)
    expect(shouldShowLaunchCard(skipped, IDLE_CTX)).toBe(false)
    expect(store().cardOpen).toBe(false)
    expect(storage.readJson().skippedVersion).toBe(RELEASE.version)

    // devSet with a newer release reconciles the old skip away (FR-ABOUT-05o).
    store().devSet({ release: { ...RELEASE, version: '0.2.0' } })
    expect(store().skippedVersion).toBeNull()
  })

  it('resetSkip clears the skip and restores the card for the current version', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().skipThisVersion()
    store().markCardShown()
    store().markCardShown()
    expect(store().cardShownCount).toBe(CARD_MAX_SHOWS)
    expect(shouldShowLaunchCard(store().state(), IDLE_CTX)).toBe(false)

    store().resetSkip()

    const s = store()
    expect(s.skippedVersion).toBeNull()
    expect(s.lastCardShownVersion).toBeNull()
    expect(s.cardShownCount).toBe(0)
    expect(shouldShowLaunchCard(s.state(), IDLE_CTX)).toBe(true)
    expect(storage.readJson().skippedVersion).toBeNull()
    expect(storage.readJson().cardShownCount).toBe(0)
  })

  it('a persisting action before hydrate loads stored prefs first', () => {
    storage.seed(
      UPDATER_PREFS_KEY,
      JSON.stringify({ skippedVersion: '0.9.0', dismissedCount: 5 })
    )
    store().devSet({ phase: 'available', release: RELEASE })

    // No hydrate() call yet: later() must load the stored counters before it writes.
    store().later()

    expect(store().dismissedCount).toBe(6)
    expect(store().skippedVersion).toBe('0.9.0')
    expect(storage.readJson().dismissedCount).toBe(6)
    expect(storage.readJson().skippedVersion).toBe('0.9.0')
  })

  it('skip before hydrate keeps the stored counters', () => {
    storage.seed(UPDATER_PREFS_KEY, JSON.stringify({ dismissedCount: 4 }))
    store().devSet({ phase: 'available', release: RELEASE })

    store().skipThisVersion()

    expect(store().dismissedCount).toBe(4)
    expect(store().skippedVersion).toBe(RELEASE.version)
    expect(storage.readJson().dismissedCount).toBe(4)
  })

  it('gives the launch card at most two shows per version', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    expect(shouldShowLaunchCard(store().state(), IDLE_CTX)).toBe(true)

    store().markCardShown()
    expect(store().cardShownCount).toBe(1)
    expect(store().cardOpen).toBe(true)
    expect(shouldShowLaunchCard(store().state(), IDLE_CTX)).toBe(true)

    store().markCardShown()
    expect(store().cardShownCount).toBe(CARD_MAX_SHOWS)
    expect(shouldShowLaunchCard(store().state(), IDLE_CTX)).toBe(false)
    expect(storage.readJson().cardShownCount).toBe(CARD_MAX_SHOWS)
  })
})

describe('updater store: running version', () => {
  it('shows the updated card only after a real version change', () => {
    // First run: nothing stored, so no "Updated to" card.
    store().syncRunningVersion('0.0.1')
    expect(store().updatedTo).toBeNull()
    expect(storage.readJson().lastRunVersion).toBe('0.0.1')

    // Same version again: still no card.
    store().syncRunningVersion('0.0.1')
    expect(store().updatedTo).toBeNull()

    // An upgrade: the card appears once and the new version is stored.
    store().syncRunningVersion('0.1.0')
    expect(store().updatedTo).toBe('0.1.0')
    expect(storage.readJson().lastRunVersion).toBe('0.1.0')

    store().dismissUpdatedCard()
    expect(store().updatedTo).toBeNull()
  })
})

describe('updater store: dev switch', () => {
  it('drives every phase the switch needs', () => {
    const phases: UpdaterPhase[] = ['offline', 'available', 'downloading', 'ready', 'error']
    for (const phase of phases) {
      store().devSet({
        phase,
        release: RELEASE,
        progress: phase === 'downloading' ? 40 : null
      })
      expect(store().phase).toBe(phase)
      expect(store().release?.version).toBe(RELEASE.version)
    }

    store().devSet({ phase: 'error', error: 'Something went wrong.' })
    expect(store().error).toBe('Something went wrong.')

    store().devSet({ phase: 'available', release: RELEASE, skipped: true })
    expect(store().skippedVersion).toBe(RELEASE.version)

    store().devSet({ skipped: false })
    expect(store().skippedVersion).toBeNull()
  })

  it('stops an in-flight download so the switch is deterministic', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()
    expect(vi.getTimerCount()).toBe(1)

    store().devSet({ phase: 'ready', progress: 100 })

    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(MOCK_TICK_MS * 4)
    expect(store().progress).toBe(100)
  })

  it('clears a waiting-for-connection pause when forcing a state', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().download()
    vi.advanceTimersByTime(MOCK_TICK_MS)
    store().setOnline(false)
    expect(store().waitingForConnection).toBe(true)

    store().devSet({ phase: 'available', release: RELEASE })

    expect(store().waitingForConnection).toBe(false)
  })

  it('clears offline, dismissal and prompt state when forcing a state', () => {
    store().devSet({ phase: 'available', release: RELEASE })
    store().later()
    store().markCardShown()
    store().setOnline(false)
    expect(store().online).toBe(false)
    expect(store().dismissedThisLaunch).toBe(true)
    expect(store().cardOpen).toBe(true)

    store().devSet({ phase: 'available', release: RELEASE })

    const s = store()
    expect(s.online).toBe(true)
    expect(s.dismissedThisLaunch).toBe(false)
    expect(s.cardOpen).toBe(false)
    expect(s.error).toBeNull()
    expect(s.progress).toBeNull()

    // The offline phase is the one forced state that must report offline, not online.
    store().devSet({ phase: 'offline' })
    expect(store().online).toBe(false)
  })
})
