/** The typed contract exposed to the renderer as `window.api` (SYS-07). */

import type { Settings } from '@shared/settings'
import type { ReadingTimeRequest, StatsEventRequest } from '@shared/stats'
import type { EngineStatusView } from '@shared/engine'
import type { FolderCheck, SetupInfo, SetupReposResult, StorageUsage, ClearCoversResult } from '@shared/setup'
import type { LocalArchiveResult } from '@shared/local'
import type { ScreenshotEntry, ScreenshotSaveRequest } from '@shared/screenshots'
import type {
  BrowsePage,
  BrowseRequest,
  DiscoveryResult,
  DiscoverySource,
  MangaDetails
} from '@shared/discovery'
import type { ExtensionAction, ExtensionsView } from '@shared/extensions'
import type { ChapterPageUrls } from '@shared/reader/chapter'
import type { LocalSourceStatus } from '@shared/localSource'
import type {
  BookmarkedChapter,
  CategoryAssignRequest,
  CategoryAssignResult,
  CategoryCreateRequest,
  CategoryCreateResult,
  CategoryDeleteRequest,
  CategoryDeleteResult,
  LibraryCategory,
  LibraryEntry,
  LibraryToggleRequest,
  LibraryToggleResult
} from '@shared/library'
import type { CategoryUpdateRequest, CategoryUpdateResult } from '@shared/categories'
import type { DownloadStatus, DownloadedChapters } from '@shared/download'
import type { UpdateRow } from '@shared/updatesFeed'
import type { UpdatesOutcome, UpdatesStatus } from '@shared/updates'
import type { CatalogueData, CatalogueRequest } from '@shared/discover/catalogue'
import type { SourceMatchResult } from '@shared/discover/types'
import type {
  NovelCreateRequest,
  NovelChapterProgressRequest,
  NovelEntry,
  NovelChapter,
  NovelHistory,
  NovelHistorySummary,
  NovelResult,
  NovelSource,
  NovelCategory,
  NovelCategoryDeleteResult,
  NovelCategoryRestoreRequest,
  NovelImportRequest,
  NovelImportProgress,
  NovelImportOutcome,
  NovelMetadataEditRequest,
  NovelPluginAddNovelRequest,
  NovelPluginCatalogue,
  NovelPluginDetail,
  NovelPluginInstallBatchRequest,
  NovelPluginInstallBatchResult,
  NovelPluginInstallProgress,
  NovelPluginInstallRequest,
  NovelPluginRepoRequest,
  NovelPluginRepoSetEnabledRequest,
  NovelPluginUninstallRequest,
  NovelSearchResult,
} from '@shared/novel'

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

/** FR-DATA-15: the main-owned file pick plus a read-only summary of the backup. */
export type BackupImportPreview =
  | { readonly kind: 'cancelled' }
  | {
      readonly kind: 'preview'
      readonly path: string
      readonly titles: number
      readonly categories: number
      /** Distinct engine source ids the file's titles belong to. */
      readonly sourceIds: readonly string[]
    }

/** FR-DATA-16: one title's downloads on disk, as the engine lays them out. */
export interface MangaDownloadSize {
  /** `<source folder>/<title folder>`: unique even when two sources share a title. */
  readonly key: string
  readonly source: string
  readonly title: string
  readonly bytes: number
}

export interface AppApi {
  /** App version from Electron, not from package.json (FR-ABOUT-01). */
  getVersion(): Promise<string>
  /** FR-NAV-14: true when the app was launched by the E2E harness (the splash is skipped). */
  appIsE2E(): Promise<boolean>
  /** Advert capture mode (`YOMUVERSE_CAPTURE=1` / `--capture`): clean-footage switches, inert otherwise. */
  appCapture(): Promise<boolean>
  /**
   * The throwaway test profile this launch runs in, or null for the real app. Every folder the app
   * writes lives under `%TEMP%\\yomuverse-profiles\\<name>\\`; the shell shows a badge and the
   * settings screen offers the test-profile-only resets.
   */
  appProfile(): Promise<string | null>
  /**
   * Test profile only: delete that profile's settings and Data-folder pointer, then relaunch, so
   * the next window is a genuine first launch. Rejects for the real app.
   */
  profileResetFirstRun(): Promise<void>
  /**
   * Test profile only: cancel this window's non-loopback HTTP(S) requests so the offline failure
   * states can be checked without unplugging anything. The engine (loopback) keeps working.
   * Resolves with the state now in force.
   */
  profileSetOffline(on: boolean): Promise<boolean>
  /** Native folder picker (FR-SYS-06). */
  pickFolder(title?: string): Promise<PickedFolder>
  /** Validated `settings.json` read (SRS 5.5, DAT-03). Returns the full settings object. */
  settingsGet(): Promise<Settings>
  /** Merge a patch into `settings.json` atomically; resolves with the saved settings. */
  settingsSet(patch: Partial<Settings>): Promise<Settings>
  /**
   * FR-RDR-24 / SRS 5.4: record one reader event. Main checks the stored incognito flag and drops
   * the write (DAT-02), so a stale renderer cannot record a private session.
   */
  statsEventRecord(request: StatsEventRequest): Promise<void>
  /** FR-STAT-04: add accumulated reading seconds to one local day; dropped while incognito. */
  statsReadingAdd(request: ReadingTimeRequest): Promise<void>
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
  /** Resolve a renderer-side `File` to its absolute filesystem path without the deprecated
   *  `File.path` (Electron). Used to hand dropped/picked files to the import pipeline. */
  getPathForFile(file: File): Promise<string>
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
  /** FR-DATA-16: downloads grouped per title, biggest first, for the storage manager. */
  storageDownloadsByManga(): Promise<readonly MangaDownloadSize[]>

  /** Empties both cover caches (derived data only) and re-measures. */
  storageClearCovers(): Promise<ClearCoversResult>
  /** FR-DATA-05: empties the engine's page cache through its own mutation and re-measures. */
  storageClearPages(): Promise<ClearCoversResult>

  /**
   * FR-DL-05: open a dropped `.cbz`/`.zip` as a local read-only item. The archive is unpacked
   * under the Data folder, keyed by a hash of its bytes, so dropping the same file twice reuses
   * one folder; the answer describes the pages the reader can show.
   */
  openArchiveBytes(name: string, bytes: Uint8Array): Promise<LocalArchiveResult>
  /** Pages of an already-opened archive, so a reload or a deep link still reads it. */
  archiveInfo(id: string): Promise<LocalArchiveResult>

  // --- Backup and restore (FR-DATA-06/07/09) -------------------------------------------

  /** Create a manual backup of the engine zip, `yomuverse.db` and `settings.json`. */
  backupCreate(): Promise<BackupRecord>
  /**
   * FR-DATA-15: pick a Mihon/Tachiyomi or engine backup through a main-owned dialog and report
   * what restoring it would need. The renderer never sees a path it did not pick through main.
   */
  backupPreviewImport(): Promise<BackupImportPreview>
  /** FR-DATA-15: restore the file the preview named; resolves when the engine has finished. */
  backupImportFile(filePath: string): Promise<void>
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

  /** FR-LIB-17: every bookmarked chapter on the shelf, for the Library's Bookmarked row. */
  libraryBookmarked(): Promise<DiscoveryResult<readonly BookmarkedChapter[]>>

  /**
   * FR-UI-09 automatic tour: the isolated in-memory demo data mode. Enter/exit switch the main
   * process between the real engine and demo data; snapshot/restore let Back rebuild a step.
   */
  demoEnter(): Promise<DiscoveryResult<boolean>>
  demoExit(): Promise<DiscoveryResult<void>>
  demoSnapshot(): Promise<DiscoveryResult<string>>
  demoRestore(snapshot: string): Promise<DiscoveryResult<void>>
  demoStatus(): Promise<DiscoveryResult<boolean>>

  /**
   * Put one title on the shelf (or take it off). Resolves with the state the engine confirmed,
   * so the button never guesses which way a toggle landed. Reversible, so the caller answers
   * with an Undo toast rather than a dialog (FR-UI-06).
   */
  librarySet(request: LibraryToggleRequest): Promise<DiscoveryResult<LibraryToggleResult>>

  /** FR-DET-03: every favourite key (`source:manga`) on this profile. */
  favouritesList(): Promise<DiscoveryResult<readonly string[]>>

  /** Flip the heart for one title. Returns the state the local store confirmed. */
  favouritesToggle(request: {
    mangaKey: string
    title: string
  }): Promise<DiscoveryResult<{ favourite: boolean }>>

  /** FR-DL-01: engine-owned queue; polled by the Downloads screen. */
  downloadsStatus(): Promise<DiscoveryResult<DownloadStatus>>
  readerBookmarkState(chapterId: number): Promise<DiscoveryResult<boolean>>
  readerBookmarkSet(chapterId: number, bookmarked: boolean): Promise<DiscoveryResult<void>>
  /** FR-SHOT-01..04: capture a page image and manage the local shelf. */
  screenshotsSave(request: ScreenshotSaveRequest): Promise<DiscoveryResult<ScreenshotEntry>>
  screenshotsList(): Promise<DiscoveryResult<readonly ScreenshotEntry[]>>
  screenshotsDelete(id: number): Promise<DiscoveryResult<void>>
  screenshotsClipboard(id: number): Promise<DiscoveryResult<void>>
  screenshotsData(id: number): Promise<DiscoveryResult<string>>
  screenshotsReveal(id: number): Promise<DiscoveryResult<void>>
  /** FR-UPD-10: mark a set of chapters read (or unread for Undo) in one engine call. */
  updatesMarkRead(ids: readonly number[], isRead: boolean): Promise<DiscoveryResult<{ marked: number }>>
  /** FR-UPD-03: the Updates feed built from the engine's local chapter table (no source fetch). */
  updatesFeed(): Promise<DiscoveryResult<readonly UpdateRow[]>>
  /** FR-UPD-01: current status of the library update check (running, progress, last check). */
  updatesStatus(): Promise<UpdatesStatus>
  /** Manual "Update library" run; resolves with how the run ended. */
  updatesCheckNow(): Promise<UpdatesOutcome>
  /** Stop the running update job (Cancel). */
  updatesCancel(): Promise<void>
  /** Subscribe to update-check status changes; resolves to an unsubscribe function. */
  onUpdatesStatus(listener: (status: UpdatesStatus) => void): () => void
  /** Chapters actually stored offline, independent of the queue. */
  downloadsDownloaded(): Promise<DiscoveryResult<DownloadedChapters>>
  downloadsEnqueue(chapterId: number): Promise<DiscoveryResult<void>>
  /** FR-DL-02/07: queue a batch after the free-space check. */
  downloadsEnqueueMany(chapterIds: readonly number[]): Promise<DiscoveryResult<{ queued: number }>>
  downloadsDequeue(chapterId: number): Promise<DiscoveryResult<void>>
  /** Permanently remove a stored chapter file (distinct from dequeue). */
  downloadsDeleteFile(chapterId: number): Promise<DiscoveryResult<void>>
  downloadsDeleteFiles(chapterIds: readonly number[]): Promise<DiscoveryResult<void>>
  /** FR-DL-02: move one queued chapter to a zero-based position. */
  downloadsReorder(chapterId: number, to: number): Promise<DiscoveryResult<void>>
  downloadsSet(started: boolean): Promise<DiscoveryResult<void>>
  /** FR-DL-02: empty the queue without touching downloaded files. */
  downloadsClear(): Promise<DiscoveryResult<void>>
  /**
   * FR-DL-08: point the engine's built-in Local source at one folder and re-index it. The
   * renderer saves `localSourceDir` first; null clears the path.
   */
  localSourceApply(dir: string | null): Promise<DiscoveryResult<LocalSourceStatus>>
  /** FR-DL-08: re-index the saved folder without changing it (Rescan, and the launch auto-scan). */
  localSourceRescan(): Promise<DiscoveryResult<LocalSourceStatus>>

  // --- Categories (Stage 4, FR-LIB-14) -----------------------------------------------------

  /** Every grouping the engine holds. The picker offers these; the shelf tabs count them. */
  categoriesList(): Promise<DiscoveryResult<readonly LibraryCategory[]>>

  /**
   * Create a grouping. The name is trimmed in the main process before it reaches the engine, so a
   * trailing space cannot produce two categories that look identical on the strip.
   */
  categoriesCreate(request: CategoryCreateRequest): Promise<DiscoveryResult<CategoryCreateResult>>

  /**
   * File one title into and out of groupings. Sends set operations rather than a replacement list,
   * and resolves with the title's categories after the write — the state the screen adopts.
   */
  categoriesSet(request: CategoryAssignRequest): Promise<DiscoveryResult<CategoryAssignResult>>

  /**
   * Delete a grouping. Its titles stay on the shelf and become unfiled — the engine drops the
   * membership, not the manga — which is why the picker confirms before it calls this.
   */
  categoriesDelete(request: CategoryDeleteRequest): Promise<DiscoveryResult<CategoryDeleteResult>>

  /**
   * FR-LIB-06: rename a grouping and/or mark it the default for new additions. Resolves with the
   * engine's category so the screen adopts the stored name/default, never its own guess.
   */
  categoriesUpdate(request: CategoryUpdateRequest): Promise<DiscoveryResult<CategoryUpdateResult>>

  // --- Reader: chapter pages (Stage 3, FR-RDR-01/02) ---------------------------------------

  /**
   * One chapter's page URLs, already resolved to the engine's loopback origin.
   *
   * The engine returns relative paths; guessing an origin in the renderer would break under
   * `file://` and widen the CSP, so the main process resolves them before they cross IPC.
   */
  readerChapterPages(chapterId: number): Promise<DiscoveryResult<ChapterPageUrls>>

  // --- Novels (Stage A, FR-NOV-01..12) -----------------------------------------------------

  /** List every imported novel, newest first. */
  novelsList(): Promise<NovelResult<readonly NovelEntry[]>>

  /** Get one novel by id, or null when it does not exist. */
  novelsGet(id: number): Promise<NovelResult<NovelEntry | null>>

  /** Create a novel from a local import. Resolves with the confirmed row. */
  novelsCreate(request: NovelCreateRequest): Promise<NovelResult<NovelEntry>>

  /** Delete a novel and all of its chapters and history. */
  novelsDelete(id: number): Promise<NovelResult<void>>

  /** Star or unstar a novel on the shelf. */
  novelsFavourite(request: {
    id: number
    favourite: boolean
  }): Promise<NovelResult<NovelEntry>>

  /** Persist a drag-to-reorder of the shelf. */
  novelsReorder(ids: readonly number[]): Promise<NovelResult<void>>

  /** List chapters for one novel, ordered by number. */
  novelChapters(novelId: number): Promise<NovelResult<readonly NovelChapter[]>>

  /** Get one chapter by id, or null when it does not exist. */
  novelChapter(chapterId: number): Promise<NovelResult<NovelChapter | null>>

  /** Replace all chapters for a novel (re-import / re-split). */
  novelChaptersReplace(request: {
    novelId: number
    chapters: ReadonlyArray<{
      readonly number: number
      readonly title: string | null
      readonly path: string
      readonly wordCount: number | null
      readonly updatedAt: number
    }>
  }): Promise<NovelResult<void>>

  /** Read the resume position for one chapter of one novel. */
  novelHistoryGet(request: { novelId: number; chapterId: number }): Promise<NovelResult<NovelHistory | null>>

  /** Save or update a resume position. */
  novelHistorySet(request: NovelChapterProgressRequest): Promise<NovelResult<void>>

  /** Every history row for one novel (chapter-list read/resume markers). */
  novelHistoryList(novelId: number): Promise<NovelResult<readonly NovelHistory[]>>

  /** Cross-novel reading history for the History tab, newest first. */
  novelHistoryListAll(): Promise<NovelResult<readonly NovelHistorySummary[]>>

  /** Sanitized chapter HTML for the reader. */
  novelChapterContent(chapterId: number): Promise<NovelResult<{ html: string; title: string | null; number: number }>>

  /** Import local novel files (or scan a folder). Progress arrives on `onNovelsImportProgress`. */
  novelsImportStart(request: NovelImportRequest): Promise<NovelResult<readonly NovelImportOutcome[]>>

  /** Subscribe to import progress; returns the unsubscribe function. */
  onNovelsImportProgress(listener: (progress: NovelImportProgress) => void): () => void

  /** Edit a novel's metadata (title, author, status, thumbnail). */
  novelsMetadataEdit(request: NovelMetadataEditRequest): Promise<NovelResult<NovelEntry>>

  /** List known novel sources (the "local" source is always present). */
  novelsSources(): Promise<NovelResult<readonly NovelSource[]>>

  /** List user categories. */
  novelsCategories(): Promise<NovelResult<readonly NovelCategory[]>>

  /** Toggle a source enabled/disabled (Local cannot be disabled). */
  novelsSourceToggle(request: { id: string; enabled: boolean }): Promise<NovelResult<void>>

  /** Create a user category. */
  novelCategoryCreate(request: { name: string; color: string | null }): Promise<NovelResult<NovelCategory>>

  /** Rename a user category (rejects empty or duplicate names). */
  novelCategoryRename(request: { id: number; name: string }): Promise<NovelResult<NovelCategory>>

  /** Delete a user category — clears shelf assignments, never deletes a novel. Returns undo data. */
  novelCategoryDelete(request: { id: number }): Promise<NovelResult<NovelCategoryDeleteResult>>

  /** Undo a category delete: re-inserts the category and restores shelf assignments. */
  novelCategoryRestore(request: NovelCategoryRestoreRequest): Promise<NovelResult<void>>

  // --- Novel plugin sources (LNReader-compatible, Stage B) ---------------------------------

  /** Every added repo, every plugin those repos list, and which plugin ids are installed. */
  novelPluginsCatalogue(): Promise<NovelResult<NovelPluginCatalogue>>

  /** Fetch a repo manifest, remember it, and return the refreshed catalogue. */
  novelPluginRepoAdd(request: NovelPluginRepoRequest): Promise<NovelResult<NovelPluginCatalogue>>

  /** Forget a repo (its plugins stay installed until uninstalled). */
  novelPluginRepoRemove(request: NovelPluginRepoRequest): Promise<NovelResult<NovelPluginCatalogue>>

  /** Disable a repo: its plugins disappear from Browse's install list, installed sources stay. */
  novelPluginRepoSetEnabled(
    request: NovelPluginRepoSetEnabledRequest
  ): Promise<NovelResult<NovelPluginCatalogue>>

  /** Download, compile and record one plugin as a source. */
  novelPluginInstall(request: NovelPluginInstallRequest): Promise<NovelResult<NovelPluginCatalogue>>

  /** Remove a plugin source, its bundle and its storage. */
  novelPluginUninstall(request: NovelPluginUninstallRequest): Promise<NovelResult<NovelPluginCatalogue>>

  /**
   * Install many plugins in one call. Progress arrives on `novel:plugins:install-progress`
   * (see `onNovelPluginInstallProgress`); the promise resolves when the queue is done.
   */
  novelPluginInstallBatch(
    request: NovelPluginInstallBatchRequest
  ): Promise<NovelResult<NovelPluginInstallBatchResult>>

  /** Stop a running batch: queued items are skipped, the ones already downloading finish. */
  novelPluginInstallBatchCancel(request: { batchId: string }): Promise<NovelResult<void>>

  /** Subscribe to batch progress. Returns an unsubscribe function. */
  onNovelPluginInstallProgress(listener: (progress: NovelPluginInstallProgress) => void): () => void

  /** A source's popular list (page is 1-based, as LNReader plugins expect). */
  novelPluginPopular(request: {
    pluginId: string
    page: number
  }): Promise<NovelResult<readonly NovelSearchResult[]>>

  /** Search one source. */
  novelPluginSearch(request: {
    pluginId: string
    query: string
    page: number
  }): Promise<NovelResult<readonly NovelSearchResult[]>>

  /** One novel's full record from its source, chapters included. */
  novelPluginDetail(request: {
    pluginId: string
    path: string
  }): Promise<NovelResult<NovelPluginDetail>>

  /** Put a plugin novel on the shelf: the row plus its chapter list, no chapter text yet. */
  novelPluginAddNovel(request: NovelPluginAddNovelRequest): Promise<NovelResult<NovelEntry>>

  /** A remote image as a data URL — the renderer's CSP forbids remote images. */
  novelCover(url: string): Promise<NovelResult<string | null>>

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
