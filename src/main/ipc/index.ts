import { app, dialog, ipcMain } from 'electron'
import { join } from 'node:path'
import { APP_NAME, ENGINE_DATA_DIR } from '@shared/config'
import type { PickedFolder } from '@shared/api'
import { IDLE_ENGINE_STATUS, type EngineStatusView } from '@shared/engine'
import type { Settings } from '@shared/settings'
import type { SetupInfo, SetupReposResult, StorageUsage } from '@shared/setup'
import { createSettingsService, type SettingsService } from '@main/data/service'
import { checkFolder, resolveDownloadsDir } from '@main/data/folders'
import { readSeedRepos } from '@main/data/seedRepos'
import { createStorageMeter, measureStorage, type StorageMeter } from '@main/data/storage'
import { repoUrlProblem } from '@main/engine/repos'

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
  /** FR-SETUP-04: hand a freshly saved repo list to the running engine, best effort. */
  reconcile?(repos: readonly string[]): void
}

const NO_ENGINE: EngineIpcHooks = {
  status: () => IDLE_ENGINE_STATUS,
  logs: () => [],
  restart: () => undefined,
  openLogs: async () => undefined
}

let settings: SettingsService | null = null
let storageMeter: StorageMeter | null = null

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
      engineRoot: join(dataDir, ENGINE_DATA_DIR)
    })
  })
  return storageMeter
}

export function registerIpc(engineHooks: Partial<EngineIpcHooks> = {}): void {
  const engine: EngineIpcHooks = { ...NO_ENGINE, ...engineHooks }

  ipcMain.handle('app:getVersion', () => app.getVersion())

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
    const saved = await settingsService().set(patch as Partial<Settings>)
    // A new Downloads folder invalidates the cached usage numbers.
    if ('downloadsDir' in patch) storageMeter = null
    return saved
  })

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
    try {
      engine.reconcile?.(valid)
    } catch (error) {
      // Saving the list is the promise; the engine catches up on the next launch either way.
      console.error(`[ipc] repo reconcile failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    return { repos: valid, rejected }
  })

  // --- Storage (FR-DATA-01/04) -------------------------------------------------------------

  ipcMain.handle('storage:usage', (_event, force: unknown): Promise<StorageUsage> => {
    if (force !== undefined && typeof force !== 'boolean') {
      throw new Error('storage:usage expects a boolean')
    }
    return meter().get(force === true)
  })

  ipcMain.handle('test:echo', (_event, message: unknown) => {
    if (typeof message !== 'string') throw new Error('test:echo expects a string')
    return message
  })
}
