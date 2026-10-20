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
 */

let settings: SettingsService | null = null

function settingsService(): SettingsService {
  // The pointer file always lives in the default userData path (SRS 5).
  settings ??= createSettingsService(app.getPath('userData'))
  return settings
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function registerIpc(
  getEngineStatus: () => EngineStatusView = () => IDLE_ENGINE_STATUS
): void {
  ipcMain.handle('app:getVersion', () => app.getVersion())

  // SYS-01/SYS-09: the renderer asks once on mount for the current snapshot, then follows the
  // 'engine:status' broadcast. Main is the only writer.
  ipcMain.handle('engine:status', () => getEngineStatus())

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
