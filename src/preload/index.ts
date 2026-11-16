import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppApi, BackupRecord, PickedFolder, RestoreResult, SchedulerStatus } from '@shared/api'
import type { EngineStatusView } from '@shared/engine'
import type { Settings } from '@shared/settings'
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
import type { LibraryEntry, LibraryToggleRequest, LibraryToggleResult } from '@shared/library'
import type { CatalogueData, CatalogueRequest } from '@shared/discover/catalogue'
import type { SourceMatchResult } from '@shared/discover/types'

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
  setUiZoom: (factor: number, persist = true) =>
    ipcRenderer.invoke('ui:setZoom', factor, persist) as Promise<number>,
  setKeepAwake: (enabled: boolean) =>
    ipcRenderer.invoke('power:keepAwake', enabled) as Promise<boolean>,
  testEcho: (message: string) => ipcRenderer.invoke('test:echo', message) as Promise<string>,
  engineStatus: () => ipcRenderer.invoke('engine:status') as Promise<EngineStatusView>,
  engineLogs: () => ipcRenderer.invoke('engine:logs') as Promise<string[]>,
  engineRestart: () => ipcRenderer.invoke('engine:restart') as Promise<void>,
  engineOpenLogs: () => ipcRenderer.invoke('engine:openLogs') as Promise<void>,
  setupInfo: () => ipcRenderer.invoke('setup:info') as Promise<SetupInfo>,
  setupCheckFolder: (path: string) =>
    ipcRenderer.invoke('setup:checkFolder', path) as Promise<FolderCheck>,
  setupSetDataDir: (path: string) =>
    ipcRenderer.invoke('setup:setDataDir', path) as Promise<void>,
  setupSeedRepos: () => ipcRenderer.invoke('setup:seedRepos') as Promise<string[]>,
  setupSetRepos: (repos: string[]) =>
    ipcRenderer.invoke('setup:setRepos', repos) as Promise<SetupReposResult>,
  storageUsage: (force?: boolean) =>
    ipcRenderer.invoke('storage:usage', force) as Promise<StorageUsage>,
  storageClearCovers: () => ipcRenderer.invoke('storage:clearCovers') as Promise<ClearCoversResult>,
  backupCreate: () =>
    ipcRenderer.invoke('backup:create') as Promise<BackupRecord>,
  backupList: () =>
    ipcRenderer.invoke('backup:list') as Promise<readonly BackupRecord[]>,
  backupDelete: (file: string) =>
    ipcRenderer.invoke('backup:delete', file) as Promise<void>,
  backupRestore: (filePath: string) =>
    ipcRenderer.invoke('backup:restore', filePath) as Promise<RestoreResult>,
  backupStatus: (id: string) =>
    ipcRenderer.invoke('backup:status', id) as Promise<{
      readonly state: 'IDLE' | 'SUCCESS' | 'FAILURE' | 'RESTORING_CATEGORIES' | 'RESTORING_MANGA' | 'RESTORING_META' | 'RESTORING_SETTINGS'
      readonly mangaProgress: number
      readonly totalManga: number
    } | null>,
  backupSchedulerStatus: () =>
    ipcRenderer.invoke('backup:schedulerStatus') as Promise<SchedulerStatus>,
  backupSchedulerReconfigure: () =>
    ipcRenderer.invoke('backup:schedulerReconfigure') as Promise<void>,
  extensionsList: () => ipcRenderer.invoke('extensions:list') as Promise<ExtensionsView>,
  extensionsSync: () => ipcRenderer.invoke('extensions:sync') as Promise<ExtensionsView>,
  extensionsAct: (pkgName: string, action: ExtensionAction) =>
    ipcRenderer.invoke('extensions:act', pkgName, action) as Promise<ExtensionsView>,
  extensionsAddRepo: (url: string) =>
    ipcRenderer.invoke('extensions:addRepo', url) as Promise<ExtensionsView>,
  extensionsRemoveRepo: (indexUrl: string) =>
    ipcRenderer.invoke('extensions:removeRepo', indexUrl) as Promise<ExtensionsView>,
  extensionsIcon: (pkgName: string) =>
    ipcRenderer.invoke('extensions:icon', pkgName) as Promise<string | null>,
  coverThumbnail: (url: string, width: number, title?: string) =>
    ipcRenderer.invoke('covers:thumbnail', url, width, title) as Promise<string | null>,
  /** Technical detail behind a translated error; goes to app.log, never to the screen. */
  logError: (context: string, detail: string) =>
    ipcRenderer.invoke('app:log', context, detail) as Promise<void>,
  discoverySources: () =>
    ipcRenderer.invoke('discovery:sources') as Promise<DiscoveryResult<readonly DiscoverySource[]>>,
  discoveryBrowse: (request: BrowseRequest) =>
    ipcRenderer.invoke('discovery:browse', request) as Promise<DiscoveryResult<BrowsePage>>,
  discoveryDetails: (mangaId: number) =>
    ipcRenderer.invoke('discovery:details', mangaId) as Promise<DiscoveryResult<MangaDetails>>,
  libraryList: () =>
    ipcRenderer.invoke('library:list') as Promise<DiscoveryResult<readonly LibraryEntry[]>>,
  librarySet: (request: LibraryToggleRequest) =>
    ipcRenderer.invoke('library:set', request) as Promise<DiscoveryResult<LibraryToggleResult>>,
  discoveryCatalogue: (request: CatalogueRequest) =>
    ipcRenderer.invoke('discovery:catalogue', request) as Promise<DiscoveryResult<CatalogueData>>,
  discoveryCheckSource: (request: { sourceId: string; sourceName: string; titles: string[] }) =>
    ipcRenderer.invoke('discovery:checkSource', request) as Promise<DiscoveryResult<SourceMatchResult>>,
  readerChapterPages: (chapterId: number) =>
    ipcRenderer.invoke('reader:chapterPages', chapterId) as Promise<DiscoveryResult<ChapterPageUrls>>,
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
