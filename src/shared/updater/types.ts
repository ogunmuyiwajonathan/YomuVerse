/**
 * Update UI state (FR-ABOUT-05j/05s), built mock-first (FR-ABOUT-05k).
 *
 * These types are the contract between the updater store and the surfaces that read it. The store is
 * the single source; the floating icon, the panel and the launch card read it today, while the
 * sidebar signals, the Settings rows and the app-shell mount land in the integration slice. They
 * live in `src/shared` because the final stage's main-process module fills the same shape from
 * `electron-updater` events, and nothing here may depend on the renderer or on Electron — the
 * whole UI is reviewable in a dev build before a release channel exists.
 */

export type UpdaterPhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error'
  | 'offline'

export interface UpdaterRelease {
  version: string
  currentVersion: string
  publishedAt: string // ISO date from the release
  sizeBytes: number | null // null when the release does not report one
  notes: string // GitHub release body, markdown
  critical: boolean // "critical" flag in the release notes
  url: string | null // View on GitHub
}

export interface UpdaterState {
  phase: UpdaterPhase
  release: UpdaterRelease | null
  progress: number | null // 0..100 while downloading
  error: string | null // already plain language, never raw IPC text (FR-UI-01)
  lastCheckedAt: string | null
  skippedVersion: string | null
  lastNotifiedVersion: string | null
  lastCardShownVersion: string | null
  cardShownCount: number
  dismissedCount: number // "Later" presses, persisted
  dismissedThisLaunch: boolean // session only: Later hides the icon until next launch
  openedOnce: boolean // session only: stops the pulse
  updatedTo: string | null // set once after an upgrade for the "Updated to X" card
}

/**
 * The store's starting point. `phase: 'idle'` is deliberate: an update check must never block or
 * delay startup (FR-ABOUT-05q), so the app opens as if there is nothing to say.
 */
export const DEFAULT_UPDATER_STATE: UpdaterState = {
  phase: 'idle',
  release: null,
  progress: null,
  error: null,
  lastCheckedAt: null,
  skippedVersion: null,
  lastNotifiedVersion: null,
  lastCardShownVersion: null,
  cardShownCount: 0,
  dismissedCount: 0,
  dismissedThisLaunch: false,
  openedOnce: false,
  updatedTo: null
}
