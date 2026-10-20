import { app, dialog, ipcMain } from 'electron'
import { APP_NAME } from '@shared/config'
import type { PickedFolder } from '@shared/api'
import { IDLE_ENGINE_STATUS, type EngineStatusView } from '@shared/engine'
import type { Settings } from '@shared/settings'
import { createSettingsService, type SettingsService } from '@main/data/service'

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
}

const NO_ENGINE: EngineIpcHooks = {
  status: () => IDLE_ENGINE_STATUS,
  logs: () => [],
  restart: () => undefined,
  openLogs: async () => undefined
}

let settings: SettingsService | null = null

function settingsService(): SettingsService {
  // The pointer file always lives in the default userData path (SRS 5).
  settings ??= createSettingsService(app.getPath('userData'))
  return settings
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

  ipcMain.handle('settings:set', (_event, patch: unknown): Promise<Settings> => {
    if (!isPlainObject(patch)) {
      throw new Error('settings:set expects a plain object')
    }
    return settingsService().set(patch as Partial<Settings>)
  })

  ipcMain.handle('test:echo', (_event, message: unknown) => {
    if (typeof message !== 'string') throw new Error('test:echo expects a string')
    return message
  })
}
