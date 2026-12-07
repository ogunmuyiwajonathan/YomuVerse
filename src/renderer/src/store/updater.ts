/**
 * The one updater state every surface reads (FR-ABOUT-05j), driven by a mock until the final
 * stage connects `electron-updater` (FR-ABOUT-05k).
 *
 * Nothing in the renderer talks to the updater directly: this store is the single source, and the
 * pure helpers in `@shared/updater/policy` decide what each surface shows. The floating icon, the
 * panel and the launch card read it today; the sidebar signals, the Settings rows and the app-shell
 * mount land in the integration slice. The mock is confined to `MOCK_ADAPTER` plus the two
 * module-level timers, so the final stage swaps it for IPC without touching the UI.
 */

import { create } from 'zustand'

import {
  DEFAULT_ICON_POSITION,
  RECONNECT_DEBOUNCE_MS,
  checkDue,
  clampProgress,
  nextCardState,
  reconcileSkip,
  shouldShowLaunchCard,
  type IconPosition,
  type LaunchContext
} from '@shared/updater/policy'
import {
  DEFAULT_UPDATER_STATE,
  type UpdaterRelease,
  type UpdaterState
} from '@shared/updater/types'
import {
  DEFAULT_UPDATER_PREFS,
  UPDATER_COUNT_MAX,
  readUpdaterPrefs,
  writeUpdaterPrefs,
  type StorageLike,
  type UpdaterPrefs
} from '@/features/updater/updaterPrefs'

/** Long enough for the panel's spinner to be seen, never a blocking startup wait (FR-ABOUT-05q). */
export const MOCK_CHECK_MS = 400
/** Fast enough that a reviewer sees a moving bar without waiting minutes. */
export const MOCK_TICK_MS = 120
/** Four percent per tick: 25 ticks is roughly three seconds for the whole mock download. */
export const MOCK_STEP_PERCENT = 4

/** Matches package.json; the final stage passes the real `app.getVersion()`. */
const APP_VERSION = '0.0.1'
const MOCK_VERSION = '0.1.0'

/** A realistic GitHub body: a heading, bullets and a fenced block, so the notes renderer is exercised. */
const MOCK_NOTES = [
  "## What's new in 0.1.0",
  '',
  'This release focuses on reading comfort and a smaller installer.',
  '',
  '- Smoother chapter transitions in the manga reader',
  '- Faster library search with large collections',
  '- Fixed a crash when reopening the reader from the tray',
  '',
  '### Under the hood',
  '',
  '```',
  '- Upgraded the engine client',
  '- Trimmed unused fonts from the bundle',
  '```'
].join('\n')

/**
 * The single seam the final stage replaces (FR-ABOUT-05k). `release` becomes the
 * `electron-updater` check result and `restart` becomes the IPC relaunch; the store and every
 * surface above it stay unchanged. `manual` is carried for the final stage, where a
 * user-initiated check may show its own spinner.
 */
interface UpdaterAdapter {
  release(input: { currentVersion: string; manual: boolean }): UpdaterRelease
  restart(version: string): void
}

const MOCK_ADAPTER: UpdaterAdapter = {
  release: ({ currentVersion }) => ({
    version: MOCK_VERSION,
    currentVersion,
    publishedAt: '2026-12-04T09:00:00.000Z',
    sizeBytes: 84_000_000,
    notes: MOCK_NOTES,
    critical: false,
    url: null
  }),
  restart: (_version) => {
    // The mock must not pretend the app relaunched; the final stage's IPC does that (FR-ABOUT-05h).
  }
}

/** Everything the store holds, before the actions are added. */
interface UpdaterData extends UpdaterState {
  online: boolean
  waitingForConnection: boolean
  downloadsInProgress: number
  iconPosition: IconPosition
  panelOpen: boolean
  cardOpen: boolean
  /** What failed last, so Retry repeats it instead of guessing at the phase (FR-ABOUT-05h). */
  lastFailure: 'check' | 'download' | null
  /** FR-ABOUT-05r: the three Tray & updates switches, persisted with the rest of the prefs. */
  autoCheck: boolean
  downloadAutomatically: boolean
  showPrompts: boolean
}

export interface UpdaterStore extends UpdaterData {
  /** The plain object the shared policy functions take; derive, never duplicate its rules. */
  state(): UpdaterState
  hydrate(): void
  setOnline(online: boolean): void
  setDownloadsInProgress(n: number): void
  setIconPosition(position: IconPosition): void
  /** FR-ABOUT-05f: Settings' Reset button puts the icon back at the default corner. */
  resetIconPosition(): void
  /** FR-ABOUT-05r: the Tray & updates switches. Each writes its pref and takes effect at once. */
  setAutoCheck(value: boolean): void
  setDownloadAutomatically(value: boolean): void
  setShowPrompts(value: boolean): void
  check(opts?: { manual?: boolean }): Promise<void>
  /** Interval-gated automatic check (FR-ABOUT-05l); the host calls it on launch and on a timer. */
  checkAuto(): Promise<void>
  download(): void
  cancelDownload(): void
  /** `force` is the confirmed "Restart anyway": the user accepted the downloads left behind (FR-ABOUT-05h). */
  restart(force?: boolean): boolean
  /** Repeat the action that failed: the download, or the check when nothing else failed (FR-ABOUT-05h). */
  retry(): void
  /** The icon's Later: hides the icon until the next launch (FR-ABOUT-05o). */
  later(): void
  /** The card's Later: closes the card and counts it, leaving the icon alone (FR-ABOUT-05o). */
  dismissCard(): void
  skipThisVersion(): void
  resetSkip(): void
  closeCard(): void
  markCardShown(): void
  /** Open the card when the launch policy allows it; returns whether it opened (FR-ABOUT-05n). */
  openCard(context: LaunchContext): boolean
  openPanel(): void
  closePanel(): void
  togglePanel(): void
  /** The automatic post-update path: a changed running version shows the card once (FR-ABOUT-05n). */
  syncRunningVersion(version: string): void
  markUpdatedTo(version: string): void
  dismissUpdatedCard(): void
  devSet(
    patch: Partial<Pick<UpdaterStore, 'phase' | 'progress' | 'error'>> & {
      release?: UpdaterRelease | null
      skipped?: boolean
    }
  ): void
}

/** Test seam only: a fake store, or `undefined` for the real `localStorage` in production. */
let prefsStorage: StorageLike | undefined
let hydrated = false
let checkTimer: ReturnType<typeof setTimeout> | null = null
let checkResolve: (() => void) | null = null
/** Bumped whenever a check is abandoned, so a late continuation cannot write state. */
let checkGeneration = 0
let downloadTimer: ReturnType<typeof setInterval> | null = null
/** One debounced reconnect check, so a flickering link cannot storm the release server (FR-ABOUT-05q). */
let reconnectTimer: ReturnType<typeof setTimeout> | null = null

/**
 * `navigator.onLine` is the only signal the renderer has without IPC; a browser that does not
 * expose it is treated as online rather than blocking the feature (FR-ABOUT-05q).
 */
function deviceOnline(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine
  }
  return true
}

function initialData(): UpdaterData {
  return {
    ...DEFAULT_UPDATER_STATE,
    online: deviceOnline(),
    waitingForConnection: false,
    downloadsInProgress: 0,
    iconPosition: { ...DEFAULT_ICON_POSITION },
    panelOpen: false,
    cardOpen: false,
    lastFailure: null,
    autoCheck: DEFAULT_UPDATER_PREFS.autoCheck,
    downloadAutomatically: DEFAULT_UPDATER_PREFS.downloadAutomatically,
    showPrompts: DEFAULT_UPDATER_PREFS.showPrompts
  }
}

function persistPrefs(patch: Partial<UpdaterPrefs>): void {
  writeUpdaterPrefs(patch, prefsStorage)
}

function clearCheckTimer(): void {
  if (checkTimer !== null) {
    clearTimeout(checkTimer)
    checkTimer = null
  }
  // A reset or a dropped connection while a check is in flight must not leave its promise pending.
  if (checkResolve !== null) {
    const resolve = checkResolve
    checkResolve = null
    resolve()
  }
}

function clearDownloadTimer(): void {
  if (downloadTimer !== null) {
    clearInterval(downloadTimer)
    downloadTimer = null
  }
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

export const useUpdaterStore = create<UpdaterStore>((set, get) => ({
  ...initialData(),

  /**
   * A plain helper for policy calls, never a zustand selector: it builds a new object on every
   * call, so `useUpdaterStore(state)` would re-render on every write. Select single fields.
   */
  state: () => {
    const s = get()
    return {
      phase: s.phase,
      release: s.release,
      progress: s.progress,
      error: s.error,
      lastCheckedAt: s.lastCheckedAt,
      skippedVersion: s.skippedVersion,
      lastNotifiedVersion: s.lastNotifiedVersion,
      lastCardShownVersion: s.lastCardShownVersion,
      cardShownCount: s.cardShownCount,
      dismissedCount: s.dismissedCount,
      dismissedThisLaunch: s.dismissedThisLaunch,
      openedOnce: s.openedOnce,
      updatedTo: s.updatedTo
    }
  },

  /** Read prefs once; a second call is a no-op so a re-render cannot rewind a skip or a count. */
  hydrate: () => {
    if (hydrated) return
    const prefs = readUpdaterPrefs(prefsStorage)
    set({
      iconPosition: prefs.iconPosition ?? { ...DEFAULT_ICON_POSITION },
      skippedVersion: prefs.skippedVersion,
      lastNotifiedVersion: prefs.lastNotifiedVersion,
      lastCardShownVersion: prefs.lastCardShownVersion,
      cardShownCount: prefs.cardShownCount,
      dismissedCount: prefs.dismissedCount,
      lastCheckedAt: prefs.lastCheckedAt,
      autoCheck: prefs.autoCheck,
      downloadAutomatically: prefs.downloadAutomatically,
      showPrompts: prefs.showPrompts
    })
    hydrated = true
  },

  setOnline: (online) => {
    const prev = get()
    if (prev.online === online) return

    if (!online) {
      // A check that completed after the link dropped would announce an update that cannot be fetched.
      clearCheckTimer()
      checkGeneration += 1
      clearReconnectTimer()
      if (prev.phase === 'downloading') {
        // Keep the progress so the panel can say "Waiting for connection" and offer Retry (FR-ABOUT-05q).
        clearDownloadTimer()
        set({ online: false, waitingForConnection: true, phase: 'downloading' })
        return
      }
      if (prev.phase === 'ready') {
        // A finished download needs no network, and Restart must stay available (FR-ABOUT-05q).
        set({ online: false })
        return
      }
      set({ online: false, waitingForConnection: false, phase: 'offline' })
      return
    }

    if (prev.waitingForConnection) {
      // The download stays paused: the panel's Retry restarts it, because there is no resume queue (FR-ABOUT-05l).
      set({ online: true })
      return
    }

    const wasOffline = prev.phase === 'offline'
    set({ online: true, waitingForConnection: false })
    // FR-ABOUT-05q: one silent check when the connection returns. It bypasses the interval gate
    // (a reconnect is itself the reason to look) but is debounced so a flickering link cannot
    // storm the release server, and a second online event must not arm a second timer.
    if (wasOffline && reconnectTimer === null) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null
        void get().check()
      }, RECONNECT_DEBOUNCE_MS)
    }
  },

  setDownloadsInProgress: (n) => {
    const next = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
    set({ downloadsInProgress: next })
    // FR-ABOUT-05l: with auto-download on, the update waits for the chapter queue to go idle and
    // starts itself the moment it does — never competing with the reader's own downloads.
    const s = get()
    if (
      next === 0 &&
      s.downloadAutomatically &&
      s.online &&
      s.phase === 'available' &&
      s.release !== null
    ) {
      s.download()
    }
  },

  setAutoCheck: (value) => {
    get().hydrate()
    set({ autoCheck: value })
    persistPrefs({ autoCheck: value })
  },

  setDownloadAutomatically: (value) => {
    get().hydrate()
    set({ downloadAutomatically: value })
    persistPrefs({ downloadAutomatically: value })
    // Turning it on with an update already waiting starts the download now, queue permitting.
    const s = get()
    if (value && s.downloadsInProgress === 0 && s.online && s.phase === 'available') s.download()
  },

  setShowPrompts: (value) => {
    get().hydrate()
    set({ showPrompts: value })
    persistPrefs({ showPrompts: value })
  },

  setIconPosition: (position) => {
    // Load stored prefs first so a position chosen before hydrate cannot erase the rest.
    get().hydrate()
    set({ iconPosition: { x: position.x, y: position.y } })
    persistPrefs({ iconPosition: position })
  },

  resetIconPosition: () => {
    get().hydrate()
    const position = { ...DEFAULT_ICON_POSITION }
    set({ iconPosition: position })
    persistPrefs({ iconPosition: position })
  },

  check: async (opts) => {
    // Load stored prefs first: a check persists lastCheckedAt and reconciles the skip.
    get().hydrate()
    const current = get()
    // A check must never discard a running, paused or finished download (FR-ABOUT-05l/05q), so a
    // manual press while one is in flight is intentionally inert.
    if (current.phase === 'downloading' || current.phase === 'ready' || current.waitingForConnection) {
      return
    }
    const manual = opts?.manual === true
    if (!current.online) {
      // Offline is a normal state, not an error (FR-ABOUT-05q).
      set({ phase: 'offline', error: null })
      return
    }
    // One check at a time: a second press joins the running check instead of stacking a timer.
    if (checkTimer !== null) return

    const generation = ++checkGeneration
    set({ phase: 'checking', error: null })
    await new Promise<void>((resolve) => {
      checkResolve = resolve
      checkTimer = setTimeout(() => {
        checkTimer = null
        checkResolve = null
        resolve()
      }, MOCK_CHECK_MS)
    })
    if (generation !== checkGeneration) return

    const checkedAt = new Date().toISOString()
    try {
      const next = MOCK_ADAPTER.release({ currentVersion: APP_VERSION, manual })
      const existing = get().release
      // A release that already matches is kept, so a re-check does not rebuild the panel's data.
      const release = existing !== null && existing.version === next.version ? existing : next
      const skippedVersion = reconcileSkip(get().skippedVersion, release.version)
      set({
        phase: 'available',
        release,
        progress: null,
        error: null,
        lastFailure: null,
        lastCheckedAt: checkedAt,
        skippedVersion
      })
      persistPrefs({ lastCheckedAt: checkedAt, skippedVersion })
      // FR-ABOUT-05l: auto-download honours the chapter queue; `setDownloadsInProgress` picks the
      // download up when the queue drains if it is not idle right now.
      if (get().downloadAutomatically && get().downloadsInProgress === 0) get().download()
    } catch {
      // A completed check is recorded even when it failed, so it is not retried in a loop.
      set({
        phase: 'error',
        error: 'The update check failed. Try again in a moment.',
        lastFailure: 'check',
        lastCheckedAt: checkedAt
      })
      persistPrefs({ lastCheckedAt: checkedAt })
    }
  },

  /** FR-ABOUT-05l: launch and periodic checks are interval-gated; the host owns the timer. */
  checkAuto: async () => {
    get().hydrate()
    // FR-ABOUT-05r: "Check for updates automatically" off means no launch or periodic check at all;
    // the manual Check button still works, because that is a user action.
    if (!get().autoCheck) return
    if (!checkDue(get().lastCheckedAt, Date.now())) return
    await get().check()
  },

  download: () => {
    const s = get()
    if (!s.online) return
    // Retry after a dropped connection starts over: there is no resume queue (FR-ABOUT-05l).
    const canStart = s.waitingForConnection || s.phase === 'available' || s.phase === 'error'
    if (!canStart) return
    // Exactly one timer: a second Download press while downloading is a no-op.
    if (downloadTimer !== null) return

    set({ phase: 'downloading', progress: 0, error: null, waitingForConnection: false })
    let percent = 0
    downloadTimer = setInterval(() => {
      percent = Math.min(100, percent + MOCK_STEP_PERCENT)
      if (percent >= 100) {
        clearDownloadTimer()
        // Success clears the failure, so a later Retry cannot re-run something that already worked.
        set({ phase: 'ready', progress: 100, lastFailure: null })
        return
      }
      set({ progress: percent })
    }, MOCK_TICK_MS)
  },

  cancelDownload: () => {
    if (get().phase !== 'downloading' && !get().waitingForConnection) return
    clearDownloadTimer()
    set({ phase: 'available', progress: null, error: null, waitingForConnection: false, lastFailure: null })
  },

  /**
   * FR-ABOUT-05h: Retry repeats the action that failed. A failed download restarts the transfer; a
   * failed check re-checks. Nothing else reaches the panel's Retry, so the check is the default.
   */
  retry: () => {
    if (get().lastFailure === 'download') {
      get().download()
      return
    }
    void get().check()
  },

  restart: (force = false) => {
    // Chapters still downloading must finish (or be explicitly accepted) before the relaunch (FR-ABOUT-05h).
    if (get().downloadsInProgress > 0 && !force) return false
    // Only a finished download can restart; the panel offers no Restart in any other phase.
    if (get().phase !== 'ready') return false
    const release = get().release
    if (release === null) return false

    // A leftover progress tick must not write into the idle state after the reset.
    clearDownloadTimer()
    MOCK_ADAPTER.restart(release.version)
    // The mock does not relaunch anything; the final stage's IPC does. This only records the
    // version so the "Updated to X" card can show once, as it would after a real restart.
    set({
      updatedTo: release.version,
      release: null,
      progress: null,
      phase: 'idle',
      waitingForConnection: false,
      error: null,
      lastFailure: null,
      panelOpen: false,
      cardOpen: false
    })
    return true
  },

  later: () => {
    // Load stored prefs first so an early "Later" cannot overwrite a stored dismissal count.
    get().hydrate()
    const dismissedCount = Math.min(UPDATER_COUNT_MAX, get().dismissedCount + 1)
    // The icon is the panel's anchor, so "Later" takes both away in one write: leaving the panel
    // open over a hidden icon strands an orphaned popover with no way back to it.
    set({ dismissedThisLaunch: true, cardOpen: false, panelOpen: false, dismissedCount })
    persistPrefs({ dismissedCount })
  },

  /**
   * FR-ABOUT-05o: the launch card's Later. It closes the card and counts the dismissal, but it is
   * not the icon's Later — the icon keeps showing the update, and the card's own show cap decides
   * whether it may appear again.
   */
  dismissCard: () => {
    // Load stored prefs first so an early card "Later" cannot overwrite a stored count.
    get().hydrate()
    const dismissedCount = Math.min(UPDATER_COUNT_MAX, get().dismissedCount + 1)
    set({ cardOpen: false, dismissedCount })
    persistPrefs({ dismissedCount })
  },

  skipThisVersion: () => {
    get().hydrate()
    const version = get().release?.version
    if (version === undefined) return
    // The icon stays visible but dimmed, so a manual update is still one click away (FR-ABOUT-05o).
    set({ skippedVersion: version, cardOpen: false })
    persistPrefs({ skippedVersion: version })
  },

  resetSkip: () => {
    get().hydrate()
    const version = get().release?.version ?? null
    // FR-ABOUT-05r: resetting the skip must bring the card back, so the show count for the
    // version on screen is cleared too. A count that belongs to another version is left alone.
    const clearCard = version !== null && get().lastCardShownVersion === version
    const patch: Partial<UpdaterPrefs> = { skippedVersion: null }
    if (clearCard) {
      patch.lastCardShownVersion = null
      patch.cardShownCount = 0
    }
    set({
      skippedVersion: null,
      ...(clearCard ? { lastCardShownVersion: null, cardShownCount: 0 } : {})
    })
    persistPrefs(patch)
  },

  closeCard: () => set({ cardOpen: false }),

  /**
   * FR-ABOUT-05n: the host schedules `LAUNCH_CARD_DELAY_MS` and then asks to open the card. The
   * shared policy decides whether it may appear, so no timer and no local rule lives here; a
   * refused open leaves the card closed. The show is recorded here because this is the moment the
   * card is actually announced, which is what the two-show cap in FR-ABOUT-05o counts.
   */
  openCard: (context) => {
    get().hydrate()
    // FR-ABOUT-05r: "Show update prompts at launch" off silences the card entirely. The icon and the
    // sidebar signals stay, so the update is still one click away.
    if (!get().showPrompts) return false
    // One appearance must not spend both shows (FR-ABOUT-05o): if the card is already open the
    // call is a no-op, because the show was recorded when it opened.
    if (get().cardOpen) return true
    if (!shouldShowLaunchCard(get().state(), context)) return false
    // Records the show for the current version and sets `cardOpen`.
    get().markCardShown()
    return get().cardOpen
  },

  /** Record a show for the current version; the caller checks `shouldShowLaunchCard` first. */
  markCardShown: () => {
    get().hydrate()
    const version = get().release?.version
    if (version === undefined) return
    const next = nextCardState(get(), version)
    set({ ...next, cardOpen: true })
    persistPrefs({
      lastCardShownVersion: next.lastCardShownVersion,
      cardShownCount: next.cardShownCount
    })
  },

  // The panel and the card are mutually exclusive: opening the panel closes the card (FR-ABOUT-05h/05n).
  openPanel: () => set({ panelOpen: true, cardOpen: false, openedOnce: true }),
  closePanel: () => set({ panelOpen: false }),
  togglePanel: () => {
    if (get().panelOpen) {
      set({ panelOpen: false })
      return
    }
    set({ panelOpen: true, cardOpen: false, openedOnce: true })
  },

  /**
   * The automatic post-update path (FR-ABOUT-05n), called once on launch with the running version.
   * A stored version that differs means the app just updated, so the card shows once; a first run
   * has nothing to compare and must not claim an update.
   */
  syncRunningVersion: (version) => {
    get().hydrate()
    const stored = readUpdaterPrefs(prefsStorage).lastRunVersion
    if (stored !== null && stored !== version) set({ updatedTo: version })
    persistPrefs({ lastRunVersion: version })
  },

  /** Manual override for the final stage's IPC; `syncRunningVersion` is the automatic path. */
  markUpdatedTo: (version) => set({ updatedTo: version }),
  dismissUpdatedCard: () => set({ updatedTo: null }),

  devSet: (patch) => {
    // The dev switch must be deterministic, so a mock check, download or reconnect is stopped first.
    clearCheckTimer()
    checkGeneration += 1
    clearDownloadTimer()
    clearReconnectTimer()

    const current = get()
    // The switch has no "waiting for connection" state, so a paused download must not leak in.
    const next: Partial<UpdaterData> = { waitingForConnection: false }
    if (patch.phase !== undefined) {
      next.phase = patch.phase
      // A forced phase owns its fields; anything stale from the previous state would render wrongly.
      if (patch.error === undefined) next.error = patch.phase === 'error' ? current.error : null
      if (patch.progress === undefined) next.progress = patch.phase === 'downloading' ? 0 : null
      next.online = patch.phase !== 'offline'
      next.dismissedThisLaunch = false
      next.openedOnce = false
      next.cardOpen = false
    }
    if (patch.progress !== undefined) {
      next.progress = patch.progress === null ? null : clampProgress(patch.progress)
    }
    if (patch.error !== undefined) next.error = patch.error
    if (patch.release !== undefined) next.release = patch.release

    const release = patch.release !== undefined ? patch.release : current.release
    if (patch.phase !== undefined) {
      // A forced error remembers what failed, so the panel's Retry repeats it (FR-ABOUT-05h). The
      // switch is the only seam that can produce a failed download, and a release on screen means
      // the download is what failed; without one, the check is all that could have gone wrong.
      next.lastFailure = patch.phase === 'error' ? (release === null ? 'check' : 'download') : null
    }
    let skippedVersion = current.skippedVersion
    if (patch.release !== undefined) {
      // A newer release ends the old skip; the same version keeps it (FR-ABOUT-05o).
      skippedVersion = reconcileSkip(current.skippedVersion, release?.version ?? null)
    }
    if (patch.skipped === true) skippedVersion = release?.version ?? null
    if (patch.skipped === false) skippedVersion = null
    if (skippedVersion !== current.skippedVersion) {
      next.skippedVersion = skippedVersion
      persistPrefs({ skippedVersion })
    }

    set(next)
  }
}))

/**
 * Test seam: restore the starting state and drop every timer. Passing a storage also points the
 * prefs layer at it, which is how the Node tests exercise persistence without a DOM.
 */
export function resetUpdaterStoreForTests(storage?: StorageLike): void {
  clearCheckTimer()
  checkGeneration += 1
  clearDownloadTimer()
  clearReconnectTimer()
  hydrated = false
  prefsStorage = storage
  useUpdaterStore.setState(initialData())
}
