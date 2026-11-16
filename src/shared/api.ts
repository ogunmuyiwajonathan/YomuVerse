/** The typed contract exposed to the renderer as `window.api` (SYS-07). */

import type { Settings } from '@shared/settings'
import type { EngineStatusView } from '@shared/engine'
import type { FolderCheck, SetupInfo, SetupReposResult, StorageUsage, ClearCoversResult } from '@shared/setup'
import type {
  BrowsePage,
  BrowseRequest,
  DiscoveryResult,
  DiscoverySource,
  MangaDetails
} from '@shared/discovery'
import type { ExtensionAction, ExtensionsView } from '@shared/extensions'
import type { ChapterPageUrls } from '@shared/reader/chapter'
import type {
  LibraryEntry,
  LibraryToggleRequest,
  LibraryToggleResult
} from '@shared/library'
import type { CatalogueData, CatalogueRequest } from '@shared/discover/catalogue'
import type { SourceMatchResult } from '@shared/discover/types'

export type PickedFolder =
  | { readonly kind: 'picked'; readonly path: string }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly message: string }

/** One entry in the backup history list (FR-DATA-09). */
export type BackupKind = 'manual' | 'auto' | 'prerestore'

export interface BackupRecord {
  /** File name only — what the history list shows and the delete/restore calls take. */
  readonly file: string
  readonly path: string
  readonly bytes: number
  readonly createdAt: Date
  readonly kind: BackupKind
}

/** Result of `backup:restore` (FR-DATA-07). */
export interface RestoreResult {
  readonly state: 'IDLE' | 'SUCCESS' | 'FAILURE' | 'RESTORING_CATEGORIES' | 'RESTORING_MANGA' | 'RESTORING_META' | 'RESTORING_SETTINGS'
  readonly mangaProgress: number
  readonly totalManga: number
  readonly rolledBack: boolean
}

/** Status of the automatic backup scheduler (FR-DATA-08/13). */
export interface SchedulerStatus {
  readonly enabled: boolean
  readonly intervalMs: number | null
  readonly nextDue: Date | null
  readonly lastAutomatic: BackupRecord | null
}

export interface AppApi {
  /** App version from Electron, not from package.json (FR-ABOUT-01). */
  getVersion(): Promise<string>
  /** Native folder picker (FR-SYS-06). */
  pickFolder(title?: string): Promise<PickedFolder>
  /** Validated `settings.json` read (SRS 5.5, DAT-03). Returns the full settings object. */
  settingsGet(): Promise<Settings>
  /** Merge a patch into `settings.json` atomically; resolves with the saved settings. */
  settingsSet(patch: Partial<Settings>): Promise<Settings>
  /**
   * Shell zoom (D-71): clamp to 80–150 %, apply to the window and save the factor. Resolves with
   * the factor actually applied. `persist: false` applies without writing `uiZoom` (the Reader
   * runs at 100 % for the web page so its own zoom is never compounded). Reader zoom itself is
   * FR-RDR-04 and never comes through here.
   */
  setUiZoom(factor: number, persist?: boolean): Promise<number>
  /**
   * FR-RDR-39: hold the display awake while the reader is open and release it when it closes.
   * Resolves with whether the blocker is now active. The renderer never sees the Electron API.
   */
  setKeepAwake(enabled: boolean): Promise<boolean>
  /** Round-trip channel proving the bridge works (SYS-07). */
  testEcho(message: string): Promise<string>
  /**
   * Writes the technical cause of a translated error to `app.log` (NFR-05, FR-ABOUT-02).
   * The screen never renders this text.
   */
  logError(context: string, detail: string): Promise<void>
  /** Current engine lifecycle + self-test result (SYS-01, SYS-09). */
  engineStatus(): Promise<EngineStatusView>
  /** Subscribe to engine transitions; resolves to an unsubscribe function. */
  onEngineStatus(listener: (view: EngineStatusView) => void): () => void
  /** Last 50 engine log lines, already scrubbed of the launch password (D-27). */
  engineLogs(): Promise<string[]>
  /** Ask main to start the engine again (SYS-09). Progress arrives on `onEngineStatus`. */
  engineRestart(): Promise<void>
  /** Reveal the engine's data/log folder in the OS file manager. */
  engineOpenLogs(): Promise<void>

  // --- First launch (FR-SETUP-01..07) and storage (FR-DATA-01..04) -------------------------

  /** The resolved Data and Downloads folders. */
  setupInfo(): Promise<SetupInfo>
  /** Free space plus a real write check (FR-SETUP-02). */
  setupCheckFolder(path: string): Promise<FolderCheck>
  /**
   * Move the (still empty) app data to `path`, write `data-location.json` and relaunch.
   * Only offered during setup; changing the Data folder later is Stage 7.
   */
  setupSetDataDir(path: string): Promise<void>
  /** Seed URLs from the local-only `seed-repos.json`; empty when the owner has none. */
  setupSeedRepos(): Promise<string[]>
  /** Validate, save and hand the repo list to the engine (FR-SETUP-04). */
  setupSetRepos(repos: string[]): Promise<SetupReposResult>
  /** Measured usage for the storage screen; cached in main for a minute (FR-DATA-04). */
  storageUsage(force?: boolean): Promise<StorageUsage>

  /** Empties both cover caches (derived data only) and re-measures. */
  storageClearCovers(): Promise<ClearCoversResult>

  // --- Backup and restore (FR-DATA-06/07/09) -------------------------------------------

  /** Create a manual backup of the engine zip, `yomuverse.db` and `settings.json`. */
  backupCreate(): Promise<BackupRecord>
  /** List every owned backup archive, newest first. */
  backupList(): Promise<readonly BackupRecord[]>
  /** Delete one owned backup archive by file name. */
  backupDelete(file: string): Promise<void>
  /**
   * Restore from a backup archive: swap `yomuverse.db` and `settings.json`, then tell the
   * engine to restore its own data from the archive's engine zip. Polls until done.
   */
  backupRestore(filePath: string): Promise<RestoreResult>
  /** Poll one restore job. `null` when the engine has forgotten the id. */
  backupStatus(id: string): Promise<{
    readonly state: 'IDLE' | 'SUCCESS' | 'FAILURE' | 'RESTORING_CATEGORIES' | 'RESTORING_MANGA' | 'RESTORING_META' | 'RESTORING_SETTINGS'
    readonly mangaProgress: number
    readonly totalManga: number
  } | null>

  // --- Automatic backup scheduler (FR-DATA-08/13) -------------------------------------------

  /** Status of the automatic backup scheduler: next due time, last automatic backup. */
  backupSchedulerStatus(): Promise<{
    readonly enabled: boolean
    readonly intervalMs: number | null
    readonly nextDue: Date | null
    readonly lastAutomatic: BackupRecord | null
  }>

  /** Reconfigure the scheduler timer after settings change (autoBackup / keepBackups). */
  backupSchedulerReconfigure(): Promise<void>

  // --- Extensions and repos (Stage 2, FR-EXT-01..03) ---------------------------------------

  /** Configured repos plus the engine's whole catalogue (installed and offered). */
  extensionsList(): Promise<ExtensionsView>
  /**
   * Re-fetch every repo's index into the catalogue (the engine's `fetchExtensions`). Slow, so
   * the screen shows a fetching state; this is what makes new repos and updates appear.
   */
  extensionsSync(): Promise<ExtensionsView>
  /** Install, update or uninstall exactly one package; resolves with the refreshed view. */
  extensionsAct(pkgName: string, action: ExtensionAction): Promise<ExtensionsView>
  /** Validate, add to the engine and remember the repo (FR-EXT-04). */
  extensionsAddRepo(url: string): Promise<ExtensionsView>
  /** Remove the repo and every extension it provided (FR-EXT-04/D-57). */
  extensionsRemoveRepo(indexUrl: string): Promise<ExtensionsView>
  /**
   * One extension's icon as a `data:` URL, or null when the store ships none. Main fetches it
   * with the engine's credentials; the renderer never sees the password.
   */
  extensionsIcon(pkgName: string): Promise<string | null>

  // --- Images (FR-BRW-05) --------------------------------------------------------------------

  /**
   * A cover resized for a `width`-px box, as a `data:image/jpeg` URL, or null when it cannot be
   * produced. Main fetches with the engine's credentials and caches the result on disk, so a
   * repeat visit never touches the network. A caller that gets null keeps using the original URL.
   */
  coverThumbnail(url: string, width: number, title?: string): Promise<string | null>

  // --- Discovery: sources, browse, manga details (Stage 2, FR-BRW / FR-DET) ---------------

  /** Every source the engine has loaded, grouped under its extension by the UI. */
  discoverySources(): Promise<DiscoveryResult<readonly DiscoverySource[]>>
  /** One page of Popular / Latest / Search results for a source (FR-BRW-01..05). */
  discoveryBrowse(request: BrowseRequest): Promise<DiscoveryResult<BrowsePage>>
  /** One title with its chapters (FR-DET-01..06). Ready only; fails `engine_unavailable` before startup. */
  discoveryDetails(mangaId: number): Promise<DiscoveryResult<MangaDetails>>

  // --- Library (Stage 4, FR-LIB-01 / FR-DET-10) -------------------------------------------

  /**
   * The shelf, newest addition first, read straight from the engine's own library. The engine
   * owns `inLibrary` and `unreadCount`; nothing is duplicated in the renderer.
   */
  libraryList(): Promise<DiscoveryResult<readonly LibraryEntry[]>>

  /**
   * Put one title on the shelf (or take it off). Resolves with the state the engine confirmed,
   * so the button never guesses which way a toggle landed. Reversible, so the caller answers
   * with an Undo toast rather than a dialog (FR-UI-06).
   */
  librarySet(request: LibraryToggleRequest): Promise<DiscoveryResult<LibraryToggleResult>>

  // --- Reader: chapter pages (Stage 3, FR-RDR-01/02) ---------------------------------------

  /**
   * One chapter's page URLs, already resolved to the engine's loopback origin.
   *
   * The engine returns relative paths; guessing an origin in the renderer would break under
   * `file://` and widen the CSP, so the main process resolves them before they cross IPC.
   */
  readerChapterPages(chapterId: number): Promise<DiscoveryResult<ChapterPageUrls>>

  // --- Discover catalogue (Stage 4.5, FR-DSC-01..22) ---------------------------------------

  /**
   * One validated AniList request. Main refuses every call while `settings.discoveryEnabled` is
   * false, so opt-out cannot be bypassed by a stale renderer (FR-DSC-02).
   */
  discoveryCatalogue(request: CatalogueRequest): Promise<DiscoveryResult<CatalogueData>>

  /**
   * FR-DSC-19: ask one **installed** source whether it has a title. The renderer calls this once
   * per source so answers stream in; a source that errors never becomes "not found".
   */
  discoveryCheckSource(request: {
    readonly sourceId: string
    readonly sourceName: string
    readonly titles: readonly string[]
  }): Promise<DiscoveryResult<SourceMatchResult>>
}

declare global {
  interface Window {
    api: AppApi
  }
}
