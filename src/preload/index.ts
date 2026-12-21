import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { AppApi, BackupImportPreview, BackupRecord, MangaDownloadSize, PickedFolder, RestoreResult, SchedulerStatus } from '@shared/api'
import type { EngineStatusView } from '@shared/engine'
import type { ReadingTimeRequest, StatsEventRequest } from '@shared/stats'
import type { BookmarkedChapter } from '@shared/library'
import type { Settings } from '@shared/settings'
import type { LocalArchiveResult } from '@shared/local'
import type { LocalSourceStatus } from '@shared/localSource'
import type { ScreenshotEntry, ScreenshotSaveRequest } from '@shared/screenshots'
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
import type {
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

/**
 * The only surface the renderer gets (SYS-07). Every call is a named, validated channel —
 * no generic `invoke(channel, ...args)` escape hatch.
 */
const api: AppApi = {
  getVersion: () => ipcRenderer.invoke('app:getVersion') as Promise<string>,
  appIsE2E: () => ipcRenderer.invoke('app:isE2E') as Promise<boolean>,
  appCapture: () => ipcRenderer.invoke('app:isCapture') as Promise<boolean>,
  appProfile: () => ipcRenderer.invoke('app:profile') as Promise<string | null>,
  profileResetFirstRun: () => ipcRenderer.invoke('profile:resetFirstRun') as Promise<void>,
  profileSetOffline: (on: boolean) =>
    ipcRenderer.invoke('profile:setOffline', on) as Promise<boolean>,
  pickFolder: (title?: string) =>
    ipcRenderer.invoke('dialog:pickFolder', title) as Promise<PickedFolder>,
  settingsGet: () => ipcRenderer.invoke('settings:get') as Promise<Settings>,
  settingsSet: (patch: Partial<Settings>) =>
    ipcRenderer.invoke('settings:set', patch) as Promise<Settings>,
  statsEventRecord: (request: StatsEventRequest) =>
    ipcRenderer.invoke('stats:event:record', request) as Promise<void>,
  statsReadingAdd: (request: ReadingTimeRequest) =>
    ipcRenderer.invoke('stats:reading:add', request) as Promise<void>,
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
  storageDownloadsByManga: () =>
    ipcRenderer.invoke('storage:downloads-by-manga') as Promise<readonly MangaDownloadSize[]>,
  storageClearCovers: () => ipcRenderer.invoke('storage:clearCovers') as Promise<ClearCoversResult>,
  storageClearPages: () => ipcRenderer.invoke('storage:clearPages') as Promise<ClearCoversResult>,
  openArchiveBytes: (name, bytes) =>
    ipcRenderer.invoke('local:openArchive', { name, bytes }) as Promise<LocalArchiveResult>,
  archiveInfo: (id) => ipcRenderer.invoke('local:archiveInfo', id) as Promise<LocalArchiveResult>,
  backupCreate: () =>
    ipcRenderer.invoke('backup:create') as Promise<BackupRecord>,
  backupPreviewImport: () =>
    ipcRenderer.invoke('backup:previewImport') as Promise<BackupImportPreview>,
  backupImportFile: (filePath: string) =>
    ipcRenderer.invoke('backup:importFile', filePath) as Promise<void>,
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
  /** Resolve a renderer-side `File` to its filesystem path without deprecated `File.path`. */
  getPathForFile: (file: File): Promise<string> =>
    Promise.resolve(webUtils.getPathForFile(file)),
  discoverySources: () =>
    ipcRenderer.invoke('discovery:sources') as Promise<DiscoveryResult<readonly DiscoverySource[]>>,
  discoveryBrowse: (request: BrowseRequest) =>
    ipcRenderer.invoke('discovery:browse', request) as Promise<DiscoveryResult<BrowsePage>>,
  discoveryDetails: (mangaId: number) =>
    ipcRenderer.invoke('discovery:details', mangaId) as Promise<DiscoveryResult<MangaDetails>>,
  libraryList: () =>
    ipcRenderer.invoke('library:list') as Promise<DiscoveryResult<readonly LibraryEntry[]>>,
  libraryBookmarked: () =>
    ipcRenderer.invoke('library:bookmarked') as Promise<DiscoveryResult<readonly BookmarkedChapter[]>>,
  demoEnter: () => ipcRenderer.invoke('demo:enter') as Promise<DiscoveryResult<boolean>>,
  demoExit: () => ipcRenderer.invoke('demo:exit') as Promise<DiscoveryResult<void>>,
  demoSnapshot: () => ipcRenderer.invoke('demo:snapshot') as Promise<DiscoveryResult<string>>,
  demoRestore: (snapshot: string) =>
    ipcRenderer.invoke('demo:restore', snapshot) as Promise<DiscoveryResult<void>>,
  demoStatus: () => ipcRenderer.invoke('demo:status') as Promise<DiscoveryResult<boolean>>,
  librarySet: (request: LibraryToggleRequest) =>
    ipcRenderer.invoke('library:set', request) as Promise<DiscoveryResult<LibraryToggleResult>>,
  favouritesList: () =>
    ipcRenderer.invoke('favourites:list') as Promise<DiscoveryResult<readonly string[]>>,
  favouritesToggle: (request: { mangaKey: string; title: string }) =>
    ipcRenderer.invoke('favourites:toggle', request) as Promise<
      DiscoveryResult<{ favourite: boolean }>
    >,
  downloadsStatus: () =>
    ipcRenderer.invoke('downloads:status') as Promise<DiscoveryResult<DownloadStatus>>,
  downloadsDeleteFile: (chapterId: number) =>
    ipcRenderer.invoke('downloads:delete-file', chapterId) as Promise<DiscoveryResult<void>>,
  downloadsDeleteFiles: (chapterIds: readonly number[]) =>
    ipcRenderer.invoke('downloads:delete-files', chapterIds) as Promise<DiscoveryResult<void>>,
  readerBookmarkState: (chapterId: number) =>
    ipcRenderer.invoke('reader:bookmarkState', chapterId) as Promise<DiscoveryResult<boolean>>,
  readerBookmarkSet: (chapterId: number, bookmarked: boolean) =>
    ipcRenderer.invoke('reader:bookmarkSet', { id: chapterId, bookmarked }) as Promise<DiscoveryResult<void>>,
  screenshotsSave: (request: ScreenshotSaveRequest) =>
    ipcRenderer.invoke('screenshots:save', request) as Promise<DiscoveryResult<ScreenshotEntry>>,
  screenshotsList: () =>
    ipcRenderer.invoke('screenshots:list') as Promise<DiscoveryResult<readonly ScreenshotEntry[]>>,
  screenshotsDelete: (id: number) =>
    ipcRenderer.invoke('screenshots:delete', id) as Promise<DiscoveryResult<void>>,
  screenshotsClipboard: (id: number) =>
    ipcRenderer.invoke('screenshots:clipboard', id) as Promise<DiscoveryResult<void>>,
  screenshotsData: (id: number) =>
    ipcRenderer.invoke('screenshots:data', id) as Promise<DiscoveryResult<string>>,
  screenshotsReveal: (id: number) =>
    ipcRenderer.invoke('screenshots:reveal', id) as Promise<DiscoveryResult<void>>,
  updatesMarkRead: (ids: readonly number[], isRead: boolean) =>
    ipcRenderer.invoke('updates:markRead', { ids, isRead }) as Promise<
      DiscoveryResult<{ marked: number }>
    >,
  updatesFeed: () =>
    ipcRenderer.invoke('updates:feed') as Promise<DiscoveryResult<readonly UpdateRow[]>>,
  updatesStatus: () => ipcRenderer.invoke('updates:status') as Promise<UpdatesStatus>,
  updatesCheckNow: () => ipcRenderer.invoke('updates:checkNow') as Promise<UpdatesOutcome>,
  updatesCancel: () => ipcRenderer.invoke('updates:cancel') as Promise<void>,
  onUpdatesStatus: (listener: (status: UpdatesStatus) => void) => {
    const handler = (_event: IpcRendererEvent, status: UpdatesStatus): void => listener(status)
    ipcRenderer.on('updates:status', handler)
    return () => {
      ipcRenderer.removeListener('updates:status', handler)
    }
  },
  downloadsDownloaded: () =>
    ipcRenderer.invoke('downloads:downloaded') as Promise<DiscoveryResult<DownloadedChapters>>,
  downloadsEnqueue: (chapterId: number) =>
    ipcRenderer.invoke('downloads:enqueue', chapterId) as Promise<DiscoveryResult<void>>,
  downloadsEnqueueMany: (chapterIds: readonly number[]) =>
    ipcRenderer.invoke('downloads:enqueue-many', chapterIds) as Promise<
      DiscoveryResult<{ queued: number }>
    >,
  downloadsDequeue: (chapterId: number) =>
    ipcRenderer.invoke('downloads:dequeue', chapterId) as Promise<DiscoveryResult<void>>,
  downloadsReorder: (chapterId: number, to: number) =>
    ipcRenderer.invoke('downloads:reorder', { chapterId, to }) as Promise<DiscoveryResult<void>>,
  downloadsSet: (started: boolean) =>
    ipcRenderer.invoke('downloads:set', started) as Promise<DiscoveryResult<void>>,
  downloadsClear: () =>
    ipcRenderer.invoke('downloads:clear') as Promise<DiscoveryResult<void>>,
  localSourceApply: (dir: string | null) =>
    ipcRenderer.invoke('local:source-apply', dir) as Promise<DiscoveryResult<LocalSourceStatus>>,
  localSourceRescan: () =>
    ipcRenderer.invoke('local:source-rescan') as Promise<DiscoveryResult<LocalSourceStatus>>,
  categoriesList: () =>
    ipcRenderer.invoke('categories:list') as Promise<DiscoveryResult<readonly LibraryCategory[]>>,
  categoriesCreate: (request: CategoryCreateRequest) =>
    ipcRenderer.invoke('categories:create', request) as Promise<
      DiscoveryResult<CategoryCreateResult>
    >,
  categoriesSet: (request: CategoryAssignRequest) =>
    ipcRenderer.invoke('categories:set', request) as Promise<DiscoveryResult<CategoryAssignResult>>,
  categoriesDelete: (request: CategoryDeleteRequest) =>
    ipcRenderer.invoke('categories:delete', request) as Promise<DiscoveryResult<CategoryDeleteResult>>,
  categoriesUpdate: (request: CategoryUpdateRequest) =>
    ipcRenderer.invoke('categories:update', request) as Promise<DiscoveryResult<CategoryUpdateResult>>,
  discoveryCatalogue: (request: CatalogueRequest) =>
    ipcRenderer.invoke('discovery:catalogue', request) as Promise<DiscoveryResult<CatalogueData>>,
  discoveryCheckSource: (request: { sourceId: string; sourceName: string; titles: string[] }) =>
    ipcRenderer.invoke('discovery:checkSource', request) as Promise<DiscoveryResult<SourceMatchResult>>,
  readerChapterPages: (chapterId: number) =>
    ipcRenderer.invoke('reader:chapterPages', chapterId) as Promise<DiscoveryResult<ChapterPageUrls>>,
  novelsList: () =>
    ipcRenderer.invoke('novels:list') as Promise<NovelResult<readonly NovelEntry[]>>,
  novelsGet: (id: number) =>
    ipcRenderer.invoke('novels:get', id) as Promise<NovelResult<NovelEntry | null>>,
  novelsCreate: (request: NovelCreateRequest) =>
    ipcRenderer.invoke('novels:create', request) as Promise<NovelResult<NovelEntry>>,
  novelsDelete: (id: number) =>
    ipcRenderer.invoke('novels:delete', id) as Promise<NovelResult<void>>,
  novelsFavourite: (request: { id: number; favourite: boolean }) =>
    ipcRenderer.invoke('novels:favourite', request) as Promise<NovelResult<NovelEntry>>,
  novelsReorder: (ids: readonly number[]) =>
    ipcRenderer.invoke('novels:reorder', ids) as Promise<NovelResult<void>>,
  novelChapters: (novelId: number) =>
    ipcRenderer.invoke('novel:chapters', novelId) as Promise<NovelResult<readonly NovelChapter[]>>,
  novelChapter: (chapterId: number) =>
    ipcRenderer.invoke('novel:chapter', chapterId) as Promise<NovelResult<NovelChapter | null>>,
  novelChaptersReplace: (request: {
    novelId: number
    chapters: ReadonlyArray<{
      readonly number: number
      readonly title: string | null
      readonly path: string
      readonly wordCount: number | null
      readonly updatedAt: number
    }>
  }) =>
    ipcRenderer.invoke('novel:chapters:replace', request) as Promise<NovelResult<void>>,
  novelHistoryGet: (request: { novelId: number; chapterId: number }) =>
    ipcRenderer.invoke('novel:history', request) as Promise<NovelResult<NovelHistory | null>>,
  novelHistorySet: (request: NovelChapterProgressRequest) =>
    ipcRenderer.invoke('novel:history:set', request) as Promise<NovelResult<void>>,
  novelHistoryList: (novelId: number) =>
    ipcRenderer.invoke('novel:history:list', novelId) as Promise<NovelResult<readonly NovelHistory[]>>,
  novelHistoryListAll: () =>
    ipcRenderer.invoke('novel:history:list-all') as Promise<
      NovelResult<readonly NovelHistorySummary[]>
    >,
  novelChapterContent: (chapterId: number) =>
    ipcRenderer.invoke('novel:chapter:content', chapterId) as Promise<
      NovelResult<{ html: string; title: string | null; number: number }>
    >,
  novelsImportStart: (request: NovelImportRequest) =>
    ipcRenderer.invoke('novels:import:start', request) as Promise<
      NovelResult<readonly NovelImportOutcome[]>
    >,
  onNovelsImportProgress: (listener: (progress: NovelImportProgress) => void) => {
    const handler = (_event: IpcRendererEvent, progress: NovelImportProgress): void =>
      listener(progress)
    ipcRenderer.on('novels:import:progress', handler)
    return () => {
      ipcRenderer.removeListener('novels:import:progress', handler)
    }
  },
  novelsMetadataEdit: (request: NovelMetadataEditRequest) =>
    ipcRenderer.invoke('novels:metadata:edit', request) as Promise<NovelResult<NovelEntry>>,
  novelsSources: () =>
    ipcRenderer.invoke('novels:sources') as Promise<NovelResult<readonly NovelSource[]>>,
  novelsSourceToggle: (request: { id: string; enabled: boolean }) =>
    ipcRenderer.invoke('novels:source:toggle', request) as Promise<NovelResult<void>>,
  novelsCategories: () =>
    ipcRenderer.invoke('novels:categories') as Promise<NovelResult<readonly NovelCategory[]>>,
  novelCategoryCreate: (request: { name: string; color: string | null }) =>
    ipcRenderer.invoke('novel:category:create', request) as Promise<NovelResult<NovelCategory>>,
  novelCategoryRename: (request: { id: number; name: string }) =>
    ipcRenderer.invoke('novel:category:rename', request) as Promise<NovelResult<NovelCategory>>,
  novelCategoryDelete: (request: { id: number }) =>
    ipcRenderer.invoke('novel:category:delete', request) as Promise<NovelResult<NovelCategoryDeleteResult>>,
  novelCategoryRestore: (request: NovelCategoryRestoreRequest) =>
    ipcRenderer.invoke('novel:category:restore', request) as Promise<NovelResult<void>>,
  novelPluginsCatalogue: () =>
    ipcRenderer.invoke('novel:plugins:catalogue') as Promise<NovelResult<NovelPluginCatalogue>>,
  novelPluginRepoAdd: (request: NovelPluginRepoRequest) =>
    ipcRenderer.invoke('novel:repo:add', request) as Promise<NovelResult<NovelPluginCatalogue>>,
  novelPluginRepoRemove: (request: NovelPluginRepoRequest) =>
    ipcRenderer.invoke('novel:repo:remove', request) as Promise<NovelResult<NovelPluginCatalogue>>,
  novelPluginRepoSetEnabled: (request: NovelPluginRepoSetEnabledRequest) =>
    ipcRenderer.invoke('novel:repo:set-enabled', request) as Promise<NovelResult<NovelPluginCatalogue>>,
  novelPluginInstall: (request: NovelPluginInstallRequest) =>
    ipcRenderer.invoke('novel:plugin:install', request) as Promise<NovelResult<NovelPluginCatalogue>>,
  novelPluginUninstall: (request: NovelPluginUninstallRequest) =>
    ipcRenderer.invoke('novel:plugin:uninstall', request) as Promise<NovelResult<NovelPluginCatalogue>>,
  novelPluginInstallBatch: (request: NovelPluginInstallBatchRequest) =>
    ipcRenderer.invoke('novel:plugins:install-batch', request) as Promise<
      NovelResult<NovelPluginInstallBatchResult>
    >,
  novelPluginInstallBatchCancel: (request: { batchId: string }) =>
    ipcRenderer.invoke('novel:plugins:install-batch-cancel', request) as Promise<NovelResult<void>>,
  onNovelPluginInstallProgress: (listener: (progress: NovelPluginInstallProgress) => void) => {
    const handler = (_event: IpcRendererEvent, progress: NovelPluginInstallProgress): void =>
      listener(progress)
    ipcRenderer.on('novel:plugins:install-progress', handler)
    return () => {
      ipcRenderer.removeListener('novel:plugins:install-progress', handler)
    }
  },
  novelPluginPopular: (request: { pluginId: string; page: number }) =>
    ipcRenderer.invoke('novel:plugin:popular', request) as Promise<NovelResult<readonly NovelSearchResult[]>>,
  novelPluginSearch: (request: { pluginId: string; query: string; page: number }) =>
    ipcRenderer.invoke('novel:plugin:search', request) as Promise<NovelResult<readonly NovelSearchResult[]>>,
  novelPluginDetail: (request: { pluginId: string; path: string }) =>
    ipcRenderer.invoke('novel:plugin:detail', request) as Promise<NovelResult<NovelPluginDetail>>,
  novelPluginAddNovel: (request: NovelPluginAddNovelRequest) =>
    ipcRenderer.invoke('novel:plugin:add-novel', request) as Promise<NovelResult<NovelEntry>>,
  novelCover: (url: string) =>
    ipcRenderer.invoke('novel:cover', url) as Promise<NovelResult<string | null>>,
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
