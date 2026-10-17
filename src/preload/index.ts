import { contextBridge, ipcRenderer } from 'electron'
import type { AppApi, PickedFolder } from '@shared/api'
import type { Settings } from '@shared/settings'

/**
 * The only surface the renderer gets (SYS-07). Every call is a named, validated channel —
 * no generic `invoke(channel, ...args)` escape hatch.
 */
const api: AppApi = {
  getVersion: () => ipcRenderer.invoke('app:getVersion') as Promise<string>,
  pickFolder: (title?: string) =>
    ipcRenderer.invoke('dialog:pickFolder', title) as Promise<PickedFolder>,
  settingsGet: () => ipcRenderer.invoke('settings:get') as Promise<Settings>,
  settingsSet: (patch: Partial<Settings>) =>
    ipcRenderer.invoke('settings:set', patch) as Promise<Settings>,
  testEcho: (message: string) => ipcRenderer.invoke('test:echo', message) as Promise<string>
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
} else {
  // contextIsolation is on in production, so this is a development tripwire only.
  console.warn('[preload] contextIsolation is off — the renderer bridge is unsafe')
}
