import { app, dialog, ipcMain } from 'electron'
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { APP_NAME } from '@shared/config'
import type { PickedFolder } from '@shared/api'

/**
 * Stage 0 settings stub (SYS-10 — every persistent path goes through a repository module,
 * never an ad-hoc write). Stage 1b swaps the internals for the validated, atomic
 * `settings.json` implementation described in SRS 5.5 and DAT-03.
 */
export interface SettingsRepo {
  read(): Promise<Record<string, unknown>>
  write(patch: Record<string, unknown>): Promise<void>
}

const DEFAULTS: Record<string, unknown> = {
  version: 1,
  sidebarCollapsed: false
}

class UserDataSettingsRepo implements SettingsRepo {
  readonly #file: string

  constructor(file: string) {
    this.#file = file
  }

  async read(): Promise<Record<string, unknown>> {
    try {
      const raw = await readFile(this.#file, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return { ...DEFAULTS }
      }
      return { ...DEFAULTS, ...(parsed as Record<string, unknown>) }
    } catch {
      // Missing or corrupt file: fall back to defaults. Stage 1b adds the backup copy (DAT-03).
      return { ...DEFAULTS }
    }
  }

  async write(patch: Record<string, unknown>): Promise<void> {
    const next = { ...(await this.read()), ...patch }
    await mkdir(dirname(this.#file), { recursive: true })
    // Write-then-rename so a crash cannot leave a half-written file.
    const tmp = `${this.#file}.tmp`
    await writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
    await rename(tmp, this.#file)
  }
}

let repo: SettingsRepo | null = null

function settingsRepo(): SettingsRepo {
  repo ??= new UserDataSettingsRepo(join(app.getPath('userData'), 'settings.json'))
  return repo
}

/** Every channel is registered here and validated there (SYS-07). */
export function registerIpc(): void {
  ipcMain.handle('app:getVersion', () => app.getVersion())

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

  ipcMain.handle('settings:get', () => settingsRepo().read())

  ipcMain.handle('settings:set', async (_event, patch: unknown) => {
    if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
      throw new Error('settings:set expects a plain object')
    }
    await settingsRepo().write(patch as Record<string, unknown>)
  })

  ipcMain.handle('test:echo', (_event, message: unknown) => {
    if (typeof message !== 'string') throw new Error('test:echo expects a string')
    return message
  })
}
