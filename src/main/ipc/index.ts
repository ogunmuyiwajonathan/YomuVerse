import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, net, powerSaveBlocker, session, shell } from 'electron'
import { join, basename } from 'node:path'
import { readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { APP_NAME, ENGINE_DATA_DIR } from '@shared/config'
import type { PickedFolder } from '@shared/api'
import { IDLE_ENGINE_STATUS, type EngineStatusView } from '@shared/engine'
import type { Settings } from '@shared/settings'
import type { EngineClient, EngineBackupRestoreStatus } from '@main/engine/client'
import type { ReconcileReposResult } from '@main/engine/repos'
import type { SetupInfo, SetupReposResult, StorageUsage } from '@shared/setup'
import { createSettingsService, type SettingsService } from '@main/data/service'
import { createStatsService, type StatsService } from '@main/stats/service'
import { isReadingEventType, type ReadingTimeRequest } from '@shared/stats'
import { checkFolder, resolveDownloadsDir } from '@main/data/folders'
import { readSeedRepos } from '@main/data/seedRepos'
import {
  BackupError,
  createBackup,
  deleteBackup,
  listBackups,
  planRestore,
  readSettingsBytes,
  resolveBackupDir,
  stageRestore
} from '@main/data/backup'
import type { BackupRecord } from '@shared/api'
import type { BackupScheduler } from '@main/data/backupScheduler'
import { createStorageMeter, clearCacheDirectory, engineCacheRoots, mangaDownloadSizes, measureStorage, type StorageMeter } from '@main/data/storage'
import { summarizeTachibk } from '@main/data/tachibk'
import { createScreenshotService, SCREENSHOTS_SUBDIR, type ScreenshotService } from '@main/data/screenshots'
import { createDetailsCache } from '@main/db/detailsCache'
import type { ScreenshotEntry, ScreenshotSaveRequest } from '@shared/screenshots'
import type { ClearCoversResult } from '@shared/setup'
import { DATA_LOCATION_FILE, resolveAppDataDir } from '@main/data/dataLocation'
import { SETTINGS_FILE } from '@main/data/settings'
import { openArchiveBytes, readArchiveInfo } from '@main/local/archives'
import { afterChaptersRead, idsFromKeys, queueNextUnread } from '@main/downloads/smart'
import { applyLocalSource, scanLocalSource } from '@main/local/source'
import { demoMode } from '@main/demo/demoMode'
import type { LocalArchiveResult } from '@shared/local'
import {
  withoutLocalExtension,
  withoutLocalSource,
  type LocalSourceStatus
} from '@shared/localSource'
import { createRotatingLogger, type RotatingLogger } from '@main/services/logger'
import { offlineFetch, isOfflineSimulation, setOfflineSimulation } from '@main/offline'
import { RELAUNCH_FLAG } from '@main/profile'
import { applyShellZoom } from '@main/shellZoom'
import { repoUrlProblem } from '@shared/setup'
import { failure, success, type BrowsePage, type BrowseRequest, type DiscoveryChapter, type DiscoveryResult, type MangaDetails, type DiscoverySource } from '@shared/discovery'
import { EXTENSION_ACTIONS, type ExtensionAction, type ExtensionsView } from '@shared/extensions'
import type { UpdatesOutcome, UpdatesStatus } from '@shared/updates'
import { unreadUpdates, type UpdateRow } from '@shared/updatesFeed'
import type { ChapterPageUrls } from '@shared/reader/chapter'
import type {
  BookmarkedChapter,
  CategoryAssignResult,
  CategoryCreateResult,
  CategoryDeleteResult,
  LibraryCategory,
  LibraryEntry,
  LibraryToggleResult
} from '@shared/library'
import type { CategoryUpdateResult } from '@shared/categories'
import { DOWNLOAD_BATCH_LIMIT, freeSpaceFor, type DownloadStatus, type DownloadedChapters } from '@shared/download'
import { createDiscoveryService, toDiscoveryChapter, type DiscoveryService } from '@main/discovery/service'
import { createAniListCatalogue } from '@main/discovery/anilist'
import { createSourceCheckService, type SourceCheckRequest } from '@main/discovery/sourceCheck'
import type { CatalogueData, CatalogueFilters, CatalogueRequest } from '@shared/discover/catalogue'
import type { SourceMatchResult } from '@shared/discover/types'
import { createCoverCache, type CoverCache } from '@main/images/covers'
import { resizeCoverToJpeg } from '@main/images/resize'
import { createExtensionsService, type ExtensionsService } from '@main/extensions/service'
import { createKeepAwake } from '@main/power/keepAwake'
import { createNovelService, type NovelService, NOVELS_STORAGE_SUBDIR, NOVEL_SOURCE_LOCAL } from '@main/novels/service'
import { createFavouritesService, type FavouritesService } from '@main/library/favourites'
import { createPluginRegistry, type PluginRegistry } from '@main/novels/plugins/registry'
import { fetchCoverDataUrl } from '@main/novels/plugins/covers'
import { appDb } from '@main/index'
import { novelFailure, novelSuccess, type PluginRunResult } from '@shared/novel'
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
  NovelPluginCatalogue,
  NovelPluginDetail,
  NovelPluginInstallBatchResult,
  NovelSearchResult,
} from '@shared/novel'

/**
 * Every channel is registered here and validated there (SYS-07).
 *
 * Stage 1b: `settings:get` / `settings:set` now run through the validated, atomic
 * `settings.json` repository (`src/main/data`) that resolves the Data folder via
 * `data-location.json`. The Stage 0 stub repo is gone; this is the real data layer
 * the rest of the app will use (SYS-10).
 *
 * Stage 1a: the engine surface is a **set of hooks**, not an import of the runtime, so `main`
 * can own the lifecycle and this file stays a validated boundary (SYS-07, SYS-09).
 */

/** What the main process can do about the engine. Every hook has a safe no-op default. */
export interface EngineIpcHooks {
  status(): EngineStatusView
  /** Last 50 lines, password already scrubbed by the runtime (D-27). */
  logs(): readonly string[]
  /** Fire-and-forget: transitions arrive on `engine:status`. */
  restart(): void
  /** Reveal the engine's data/log folder in the OS file manager. */
  openLogs(): Promise<void>
  /** FR-SETUP-02: copy the (still empty) app data to `path`, write the pointer, relaunch. */
  switchDataDir?(path: string): Promise<void>
  /**
   * FR-SETUP-04 / SYS-11: hand a freshly saved repo list to the running engine and report what it
   * refused. `null` means the engine was not ready — the list is saved and the next launch
   * reconciles it, so the caller must not treat that as a failure.
   */
  reconcile?(repos: readonly string[]): Promise<ReconcileReposResult | null>
  /** Stage 2: run one catalogue/repo operation against the live engine. Ready only. */
  withClient<T>(run: (client: EngineClient) => Promise<T>): Promise<T>
  /** FR-DATA-06: the engine's own backup zip as bytes. Ready only. */
  createEngineBackup(): Promise<Buffer>
  /** FR-DATA-06: a consistent snapshot of `yomuverse.db` as bytes. Ready only. */
  readDbSnapshot(): Promise<Buffer>
  /** FR-DATA-07: close the app DB, swap in staged files, return a rollback handle. Ready only. */
  prepareRestore(stagedDbPath: string, stagedSettingsPath: string): Promise<{ rollback: () => Promise<void> }>
  /** Reopen the app DB after a restore (or after a rollback). */
  reopenDatabase(): Promise<void>
  /** FR-DATA-08/13: status of the automatic backup scheduler. */
  schedulerStatus(): {
    readonly enabled: boolean
    readonly intervalMs: number | null
    readonly nextDue: Date | null
    readonly lastAutomatic: BackupRecord | null
  }
  /** FR-DATA-08/13: reconfigure the scheduler timer after settings change. */
  schedulerReconfigure(): Promise<void>
  /** FR-UPD-01: the library update check status (persisted baseline + running progress). */
  updatesStatus(): UpdatesStatus
  /** Manual "Update library": runs the engine's own update job; resolves with the outcome. */
  updatesCheckNow(): Promise<UpdatesOutcome>
  /** Cancel the running library update job. */
  updatesCancel(): Promise<void>
  /** The updates interval setting changed: re-arm the schedule. */
  updatesReconfigure(): Promise<void>
}

const NO_ENGINE: EngineIpcHooks = {
  status: () => IDLE_ENGINE_STATUS,
  logs: () => [],
  restart: () => undefined,
  openLogs: async () => undefined,
  withClient: async <T>(): Promise<T> => {
    throw new Error('the engine is not ready yet')
  },
  createEngineBackup: async (): Promise<Buffer> => {
    throw new Error('the engine is not ready yet')
  },
  readDbSnapshot: async (): Promise<Buffer> => {
    throw new Error('the engine is not ready yet')
  },
  prepareRestore: async (): Promise<{ rollback: () => Promise<void> }> => {
    throw new Error('the engine is not ready yet')
  },
  reopenDatabase: async (): Promise<void> => {
    throw new Error('the engine is not ready yet')
  },
  schedulerStatus: () => ({
    enabled: false,
    intervalMs: null,
    nextDue: null,
    lastAutomatic: null
  }),
  schedulerReconfigure: async () => undefined,
  updatesStatus: () => ({
    running: false,
    progress: null,
    lastCheckAt: null,
    lastOutcome: null,
    lastError: null,
    nextDueAt: null,
    intervalHours: 0
  }),
  updatesCheckNow: async () => 'failed',
  updatesCancel: async () => undefined,
  updatesReconfigure: async () => undefined
}

/** What the renderer gets back from `backup:restore`. */
export interface RestoreResult {
  readonly state: EngineBackupRestoreStatus['state']
  readonly mangaProgress: number
  readonly totalManga: number
  readonly rolledBack: boolean
}

let settings: SettingsService | null = null
let storageMeter: StorageMeter | null = null
let backupScheduler: BackupScheduler | null = null
let novelService: NovelService | null = null
let screenshotService: ScreenshotService | null = null

function screenshotsDir(): string {
  return join(app.getPath('userData'), SCREENSHOTS_SUBDIR)
}

function screenshotServiceInstance(): ScreenshotService {
  if (screenshotService === null) {
    if (appDb === null) throw new Error('the app database is not open yet')
    screenshotService = createScreenshotService(appDb, screenshotsDir())
  }
  return screenshotService
}

function novelsDir(): string {
  return join(app.getPath('userData'), NOVELS_STORAGE_SUBDIR)
}

function novelServiceInstance(): NovelService {
  if (novelService === null) {
    if (appDb === null) throw new Error('the app database is not open yet')
    novelService = createNovelService({ db: appDb, novelsDir: novelsDir() })
  }
  return novelService
}

let favouritesService: FavouritesService | null = null

function favouritesInstance(): FavouritesService {
  if (favouritesService === null) {
    if (appDb === null) throw new Error('the app database is not open yet')
    favouritesService = createFavouritesService(appDb)
  }
  return favouritesService
}

let pluginRegistry: PluginRegistry | null = null

/**
 * The plugin registry is the only writer of plugin sources: it adds the `novel_sources` row
 * after a bundle compiles, and removes it together with the bundle and the plugin's storage.
 */
function pluginRegistryInstance(): PluginRegistry {
  if (pluginRegistry === null) {
    pluginRegistry = createPluginRegistry({
      novelsDir: novelsDir(),
      sources: {
        add: (id, name) => novelServiceInstance().addSource(id, name),
        remove: (id) => novelServiceInstance().removeSource(id),
        ids: () => novelServiceInstance().sourceIds(),
      },
      log: (message) => console.log(message),
    })
  }
  return pluginRegistry
}

let statsServiceInstanceValue: StatsService | null = null

function statsServiceInstance(): StatsService {
  if (statsServiceInstanceValue === null) {
    if (appDb === null) throw new Error('the app database is not open yet')
    statsServiceInstanceValue = createStatsService(appDb)
  }
  return statsServiceInstanceValue
}

export function setBackupScheduler(scheduler: BackupScheduler): void {
  backupScheduler = scheduler
}

/**
 * The throwaway test profile this launch is running in, or null for the real one. Set once by the
 * main entry point; the renderer only reads it to show its badge.
 */
let testProfileName: string | null = null

export function setTestProfile(name: string | null): void {
  testProfileName = name
}

/**
 * Advert capture mode for this launch (`YOMUVERSE_CAPTURE=1` / `--capture`), set once by
 * the main entry point. The renderer reads it to hide the test-profile badge and skip
 * the splash. Inert in a normal launch; never alters window z-order.
 */
let captureMode = false

export function setCaptureMode(on: boolean): void {
  captureMode = on
}

/**
 * The test-profile-only "Simulate offline" switch (owner 2026-12-07). Kept in main because the
 * block is a session request filter, not a renderer flag: images, discovery and the updater all go
 * through the same session, so one filter covers them. Loopback is never blocked — the engine lives
 * on 127.0.0.1, and an offline simulation that killed the engine would say nothing about what a
 * person sees when their internet drops.
 */
let offlineSimulation = false

function profileOnly(action: string): void {
  if (testProfileName === null) {
    throw new Error(`${action} is only available in a throwaway test profile.`)
  }
}

function isLoopback(url: string): boolean {
  try {
    const host = new URL(url).hostname
    return host === '127.0.0.1' || host === 'localhost' || host === '[::1]' || host === '::1'
  } catch {
    return false
  }
}

function applyOfflineSimulation(on: boolean): void {
  offlineSimulation = on
  const webRequest = session.defaultSession.webRequest
  if (!on) {
    webRequest.onBeforeRequest(null)
    return
  }
  webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    callback({ cancel: offlineSimulation && !isLoopback(details.url) })
  })
}

/** Stage 6: the renderer and the main process share one discovery service, held inside registerIpc. */
let updatesDiscovery: DiscoveryService | null = null
export function getUpdatesDiscovery(): DiscoveryService | null {
  return updatesDiscovery
}

function settingsService(): SettingsService {
  // The pointer file always lives in the default userData path (SRS 5).
  settings ??= createSettingsService(app.getPath('userData'))
  return settings
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function meter(): StorageMeter {
  storageMeter ??= createStorageMeter(async () => {
    const service = settingsService()
    const dataDir = await service.dataDir()
    const saved = await service.get()
    return measureStorage({
      dataDir,
      downloadsDir: resolveDownloadsDir(dataDir, saved.downloadsDir),
      engineRoot: join(dataDir, ENGINE_DATA_DIR),
      coversDir: join(app.getPath('userData'), 'thumbnail-cache')
    })
  })
  return storageMeter
}

export function registerIpc(engineHooks: Partial<EngineIpcHooks> = {}): void {
  const engine: EngineIpcHooks = { ...NO_ENGINE, ...engineHooks }

  ipcMain.handle('app:getVersion', () => app.getVersion())
  ipcMain.handle('app:isE2E', () => process.env['YOMUVERSE_E2E'] === '1')
  // The name of the throwaway profile this launch writes to, or null. The badge reads only this.
  ipcMain.handle('app:profile', () => testProfileName)
  // Advert capture mode for this launch; the badge and splash read only this.
  ipcMain.handle('app:isCapture', () => captureMode)

  /**
   * Owner 2026-12-07: walk the first-run wizard again without destroying the real installation.
   * Only a test profile reaches this: it deletes that profile's own settings and folder pointer,
   * then relaunches, so the next window is a genuine first launch (defaults, wizard, tours).
   * Deleting settings.json is the honest reset — every first-run flag lives there, and a profile
   * has nothing else worth keeping.
   */
  ipcMain.handle('profile:resetFirstRun', async (): Promise<void> => {
    profileOnly('Resetting first-run state')
    const dir = await resolveAppDataDir(app.getPath('userData'))
    await rm(join(dir, SETTINGS_FILE), { force: true })
    await rm(join(dir, DATA_LOCATION_FILE), { force: true })
    app.relaunch({ args: [...process.argv.slice(1), RELAUNCH_FLAG] })
    // `quit`, never `exit`: `exit` skips `before-quit`, which is the only place the engine is
    // stopped. Skipping it left an orphan JVM holding this profile's engine database, and the
    // relaunched app then sat in an engine restart loop.
    app.quit()
  })

  /** Owner 2026-12-07: the failure states, without unplugging the machine. Profile-only. */
  ipcMain.handle('profile:setOffline', (_event, on: unknown): boolean => {
    profileOnly('Simulating being offline')
    applyOfflineSimulation(on === true)
    setOfflineSimulation(on === true)
    return offlineSimulation
  })

  // NFR-05: the screen shows a translated sentence, this keeps the real cause for View Logs.
  // Lazily created so `registerIpc` stays synchronous; the file lands next to settings.json.
  let appLog: RotatingLogger | null = null
  ipcMain.handle('app:log', async (_event, context: unknown, detail: unknown): Promise<void> => {
    const line = `[renderer] ${typeof context === 'string' ? context : 'unknown'}: ${
      typeof detail === 'string' ? detail : String(detail)
    }`
    try {
      if (appLog === null) {
        appLog = createRotatingLogger({ dir: await resolveAppDataDir(app.getPath('userData')) })
      }
      appLog.error(line)
    } catch {
      // A broken log file must not swallow the action it was describing.
      console.error(line)
    }
  })

  // SYS-01/SYS-09: the renderer asks once on mount for the current snapshot, then follows the
  // 'engine:status' broadcast. Main is the only writer.
  ipcMain.handle('engine:status', () => engine.status())

  // SYS-09: Retry. Main starts the engine; the renderer never gets to pass options.
  ipcMain.handle('engine:restart', () => {
    engine.restart()
  })

  // D-27: the last 50 lines, so "View logs" works without finding a folder.
  ipcMain.handle('engine:logs', () => engine.logs())

  ipcMain.handle('engine:openLogs', () => engine.openLogs())

  ipcMain.handle('dialog:pickFolder', async (_event, title?: unknown): Promise<PickedFolder> => {
    if (title !== undefined && typeof title !== 'string') {
      return { kind: 'failed', message: 'title must be a string' }
    }
    const result = await dialog.showOpenDialog({
      title: typeof title === 'string' ? title : `Choose a folder for ${APP_NAME}`,
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return { kind: 'cancelled' }
    return { kind: 'picked', path: result.filePaths[0] }
  })

  ipcMain.handle('settings:get', (): Promise<Settings> => settingsService().get())

  ipcMain.handle('settings:set', async (_event, patch: unknown): Promise<Settings> => {
    if (!isPlainObject(patch)) {
      throw new Error('settings:set expects a plain object')
    }
    // Demo mode (FR-UI-09): the tour must never write real settings. Only the tour's own
    // progress keys pass through; everything else (picker prefs, storage, library) is dropped
    // and the current settings come back unchanged.
    if (demoMode.isActive()) {
      const filtered: Record<string, unknown> = {}
      for (const key of ['tours', 'tourProgress']) {
        if (key in patch) filtered[key] = patch[key]
      }
      if (Object.keys(filtered).length === 0) return settingsService().get()
      return settingsService().set(filtered as Partial<Settings>)
    }
    const saved = await settingsService().set(patch as Partial<Settings>)
    // A new Downloads folder invalidates the cached usage numbers.
    if ('downloadsDir' in patch) storageMeter = null
    // FR-DATA-08/13: if storage settings changed, reconfigure the scheduler timer.
    if ('storage' in patch) {
      await backupScheduler?.reconfigure()
    }
    // FR-UPD-01: a new update interval re-arms the library check schedule.
    if ('updates' in patch) {
      await engine.updatesReconfigure()
    }
    return saved
  })

  /**
   * DAT-02: the guard is here, in main, not only in the renderer. A stale tab cannot record a
   * private session after the owner turns incognito on.
   */
  ipcMain.handle('stats:event:record', async (_event, request: unknown): Promise<void> => {
    if ((await settingsService().get()).incognito) return
    if (!isPlainObject(request)) throw new Error('stats:event:record expects a request object')
    const value = request as Record<string, unknown>
    if (!isReadingEventType(value.type)) throw new Error('stats:event:record expects a known event type')
    if (value.mangaKey !== undefined && typeof value.mangaKey !== 'string') {
      throw new Error('stats:event:record expects a string mangaKey')
    }
    if (value.chapterKey !== undefined && typeof value.chapterKey !== 'string') {
      throw new Error('stats:event:record expects a string chapterKey')
    }
    if (value.pageIndex !== undefined && !Number.isInteger(value.pageIndex)) {
      throw new Error('stats:event:record expects an integer pageIndex')
    }
    statsServiceInstance().recordEvent({
      type: value.type,
      ...(typeof value.mangaKey === 'string' ? { mangaKey: value.mangaKey } : {}),
      ...(typeof value.chapterKey === 'string' ? { chapterKey: value.chapterKey } : {}),
      ...(Number.isInteger(value.pageIndex) ? { pageIndex: value.pageIndex as number } : {})
    })
    // FR-DL-09: the same events drive smart downloads. Fire and forget: a slow source must
    // never hold up the event write, and a failure is logged rather than shown in the reader.
    const ids = idsFromKeys(
      typeof value.mangaKey === 'string' ? value.mangaKey : undefined,
      typeof value.chapterKey === 'string' ? value.chapterKey : undefined
    )
    if (ids !== null) {
      const smart = (await settingsService().get()).downloads
      if (value.type === 'chapter_opened' && smart.nextWhileReading > 0) {
        void engine
          .withClient((client) =>
            queueNextUnread(client, ids.mangaId, ids.chapterId, smart.nextWhileReading)
          )
          .catch((cause: unknown) => console.warn('[main] smart downloads: next unread failed', cause))
      } else if (
        value.type === 'chapter_read' &&
        (smart.autoDeleteAfterRead || smart.keepLastPerManga > 0)
      ) {
        void engine
          .withClient((client) => afterChaptersRead(client, [ids.chapterId], smart))
          .then((outcome) => {
            if (outcome.failed > 0) {
              console.warn(`[main] smart downloads: ${outcome.failed} deletion(s) refused`)
            }
          })
          .catch((cause: unknown) => console.warn('[main] smart downloads: cleanup failed', cause))
      }
    }
  })

  ipcMain.handle('stats:reading:add', async (_event, request: unknown): Promise<void> => {
    if ((await settingsService().get()).incognito) return
    if (!isPlainObject(request)) throw new Error('stats:reading:add expects a request object')
    const value = request as Record<string, unknown>
    if (typeof value.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.day)) {
      throw new Error('stats:reading:add expects a YYYY-MM-DD day')
    }
    if (typeof value.mangaKey !== 'string' || value.mangaKey === '') {
      throw new Error('stats:reading:add expects a mangaKey')
    }
    if (typeof value.seconds !== 'number' || !Number.isFinite(value.seconds) || value.seconds <= 0 || value.seconds > 86400) {
      throw new Error('stats:reading:add expects seconds in 1..86400')
    }
    const time: ReadingTimeRequest = {
      day: value.day,
      mangaKey: value.mangaKey,
      seconds: value.seconds
    }
    statsServiceInstance().addReadingTime(time)
  })

  /*
   * D-71: shell zoom. The renderer sends a factor (Ctrl +/=, Ctrl −, Ctrl 0, Ctrl+wheel); main
   * clamps it, applies it to the sender's window and remembers it so `lockShellZoom` cannot undo
   * the choice on the next navigation. `persist: false` is the Reader's temporary 100 %: that
   * screen has its own page zoom (FR-RDR-04) and must not compound the shell factor. The saved
   * `uiZoom` is untouched in that case.
   */
  ipcMain.handle('ui:setZoom', async (event, factor: unknown, persist: unknown): Promise<number> => {
    if (typeof factor !== 'number' || !Number.isFinite(factor)) {
      throw new Error('ui:setZoom expects a finite number')
    }
    if (persist !== undefined && typeof persist !== 'boolean') {
      throw new Error('ui:setZoom expects an optional boolean')
    }
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win === null) throw new Error('ui:setZoom has no window')
    const zoom = applyShellZoom(win, factor)
    if (persist !== false) await settingsService().set({ uiZoom: zoom })
    return zoom
  })

  // --- Reader display (FR-RDR-39) ----------------------------------------------------------

  /*
   * One channel, one boolean: the renderer never gets to name a blocker type or an id. The blocker
   * is released when the reader unmounts (renderer), and again on `window-all-closed` / `will-quit`
   * because a destroyed renderer cannot run its own cleanup.
   */
  const keepAwake = createKeepAwake(powerSaveBlocker)
  ipcMain.handle('power:keepAwake', (_event, enabled: unknown): boolean => {
    if (typeof enabled !== 'boolean') {
      throw new Error('power:keepAwake expects a boolean')
    }
    return keepAwake.set(enabled)
  })
  app.on('window-all-closed', () => keepAwake.release())
  app.on('will-quit', () => keepAwake.release())

  // --- First launch (FR-SETUP) -------------------------------------------------------------

  ipcMain.handle('setup:info', async (): Promise<SetupInfo> => {
    const service = settingsService()
    const dataDir = await service.dataDir()
    const saved = await service.get()
    return {
      dataDir,
      downloadsDir: resolveDownloadsDir(dataDir, saved.downloadsDir),
      customDataDir: dataDir !== app.getPath('userData')
    }
  })

  ipcMain.handle('setup:checkFolder', (_event, path: unknown) => {
    if (typeof path !== 'string' || path.trim() === '') {
      throw new Error('setup:checkFolder expects a folder path')
    }
    return checkFolder(path)
  })

  ipcMain.handle('setup:setDataDir', async (_event, path: unknown): Promise<void> => {
    if (typeof path !== 'string' || path.trim() === '') {
      throw new Error('setup:setDataDir expects a folder path')
    }
    if (!engine.switchDataDir) throw new Error('the Data folder cannot be changed right now')
    const saved = await settingsService().get()
    if (saved.setupCompleted) {
      throw new Error('The Data folder can only be chosen during first launch.')
    }
    await engine.switchDataDir(path)
  })

  ipcMain.handle('setup:seedRepos', () => readSeedRepos(join(app.getAppPath(), 'seed-repos.json')))

  ipcMain.handle('setup:setRepos', async (_event, repos: unknown): Promise<SetupReposResult> => {
    if (!Array.isArray(repos) || repos.some((entry) => typeof entry !== 'string')) {
      throw new Error('setup:setRepos expects an array of URLs')
    }

    const rejected: { url: string; reason: string }[] = []
    const valid: string[] = []
    const seen = new Set<string>()

    for (const raw of repos as string[]) {
      const url = raw.trim()
      if (url === '') {
        rejected.push({ url: raw, reason: 'Enter a repo URL.' })
        continue
      }
      const problem = repoUrlProblem(url)
      if (problem !== null) {
        rejected.push({ url, reason: problem })
        continue
      }
      if (seen.has(url)) continue
      seen.add(url)
      valid.push(url)
    }

    await settingsService().set({ repos: valid })

    // Saving is the promise, but a save the engine refused is a failure the owner has to see
    // here — advancing on it is what leaves the catalogue silently empty (SYS-11).
    let report: ReconcileReposResult | null = null
    try {
      report = (await engine.reconcile?.(valid)) ?? null
    } catch (error) {
      // The list is still saved; the next launch reconciles it. Keep the detail in the log.
      console.error(`[ipc] repo reconcile failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    for (const failure of report?.failed ?? []) {
      rejected.push({ url: failure.url, reason: 'Could not be fetched. Check the URL and your internet connection.' })
    }

    return { repos: valid, rejected }
  })

  // --- Extensions (Stage 2, FR-EXT-01..03) --------------------------------------------------

  const extensions: ExtensionsService = createExtensionsService({
    withClient: (run) => engine.withClient(run),
    settings: settingsService(),
    repoProblem: repoUrlProblem,
    // SYS-11/SYS-12: settings own the repo list and the engine's copy is a cache. Re-add what the
    // engine lost before deciding the catalogue is empty — that read is what showed a silent
    // "No repos yet" for a profile whose setup ran while the repos were unreachable.
    reconcile: async (repos) => (await engine.reconcile?.(repos))?.failed ?? [],
    // A failed inventory sweep is recoverable (Refresh retries); keep the technical detail in
    // the log where View Logs can find it, never on screen.
    log: (message) => console.error(message)
  })

  ipcMain.handle('extensions:list', async (): Promise<ExtensionsView> => {
    if (demoMode.isActive()) return demoMode.extensionsView()
    const view = await extensions.list()
    const hasLocalDir = (await settingsService().get()).localSourceDir !== null
    return { ...view, extensions: withoutLocalExtension(view.extensions, hasLocalDir) }
  })

  ipcMain.handle('extensions:sync', async (): Promise<ExtensionsView> => {
    if (demoMode.isActive()) return demoMode.extensionsView()
    const view = await extensions.sync()
    const hasLocalDir = (await settingsService().get()).localSourceDir !== null
    return { ...view, extensions: withoutLocalExtension(view.extensions, hasLocalDir) }
  })

  ipcMain.handle('extensions:act', (_event, pkgName: unknown, action: unknown): Promise<ExtensionsView> => {
    if (typeof pkgName !== 'string' || pkgName.trim() === '') {
      throw new Error('extensions:act expects a package name')
    }
    if (typeof action !== 'string' || !EXTENSION_ACTIONS.includes(action as ExtensionAction)) {
      throw new Error('extensions:act expects install, update or uninstall')
    }
    if (demoMode.isActive()) return Promise.resolve(demoMode.act(pkgName, action as ExtensionAction))
    return extensions.act(pkgName, action as ExtensionAction)
  })

  ipcMain.handle('extensions:addRepo', (_event, url: unknown): Promise<ExtensionsView> => {
    if (typeof url !== 'string' || url.trim() === '') {
      throw new Error('extensions:addRepo expects a repo URL')
    }
    if (demoMode.isActive()) return Promise.resolve(demoMode.addRepo(url))
    return extensions.addRepo(url)
  })

  ipcMain.handle('extensions:removeRepo', (_event, indexUrl: unknown): Promise<ExtensionsView> => {
    if (typeof indexUrl !== 'string' || indexUrl.trim() === '') {
      throw new Error('extensions:removeRepo expects a repo URL')
    }
    if (demoMode.isActive()) return Promise.resolve(demoMode.removeRepo(indexUrl))
    return extensions.removeRepo(indexUrl)
  })

  // Icons are the one extensions call that moves bytes rather than JSON; it answers a data URL
  // so the renderer never needs the engine's credentials (CSP allows data:).
  ipcMain.handle('extensions:icon', (_event, pkgName: unknown): Promise<string | null> => {
    if (typeof pkgName !== 'string' || pkgName.trim() === '') {
      throw new Error('extensions:icon expects a package name')
    }
    if (demoMode.isActive()) return Promise.resolve(null)
    return extensions.icon(pkgName)
  })

  // --- Backup and restore (FR-DATA-06/07/09) ----------------------------------------------

  /** How long to wait between restore-status polls, and the overall ceiling. */
  const RESTORE_POLL_INTERVAL_MS = 2_000
  const RESTORE_POLL_CEILING_MS = 300_000

  async function backupDirectory(): Promise<string> {
    const service = settingsService()
    const [dataDir, saved] = await Promise.all([service.dataDir(), service.get()])
    return resolveBackupDir(dataDir, saved.storage.backupDir)
  }

  ipcMain.handle('backup:create', async (): Promise<BackupRecord> => {
    const dir = await backupDirectory()
    // The engine zip and the app DB snapshot are independent; read both in parallel.
    const [engineZip, dbBytes, settingsBytes] = await Promise.all([
      engine.createEngineBackup(),
      engine.readDbSnapshot(),
      readSettingsBytes(await settingsService().dataDir())
    ])
    return createBackup({
      dir,
      kind: 'manual',
      appVersion: app.getVersion(),
      engineZip,
      dbBytes,
      settingsBytes,
      keepManual: (await settingsService().get()).storage.keepBackups
    })
  })

  /**
   * FR-DATA-15: a Mihon/Tachiyomi `.tachibk` (or engine backup) picked through main's dialog and
   * validated by the engine before anything is written. The renderer only sees the preview.
   */
  ipcMain.handle('backup:previewImport', async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Import a Mihon or Tachiyomi backup',
      properties: ['openFile'],
      filters: [
        { name: 'Backups', extensions: ['tachibk', 'gz', 'zip', 'proto'] },
        { name: 'All files', extensions: ['*'] }
      ]
    })
    const filePath = picked.filePaths[0]
    if (picked.canceled || filePath === undefined) return { kind: 'cancelled' as const }
    // Read-only: the preview parses the gzipped protobuf, it never writes.
    const summary = summarizeTachibk(await readFile(filePath))
    return { kind: 'preview' as const, path: filePath, ...summary }
  })

  ipcMain.handle('backup:importFile', async (_event, filePath: unknown): Promise<void> => {
    if (typeof filePath !== 'string' || filePath.trim() === '') {
      throw new Error('backup:importFile expects a file path')
    }
    const bytes = await readFile(filePath)
    const id = await engine.withClient((client) =>
      client.restoreBackupBytes(bytes, basename(filePath))
    )
    // Same poll budget the app's own restore uses.
    const deadline = Date.now() + RESTORE_POLL_CEILING_MS
    while (Date.now() < deadline) {
      const status = await engine.withClient((client) => client.backupRestoreStatus(id))
      if (status?.state === 'SUCCESS') return
      if (status?.state === 'FAILURE') throw new Error('the engine could not restore that backup')
      await new Promise((resolve) => setTimeout(resolve, RESTORE_POLL_INTERVAL_MS))
    }
    throw new Error('the engine took too long to restore that backup')
  })

  ipcMain.handle('backup:list', async (): Promise<readonly BackupRecord[]> => {
    const dir = await backupDirectory()
    return listBackups(dir)
  })

  ipcMain.handle('backup:delete', async (_event, file: unknown): Promise<void> => {
    if (typeof file !== 'string' || file.trim() === '') {
      throw new Error('backup:delete expects a file name')
    }
    const dir = await backupDirectory()
    await deleteBackup(dir, file)
  })

  ipcMain.handle('backup:restore', async (_event, filePath: unknown): Promise<RestoreResult> => {
    if (typeof filePath !== 'string' || filePath.trim() === '') {
      throw new Error('backup:restore expects a file path')
    }

    const zip = await readFile(filePath)
    let plan
    try {
      plan = planRestore(zip)
    } catch (error) {
      throw new BackupError(
        `this file is not a readable backup: ${error instanceof Error ? error.message : String(error)}`
      )
    }

    // FR-DATA-07: an automatic safety backup before anything is replaced.
    const safetyDir = await backupDirectory()
    await createBackup({
      dir: safetyDir,
      kind: 'prerestore',
      appVersion: app.getVersion(),
      engineZip: await engine.createEngineBackup(),
      dbBytes: await engine.readDbSnapshot(),
      settingsBytes: await readSettingsBytes(await settingsService().dataDir()),
      keepManual: (await settingsService().get()).storage.keepBackups
    })

    // Stage the restored files, then swap the live DB and settings in place.
    const staging = join(tmpdir(), `yomuverse-restore-${Date.now()}`)
    const { dbPath, settingsPath } = await stageRestore(plan, staging)

    // `prepareRestore` closes the app DB and swaps in the restored files; it returns a rollback
    // that puts the originals back if the engine half of the restore fails.
    let restoreRollback: (() => Promise<void>) | null = null
    try {
      const { rollback } = await engine.prepareRestore(dbPath, settingsPath)
      restoreRollback = rollback

      // Upload the engine's backup zip to the running engine; it restores its own data asynchronously.
      const jobId = await engine.withClient((client) => client.restoreBackupBytes(zip, basename(filePath)))

      // Poll until the engine finishes (or fails).
      const deadline = Date.now() + RESTORE_POLL_CEILING_MS
      let status = await engine.withClient((client) => client.backupRestoreStatus(jobId))
      while (status !== null && status.state !== 'SUCCESS' && status.state !== 'FAILURE') {
        if (Date.now() > deadline) {
          throw new Error('engine restore did not finish within the time budget')
        }
        await new Promise((resolve) => setTimeout(resolve, RESTORE_POLL_INTERVAL_MS))
        status = await engine.withClient((client) => client.backupRestoreStatus(jobId))
      }

      if (status === null || status.state === 'FAILURE') {
        throw new Error(status === null ? 'engine restore job was forgotten' : 'engine restore failed')
      }

      return {
        state: status.state,
        mangaProgress: status.mangaProgress,
        totalManga: status.totalManga,
        rolledBack: false
      }
    } catch (error) {
      // Anything that fails after the swap: put the original files back and rethrow.
      if (restoreRollback !== null) await restoreRollback().catch(() => undefined)
      throw error
    } finally {
      await engine.reopenDatabase()
      await rm(staging, { recursive: true, force: true }).catch(() => undefined)
    }
  })

  ipcMain.handle('backup:status', async (_event, id: unknown): Promise<EngineBackupRestoreStatus | null> => {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new Error('backup:status expects a job id')
    }
    return engine.withClient((client) => client.backupRestoreStatus(id))
  })

  ipcMain.handle('backup:schedulerStatus', async (): Promise<{
    readonly enabled: boolean
    readonly intervalMs: number | null
    readonly nextDue: Date | null
    readonly lastAutomatic: BackupRecord | null
  }> => {
    if (backupScheduler === null) {
      return { enabled: false, intervalMs: null, nextDue: null, lastAutomatic: null }
    }
    // FR-DATA-13: the newest automatic copy's date is part of the status the UI shows.
    let lastAutomatic: BackupRecord | null = null
    try {
      const records = await listBackups(await backupDirectory())
      for (const record of records) {
        if (record.kind !== 'auto') continue
        if (lastAutomatic === null || record.createdAt.getTime() > lastAutomatic.createdAt.getTime()) {
          lastAutomatic = record
        }
      }
    } catch {
      lastAutomatic = null
    }
    return backupScheduler.status(lastAutomatic)
  })

  ipcMain.handle('backup:schedulerReconfigure', async (): Promise<void> => {
    await backupScheduler?.reconfigure()
  })

  // --- Covers (FR-BRW-05) ------------------------------------------------------------------

  /**
   * Longest main will wait for one cover. This is a stall-breaker, not a deadline the screen
   * waits for: the card paints the plain engine URL after 700 ms (`GRACE_MS` in MangaCover), so a
   * slow cover costs one cache miss, never an empty box.
   *
   * It is deliberately generous. The engine fetches the original from the source site with no
   * timeout of its own - measured here, one title answered in 36 ms while another had not
   * answered after 10 s. A short budget (8 s was tried) aborted exactly those slow covers, so
   * nothing was written to disk and the second visit was as slow as the first. Waiting lets the
   * background build finish and warm the cache for the next visit.
   */
  const COVER_FETCH_BUDGET_MS = 25_000

  // The renderer shows a 176 px card; the engine hands back the source's original. Resizing in
  // main and caching the result keeps twenty multi-megapixel JPEGs off the renderer's GPU, and
  // the disk half means a second visit renders before the network could answer.
  let covers: CoverCache | null = null
  function coverCache(): CoverCache {
    covers ??= createCoverCache({
      dir: join(app.getPath('userData'), 'thumbnail-cache'),
      // A dead or restarting engine answers null: the renderer falls back to the plain URL.
      // The budget is longer than the client's 15 s default on purpose - the engine waits on the
      // source site with no timeout of its own, and aborting early is what left slow covers
      // permanently uncached.
      fetchBytes: (target) =>
        engine.withClient((client) => client.coverBytes(target, COVER_FETCH_BUDGET_MS)).catch(() => null),
      resize: resizeCoverToJpeg
    })
    return covers
  }
  ipcMain.handle(
    'covers:thumbnail',
    (_event, url: unknown, width: unknown, title: unknown): Promise<string | null> => {
      if (typeof url !== 'string' || url.trim() === '') {
        throw new Error('covers:thumbnail expects a URL')
      }
      const boxWidth = typeof width === 'number' && Number.isFinite(width) ? width : 320
      const label = typeof title === 'string' ? title : ''
      return coverCache().thumbnail(url, boxWidth, label)
    }
  )

  // --- Discovery (Stage 2, FR-BRW / FR-DET / FR-NSFW) -------------------------------------

  const discovery: DiscoveryService = createDiscoveryService({
    // The hooks interface now types `withClient` with the full `EngineClient`, so discovery and
    // covers both get the methods they need without an upcast.
    withClient: (run) => engine.withClient(run)
  })
  updatesDiscovery = discovery

  function browseRequest(value: unknown): BrowseRequest {
    if (!isPlainObject(value)) throw new Error('discovery:browse expects a request object')
    const request = value as { sourceId?: unknown; kind?: unknown; page?: unknown; query?: unknown; filters?: unknown }
    if (typeof request.sourceId !== 'string' || request.sourceId.trim() === '') {
      throw new Error('discovery:browse expects a source id')
    }
    if (request.kind !== 'POPULAR' && request.kind !== 'LATEST' && request.kind !== 'SEARCH') {
      throw new Error("discovery:browse expects 'POPULAR', 'LATEST' or 'SEARCH'")
    }
    const page = request.page
    if (typeof page !== 'number' || !Number.isInteger(page) || page < 1) {
      throw new Error('discovery:browse expects a page number of 1 or greater')
    }
    return {
      sourceId: request.sourceId,
      kind: request.kind,
      page,
      ...(request.query === undefined ? {} : { query: String(request.query) })
    }
  }

  ipcMain.handle('discovery:sources', async (): Promise<DiscoveryResult<readonly DiscoverySource[]>> => {
    if (demoMode.isActive()) return success(demoMode.sources())
    const result = await discovery.sources()
    if (!result.ok) return result
    const hasLocalDir = (await settingsService().get()).localSourceDir !== null
    return { ok: true, data: withoutLocalSource(result.data, hasLocalDir) }
  })

  ipcMain.handle('discovery:browse', (_event, request: unknown): Promise<DiscoveryResult<BrowsePage>> => {
    const parsed = browseRequest(request)
    if (demoMode.isActive()) return Promise.resolve(success(demoMode.browse(parsed)))
    return discovery.browse(parsed)
  })

  /**
   * FR-DET / owner 2026-12-21: offline details exist only for titles the user downloaded.
   *
   * - Live fetches still refresh the cache, but only for a title with at least one stored
   *   downloaded chapter; any other title's row is dropped.
   * - Downloading warms the cache (and the Details-size cover) for that title.
   * - Removing the last downloaded chapter prunes the row.
   * - Offline, the cached copy answers immediately (no engine/source wait) with local read /
   *   download / bookmark flags overlaid, and is marked `cached: true` so the screen can say so.
   */
  const detailsCache = (): ReturnType<typeof createDetailsCache> | null => {
    if (appDb === null) return null
    try {
      return createDetailsCache(appDb)
    } catch {
      return null
    }
  }

  async function downloadedMangaIds(client: EngineClient): Promise<Set<number>> {
    const downloaded = await client.downloadedChapters()
    return new Set(downloaded.chapters.map((chapter) => chapter.manga.id))
  }

  async function overlayLocalChapters(cached: MangaDetails): Promise<MangaDetails> {
    try {
      const local = await engine.withClient((client) => client.mangaChapters(cached.manga.id))
      if (local.length === 0) return cached
      const byId = new Map(local.map((chapter) => [chapter.id, toDiscoveryChapter(chapter)]))
      return {
        ...cached,
        chapters: cached.chapters.map((chapter) => byId.get(chapter.id) ?? chapter)
      }
    } catch {
      // The engine is not ready: the cached copy is still the best answer available.
      return cached
    }
  }

  /** Warm details + Details cover for one title (after a download is queued). */
  async function warmDetails(mangaId: number): Promise<void> {
    const cache = detailsCache()
    if (cache === null) return
    try {
      const result = await discovery.details(mangaId)
      if (!result.ok) return
      cache.put(result.data)
      const url = result.data.manga.thumbnailUrl
      if (url !== null && url !== '') {
        void coverCache()
          .thumbnail(url, 320, result.data.manga.title)
          .catch(() => null)
      }
    } catch {
      // Best-effort: the next online Details visit refreshes the cache.
    }
  }

  async function warmDetailsForChapters(ids: readonly number[]): Promise<void> {
    try {
      const mangaIds = new Set<number>()
      await engine.withClient(async (client) => {
        for (const id of ids.slice(0, DOWNLOAD_BATCH_LIMIT)) {
          const mangaId = await client.chapterMangaId(id)
          if (mangaId !== null) mangaIds.add(mangaId)
        }
      })
      for (const mangaId of mangaIds) await warmDetails(mangaId)
    } catch {
      // Best-effort; a failed warm never affects the download itself.
    }
  }

  /** Drop cached details for titles that no longer have any stored downloaded chapter. */
  async function pruneDetailsCache(): Promise<void> {
    const cache = detailsCache()
    if (cache === null) return
    try {
      const keep = await engine.withClient((client) => downloadedMangaIds(client))
      cache.keepOnly(keep)
    } catch {
      // Best-effort.
    }
  }

  ipcMain.handle(
    'discovery:details',
    (_event, mangaId: unknown): Promise<DiscoveryResult<MangaDetails>> => {
      if (typeof mangaId !== 'number' || !Number.isInteger(mangaId) || mangaId <= 0) {
        throw new Error('discovery:details expects a manga id')
      }
      if (demoMode.isActive()) {
        const demo = demoMode.details(mangaId)
        return Promise.resolve(demo === null ? failure('failed', 'Demo title not found') : success(demo))
      }
      return (async (): Promise<DiscoveryResult<MangaDetails>> => {
        const cache = detailsCache()
        const cached = (): MangaDetails | null => {
          if (cache === null) return null
          try {
            return cache.get(mangaId)
          } catch {
            return null
          }
        }
        const serveCached = async (): Promise<DiscoveryResult<MangaDetails> | null> => {
          const hit = cached()
          if (hit === null) return null
          const overlaid = await overlayLocalChapters(hit)
          return success({ ...overlaid, cached: true })
        }
        const offline = !net.isOnline() || isOfflineSimulation()
        if (offline) {
          const served = await serveCached()
          if (served !== null) return served
          return failure(
            'failed',
            'You are offline. Download a chapter of this title to keep its details available offline.'
          )
        }
        try {
          const result = await discovery.details(mangaId)
          if (result.ok) {
            if (cache !== null) {
              try {
                const downloaded = await engine.withClient((client) => downloadedMangaIds(client))
                if (downloaded.has(mangaId)) cache.put(result.data)
                else cache.delete(mangaId)
              } catch {
                // The cache is best-effort; the live answer already succeeded.
              }
            }
            return result
          }
          const served = await serveCached()
          return served ?? result
        } catch (error) {
          const served = await serveCached()
          if (served !== null) return served
          return failure('failed', error instanceof Error ? error.message : String(error))
        }
      })()
    }
  )

  // --- Library (Stage 4, FR-LIB-01 / FR-DET-10) -------------------------------------------

  ipcMain.handle('library:list', async (): Promise<DiscoveryResult<readonly LibraryEntry[]>> => {
    if (demoMode.isActive()) return success(demoMode.libraryList())
    return discovery.library()
  })

  ipcMain.handle(
    'library:bookmarked',
    async (): Promise<DiscoveryResult<readonly BookmarkedChapter[]>> => {
      if (demoMode.isActive()) return success([])
      try {
        return success(await engine.withClient((client) => client.bookmarkedChapters()))
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'library:set',
    (_event, request: unknown): Promise<DiscoveryResult<LibraryToggleResult>> => {
      if (!isPlainObject(request)) throw new Error('library:set expects a request object')
      const value = request as { mangaId?: unknown; inLibrary?: unknown }
      if (typeof value.mangaId !== 'number' || !Number.isInteger(value.mangaId) || value.mangaId <= 0) {
        throw new Error('library:set expects a manga id')
      }
      if (typeof value.inLibrary !== 'boolean') {
        throw new Error('library:set expects inLibrary true or false')
      }
      if (demoMode.isActive()) {
        return Promise.resolve(success(demoMode.librarySet(value.mangaId, value.inLibrary)))
      }
      return discovery.setLibrary({ mangaId: value.mangaId, inLibrary: value.inLibrary })
    }
  )

  ipcMain.handle('favourites:list', (): Promise<DiscoveryResult<readonly string[]>> =>
    Promise.resolve(success(favouritesInstance().list()))
  )

  ipcMain.handle(
    'favourites:toggle',
    async (_event, request: unknown): Promise<DiscoveryResult<{ favourite: boolean }>> => {
      if (!isPlainObject(request)) throw new Error('favourites:toggle expects a request object')
      const value = request as { mangaKey?: unknown; title?: unknown }
      if (typeof value.mangaKey !== 'string' || value.mangaKey === '') {
        throw new Error('favourites:toggle expects a manga key')
      }
      if (typeof value.title !== 'string' || value.title.trim() === '') {
        throw new Error('favourites:toggle expects a title')
      }
      const result = favouritesInstance().toggle(value.mangaKey, value.title.trim())
      // SRS 5.4: these are events, and events are never written in incognito. Reuse the same
      // settings check as the stats channels so there is one rule for every writer.
      if (!(await settingsService().get()).incognito) {
        statsServiceInstance().recordEvent({
          type: result.favourite ? 'favourited' : 'unfavourited',
          mangaKey: value.mangaKey
        })
      }
      return success(result)
    }
  )

  // --- Stage 5: the engine owns the download queue ------------------------------------------

  /**
   * FR-UPD-10: one batch write for Read all and its Undo. The engine owns `isRead`, so marking a
   * set of chapters here is what removes them from the next feed fetch.
   */
  ipcMain.handle(
    'updates:markRead',
    async (_event, request: unknown): Promise<DiscoveryResult<{ marked: number }>> => {
      if (!isPlainObject(request)) return failure('failed', 'updates:markRead expects a request')
      const value = request as { ids?: unknown; isRead?: unknown }
      if (!Array.isArray(value.ids) || value.ids.length === 0) {
        return failure('failed', 'expected a non-empty list of chapter ids')
      }
      if (value.ids.length > 500) return failure('failed', 'at most 500 chapters per call')
      if (typeof value.isRead !== 'boolean') return failure('failed', 'isRead must be a boolean')
      const ids: number[] = []
      for (const id of value.ids) {
        if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
          return failure('failed', 'expected positive chapter ids')
        }
        ids.push(id)
      }
      try {
        await engine.withClient((client) => client.setChaptersRead(ids, value.isRead as boolean))
        // FR-DL-09: a chapter marked read counts as read for delete-after-read and keep-last.
        if (value.isRead === true) {
          const smart = (await settingsService().get()).downloads
          if (smart.autoDeleteAfterRead || smart.keepLastPerManga > 0) {
            void engine
              .withClient((client) => afterChaptersRead(client, ids, smart))
              .catch((cause: unknown) =>
                console.warn('[main] smart downloads: mark-read cleanup failed', cause)
              )
          }
          // Smart downloads may have removed the title's last stored chapter; prune its details.
          void pruneDetailsCache()
        }
        return success({ marked: ids.length })
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  // --- Updates (FR-UPD-01..05, owner 2026-12-21) -------------------------------------------

  ipcMain.handle('updates:status', (): UpdatesStatus => engine.updatesStatus())

  ipcMain.handle('updates:checkNow', (): Promise<UpdatesOutcome> => engine.updatesCheckNow())

  ipcMain.handle('updates:cancel', async (): Promise<void> => {
    await engine.updatesCancel()
  })

  /**
   * The Updates feed, read from the engine's local chapter table instead of re-fetching every
   * title's source page: fast, and the same rows whether the source is reachable or not.
   */
  ipcMain.handle('updates:feed', async (): Promise<DiscoveryResult<readonly UpdateRow[]>> => {
    try {
      if (demoMode.isActive()) {
        const titles = demoMode.libraryList().map((entry) => ({
          id: entry.id,
          title: entry.title,
          thumbnailUrl: entry.thumbnailUrl
        }))
        const byTitle = new Map<number, readonly DiscoveryChapter[]>()
        for (const title of titles) {
          const demo = demoMode.details(title.id)
          if (demo !== null) byTitle.set(title.id, demo.chapters)
        }
        return success(unreadUpdates(titles, byTitle))
      }
      return await engine.withClient(async (client) => {
        const mangas = await client.libraryMangas()
        const titles = mangas
          .filter((manga) => manga.inLibrary === true)
          .map((manga) => ({
            id: manga.id,
            title: manga.title,
            thumbnailUrl: manga.thumbnailUrl ?? null
          }))
        const byTitle = new Map<number, readonly DiscoveryChapter[]>()
        for (let i = 0; i < titles.length; i += 8) {
          const batch = titles.slice(i, i + 8)
          const chapters = await Promise.all(
            batch.map((title) =>
              client
                .mangaChapters(title.id)
                .then((rows) => rows.map(toDiscoveryChapter))
                .catch(() => [])
            )
          )
          batch.forEach((title, index) => byTitle.set(title.id, chapters[index] ?? []))
        }
        return success(unreadUpdates(titles, byTitle))
      })
    } catch (error) {
      return failure('failed', error instanceof Error ? error.message : String(error))
    }
  })

  // --- Reader toolbar actions ---------------------------------------------------------------

  ipcMain.handle(
    'reader:bookmarkState',
    async (_event, id: unknown): Promise<DiscoveryResult<boolean>> => {
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        return failure('failed', 'expected a chapter id')
      }
      try {
        return success(await engine.withClient((client) => client.chapterBookmarked(id)))
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'reader:bookmarkSet',
    async (_event, request: unknown): Promise<DiscoveryResult<void>> => {
      if (!isPlainObject(request)) return failure('failed', 'reader:bookmarkSet expects a request')
      const value = request as { id?: unknown; bookmarked?: unknown }
      if (typeof value.id !== 'number' || !Number.isInteger(value.id) || value.id <= 0) {
        return failure('failed', 'expected a chapter id')
      }
      if (typeof value.bookmarked !== 'boolean') return failure('failed', 'bookmarked must be a boolean')
      try {
        await engine.withClient((client) => client.setChapterBookmarked(value.id as number, value.bookmarked as boolean))
        return success(undefined)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  // --- Local screenshots (owner 2026-11-30) --------------------------------------------------

  ipcMain.handle(
    'screenshots:save',
    async (_event, request: unknown): Promise<DiscoveryResult<ScreenshotEntry>> => {
      if (!isPlainObject(request)) return failure('failed', 'screenshots:save expects a request')
      const value = request as unknown as ScreenshotSaveRequest & { bytes?: unknown }
      if (!(value.bytes instanceof Uint8Array)) return failure('failed', 'expected page bytes')
      if (typeof value.mangaTitle !== 'string' || typeof value.chapterTitle !== 'string') {
        return failure('failed', 'expected a title and chapter title')
      }
      try {
        const raw = Buffer.from(value.bytes)
        const image = nativeImage.createFromBuffer(raw)
        // Engine pages can be webp/jpeg; store one PNG format for the shelf and clipboard.
        const png = image.isEmpty() ? raw : image.toPNG()
        return success(
          await screenshotServiceInstance().save({
            mangaId: typeof value.mangaId === 'number' ? value.mangaId : null,
            mangaTitle: value.mangaTitle,
            chapterId: typeof value.chapterId === 'number' ? value.chapterId : null,
            chapterTitle: value.chapterTitle,
            pageNumber: Number.isInteger(value.pageNumber) ? value.pageNumber : 1,
            sourceUrl: typeof value.sourceUrl === 'string' ? value.sourceUrl : null,
            bytes: new Uint8Array(png)
          })
        )
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle('screenshots:list', (): DiscoveryResult<readonly ScreenshotEntry[]> => {
    try {
      return success(screenshotServiceInstance().list())
    } catch (error) {
      return failure('failed', error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle(
    'screenshots:delete',
    async (_event, id: unknown): Promise<DiscoveryResult<void>> => {
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        return failure('failed', 'expected a screenshot id')
      }
      try {
        await screenshotServiceInstance().remove(id)
        return success(undefined)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'screenshots:clipboard',
    async (_event, id: unknown): Promise<DiscoveryResult<void>> => {
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        return failure('failed', 'expected a screenshot id')
      }
      try {
        const found = screenshotServiceInstance().list().find((row) => row.id === id)
        if (!found) return failure('not_found', 'That screenshot is gone')
        const image = nativeImage.createFromBuffer(await readFile(found.filePath))
        if (image.isEmpty()) return failure('failed', 'That image could not be read')
        const png = image.toPNG()
        const item = { 'image/png': png } as unknown as Parameters<typeof clipboard.write>[0][number]
        await clipboard.write([item])
        return success(undefined)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'screenshots:data',
    async (_event, id: unknown): Promise<DiscoveryResult<string>> => {
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        return failure('failed', 'expected a screenshot id')
      }
      try {
        const found = screenshotServiceInstance().list().find((row) => row.id === id)
        if (!found) return failure('not_found', 'That screenshot is gone')
        const png = await readFile(found.filePath)
        return success(`data:image/png;base64,${png.toString('base64')}`)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle('screenshots:reveal', (_event, id: unknown): DiscoveryResult<void> => {    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
      return failure('failed', 'expected a screenshot id')
    }
    const found = screenshotServiceInstance().list().find((row) => row.id === id)
    if (!found) return failure('not_found', 'That screenshot is gone')
    shell.showItemInFolder(found.filePath)
    return success(undefined)
  })

  ipcMain.handle('downloads:status', async (): Promise<DiscoveryResult<DownloadStatus>> => {
    try {
      if (demoMode.isActive()) return success(demoMode.status())
      return success(await engine.withClient((client) => client.downloadStatus()))
    } catch (error) {
      return failure('failed', error instanceof Error ? error.message : String(error))
    }
  })

  async function downloadWrite(
    run: (client: EngineClient) => Promise<void>
  ): Promise<DiscoveryResult<void>> {
    try {
      await engine.withClient(run)
      return success(undefined)
    } catch (error) {
      return failure('failed', error instanceof Error ? error.message : String(error))
    }
  }

  const chapterId = (value: unknown): number => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
      throw new Error('expected a positive chapter id')
    }
    return value
  }

  /**
   * FR-DL-07: one free-space rule for every path that queues, so a single chapter is refused on
   * the same arithmetic as a batch. Throwing keeps the message the verdict wrote, and
   * `downloadWrite` turns it into the failure the caller toasts.
   */
  async function assertFreeSpace(count: number): Promise<void> {
    const verdict = freeSpaceFor(count, (await meter().get()).freeBytes)
    if (!verdict.ok) throw new Error(verdict.message ?? 'Not enough free space')
  }

  /**
   * FR-DL-09 (4): the optional downloads cap, checked beside the free-space rule on every queue
   * path. 0 means no cap. The meter caches its scan, so this reads the same numbers the Data and
   * storage screen shows instead of walking the folder again.
   */
  async function assertStorageCap(): Promise<void> {
    const capMb = (await settingsService().get()).downloads.storageCapMb
    if (capMb <= 0) return
    const usedMb = Math.round((await meter().get()).downloadsBytes / (1024 * 1024))
    if (usedMb >= capMb) {
      throw new Error(
        `Downloads are at the ${capMb} MB storage cap (${usedMb} MB used). Remove some chapters or raise the cap in Settings.`
      )
    }
  }

  ipcMain.handle(
    'downloads:downloaded',
    async (): Promise<DiscoveryResult<DownloadedChapters>> => {
      try {
        if (demoMode.isActive()) return success(demoMode.downloaded())
        return success(await engine.withClient((client) => client.downloadedChapters()))
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'downloads:enqueue',
    async (_event, request: unknown): Promise<DiscoveryResult<void>> => {
      let id: number
      try {
        id = chapterId(request)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
      if (demoMode.isActive()) {
        demoMode.enqueue(id)
        return success(undefined)
      }
      const result = await downloadWrite(async (client) => {
        await assertFreeSpace(1)
        await assertStorageCap()
        await client.enqueueDownload(id)
      })
      // Owner 2026-12-21: downloading a chapter makes this title readable offline, so warm its
      // details + cover cache now (best-effort; the download itself already succeeded).
      if (result.ok) void warmDetailsForChapters([id])
      return result
    }
  )

  ipcMain.handle('downloads:dequeue', async (_event, request: unknown): Promise<DiscoveryResult<void>> => {
    if (demoMode.isActive()) {
      try {
        demoMode.dequeue(chapterId(request))
        return success(undefined)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
    return downloadWrite((client) => client.dequeueDownload(chapterId(request)))
  })

  // Deleting stored chapter files is permanent and deliberately a different IPC from dequeue.
  ipcMain.handle('downloads:delete-file', async (_event, request: unknown): Promise<DiscoveryResult<void>> => {
    if (demoMode.isActive()) {
      try {
        demoMode.deleteFile(chapterId(request))
        return success(undefined)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
    const result = await downloadWrite((client) => client.deleteDownloadedChapter(chapterId(request)))
    // Owner 2026-12-21: offline details exist only while a title has stored downloads.
    if (result.ok) void pruneDetailsCache()
    return result
  })

  ipcMain.handle(
    'downloads:delete-files',
    async (_event, request: unknown): Promise<DiscoveryResult<void>> => {
      if (!Array.isArray(request) || request.length === 0) {
        return failure('failed', 'expected a non-empty list of chapter ids')
      }
      let ids: number[]
      try {
        ids = [...new Set(request.map((id) => chapterId(id)))]
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
      if (demoMode.isActive()) {
        for (const id of ids) demoMode.deleteFile(id)
        return success(undefined)
      }
      const result = await downloadWrite(async (client) => {
        // The engine takes a bounded batch per write, like enqueue-many.
        for (let i = 0; i < ids.length; i += DOWNLOAD_BATCH_LIMIT) {
          await client.deleteDownloadedChapters(ids.slice(i, i + DOWNLOAD_BATCH_LIMIT))
        }
      })
      if (result.ok) void pruneDetailsCache()
      return result
    }
  )

  ipcMain.handle('downloads:set', (_event, request: unknown): Promise<DiscoveryResult<void>> => {
    if (typeof request !== 'boolean') {
      return Promise.resolve(failure('failed', 'downloads:set expects started true or false'))
    }
    if (demoMode.isActive()) {
      demoMode.setStarted(request)
      return Promise.resolve(success(undefined))
    }
    return downloadWrite((client) => client.setDownloader(request))
  })

  const chapterIdList = (value: unknown): number[] => {
    if (!Array.isArray(value) || value.length === 0) {
      throw new Error('expected a non-empty list of chapter ids')
    }
    if (value.length > DOWNLOAD_BATCH_LIMIT) {
      throw new Error(`at most ${DOWNLOAD_BATCH_LIMIT} chapters per batch`)
    }
    const ids = value.map((id) => chapterId(id))
    return [...new Set(ids)]
  }

  /**
   * FR-DL-07: a batch is checked against the drive before anything is queued. The engine reports
   * a full disk only after a chapter fails, which reads as a silent failure; this refuses up front
   * with the numbers in the message.
   */
  ipcMain.handle(
    'downloads:enqueue-many',
    async (_event, request: unknown): Promise<DiscoveryResult<{ queued: number }>> => {
      let ids: number[]
      try {
        ids = chapterIdList(request)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
      if (demoMode.isActive()) {
        for (const id of ids) demoMode.enqueue(id)
        return success({ queued: ids.length })
      }
      try {
        await assertFreeSpace(ids.length)
        await assertStorageCap()
        await engine.withClient((client) => client.enqueueDownloads(ids))
        void warmDetailsForChapters(ids)
        return success({ queued: ids.length })
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle('downloads:reorder', (_event, request: unknown): Promise<DiscoveryResult<void>> => {
    if (!isPlainObject(request)) {
      return Promise.resolve(failure('failed', 'downloads:reorder expects { chapterId, to }'))
    }
    let chapter: number
    let to: number
    try {
      chapter = chapterId(request['chapterId'])
      const raw = request['to']
      if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new Error('expected a zero-based position')
      }
      to = raw
    } catch (error) {
      return Promise.resolve(failure('failed', error instanceof Error ? error.message : String(error)))
    }
    if (demoMode.isActive()) {
      demoMode.reorder(chapter, to)
      return Promise.resolve(success(undefined))
    }
    return downloadWrite((client) => client.reorderDownload(chapter, to))
  })

  ipcMain.handle('downloads:clear', async (): Promise<DiscoveryResult<void>> => {
    if (demoMode.isActive()) {
      demoMode.clear()
      return success(undefined)
    }
    return downloadWrite((client) => client.clearDownloader())
  })

  // --- Demo mode (FR-UI-09): in-memory only, torn down on exit; never touches real data. ----

  ipcMain.handle('demo:enter', async (): Promise<DiscoveryResult<boolean>> => {
    demoMode.enter()
    return success(true)
  })

  ipcMain.handle('demo:exit', async (): Promise<DiscoveryResult<void>> => {
    demoMode.exit()
    return success(undefined)
  })

  ipcMain.handle('demo:snapshot', async (): Promise<DiscoveryResult<string>> =>
    success(demoMode.snapshot())
  )

  ipcMain.handle(
    'demo:restore',
    async (_event, json: unknown): Promise<DiscoveryResult<void>> => {
      if (typeof json !== 'string') return failure('failed', 'demo:restore expects a snapshot string')
      try {
        demoMode.restore(json)
        return success(undefined)
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle('demo:status', async (): Promise<DiscoveryResult<boolean>> =>
    success(demoMode.isActive())
  )

  // --- Categories (Stage 4, FR-LIB-14) -----------------------------------------------------

  ipcMain.handle('categories:list', (): Promise<DiscoveryResult<readonly LibraryCategory[]>> =>
    demoMode.isActive()
      ? Promise.resolve(success(demoMode.categories()))
      : discovery.categories()
  )

  ipcMain.handle(
    'categories:create',
    (_event, request: unknown): Promise<DiscoveryResult<CategoryCreateResult>> => {
      if (!isPlainObject(request)) throw new Error('categories:create expects a request object')
      const name = (request as { name?: unknown }).name
      if (typeof name !== 'string') throw new Error('categories:create expects a name')
      return discovery.createCategory({ name })
    }
  )

  ipcMain.handle(
    'categories:set',
    (_event, request: unknown): Promise<DiscoveryResult<CategoryAssignResult>> => {
      if (!isPlainObject(request)) throw new Error('categories:set expects a request object')
      const value = request as { mangaId?: unknown; add?: unknown; remove?: unknown }
      if (typeof value.mangaId !== 'number' || !Number.isInteger(value.mangaId) || value.mangaId <= 0) {
        throw new Error('categories:set expects a manga id')
      }
      const ids = (input: unknown, field: string): number[] => {
        if (input === undefined) return []
        // `>= 0`, not `> 0`: the engine's default grouping has id 0 and is a legitimate target.
        if (
          !Array.isArray(input) ||
          input.some((id) => typeof id !== 'number' || !Number.isInteger(id) || id < 0)
        ) {
          throw new Error(`categories:set expects ${field} to be a list of category ids`)
        }
        return input as number[]
      }
      return discovery.setCategories({
        mangaId: value.mangaId,
        add: ids(value.add, 'add'),
        remove: ids(value.remove, 'remove')
      })
    }
  )

  ipcMain.handle(
    'categories:delete',
    (_event, request: unknown): Promise<DiscoveryResult<CategoryDeleteResult>> => {
      if (!isPlainObject(request)) throw new Error('categories:delete expects a request object')
      const categoryId = (request as { categoryId?: unknown }).categoryId
      // Non-negative: category 0 is the engine's own "Default" grouping, not an invalid id.
      if (typeof categoryId !== 'number' || !Number.isInteger(categoryId) || categoryId < 0) {
        throw new Error('categories:delete expects a category id')
      }
      return discovery.deleteCategory({ categoryId })
    }
  )

  ipcMain.handle(
    'categories:update',
    (_event, request: unknown): Promise<DiscoveryResult<CategoryUpdateResult>> => {
      if (!isPlainObject(request)) throw new Error('categories:update expects a request object')
      const value = request as { categoryId?: unknown; name?: unknown; default?: unknown }
      const categoryId = value.categoryId
      if (typeof categoryId !== 'number' || !Number.isInteger(categoryId) || categoryId < 0) {
        throw new Error('categories:update expects a category id')
      }
      if (value.name !== undefined && typeof value.name !== 'string') {
        throw new Error('categories:update expects name to be a string')
      }
      if (value.default !== undefined && typeof value.default !== 'boolean') {
        throw new Error('categories:update expects default to be a boolean')
      }
      return discovery.updateCategory({
        categoryId,
        name: value.name,
        default: value.default
      })
    }
  )

  // --- Novels (Stage A, FR-NOV-01..12) -----------------------------------------------------

  ipcMain.handle(
    'novels:list',
    async (): Promise<NovelResult<readonly NovelEntry[]>> => {
      try {
        const data = novelServiceInstance().listNovels()
        return novelSuccess(data)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novels:get',
    async (_event, id: unknown): Promise<NovelResult<NovelEntry | null>> => {
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        throw new Error('novels:get expects a novel id')
      }
      try {
        const data = novelServiceInstance().getNovel(id) ?? null
        return novelSuccess(data)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novels:create',
    async (_event, request: unknown): Promise<NovelResult<NovelEntry>> => {
      if (!isPlainObject(request)) throw new Error('novels:create expects a request object')
      const value = request as unknown as NovelCreateRequest
      if (typeof value.source !== 'string' || value.source.trim() === '') {
        throw new Error('novels:create expects a source')
      }
      if (typeof value.title !== 'string' || value.title.trim() === '') {
        throw new Error('novels:create expects a title')
      }
      try {
        await novelServiceInstance().ensureStorageDir()
        return novelServiceInstance().createNovel(value)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novels:delete',
    async (_event, id: unknown): Promise<NovelResult<void>> => {
      if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
        throw new Error('novels:delete expects a novel id')
      }
      try {
        const service = novelServiceInstance()
        // The row names the files that outlive it: imported chapter HTML for a local novel, and
        // the plugin's own chapter paths for a source novel. Both are read before the delete.
        const novel = service.getNovel(id) ?? null
        const chapterPaths =
          novel === null ? [] : service.listChapters(id).map((chapter) => chapter.path)
        const result = service.deleteNovel(id)
        if (result.ok && novel !== null) {
          if (novel.source === 'local') {
            void rm(join(novelsDir(), 'imports', String(id)), { recursive: true, force: true })
              .catch(() => {})
          } else {
            // A failed cache sweep must never turn a successful delete into an error.
            void pluginRegistryInstance()
              .forgetChapters(novel.source, chapterPaths)
              .catch(() => {})
          }
        }
        return result
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novels:favourite',
    async (_event, request: unknown): Promise<NovelResult<NovelEntry>> => {
      if (!isPlainObject(request)) throw new Error('novels:favourite expects a request object')
      const value = request as { id?: unknown; favourite?: unknown }
      if (typeof value.id !== 'number' || !Number.isInteger(value.id) || value.id <= 0) {
        throw new Error('novels:favourite expects a novel id')
      }
      if (typeof value.favourite !== 'boolean') {
        throw new Error('novels:favourite expects a boolean favourite')
      }
      try {
        return novelServiceInstance().setNovelFavourite(value.id, value.favourite)
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novels:reorder',
    async (_event, ids: unknown): Promise<NovelResult<void>> => {
      if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'number' && Number.isInteger(id))) {
        throw new Error('novels:reorder expects an array of novel ids')
      }
      try {
        return novelServiceInstance().reorderNovels(ids as number[])
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:chapters',
    async (_event, novelId: unknown): Promise<NovelResult<readonly NovelChapter[]>> => {
      if (typeof novelId !== 'number' || !Number.isInteger(novelId) || novelId <= 0) {
        throw new Error('novel:chapters expects a novel id')
      }
      try {
        const data = novelServiceInstance().listChapters(novelId)
        return novelSuccess(data)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novel:chapter',
    async (_event, chapterId: unknown): Promise<NovelResult<NovelChapter | null>> => {
      if (typeof chapterId !== 'number' || !Number.isInteger(chapterId) || chapterId <= 0) {
        throw new Error('novel:chapter expects a chapter id')
      }
      try {
        const data = novelServiceInstance().getChapter(chapterId) ?? null
        return novelSuccess(data)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novel:chapters:replace',
    async (_event, request: unknown): Promise<NovelResult<void>> => {
      if (!isPlainObject(request)) throw new Error('novel:chapters:replace expects a request object')
      const value = request as { novelId?: unknown; chapters?: unknown }
      if (typeof value.novelId !== 'number' || !Number.isInteger(value.novelId) || value.novelId <= 0) {
        throw new Error('novel:chapters:replace expects a novel id')
      }
      if (!Array.isArray(value.chapters)) {
        throw new Error('novel:chapters:replace expects a chapters array')
      }
      try {
        return novelServiceInstance().replaceChapters(
          value.novelId,
          value.chapters as unknown as ReadonlyArray<{
            readonly number: number
            readonly title: string | null
            readonly path: string
            readonly wordCount: number | null
            readonly updatedAt: number
          }>
        )
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novel:history',
    async (_event, request: unknown): Promise<NovelResult<NovelHistory | null>> => {
      if (!isPlainObject(request)) throw new Error('novel:history expects a request object')
      const value = request as { novelId?: unknown; chapterId?: unknown }
      if (typeof value.novelId !== 'number' || !Number.isInteger(value.novelId) || value.novelId <= 0) {
        throw new Error('novel:history expects a novel id')
      }
      if (typeof value.chapterId !== 'number' || !Number.isInteger(value.chapterId) || value.chapterId <= 0) {
        throw new Error('novel:history expects a chapter id')
      }
      try {
        const data = novelServiceInstance().getHistory(value.novelId, value.chapterId) ?? null
        return novelSuccess(data)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novel:history:set',
    async (_event, request: unknown): Promise<NovelResult<void>> => {
      if (!isPlainObject(request)) throw new Error('novel:history:set expects a request object')
      const value = request as unknown as NovelChapterProgressRequest
      if (typeof value.novelId !== 'number' || !Number.isInteger(value.novelId) || value.novelId <= 0) {
        throw new Error('novel:history:set expects a novel id')
      }
      if (typeof value.chapterId !== 'number' || !Number.isInteger(value.chapterId) || value.chapterId <= 0) {
        throw new Error('novel:history:set expects a chapter id')
      }
      if (typeof value.ratio !== 'number' || !Number.isFinite(value.ratio) || value.ratio < 0 || value.ratio > 1) {
        throw new Error('novel:history:set expects a 0..1 ratio')
      }
      if (typeof value.paragraphIndex !== 'number' || !Number.isInteger(value.paragraphIndex) || value.paragraphIndex < -1) {
        throw new Error('novel:history:set expects a paragraph index')
      }
      if (typeof value.updatedAt !== 'string') {
        throw new Error('novel:history:set expects an updatedAt timestamp')
      }
      if (typeof value.finished !== 'boolean') {
        throw new Error('novel:history:set expects a finished flag')
      }
      try {
        return novelServiceInstance().setHistory(value)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novel:history:list',
    async (_event, novelId: unknown): Promise<NovelResult<readonly NovelHistory[]>> => {
      if (typeof novelId !== 'number' || !Number.isInteger(novelId) || novelId <= 0) {
        throw new Error('novel:history:list expects a novel id')
      }
      try {
        return novelSuccess(novelServiceInstance().listHistory(novelId))
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  // History tab: every novel's resume rows, newest first.
  ipcMain.handle(
    'novel:history:list-all',
    async (): Promise<NovelResult<readonly NovelHistorySummary[]>> => {
      try {
        return novelSuccess(novelServiceInstance().listAllHistory())
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  // The reader gets sanitized chapter HTML from disk. The path must resolve inside the
  // novels storage dir — never an arbitrary renderer-supplied file.
  ipcMain.handle(
    'novel:chapter:content',
    async (_event, chapterId: unknown): Promise<NovelResult<{ html: string; title: string | null; number: number }>> => {
      if (typeof chapterId !== 'number' || !Number.isInteger(chapterId) || chapterId <= 0) {
        throw new Error('novel:chapter:content expects a chapter id')
      }
      try {
        const chapter = novelServiceInstance().getChapter(chapterId)
        if (!chapter) return novelFailure('not_found', 'That chapter no longer exists')

        // A plugin chapter has no file of its own: `path` is the source's own chapter path, and
        // the text is fetched on first open (the registry caches the sanitized HTML after that).
        const novel = novelServiceInstance().getNovel(chapter.novelId)
        if (novel !== null && novel !== undefined && novel.source !== NOVEL_SOURCE_LOCAL) {
          const html = await pluginRegistryInstance().chapterHtml(novel.source, chapter.path)
          return novelSuccess({ html, title: chapter.title, number: chapter.number })
        }

        const { resolve, sep } = await import('node:path')
        const root = resolve(novelsDir())
        const full = resolve(chapter.path)
        if (full !== root && !full.startsWith(root + sep)) {
          return novelFailure('failed', 'Chapter file is outside the novels folder')
        }
        const html = await readFile(full, 'utf8')
        return novelSuccess({ html, title: chapter.title, number: chapter.number })
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novels:sources',
    async (): Promise<NovelResult<readonly NovelSource[]>> => {
      try {
        const data = novelServiceInstance().listSources()
        return novelSuccess(data)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novels:source:toggle',
    async (_event, request: unknown): Promise<NovelResult<void>> => {
      if (!isPlainObject(request)) throw new Error('novels:source:toggle expects a request object')
      const value = request as { id?: unknown; enabled?: unknown }
      if (typeof value.id !== 'string' || value.id.trim() === '') {
        throw new Error('novels:source:toggle expects a source id')
      }
      if (typeof value.enabled !== 'boolean') {
        throw new Error('novels:source:toggle expects enabled to be a boolean')
      }
      return novelServiceInstance().setSourceEnabled(value.id, value.enabled)
    }
  )

  ipcMain.handle(
    'novels:categories',
    async (): Promise<NovelResult<readonly NovelCategory[]>> => {
      try {
        const data = novelServiceInstance().listCategories()
        return novelSuccess(data)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novel:category:create',
    async (_event, request: unknown): Promise<NovelResult<NovelCategory>> => {
      if (!isPlainObject(request)) throw new Error('novel:category:create expects a request object')
      const value = request as { name?: unknown; color?: unknown }
      if (typeof value.name !== 'string' || value.name.trim() === '') {
        throw new Error('novel:category:create expects a name')
      }
      try {
        return novelServiceInstance().createCategory(
          value.name,
          typeof value.color === 'string' ? value.color : null
        )
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'novel:category:rename',
    async (_event, request: unknown): Promise<NovelResult<NovelCategory>> => {
      if (!isPlainObject(request)) throw new Error('novel:category:rename expects a request object')
      const value = request as { id?: unknown; name?: unknown }
      if (typeof value.id !== 'number' || !Number.isInteger(value.id) || value.id <= 0) {
        throw new Error('novel:category:rename expects a category id')
      }
      if (typeof value.name !== 'string' || value.name.trim() === '') {
        throw new Error('novel:category:rename expects a name')
      }
      return novelServiceInstance().renameCategory(value.id, value.name)
    }
  )

  ipcMain.handle(
    'novel:category:delete',
    async (_event, request: unknown): Promise<NovelResult<NovelCategoryDeleteResult>> => {
      if (!isPlainObject(request)) throw new Error('novel:category:delete expects a request object')
      const value = request as { id?: unknown }
      if (typeof value.id !== 'number' || !Number.isInteger(value.id) || value.id <= 0) {
        throw new Error('novel:category:delete expects a category id')
      }
      return novelServiceInstance().deleteCategory(value.id)
    }
  )

  ipcMain.handle(
    'novel:category:restore',
    async (_event, request: unknown): Promise<NovelResult<void>> => {
      if (!isPlainObject(request)) throw new Error('novel:category:restore expects a request object')
      return novelServiceInstance().restoreCategory(request as unknown as NovelCategoryRestoreRequest)
    }
  )

  // --- Novel plugin sources (Stage B) -----------------------------------------
  // Plugins run in VM sandboxes in the main process only; the renderer never evaluates plugin code.

  ipcMain.handle(
    'novel:plugins:catalogue',
    async (): Promise<NovelResult<NovelPluginCatalogue>> => {
      try {
        return novelSuccess(await pluginRegistryInstance().catalogue())
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:repo:add',
    async (_event, request: unknown): Promise<NovelResult<NovelPluginCatalogue>> => {
      if (!isPlainObject(request)) throw new Error('novel:repo:add expects a request object')
      const value = request as { url?: unknown }
      if (typeof value.url !== 'string' || value.url.trim() === '') {
        throw new Error('novel:repo:add expects a url')
      }
      try {
        return novelSuccess(await pluginRegistryInstance().addRepo(value.url))
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:repo:remove',
    async (_event, request: unknown): Promise<NovelResult<NovelPluginCatalogue>> => {
      if (!isPlainObject(request)) throw new Error('novel:repo:remove expects a request object')
      const value = request as { url?: unknown }
      if (typeof value.url !== 'string' || value.url.trim() === '') {
        throw new Error('novel:repo:remove expects a url')
      }
      try {
        return novelSuccess(await pluginRegistryInstance().removeRepo(value.url))
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:repo:set-enabled',
    async (_event, request: unknown): Promise<NovelResult<NovelPluginCatalogue>> => {
      if (!isPlainObject(request)) throw new Error('novel:repo:set-enabled expects a request object')
      const value = request as { url?: unknown; enabled?: unknown }
      if (typeof value.url !== 'string' || value.url.trim() === '') {
        throw new Error('novel:repo:set-enabled expects a url')
      }
      if (typeof value.enabled !== 'boolean') {
        throw new Error('novel:repo:set-enabled expects a boolean enabled')
      }
      try {
        return novelSuccess(
          await pluginRegistryInstance().setRepoEnabled(value.url, value.enabled)
        )
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:plugin:install',
    async (_event, request: unknown): Promise<NovelResult<NovelPluginCatalogue>> => {
      if (!isPlainObject(request)) throw new Error('novel:plugin:install expects a request object')
      const value = request as { repoUrl?: unknown; pluginId?: unknown }
      if (typeof value.repoUrl !== 'string' || value.repoUrl.trim() === '') {
        throw new Error('novel:plugin:install expects a repoUrl')
      }
      if (typeof value.pluginId !== 'string' || value.pluginId.trim() === '') {
        throw new Error('novel:plugin:install expects a pluginId')
      }
      try {
        await pluginRegistryInstance().install(value.repoUrl, value.pluginId)
        return novelSuccess(await pluginRegistryInstance().catalogue())
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:plugin:uninstall',
    async (_event, request: unknown): Promise<NovelResult<NovelPluginCatalogue>> => {
      if (!isPlainObject(request)) throw new Error('novel:plugin:uninstall expects a request object')
      const value = request as { pluginId?: unknown }
      if (typeof value.pluginId !== 'string' || value.pluginId.trim() === '') {
        throw new Error('novel:plugin:uninstall expects a pluginId')
      }
      try {
        await pluginRegistryInstance().uninstall(value.pluginId)
        return novelSuccess(await pluginRegistryInstance().catalogue())
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  // Batch installs: one invoke for a whole language's worth of plugins, progress pushed back on
  // a channel the Sources screen listens to, and a cancel that only stops items not yet started.
  const installBatches = new Map<string, { cancelled: boolean }>()

  ipcMain.handle(
    'novel:plugins:install-batch',
    async (event, request: unknown): Promise<NovelResult<NovelPluginInstallBatchResult>> => {
      if (!isPlainObject(request)) {
        throw new Error('novel:plugins:install-batch expects a request object')
      }
      const value = request as { batchId?: unknown; pluginIds?: unknown; reinstall?: unknown }
      if (typeof value.batchId !== 'string' || value.batchId.trim() === '') {
        throw new Error('novel:plugins:install-batch expects a batchId')
      }
      if (!Array.isArray(value.pluginIds)) {
        throw new Error('novel:plugins:install-batch expects pluginIds')
      }
      const pluginIds = value.pluginIds.filter(
        (pluginId): pluginId is string => typeof pluginId === 'string' && pluginId.trim() !== ''
      )
      const controller = { cancelled: false }
      installBatches.set(value.batchId, controller)
      const sender = event.sender
      try {
        const result = await pluginRegistryInstance().installBatch(pluginIds, {
          batchId: value.batchId,
          reinstall: value.reinstall === true,
          shouldCancel: () => controller.cancelled,
          onProgress: (progress) => {
            if (!sender.isDestroyed()) sender.send('novel:plugins:install-progress', progress)
          }
        })
        return novelSuccess(result)
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      } finally {
        installBatches.delete(value.batchId)
      }
    }
  )

  ipcMain.handle(
    'novel:plugins:install-batch-cancel',
    async (_event, request: unknown): Promise<NovelResult<void>> => {
      if (!isPlainObject(request)) {
        throw new Error('novel:plugins:install-batch-cancel expects a request object')
      }
      const value = request as { batchId?: unknown }
      if (typeof value.batchId !== 'string' || value.batchId.trim() === '') {
        throw new Error('novel:plugins:install-batch-cancel expects a batchId')
      }
      const controller = installBatches.get(value.batchId)
      if (controller !== undefined) controller.cancelled = true
      return novelSuccess(undefined)
    }
  )

  ipcMain.handle(
    'novel:plugin:popular',
    async (_event, request: unknown): Promise<NovelResult<readonly NovelSearchResult[]>> => {
      if (!isPlainObject(request)) throw new Error('novel:plugin:popular expects a request object')
      const value = request as { pluginId?: unknown; page?: unknown }
      if (typeof value.pluginId !== 'string' || value.pluginId.trim() === '') {
        throw new Error('novel:plugin:popular expects a pluginId')
      }
      const page = typeof value.page === 'number' && Number.isInteger(value.page) && value.page > 0 ? value.page : 1
      try {
        return novelSuccess(await pluginRegistryInstance().popular(value.pluginId, page))
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:plugin:search',
    async (_event, request: unknown): Promise<NovelResult<readonly NovelSearchResult[]>> => {
      if (!isPlainObject(request)) throw new Error('novel:plugin:search expects a request object')
      const value = request as { pluginId?: unknown; query?: unknown; page?: unknown }
      if (typeof value.pluginId !== 'string' || value.pluginId.trim() === '') {
        throw new Error('novel:plugin:search expects a pluginId')
      }
      if (typeof value.query !== 'string' || value.query.trim() === '') {
        throw new Error('novel:plugin:search expects a query')
      }
      const page = typeof value.page === 'number' && Number.isInteger(value.page) && value.page > 0 ? value.page : 1
      try {
        return novelSuccess(
          await pluginRegistryInstance().search(value.pluginId, value.query.trim(), page)
        )
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:plugin:detail',
    async (_event, request: unknown): Promise<NovelResult<NovelPluginDetail>> => {
      if (!isPlainObject(request)) throw new Error('novel:plugin:detail expects a request object')
      const value = request as { pluginId?: unknown; path?: unknown }
      if (typeof value.pluginId !== 'string' || value.pluginId.trim() === '') {
        throw new Error('novel:plugin:detail expects a pluginId')
      }
      if (typeof value.path !== 'string' || value.path.trim() === '') {
        throw new Error('novel:plugin:detail expects a path')
      }
      try {
        return novelSuccess(await pluginRegistryInstance().detail(value.pluginId, value.path))
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  // One plugin novel becomes a normal library row: the novel and its chapter list are written
  // once here, and only the chapter text is fetched later, on first open.
  ipcMain.handle(
    'novel:plugin:add-novel',
    async (_event, request: unknown): Promise<NovelResult<NovelEntry>> => {
      if (!isPlainObject(request)) throw new Error('novel:plugin:add-novel expects a request object')
      const value = request as { pluginId?: unknown; path?: unknown }
      if (typeof value.pluginId !== 'string' || value.pluginId.trim() === '') {
        throw new Error('novel:plugin:add-novel expects a pluginId')
      }
      if (typeof value.path !== 'string' || value.path.trim() === '') {
        throw new Error('novel:plugin:add-novel expects a path')
      }
      try {
        const registry = pluginRegistryInstance()
        const detail = await registry.detail(value.pluginId, value.path)
        const thumbnail = detail.cover === null ? null : await fetchCoverDataUrl(detail.cover)
        const now = Date.now()
        const created = novelServiceInstance().createNovel({
          source: value.pluginId,
          title: detail.name,
          author: detail.author,
          thumbnail,
          status: detail.status,
          categoryIds: '',
          addedAt: now,
          updatedAt: now
        })
        if (!created.ok) return created
        const replaced = novelServiceInstance().replaceChapters(
          created.data.id,
          detail.chapters.map((chapter) => ({
            number: chapter.number,
            title: chapter.name,
            path: chapter.path,
            wordCount: 0,
            updatedAt: now
          }))
        )
        if (!replaced.ok) return replaced
        return novelSuccess(created.data)
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  // Remote covers never reach the renderer directly: its CSP allows `data:` but no remote host.
  ipcMain.handle(
    'novel:cover',
    async (_event, url: unknown): Promise<NovelResult<string | null>> => {
      if (typeof url !== 'string' || url.trim() === '') {
        throw new Error('novel:cover expects a url')
      }
      try {
        return novelSuccess(await fetchCoverDataUrl(url))
      } catch (error) {
        return novelFailure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  ipcMain.handle(
    'novel:plugin:run',
    async (_event, request: unknown): Promise<PluginRunResult<unknown>> => {
      if (!isPlainObject(request)) throw new Error('novel:plugin:run expects a request object')
      const value = request as { pluginId?: unknown; method?: unknown; args?: unknown }
      if (typeof value.pluginId !== 'string' || value.pluginId.trim() === '') {
        throw new Error('novel:plugin:run expects a plugin id')
      }
      if (typeof value.method !== 'string') {
        throw new Error('novel:plugin:run expects a method')
      }
      if (!Array.isArray(value.args)) {
        throw new Error('novel:plugin:run expects args to be an array')
      }
      return pluginRegistryInstance().run(value.pluginId, value.method, value.args)
    }
  )

  ipcMain.handle(
    'novels:metadata:edit',
    async (_event, request: unknown): Promise<NovelResult<NovelEntry>> => {
      if (!isPlainObject(request)) throw new Error('novels:metadata:edit expects a request object')
      const value = request as {
        id?: unknown
        title?: unknown
        author?: unknown
        status?: unknown
        thumbnail?: unknown
        categoryIds?: unknown
      }
      if (typeof value.id !== 'number' || !Number.isInteger(value.id) || value.id <= 0) {
        throw new Error('novels:metadata:edit expects a novel id')
      }
      const patch: {
        title?: string
        author?: string | null
        status?: NovelEntry['status']
        thumbnail?: string | null
        categoryIds?: string
      } = {}
      if (value.title !== undefined) {
        if (typeof value.title !== 'string') throw new Error('novels:metadata:edit title must be a string')
        patch.title = value.title
      }
      if (value.author !== undefined) {
        if (value.author !== null && typeof value.author !== 'string') {
          throw new Error('novels:metadata:edit author must be a string or null')
        }
        patch.author = value.author as string | null
      }
      if (value.status !== undefined) {
        if (typeof value.status !== 'string') throw new Error('novels:metadata:edit status must be a string')
        patch.status = value.status as NovelEntry['status']
      }
      if (value.thumbnail !== undefined) {
        if (value.thumbnail !== null && typeof value.thumbnail !== 'string') {
          throw new Error('novels:metadata:edit thumbnail must be a string or null')
        }
        patch.thumbnail = value.thumbnail as string | null
      }
      if (value.categoryIds !== undefined) {
        if (typeof value.categoryIds !== 'string') {
          throw new Error('novels:metadata:edit categoryIds must be a comma-separated id string')
        }
        patch.categoryIds = value.categoryIds
      }
      try {
        return novelServiceInstance().updateNovel(value.id, patch)
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  // Import runs in main; progress is pushed to the originating window on 'novels:import:progress'.
  // The renderer only ever passes file paths it picked through a main-owned dialog.
  ipcMain.handle(
    'novels:import:start',
    async (event, request: unknown): Promise<NovelResult<readonly { novelId: number; title: string; chapters: number; wasDuplicate: boolean }[]>> => {
      if (!isPlainObject(request)) throw new Error('novels:import:start expects a request object')
      const value = request as { paths?: unknown; folder?: unknown }
      let paths: string[]
      if (Array.isArray(value.paths)) {
        paths = value.paths.filter((p): p is string => typeof p === 'string')
      } else {
        paths = []
      }

      // Pick files through a main-owned dialog when no paths were supplied.
      if (paths.length === 0 && typeof value.folder !== 'string') {
        const picked = await dialog.showOpenDialog({
          title: 'Import novels',
          properties: ['openFile', 'multiSelections'],
          filters: [
            { name: 'Novel files', extensions: ['epub', 'txt', 'md', 'html', 'htm', 'docx'] },
            { name: 'All files', extensions: ['*'] }
          ]
        })
        if (picked.canceled || picked.filePaths.length === 0) {
          return novelSuccess([])
        }
        paths = picked.filePaths
      }

      if (typeof value.folder === 'string') {
        const { scanFolder } = await import('@main/novels/import')
        paths = await scanFolder(value.folder)
      }

      if (paths.length === 0) return novelSuccess([])

      const { importNovelFiles } = await import('@main/novels/import')
      const win = BrowserWindow.fromWebContents(event.sender)
      const send = (payload: unknown): void => {
        if (win && !win.isDestroyed()) win.webContents.send('novels:import:progress', payload)
      }

      try {
        const results = await importNovelFiles(paths, novelServiceInstance(), send)
        return novelSuccess(
          results.map((r) => ({
            novelId: r.novelId,
            title: r.title,
            chapters: r.chapters,
            wasDuplicate: r.wasDuplicate
          }))
        )
      } catch (error) {
        return novelFailure(
          'failed',
          error instanceof Error ? error.message : String(error)
        )
      }
    }
  )

  ipcMain.handle(
    'reader:chapterPages',
    (_event, chapterId: unknown): Promise<DiscoveryResult<ChapterPageUrls>> => {
      if (typeof chapterId !== 'number' || !Number.isInteger(chapterId) || chapterId <= 0) {
        throw new Error('reader:chapterPages expects a chapter id')
      }
      // R2 (ad-kit): demo mode serves synthetic pages, never the network.
      if (demoMode.isActive()) return Promise.resolve(success(demoMode.chapterPages(chapterId)))
      return discovery.chapterPages(chapterId)
    }
  )

  // --- Discover catalogue (Stage 4.5, FR-DSC-01..22) ---------------------------------------

  const catalogue = createAniListCatalogue({ fetchImpl: offlineFetch() })

  /**
   * The renderer's chips, validated into the one request shape the provider understands.
   * `CatalogueFilters.adult` mirrors the existing Content switch; it is never inferred here.
   */
  function catalogueFilters(value: unknown): CatalogueFilters {
    if (!isPlainObject(value)) throw new Error('discovery:catalogue expects filters')
    const origin = value['origin']
    if (origin !== 'ALL' && origin !== 'JP' && origin !== 'KR' && origin !== 'CN' && origin !== 'OTHER') {
      throw new Error('discovery:catalogue expects a known origin')
    }
    const genre = value['genre']
    if (genre !== null && typeof genre !== 'string') {
      throw new Error('discovery:catalogue expects a genre or null')
    }
    return { adult: value['adult'] === true, origin, genre }
  }

  /** `See all` walks pages: 1..100 is enough for any genre and cheap to validate. */
  function cataloguePage(value: unknown): number | undefined {
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 100) {
      throw new Error('discovery:catalogue expects a page between 1 and 100')
    }
    return value
  }

  function catalogueRequest(value: unknown): CatalogueRequest {
    if (!isPlainObject(value)) throw new Error('discovery:catalogue expects a request object')
    const op = value['op']
    if (op === 'genres') return { op }
    if (op === 'title') {
      const id = value['id']
      if (typeof id !== 'string' || id.trim() === '') {
        throw new Error('discovery:catalogue expects a title id')
      }
      return { op, id }
    }
    if (
      op === 'search' ||
      op === 'featured' ||
      op === 'trending' ||
      op === 'popular' ||
      op === 'topRated'
    ) {
      const filters = catalogueFilters(value['filters'])
      if (op !== 'search') {
        const page = cataloguePage(value['page'])
        return page === undefined ? { op, filters } : { op, filters, page }
      }
      const term = value['term']
      if (typeof term !== 'string' || term.trim() === '') {
        throw new Error('discovery:catalogue expects a search term')
      }
      return { op, term, filters }
    }
    throw new Error("discovery:catalogue expects 'genres', 'title', 'search' or a row")
  }

  ipcMain.handle(
    'discovery:catalogue',
    async (_event, request: unknown): Promise<DiscoveryResult<CatalogueData>> => {
      const parsed = catalogueRequest(request)
      // FR-DSC-02: the switch is the gate, not just the card. A request while discovery is off
      // never reaches AniList, so a stale renderer cannot leak a search term after opt-out.
      const current = await settingsService().get()
      if (!current.discoveryEnabled) return failure('failed', 'Online discovery is off.')
      return catalogue.run(parsed)
    }
  )

  const sourceCheck = createSourceCheckService({ withClient: (run) => engine.withClient(run) })

  function sourceCheckRequest(value: unknown): SourceCheckRequest {
    if (!isPlainObject(value)) throw new Error('discovery:checkSource expects a request object')
    const sourceId = value['sourceId']
    const sourceName = value['sourceName']
    const titles = value['titles']
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new Error('discovery:checkSource expects a source id')
    }
    if (typeof sourceName !== 'string' || sourceName.trim() === '') {
      throw new Error('discovery:checkSource expects a source name')
    }
    if (
      !Array.isArray(titles) ||
      titles.length === 0 ||
      titles.length > 8 ||
      !titles.every((title) => typeof title === 'string')
    ) {
      throw new Error('discovery:checkSource expects 1 to 8 titles')
    }
    return { sourceId, sourceName, titles }
  }

  ipcMain.handle(
    'discovery:checkSource',
    (_event, value: unknown): Promise<DiscoveryResult<SourceMatchResult>> =>
      sourceCheck.check(sourceCheckRequest(value))
  )

  // --- Storage (FR-DATA-01/04) -------------------------------------------------------------

  ipcMain.handle('storage:usage', (_event, force: unknown): Promise<StorageUsage> => {
    if (force !== undefined && typeof force !== 'boolean') {
      throw new Error('storage:usage expects a boolean')
    }
    return meter().get(force === true)
  })

  // FR-DATA-16: per-title sizes for the storage manager, read from the same Downloads folder.
  ipcMain.handle('storage:downloads-by-manga', async () => {
    const service = settingsService()
    const dataDir = await service.dataDir()
    const saved = await service.get()
    return mangaDownloadSizes(resolveDownloadsDir(dataDir, saved.downloadsDir))
  })

  /**
   * Drops both cover caches: the engine's downloaded originals and our resized copies. Covers are
   * derived data, so this is offered as a plain button - no library row, download or reading
   * position is touched, and the next grid refetches what it shows.
   */
  ipcMain.handle('storage:clearCovers', async (): Promise<ClearCoversResult> => {
    const engineBytes = await clearCacheDirectory(engineCacheRoots().covers)
    // The cache instance is created lazily on the first thumbnail request, so on a fresh launch
    // it is still null while the folder holds megabytes from earlier sessions. `covers.clear()`
    // is therefore only half the job: the directory sweep below is the part that always runs,
    // and it is also what catches files whose unlink lost a race with an in-flight write.
    const instanceBytes = covers === null ? 0 : await covers.clear()
    const leftoverBytes = await clearCacheDirectory(join(app.getPath('userData'), 'thumbnail-cache'))
    const usage = await meter().get(true)
    return { freedBytes: engineBytes + instanceBytes + leftoverBytes, usage }
  })

  /**
   * FR-DATA-05: the page cache is engine-owned, so it is emptied through the engine's own
   * mutation rather than by deleting files under it (D-18). The engine can be mid-write; the
   * mutation is the only call that knows how to drop what it holds. The freed figure is the
   * difference between two real measurements, and it can be 0 when the cache was already empty.
   */
  ipcMain.handle('storage:clearPages', async (): Promise<ClearCoversResult> => {
    const before = await meter().get()
    await engine.withClient((client) => client.clearCachedImages({ pages: true }))
    const usage = await meter().get(true)
    return {
      freedBytes: Math.max(0, before.pageCacheBytes - usage.pageCacheBytes),
      usage
    }
  })

  /**
   * FR-DL-05: a dropped `.cbz`/`.zip` becomes a local read-only item. The archive is unpacked
   * under `<Data>/local-archives/<hash>` once, and its pages are served to the renderer over the
   * `yomu-local` scheme (protocol.ts), so the reader paints them without a source or a network.
   * The bytes are what the renderer has: a sandboxed drop never hands over a filesystem path.
   */
  ipcMain.handle('local:openArchive', async (_event, request: unknown): Promise<LocalArchiveResult> => {
    const dataDir = await resolveAppDataDir(app.getPath('userData'))
    try {
      if (typeof request !== 'object' || request === null) {
        throw new Error('local:openArchive expects an archive request')
      }
      const { name, bytes } = request as { name?: unknown; bytes?: unknown }
      if (typeof name !== 'string' || name.length === 0) {
        throw new Error('local:openArchive needs the archive file name')
      }
      if (!(bytes instanceof Uint8Array)) {
        throw new Error('local:openArchive needs the archive bytes')
      }
      return { ok: true, archive: await openArchiveBytes(dataDir, name, bytes) }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not open that archive' }
    }
  })

  /** FR-DL-05: the pages of an archive opened earlier, for a reload or a shared link. */
  ipcMain.handle('local:archiveInfo', async (_event, id: unknown): Promise<LocalArchiveResult> => {
    const dataDir = await resolveAppDataDir(app.getPath('userData'))
    try {
      if (typeof id !== 'string') throw new Error('local:archiveInfo expects an archive id')
      return { ok: true, archive: await readArchiveInfo(dataDir, id) }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'That archive is no longer available' }
    }
  })

  /**
   * FR-DL-08: the Local source folder. The renderer saves `localSourceDir` first and then calls
   * this; indexing, chapters and reading stay the engine's. `null` clears the path (its old rows
   * remain, which is why the reply stops counting on clear).
   */
  ipcMain.handle(
    'local:source-apply',
    async (_event, dir: unknown): Promise<DiscoveryResult<LocalSourceStatus>> => {
      if (dir !== null && typeof dir !== 'string') {
        throw new Error('local:source-apply expects a folder path or null')
      }
      try {
        const folder = dir === '' ? null : dir
        return success(await engine.withClient((client) => applyLocalSource(client, folder)))
      } catch (error) {
        return failure('failed', error instanceof Error ? error.message : String(error))
      }
    }
  )

  /** FR-DL-08: Rescan the saved folder (the same scan also runs on every launch). */
  ipcMain.handle('local:source-rescan', async (): Promise<DiscoveryResult<LocalSourceStatus>> => {
    try {
      const dir = (await settingsService().get()).localSourceDir
      return success(await engine.withClient((client) => scanLocalSource(client, dir)))
    } catch (error) {
      return failure('failed', error instanceof Error ? error.message : String(error))
    }
  })

  ipcMain.handle('test:echo', (_event, message: unknown) => {
    if (typeof message !== 'string') throw new Error('test:echo expects a string')
    return message
  })
}
