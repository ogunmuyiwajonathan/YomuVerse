import { app, BrowserWindow, Menu, nativeImage, net, Notification, screen, session, shell } from 'electron'
import { copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  APP_NAME,
  ENGINE_DATA_DIR,
  ENGINE_DEV_PORT,
  ENGINE_JAR,
  SURFACE_HEX,
  TOP_BAR_PX
} from '@shared/config'
import { IDLE_ENGINE_STATUS, type EngineStatusView } from '@shared/engine'
import { buildCsp } from '@main/csp'
import { registerIpc, setBackupScheduler, setCaptureMode, setTestProfile } from '@main/ipc'
import { openDatabase, listTables, DB_FILE } from '@main/db'
import { currentVersion } from '@main/db/migrations'
import {
  createSettingsStore,
  resolveAppDataDir,
  setDataDirBoundary,
  writeDataDir
} from '@main/data/dataLocation'
import { SETTINGS_FILE } from '@main/data/settings'
import { checkFolder, resolveDownloadsDir } from '@main/data/folders'
import { createEngineRuntime, type EngineRuntime } from '@main/engine/runtime'
import { decideEngineRecovery } from '@main/engine/recovery'
import { engineJarPath } from '@main/engine/spawn'
import { createBackup, readSettingsBytes, swapAppFiles } from '@main/data/backup'
import { cleanPartialDownloads } from '@main/data/storage'
import { createBackupScheduler } from '@main/data/backupScheduler'
import { createUpdatesService, type UpdatesService } from '@main/updatesService'
import { loadUpdatesState, saveUpdatesState } from '@main/updatesState'
import { createDetailsCache } from '@main/db/detailsCache'
import { isOfflineSimulation } from '@main/offline'
import type { UpdatesStatus } from '@shared/updates'
import { createAppTray, type AppTray } from '@main/tray'
import { loadWindowBounds, saveWindowBounds } from '@main/windowBoundsFile'
import { restoreWindowRect, needsWorkAreaRefit } from '@main/windowMemory'
import { installConsoleGuard } from '@main/consoleGuard'
import {
  RELAUNCH_FLAG,
  isInsideDir,
  parseProfileRequest,
  profilePaths,
  type ProfilePaths
} from '@main/profile'
import { getShellZoom } from '@main/shellZoom'
import { installLocalArchiveProtocol, registerLocalArchiveScheme } from '@main/local/protocol'
import { applyLocalSource } from '@main/local/source'

/** Startup timing marks (perf task S1): elapsed ms since process start (hrtime origin). */
const __startupT0 = process.hrtime.bigint()
function __startupMark(label: string): void {
  const ms = Number(process.hrtime.bigint() - __startupT0) / 1e6
  console.log(`[startup] ${label} ${ms.toFixed(1)}ms`)
}
__startupMark('main-module-loaded')

// FR-DL-05: a privileged scheme must be registered before the app is ready, so the dropped
// archive's pages are a loadable image source rather than a blocked one.
registerLocalArchiveScheme()

/**
 * SYS-09: install before the first status line. A closed terminal turns the next `console.log`
 * into an EPIPE uncaught exception, which takes the main process down behind an error dialog even
 * though the window and the engine are fine. See `consoleGuard.ts`.
 */
installConsoleGuard()

/**
 * Owner 2026-12-07: a throwaway profile, for walking through the first-run wizard on a clean
 * slate and then deleting everything it wrote.
 *
 * Everything this launch persists Ã¢â‚¬â€ Electron's `userData` (Chromium cache, `localStorage`, window
 * memory) and, because the Data-folder pointer falls back to `userData`, settings, SQLite,
 * downloads and the engine's rootDir Ã¢â‚¬â€ lands under one temp folder. Set before the
 * single-instance lock, because that lock is keyed on `userData`; a profile therefore never
 * collides with the real app and can run beside it.
 */
const profileRequest = parseProfileRequest(process.env['YOMUVERSE_PROFILE'], process.argv)
if (profileRequest.kind === 'invalid') {
  console.error(`[main] test profile not started: ${profileRequest.reason}`)
  app.exit(2)
}
const testProfile: ProfilePaths | null =
  profileRequest.kind === 'profile' ? profilePaths(tmpdir(), profileRequest.name) : null
if (testProfile !== null) {
  app.setPath('userData', testProfile.userData)
  void mkdir(testProfile.userData, { recursive: true }).catch((cause: unknown) => {
    console.error('[main] could not create the test profile folder:', cause)
  })
  console.log(`[main] test profile "${testProfile.name}" -> ${testProfile.root}`)
}
// The Data-folder pointer may not leave the profile (or, outside one, nowhere at all).
setDataDirBoundary(testProfile?.root ?? null)
setTestProfile(testProfile?.name ?? null)

/**
 * Advert capture mode (owner-directed): `YOMUVERSE_CAPTURE=1` or `--capture`.
 * Inert in a normal launch. When on, the renderer hides the test-profile badge and skips
 * the startup splash so captured footage is clean. Never touches window z-order,
 * always-on-top or fullscreen behaviour.
 */
const captureMode =
  process.env['YOMUVERSE_CAPTURE'] === '1' || process.argv.includes('--capture')
setCaptureMode(captureMode)
if (captureMode) console.log('[main] capture mode on (clean footage: badge and splash hidden)')

/**
 * In-place upgrade flag (build/installer.nsh): the NSIS installer launches the running app
 * with `--quit-for-update` when it needs the install folder unlocked. A running instance quits
 * cleanly instead of raising its window (before-quit stops the engine and closes the database),
 * and a launch with no instance running exits the same way without creating a window.
 */
const QUIT_FOR_UPDATE_FLAG = '--quit-for-update'
const quitForUpdate = process.argv.includes(QUIT_FOR_UPDATE_FLAG)

// NOTE: do NOT declare __dirname here. electron-vite injects a CommonJS shim that already
// defines it for the ESM main bundle, and redeclaring it is a fatal SyntaxError at startup
// ("Identifier '__dirname' has already been declared") that silently kills the whole app.

/**
 * The engine sidecar (SYS-01). Created after the Data folder is resolved, started in the
 * background so the window appears immediately, and stopped on the way out (SYS-04).
 */
let engine: EngineRuntime | null = null
let engineShutdown = false
/** Guards two starts (Retry double-click, setup entry) from racing. */
let engineStarting = false
/** Where the engine keeps `server.conf` and its own logs; "Open log folder" reveals it. */
let engineDataDir: string | null = null
/** The resolved Data folder, needed after a first-launch choice moves it. */
let currentDataDir: string | null = null

/**
 * One way to read the Data-folder pointer. `resolveAppDataDir` carries the profile boundary set
 * above, so a pointer naming anything outside a test profile is ignored rather than followed into
 * the real library.
 */
function readDataDir(): Promise<string> {
  return resolveAppDataDir(app.getPath('userData'))
}
/** The open SQLite handle, kept so the first-launch folder move can take a consistent backup. */
export let appDb: Awaited<ReturnType<typeof openDatabase>> | null = null
let backupScheduler: Awaited<ReturnType<typeof createBackupScheduler>> | null = null
let updatesService: UpdatesService | null = null
let appTray: AppTray | null = null
let trayInitStarted = false
/** True while the window is meant to stay hidden at launch (`tray.startMinimized`). */
let startMinimizedOnLaunch = false
/** The one main window; null once it has been destroyed (recreated on demand). */
let mainWindow: BrowserWindow | null = null
/** Guards two show-triggered engine checks from racing each other. */
let engineCheckInFlight = false
let quitting = false

/** The port the loaded document's CSP was built for; a new one needs a reload to be reachable. */
let cspPort: number | null = null

function broadcastUpdatesStatus(status: UpdatesStatus): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('updates:status', status)
  }
}

function broadcastEngineStatus(view: EngineStatusView): void {
  console.log(
    `[engine] ${view.status} port=${view.port ?? '-'} pid=${view.pid ?? '-'} selfTest=${view.selfTest} version=${view.engineVersion ?? '-'} exit=${view.lastExitCode ?? '-'}${view.reason ? ` reason=${view.reason}` : ''}`
  )
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('engine:status', view)
  }

  // SYS-06a: the CSP is built per response from the live port, but a document keeps the policy it
  // was loaded with. The window appears before the engine is ready, so the first document would
  // otherwise be stuck with the stale/placeholder origin and every engine image/fetch would be
  // blocked. Reload once per new port; the hash keeps the user on the same screen.
  if (view.status === 'ready' && view.port !== null && view.port !== cspPort) {
    cspPort = view.port
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.reload()
    }
  }
}

/**
 * Launch the pinned engine from the bundle. Never throws: a failure is a published status, so
 * the window can explain itself instead of the whole app failing to open (SYS-09).
 */
async function startEngine(dataDir: string): Promise<void> {
  if (engineStarting) return
  engineStarting = true
  try {
    const resourcesDir = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
    engineDataDir = join(dataDir, ENGINE_DATA_DIR)
    // FR-DATA-01/02: the folder the user chose at setup (or the default under Data) is also the
    // engine's downloads root; a restart picks up a later change.
    const saved = await createSettingsStore(dataDir).load()
    // Disk guard: a crash mid-write leaves partial files; drop them before the engine runs.
    const leftovers = await cleanPartialDownloads(resolveDownloadsDir(dataDir, saved.downloadsDir))
    if (leftovers.removed > 0) {
      console.log(
        `[main] cleaned ${leftovers.removed} partial download file(s), ${leftovers.freedBytes} bytes`
      )
    }
    const runtime = createEngineRuntime({
      jarPath: engineJarPath(resourcesDir, ENGINE_JAR),
      rootDir: engineDataDir,
      // Owner 2026-12-22: run the engine under the name "YomuVerse Engine" in Task Manager.
      launcherRootDir: join(app.getPath('userData'), 'engine-launcher'),
      downloadsPath: resolveDownloadsDir(dataDir, saved.downloadsDir),
      // Owner 2026-11-27: an explicit throughput setting, not the D-99 stored-only maxConcurrent
      // preference. The engine reads server.conf at boot, so a change takes effect on restart.
      // FR-SET-11: data saver caps the engine at one source, whatever the stored setting.
      maxSourcesInParallel: saved.downloads.dataSaver ? 1 : saved.downloads.maxSourcesInParallel,
      onStatus: broadcastEngineStatus,
      // D-01: the renderer's `<img>` tags cannot carry a header, so the engine's credential is
      // injected for the loopback origin only.
      webRequest: session.defaultSession.webRequest,
      // The engine is chatty; its log is only echoed when explicitly asked for.
      onLog: (line) => {
        if (process.env['YOMU_ENGINE_LOG'] === '1') console.log(`[engine] ${line}`)
      }
    })
    engine = runtime

    const ready = await runtime.start()
    if (!ready) {
      console.error('[main] engine did not become ready; see the [engine] status above')
    } else {
      await reconcileStores(runtime, dataDir)
      // FR-DL-08: re-index the Local source folder on every launch (auto-scan). Not awaited:
      // the engine owns the scan and Browse refetches on demand, so startup is never held up.
      if (saved.localSourceDir !== null) {
        const localSourceDir = saved.localSourceDir
        void runtime
          .withClient((client) => applyLocalSource(client, localSourceDir))
          .catch((cause: unknown) => console.error('[main] local source scan failed', cause))
      }
      // FR-DATA-08/13: start the automatic backup scheduler once the engine is ready.
      backupScheduler = createBackupScheduler({
        settings: {
          dataDir: async () => dataDir,
          get: async () => createSettingsStore(dataDir).load(),
          set: async (patch) => createSettingsStore(dataDir).save(patch)
        },
        createFullBackup: async (dir, kind, appVersion, keepManual, now) => {
          const engineZip = await runtime.withClient((client) => client.createBackupBytes())
          const temp = join(tmpdir(), `yomuverse-snapshot-${Date.now()}.db`)
          try {
            appDb?.backup(temp)
            const dbBytes = await readFile(temp)
            const settingsBytes = await readSettingsBytes(dataDir)
            return createBackup({
              dir,
              kind,
              appVersion,
              engineZip,
              dbBytes,
              settingsBytes,
              keepManual,
              now
            })
          } finally {
            await rm(temp, { force: true }).catch(() => undefined)
          }
        },
        appVersion: app.getVersion()
      })
      // A profile never schedules anything: it is thrown away, and a notification fired for it
      // would outlive the data it talks about.
      if (testProfile === null) {
        backupScheduler.start()
        setBackupScheduler(backupScheduler)
      }

      // FR-UPD-01/02/04: the engine's own library update job, on launch when overdue, every
      // interval while the app or tray runs, with progress, Cancel and Windows notifications.
      updatesService = createUpdatesService({
        getSettings: async () => (await createSettingsStore(dataDir).load()).updates,
        isOnline: () => net.isOnline() && !isOfflineSimulation(),
        startEngineUpdate: () => runtime.withClient((client) => client.updateLibrary()),
        pollEngineUpdate: () => runtime.withClient((client) => client.libraryUpdateStatus()),
        stopEngineUpdate: () => runtime.withClient((client) => client.stopLibraryUpdate()),
        readCounts: () =>
          runtime.withClient(async (client) => {
            const mangas = await client.libraryMangas()
            const counts = new Map<number, number>()
            const titles = new Map<number, string>()
            const completed = new Set<number>()
            for (const manga of mangas) {
              if (manga.inLibrary !== true) continue
              counts.set(manga.id, manga.unreadCount ?? 0)
              titles.set(manga.id, manga.title)
              if (manga.status === 'COMPLETED') completed.add(manga.id)
            }
            return { counts, titles, completed }
          }),
        refreshExtensions: () =>
          runtime.withClient(async (client) => {
            await client.fetchExtensions()
          }),
        notify: (copy) => {
          if (appTray !== null) {
            appTray.notify(APP_NAME, copy, () => showMainWindow())
            return
          }
          if (!Notification.isSupported()) return
          new Notification({ title: APP_NAME, body: copy }).show()
        },
        loadState: () => loadUpdatesState(dataDir),
        saveState: (state) => saveUpdatesState(dataDir, state),
        onChange: (status) => broadcastUpdatesStatus(status)
      })
      // A profile never schedules anything: it is thrown away, and a notification fired for it
      // would outlive the data it talks about.
      if (testProfile === null) void updatesService.start()

      // Owner 2026-12-21: offline details is for downloaded titles only; drop cache rows for
      // titles whose last downloaded chapter is gone.
      void runtime
        .withClient((client) => client.downloadedChapters())
        .then((downloaded) => {
          if (appDb === null) return
          const keep = new Set(downloaded.chapters.map((chapter) => chapter.manga.id))
          createDetailsCache(appDb).keepOnly(keep)
        })
        .catch((cause: unknown) => console.warn('[main] details cache prune failed', cause))
    }
  } catch (error) {
    console.error('[main] engine start threw:', error instanceof Error ? error.message : error)
  } finally {
    engineStarting = false
  }
}

/**
 * SYS-11/SYS-12: `settings.json` owns the repo list, the engine's copy is a cache. Repair it once
 * the engine is ready Ã¢â‚¬â€ and never let this decide whether the engine is usable: a bad repo URL is
 * reported and skipped, and a failed settings read leaves the engine running.
 */
async function reconcileStores(runtime: EngineRuntime, dataDir: string): Promise<void> {
  try {
    const settings = await createSettingsStore(dataDir).load()
    const result = await runtime.reconcileRepos(settings.repos)
    console.log(
      `[engine] repos: ${result.configured} configured, ${result.added.length} added, ${result.alreadyPresent.length} present, ${result.failed.length} failed`
    )
    for (const failure of result.failed) {
      console.warn(`[engine] repo skipped: ${failure.url} (${failure.reason})`)
    }
  } catch (error) {
    console.error(
      '[engine] repo reconcile failed:',
      error instanceof Error ? error.message : String(error)
    )
  }
}

/**
 * SYS-09 Retry, and FR-DATA-02's "apply the new Downloads folder". A fresh runtime is built so
 * the engine's `server.conf` is rewritten with the current settings; the old process is stopped
 * first, so two JVMs never share one Data folder.
 */
async function restartEngine(): Promise<void> {
  if (engineStarting) {
    console.log('[main] engine retry ignored: a launch is already in flight')
    return
  }
  console.log('[main] engine retry requested')
  const previous = engine
  engine = null
  if (previous) {
    try {
      await previous.stop()
    } catch (error) {
      console.error('[main] stopping the previous engine failed:', error instanceof Error ? error.message : error)
    }
  }
  if (currentDataDir === null) {
    console.error('[main] engine retry requested before the Data folder was resolved')
    return
  }
  await startEngine(currentDataDir)
}

/**
 * FR-UPD-07 / owner 2026-12-22: the one way to bring the app's window back â€” from the app icon
 * (second-instance), the tray icon or its "Open YomuVerse" item, and macOS re-activate. A hidden
 * window is shown and focused; a destroyed one is recreated. It never starts the engine itself
 * (startup is separate), so a recreated window reuses the engine that kept running.
 */
function showMainWindow(): void {
  if (quitting) return
  const existing = mainWindow
  if (existing !== null && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
  } else {
    const win = createWindow()
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    })
  }
  void ensureEngineHealthy()
}

/**
 * SYS-09 / owner 2026-12-22: the engine keeps running while the window is hidden, so when the
 * window is shown again check it is still alive. A crashed or hung engine is restarted without
 * blocking the window; a missing one is started only once setup is complete. Never leaves two
 * engines: restartEngine() stops the old runtime before starting the new one.
 */
async function ensureEngineHealthy(): Promise<void> {
  if (quitting || engineStarting || engineCheckInFlight) return
  const runtime = engine
  if (runtime === null) {
    const dataDir = currentDataDir
    if (dataDir === null) return
    engineCheckInFlight = true
    try {
      const saved = await createSettingsStore(dataDir).load()
      if (!saved.setupCompleted) return
      await startEngine(dataDir)
    } catch (error) {
      console.error(
        '[main] engine recovery start failed:',
        error instanceof Error ? error.message : error
      )
    } finally {
      engineCheckInFlight = false
    }
    return
  }
  engineCheckInFlight = true
  try {
    let pingOk = false
    try {
      pingOk = await runtime.ping()
    } catch {
      pingOk = false
    }
    const status = runtime.status().status
    if (decideEngineRecovery(status, pingOk) === 'restart') {
      console.log(`[main] engine unhealthy on show (status=${status} ping=${pingOk}); restarting`)
      await restartEngine()
    }
  } catch (error) {
    console.error(
      '[main] engine recovery check failed:',
      error instanceof Error ? error.message : error
    )
  } finally {
    engineCheckInFlight = false
  }
}

/**
 * FR-UPD-07: create the tray once, independent of the window's lifetime. The menu is
 * "Open YomuVerse" / "Quit"; clicking the icon reopens (recreating if needed) the window. Read
 * settings from disk because the window may open before the renderer store is ready.
 */
function ensureTray(): void {
  if (trayInitStarted) return
  trayInitStarted = true
  void readDataDir()
    .then((dir) => createSettingsStore(dir).load())
    .then((saved) => {
      startMinimizedOnLaunch = saved.tray.startMinimized
      appTray = createAppTray({
        icon: nativeImage.createFromPath(join(__dirname, '../../resources/icon.ico')),
        settings: saved.tray,
        // FR-UPD-07: never write the Windows login item from a profile that will be deleted.
        manageLoginItem: testProfile === null,
        onShow: () => showMainWindow(),
        onQuit: () => {
          quitting = true
          app.quit()
        }
      })
      if (startMinimizedOnLaunch) mainWindow?.hide()
    })
    .catch((error: unknown) => {
      // A tray failure must not take the window down.
      console.error('[main] tray setup failed:', error instanceof Error ? error.message : error)
      trayInitStarted = false
    })
}

/**
 * FR-SETUP-02: the first launch may move the Data folder before anything has been written. The
 * settings and the (just-migrated) database are copied, `data-location.json` is pointed at the new
 * folder, and the app relaunches into the wizard at the same step. Refuses to overwrite an
 * existing install.
 */
async function switchDataDir(target: string): Promise<void> {
  const current = currentDataDir
  if (current === null) throw new Error('The Data folder is not ready yet.')
  if (target === current) return

  // A test profile is deleted afterwards, so it may not adopt a folder that outlives it.
  if (testProfile !== null && !isInsideDir(testProfile.root, target)) {
    throw new Error(
      `A test profile can only use folders inside ${testProfile.root}. Quit and start YomuVerse normally to change the real Data folder.`
    )
  }

  const check = await checkFolder(target)
  if (!check.ok) throw new Error(check.message ?? 'That folder cannot be used.')

  const found: string[] = []
  for (const name of [SETTINGS_FILE, DB_FILE]) {
    try {
      await stat(join(target, name))
      found.push(name)
    } catch {
      // Empty (or at least not a YomuVerse folder) is what we want.
    }
  }
  if (found.length > 0) {
    throw new Error(
      `That folder already contains YomuVerse data (${found.join(', ')}). Choose an empty folder.`
    )
  }

  if (engine !== null) {
    const previous = engine
    engine = null
    await previous.stop().catch(() => undefined)
  }

  try {
    await copyFile(join(current, SETTINGS_FILE), join(target, SETTINGS_FILE))
  } catch {
    // No settings file yet: write the resolved defaults (including the saved setup step).
    const loaded = await createSettingsStore(current).load()
    await createSettingsStore(target).save(loaded)
  }

  if (appDb !== null) await appDb.backup(join(target, DB_FILE))
  await mkdir(join(target, 'downloads'), { recursive: true })
  await writeDataDir(app.getPath('userData'), target)
  console.log(`[main] data folder switched to ${target}; relaunching`)

  appDb?.close()
  appDb = null
  app.relaunch()
  app.exit(0)
}

/** D-27's second half: the folder holding `server.conf` and the engine's own logs. */
async function openEngineLogs(): Promise<void> {
  if (engineDataDir === null) return
  const failure = await shell.openPath(engineDataDir)
  if (failure) console.error(`[main] could not open ${engineDataDir}: ${failure}`)
}

// Spike-only flags. Set ONLY via the `YOMU_SPIKE=1` environment variable when the owner runs
// the Stage 3 scroll spike by hand; never set in production builds, installers, or previews.
// They keep Chromium compositing while the window is occluded so rAF keeps ticking, which is
// exactly what a frame-timing measurement needs and exactly what production must NOT do.
const spikeMode = process.env['YOMU_SPIKE'] === '1'
if (spikeMode) {
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
}

/**
 * Keep the window inside the display's *work area* so it can never sit under the taskbar
 * (or a second monitor's edge) on open (D-36).
 *
 * At 150% scaling a 1366x768 laptop has a work area of roughly 911x455 physical pixels,
 * and Electron's logical-pixel `height: 800` request would otherwise overrun it. We never
 * enlarge the window, only shrink it, and we only move it when it would start off-screen.
 */
function clampToWorkArea(win: BrowserWindow): void {
  const bounds = win.getBounds()
  const area = screen.getDisplayMatching(bounds).workArea

  let width = bounds.width
  let height = bounds.height
  if (height > area.height) height = area.height
  if (width > area.width) width = area.width

  let x = bounds.x
  let y = bounds.y
  if (x + width > area.x + area.width) x = area.x + area.width - width
  if (y + height > area.y + area.height) y = area.y + area.height - height
  if (x < area.x) x = area.x
  if (y < area.y) y = area.y

  if (x !== bounds.x || y !== bounds.y || width !== bounds.width || height !== bounds.height) {
    win.setBounds({ x, y, width, height })
  }
}

/**
 * Keep a window inside the display's work area without cancelling a maximize.
 *
 * Windows gives a maximized hidden-titlebar window the whole monitor rect, including an
 * auto-hiding taskbar, so it can look like it "overflows". That is native maximize behaviour:
 * setBounds is ignored while maximized anyway, and unmaximizing here is exactly what made the
 * caption button refuse to maximize. A restore or a display change still clamps a normal window.
 */
function fitWindowToWorkArea(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  const bounds = win.getBounds()
  const area = screen.getDisplayMatching(bounds).workArea
  const fits = bounds.x >= area.x && bounds.y >= area.y &&
    bounds.x + bounds.width <= area.x + area.width &&
    bounds.y + bounds.height <= area.y + area.height
  if (!needsWorkAreaRefit(win.isMaximized(), fits)) return
  clampToWorkArea(win)
}

/**
 * Pin the shell to the user's chosen zoom (D-54, D-71).
 *
 * A frameless window with `titleBarStyle: 'hidden'` hands the caption buttons to Windows
 * (`titleBarOverlay`), and Windows draws them in device pixels outside the web page. Page zoom
 * scales our own CSS header but not those buttons, so a plain scaled header detaches them and
 * leaves an unpainted band Ã¢â‚¬â€ exactly the broken title bar seen on 2026-10-19. `WindowBar`
 * counter-scales its height by `--ui-zoom`, so the shell can safely allow 80Ã¢â‚¬â€œ150 % (D-71).
 *
 * Chromium also *persists* zoom per origin, so a single Ctrl+- (or Ctrl+wheel) from an earlier
 * session is restored on the next launch: measured on the built app, it opened at
 * `devicePixelRatio 1.141` / 1683 px wide instead of 1.5 / 1280, and only Ctrl+0 fixed it.
 * Re-pinning to `getShellZoom()` on every load keeps the shell on the factor the renderer asked
 * for instead of whatever Chromium remembered.
 *
 * Reader zoom (FR-RDR-04) is implemented inside the page later, over the page images, where it
 * cannot touch the window chrome.
 */
function lockShellZoom(win: BrowserWindow): void {
  const contents = win.webContents

  // Trackpad pinch.
  contents.setVisualZoomLevelLimits(1, 1)

  const pin = (): void => {
    const target = getShellZoom()
    if (Math.abs(contents.getZoomFactor() - target) > 0.0001) contents.setZoomFactor(target)
  }

  // `did-finish-load` covers the persisted per-origin level, `zoom-changed` covers Ctrl+wheel.
  contents.on('did-finish-load', pin)
  contents.on('did-navigate-in-page', pin)
  contents.on('zoom-changed', pin)
  pin()
}

/**
 * Accelerators only Ã¢â‚¬â€ a frameless window never shows the menu bar (see `installMenu`).
 *
 * The default menu's View > Zoom In/Out/Reset roles are the remaining way to rescale the shell,
 * and `CommandOrControl+Plus` is why Ctrl+= appeared dead: it is bound to a different chord.
 * Those roles are deliberately absent, which also frees Ctrl+= / Ctrl+- / Ctrl+0 for the reader.
 */
function installMenu(): void {
  const menu = Menu.buildFromTemplate([
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }]
    }
  ])
  Menu.setApplicationMenu(menu)
}

function createWindow(): BrowserWindow {
  __startupMark('createWindow-enter')
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100, // FR-NAV-04 / NFR-11
    minHeight: 700,
    title: APP_NAME,
    show: false,
    // FR-NAV-09: hidden title bar with a Windows 11 overlay, so snap layouts and dragging work.
    titleBarStyle: 'hidden',
    // Transparent overlay: Windows paints no fill of its own, so the caption buttons sit on
    // whatever the screen paints behind them (the shell's bar, or the wizard's artwork). That
    // removes the solid patch a translucent bar used to expose (D-43). Height still matches
    // the renderer's bar so the drag region lines up (FR-NAV-09).
    titleBarOverlay: { color: '#00000000', symbolColor: '#FFFFFF', height: TOP_BAR_PX },
    // FR-NAV-14: match the splash surface so there is no white flash or darker band under the
    // native caption buttons before the first renderer paint (D-43/D-54/D-56).
    backgroundColor: SURFACE_HEX,
    icon: join(__dirname, '../../resources/icon.ico'),
    webPreferences: {
      // CommonJS, because a sandboxed renderer cannot load an ESM preload (SYS-07).
      preload: join(__dirname, '../preload/index.cjs'),
      // SYS-07: the renderer is untrusted.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      // Spike only: lets rAF tick while occluded. Production keeps the default (true).
      backgroundThrottling: !spikeMode
    }
  })
  __startupMark('window-constructed')
  mainWindow = win

  // D-54/D-71: the caption buttons belong to Windows and never scale with the page, so the
  // shell is pinned to the renderer's chosen factor and `WindowBar` keeps the strip 64 px tall.
  // `setMenuBarVisibility(false)` keeps the accelerator menu invisible in a frameless window;
  // without it a menu bar would sit under the hidden title bar.
  win.setMenuBarVisibility(false)
  lockShellZoom(win)

  // FR-UPD-07 / owner 2026-12-22: closing the window (X) hides it; the tray, the engine and the
  // schedulers keep running. The window is not destroyed, so the app icon and the tray can show
  // it again. Only a real quit (tray Quit, --quit-for-update, OS shutdown) lets it close.
  win.on('close', (event) => {
    if (quitting || process.argv.includes(QUIT_FOR_UPDATE_FLAG)) return
    event.preventDefault()
    win.hide()
  })

  // FR-NAV-13: remember the geometry on resize/move and on close, debounced so a drag writes
  // once. A hide-to-tray close still saves; the next launch restores the same rect.
  let boundsTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleBoundsSave = (): void => {
    if (win.isMaximized()) return
    if (boundsTimer !== null) clearTimeout(boundsTimer)
    boundsTimer = setTimeout(() => {
      boundsTimer = null
      const bounds = win.getBounds()
      void readDataDir()
        .then((dir) => saveWindowBounds(dir, bounds))
        .catch(() => undefined)
    }, 300)
  }
  win.on('resize', scheduleBoundsSave)
  win.on('move', scheduleBoundsSave)

  // Always on: if the renderer ever dies, say why instead of going silently blank.
  // (This is what finally settles "crash" vs "closed from the outside".)
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(
      `[main] render-process-gone: reason=${details.reason} exitCode=${details.exitCode}`
    )
  })

  win.once('ready-to-show', () => {
    __startupMark('ready-to-show')
    void readDataDir()
      .then((dir) => loadWindowBounds(dir))
      .then((saved) => {
        const area = screen.getDisplayMatching(win.getBounds()).workArea
        const rect = restoreWindowRect(saved, {
          x: area.x,
          y: area.y,
          width: area.width,
          height: area.height
        })
        win.setBounds(rect)
        clampToWorkArea(win)
        if (!startMinimizedOnLaunch) {
          win.show()
          __startupMark('window-shown')
        }
      })
      .catch(() => {
        clampToWorkArea(win)
        if (!startMinimizedOnLaunch) {
          win.show()
          __startupMark('window-shown')
        }
      })
  })

  // FR-NAV-04 / NFR-11: keep the window inside the usable work area after a maximize, a restore,
  // a resize, or a taskbar/monitor change (auto-hide taskbar changes the work area without a
  // window event of its own). Deferred to the next tick so Electron has finished its own maximize.
  const refit = (): void => {
    setImmediate(() => fitWindowToWorkArea(win))
  }
  win.on('maximize', refit)
  win.on('restore', refit)
  screen.on('display-metrics-changed', refit)
  win.on('closed', () => {
    screen.removeListener('display-metrics-changed', refit)
    if (mainWindow === win) mainWindow = null
  })

  // NFR-07: external links open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // SYS-06a / D-30. `isDev` is explicit, not guessed from NODE_ENV: the Vite dev server is the
  // only thing that needs the wider policy (inline Fast Refresh preamble + HMR websocket), and
  // it is exactly the case in which electron-vite hands the renderer a dev-server URL. A built
  // app never sets it, so the dev policy cannot leak into a build. See src/main/csp.ts and the
  // guarantees asserted in src/main/csp.test.ts.
  //
  // Stage 1a: the engine port is now real but chosen at runtime, so the origin is read per
  // response. Before the engine is ready it falls back to ENGINE_DEV_PORT (a closed port), which
  // grants nothing: a stale port in the policy is harmless, a widened `http:` is not.
  const isDev = Boolean(process.env['ELECTRON_RENDERER_URL'])
  const engineOrigin = (): string => `http://127.0.0.1:${engine?.status().port ?? ENGINE_DEV_PORT}`

  win.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [buildCsp({ isDev, engineOrigin: engineOrigin() })]
      }
    })
  })

  __startupMark('load-start')
  win.webContents.once('did-finish-load', () => __startupMark('did-finish-load'))
  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

/**
 * One app, one engine (SYS-04/SYS-08).
 *
 * Windows happily launches a second copy, and without this lock that copy would open a second
 * window *and* start a second JVM against the same Data folder Ã¢â‚¬â€ the engine refuses with exit
 * code 8 because its database is already open, so the second window would sit on a failure
 * screen while the first one is fine. The lock turns that into "raise the window that exists".
 *
 * It must be requested before `whenReady` does anything: acquiring after the window is created
 * would already be too late.
 *
 * The single exception is the relaunch that follows "Reset first-run state" (test profiles only):
 * that child is spawned by the instance that still owns the lock, so it waits for the handover
 * instead of quitting. See `RELAUNCH_FLAG`.
 */
function acquireSingleInstanceLock(): boolean {
  if (app.requestSingleInstanceLock()) return true
  if (!process.argv.includes(RELAUNCH_FLAG)) return false
  const pause = new Int32Array(new SharedArrayBuffer(4))
  for (let attempt = 0; attempt < 20; attempt++) {
    Atomics.wait(pause, 0, 0, 250)
    if (app.requestSingleInstanceLock()) return true
  }
  return false
}

const hasSingleInstanceLock = acquireSingleInstanceLock()
__startupMark(hasSingleInstanceLock ? 'single-instance-lock-ok' : 'single-instance-lock-denied')

if (!hasSingleInstanceLock) {
  // Quit before `whenReady`: this process must never create a window, start an engine, or open the
  // app database. (Chromium has already initialised its own profile cache by this point; the
  // evidence for this drill records that the engine and SQLite stay untouched.)
  console.log('[main] another instance owns the single-instance lock; exiting')
  app.quit()
} else {
  app.on('second-instance', (_event, commandLine) => {
    // In-place upgrade (build/installer.nsh): the installer runs us with
    // --quit-for-update when it needs the install folder unlocked. Quit cleanly instead of
    // raising the window; before-quit stops the engine and closes the database.
    if (commandLine.includes(QUIT_FOR_UPDATE_FLAG)) {
      console.log('[main] quit-for-update from the installer; quitting cleanly')
      quitting = true
      app.quit()
      return
    }
    showMainWindow()
  })
}

app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return
  if (quitForUpdate) {
    // Launched with --quit-for-update while no YomuVerse is running: nothing to close.
    console.log('[main] quit-for-update with no running instance; exiting')
    app.quit()
    return
  }
  __startupMark('whenReady')

  // FR-DL-05: serve the pages of a dropped archive from the resolved Data folder. Resolved per
  // launch because the first-launch wizard can move the folder before any archive exists.
  void readDataDir().then((dir) =>
    installLocalArchiveProtocol(async () => dir)
  )

  // The engine snapshot is available over IPC from the first paint; the runtime replaces it as
  // soon as the background launch reports anything.
  registerIpc({
    status: () => engine?.status() ?? IDLE_ENGINE_STATUS,
    logs: () => engine?.logs() ?? [],
    restart: restartEngine,
    openLogs: openEngineLogs,
    switchDataDir,
    withClient: (run) => {
      const runtime = engine
      if (!runtime) throw new Error('the engine is not ready yet')
      return runtime.withClient(run)
    },
    reconcile: async (repos) => {
      const runtime = engine
      if (!runtime || runtime.status().status !== 'ready') {
        console.log('[engine] repos saved; the next launch reconciles them')
        return null
      }
      try {
        const result = await runtime.reconcileRepos([...repos])
        console.log(
          `[engine] repos: ${result.configured} configured, ${result.added.length} added, ${result.alreadyPresent.length} present, ${result.failed.length} failed`
        )
        for (const failure of result.failed) {
          console.warn(`[engine] repo skipped: ${failure.url} (${failure.reason})`)
        }
        return result
      } catch (error) {
        // The list is saved either way; a caller that needs the detail logs this itself.
        console.error('[engine] repo reconcile failed:', error instanceof Error ? error.message : String(error))
        return null
      }
    },
    // --- Backup and restore (FR-DATA-06/07) -------------------------------------------
    createEngineBackup: async () => {
      const runtime = engine
      if (!runtime) throw new Error('the engine is not ready yet')
      return runtime.withClient((client) => client.createBackupBytes())
    },
    readDbSnapshot: async () => {
      if (appDb === null) throw new Error('the app database is not open yet')
      const temp = join(tmpdir(), `yomuverse-snapshot-${Date.now()}.db`)
      try {
        // better-sqlite3's backup() is async; without awaiting here the read below races it
        // and fails with ENOENT on the not-yet-created temp file.
        await appDb.backup(temp)
        return await readFile(temp)
      } finally {
        await rm(temp, { force: true }).catch(() => undefined)
      }
    },
    prepareRestore: async (stagedDbPath: string, stagedSettingsPath: string) => {
      if (appDb === null) throw new Error('the app database is not open yet')
      await appDb.close()
      appDb = null
      const { rollback } = await swapAppFiles({
        dataDir: await readDataDir(),
        stagedDbPath,
        stagedSettingsPath
      })
      return { rollback }
    },
    reopenDatabase: async () => {
      if (appDb !== null) return
      const dataDir = await readDataDir()
      const db = await openDatabase(dataDir)
      appDb = db
      app.on('will-quit', () => db.close())
    },
    // FR-UPD-01/03/04: the library update service, once the engine is ready.
    updatesStatus: () =>
      updatesService?.status() ?? {
        running: false,
        progress: null,
        lastCheckAt: null,
        lastOutcome: null,
        lastError: null,
        nextDueAt: null,
        intervalHours: 0
      },
    updatesCheckNow: async () => (updatesService !== null ? updatesService.checkNow() : 'failed'),
    updatesCancel: async () => {
      await updatesService?.cancel()
    },
    updatesReconfigure: async () => {
      await updatesService?.reconfigure()
    }
  })

  // D-54: replace the default menu so its zoom roles cannot rescale the shell.
  installMenu()

  // Stage 1b: open (and migrate) the SQLite database before any window appears, so a failed
  // migration stops startup with a clear message and a pre-migration copy (FR-DATA-11)
  // instead of surfacing later as a missing table.
  void (async () => {
    try {
      const dataDir = await readDataDir()
      currentDataDir = dataDir
      const db = await openDatabase(dataDir)
      appDb = db
      const version = currentVersion(db)
      console.log(
        `[main] sqlite ready: ${join(dataDir, DB_FILE)} schema v${version} tables=[${listTables(db).join(',')}]`
      )
      app.on('will-quit', () => {
        updatesService?.stop()
        db.close()
      })

      // SYS-01: start while the window is already usable. The status chip fills in as it goes.
      const savedSetup = await createSettingsStore(dataDir).load()
      if (process.env['YOMU_ENGINE_DISABLED'] === '1') {
        console.log('[main] engine launch disabled by YOMU_ENGINE_DISABLED=1')
      } else if (!savedSetup.setupCompleted) {
        // FR-SETUP-02/03: the folder choice happens before any JVM touches the Data folder; the
        // wizard's engine step calls `engine:restart`, which starts this deferred runtime.
        console.log('[main] setup is incomplete; the wizard will start the engine at its engine step')
      } else {
        void startEngine(dataDir)
      }
    } catch (error) {
      // FR-DATA-11: abort startup rather than run against a half-migrated database.
      console.error('[main] sqlite failed to open:', error instanceof Error ? error.message : error)
      app.exit(1)
    }
  })()

  ensureTray()
  createWindow()

  // macOS re-activate. Single-instance is handled above and applies to every platform.
  app.on('activate', () => {
    showMainWindow()
  })
})

app.on('window-all-closed', () => {
  // FR-UPD-07: a window hidden to the tray still counts as "all closed" Ã¢â‚¬â€ only Quit ends the app.
  if (appTray !== null) return
  if (process.platform !== 'darwin') app.quit()
})

/**
 * SYS-04: never leave the JVM behind. `before-quit` is the one hook that runs for every exit
 * path (window closed, menu quit, OS shutdown), and the /T tree kill is what actually catches
 * the real JVM, which is a child of the java launcher shim.
 *
 * The quit is held once while the tree dies, then re-issued: `engineShutdown` stops the second
 * pass from preventing itself forever.
 */
app.on('before-quit', (event) => {
  quitting = true
  if (engineShutdown) return
  engineShutdown = true
  backupScheduler?.stop()
  if (engine === null && !engineStarting) {
    appTray?.destroy()
    appTray = null
    return
  }
  event.preventDefault()
  void (async () => {
    // A launch still in flight must settle first so the JVM it starts is stopped too.
    while (engineStarting) await new Promise((resolve) => setTimeout(resolve, 100))
    const runtime = engine
    engine = null
    if (runtime !== null) {
      try {
        await runtime.stop()
      } catch (error) {
        console.error(
          '[main] stopping the engine failed:',
          error instanceof Error ? error.message : error
        )
      }
    }
  })().finally(() => {
    appTray?.destroy()
    appTray = null
    app.quit()
  })
})
