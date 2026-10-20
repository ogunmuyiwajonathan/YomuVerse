import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppApi, PickedFolder } from '@shared/api'
import type { EngineStatusView } from '@shared/engine'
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
  testEcho: (message: string) => ipcRenderer.invoke('test:echo', message) as Promise<string>,
  engineStatus: () => ipcRenderer.invoke('engine:status') as Promise<EngineStatusView>,
  engineLogs: () => ipcRenderer.invoke('engine:logs') as Promise<string[]>,
  engineRestart: () => ipcRenderer.invoke('engine:restart') as Promise<void>,
  engineOpenLogs: () => ipcRenderer.invoke('engine:openLogs') as Promise<void>,
  onEngineStatus: (listener: (view: EngineStatusView) => void) => {
    // The handler is wrapped so the renderer never receives the Electron event object, and the
    // returned function removes exactly this listener (no blanket removeAllListeners).
    const handler = (_event: IpcRendererEvent, view: EngineStatusView): void => listener(view)
    ipcRenderer.on('engine:status', handler)
    return () => {
      ipcRenderer.removeListener('engine:status', handler)
    }
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('api', api)
} else {
  // contextIsolation is on in production, so this is a development tripwire only.
  console.warn('[preload] contextIsolation is off — the renderer bridge is unsafe')
}
