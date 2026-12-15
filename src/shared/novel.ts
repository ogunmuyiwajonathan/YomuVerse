/**
 * Novels data model (FR-NOV-01..12, Stage A).
 *
 * Pure data and pure helpers only: no Node, no DOM, no engine calls. Everything here crosses
 * the IPC boundary unchanged and can be unit-tested without a window or the engine.
 *
 * Novels live in their own tables in the same `yomuverse.db` (migration v2). Nothing touches
 * manga tables, manga queries, or the Suwayomi engine. A novel's id is its own numeric id,
 * unique across sources — never a `manga_key` or `chapter_key` in a URL.
 */

export type NovelStatus =
  | 'UNKNOWN'
  | 'ONGOING'
  | 'COMPLETED'
  | 'LICENSED'
  | 'PUBLISHING_FINISHED'
  | 'CANCELLED'
  | 'ON_HIATUS'

export type NovelSourceKind = 'local' | 'plugin'

/** One novel on the shelf, reduced to what a card prints. */
export interface NovelEntry {
  /** The novel's own numeric id, unique across sources. `/novels/novel/:id` takes this. */
  readonly id: number
  /** 'local' for an EPUB/TXT import, or a plugin repo id. */
  readonly source: string
  readonly title: string
  readonly author: string | null
  /** Cover path or URL. */
  readonly thumbnail: string | null
  readonly status: NovelStatus
  /** Comma-joined category ids; empty when uncategorised. */
  readonly categoryIds: string
  /** SHA-256 of the imported file (v3+); null for rows imported before dedupe existed. */
  readonly sourceHash: string | null
  readonly addedAt: number
  readonly updatedAt: number
  /** Starred on the novel shelf; independent of its category chips. */
  readonly favourite: boolean
  /** Position in the manual shelf order; drag-to-reorder writes this. */
  readonly sortOrder: number
}

/** One chapter of a novel. */
export interface NovelChapter {
  readonly id: number
  readonly novelId: number
  /** Chapter number (1, 2, …). */
  readonly number: number
  readonly title: string | null
  /** Local file path (import) or plugin path. */
  readonly path: string
  readonly wordCount: number | null
  readonly updatedAt: number
}

/** Resume position for one chapter of one novel. */
export interface NovelHistory {
  readonly novelId: number
  readonly chapterId: number
  /** 0..1 scroll position through the chapter (schema v4). */
  readonly ratio: number
  /** 0-based index of the first paragraph in view; -1 when unknown. */
  readonly paragraphIndex: number
  /** Legacy page fields from schema v2 — kept so old rows still load. */
  readonly pageIndex: number
  readonly totalPages: number
  readonly updatedAt: string
  readonly finished: boolean
}

/** One row of the cross-novel reading history (History tab): history joined with
 *  the novel and chapter it belongs to, newest first. */
export interface NovelHistorySummary {
  readonly novelId: number
  readonly chapterId: number
  readonly novelTitle: string
  readonly thumbnail: string | null
  readonly chapterNumber: number | null
  readonly chapterTitle: string | null
  /** 0..1 scroll position through the chapter (schema v4). */
  readonly ratio: number
  readonly paragraphIndex: number
  readonly pageIndex: number
  readonly totalPages: number
  readonly updatedAt: string
  readonly finished: boolean
}

/** A source of novels: local import or a plugin repo. */
export interface NovelSource {
  readonly id: string
  readonly name: string
  readonly kind: NovelSourceKind
  readonly enabled: boolean
}

/** A user category novels can be filed under. */
export interface NovelCategory {
  readonly id: number
  readonly name: string
  readonly color: string | null
}

/** What `novel:category:rename` takes. */
export interface NovelCategoryRenameRequest {
  readonly id: number
  readonly name: string
}

/** What `novel:category:delete` takes. */
export interface NovelCategoryDeleteRequest {
  readonly id: number
}

/** What `novel:category:delete` returns — enough to undo the removal. */
export interface NovelCategoryDeleteResult {
  readonly id: number
  readonly name: string
  readonly color: string | null
  /** Novels that had this category; their shelf assignment was cleared (no novel was deleted). */
  readonly removedFromNovels: readonly { readonly novelId: number; readonly oldCategoryIds: string }[]
}

/** What `novel:category:restore` takes — undoes a category delete. */
export interface NovelCategoryRestoreRequest {
  readonly id: number
  readonly name: string
  readonly color: string | null
  readonly removedFromNovels: readonly { readonly novelId: number; readonly oldCategoryIds: string }[]
}

/** What `novels:create` takes for a local import. */
export interface NovelCreateRequest {
  readonly source: string
  readonly title: string
  readonly author: string | null
  readonly thumbnail: string | null
  readonly status: NovelStatus
  readonly categoryIds: string
  /** SHA-256 of the original file, used to skip re-imports of the same bytes. */
  readonly sourceHash?: string | null
  readonly addedAt: number
  readonly updatedAt: number
}

/** What `novel:history:set` takes to record a resume position (schema v4). */
export interface NovelChapterProgressRequest {
  readonly novelId: number
  readonly chapterId: number
  /** 0..1 scroll position through the chapter. */
  readonly ratio: number
  /** 0-based index of the first paragraph in view; -1 when unknown. */
  readonly paragraphIndex: number
  readonly updatedAt: string
  readonly finished: boolean
}

/** Progress pushed on `novels:import:progress` while an import runs. */
export interface NovelImportProgress {
  readonly kind: 'started' | 'file-started' | 'file-progress' | 'file-done' | 'done' | 'error'
  readonly file?: string
  readonly fileName?: string
  readonly index?: number
  readonly total?: number
  readonly message?: string
  readonly chapters?: number
}

/** What `novels:import:start` takes: explicit file paths, or a folder to scan. */
export interface NovelImportRequest {
  readonly paths?: readonly string[]
  readonly folder?: string
}

/** One file's worth of import outcome. */
export interface NovelImportOutcome {
  readonly novelId: number
  readonly title: string
  readonly chapters: number
  /** True when the bytes were already in the library — nothing new was added. */
  readonly wasDuplicate: boolean
}

/** What `novels:metadata:edit` takes. Every field except `id` is optional.
 *  `categoryIds` is the comma-separated id string stored on the novel row. */
export interface NovelMetadataEditRequest {
  readonly id: number
  readonly title?: string
  readonly author?: string | null
  readonly status?: NovelStatus
  readonly thumbnail?: string | null
  readonly categoryIds?: string
}

/** Failure shape shared with the renderer; IPC cannot preserve custom Error classes. */
export type NovelFailureKind =
  | 'not_found'
  | 'failed'
  | 'storage_unavailable'

export interface NovelFailure {
  readonly kind: NovelFailureKind
  readonly message: string
}

export type NovelResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: NovelFailure }

export function novelFailure(kind: NovelFailureKind, message: string): {
  ok: false
  error: NovelFailure
} {
  return { ok: false, error: { kind, message } }
}

export function novelSuccess<T>(data: T): { ok: true; data: T } {
  return { ok: true, data }
}

/**
 * One plugin in a repo list (LNReader v3 `plugins.min.json`).
 *
 * `url` is the bundle to download when the plugin is installed; `iconUrl` is the only image a
 * repo ships, and it is remote — the renderer cannot load it directly under its CSP, so it is
 * fetched in main and handed over as a data URL when the UI asks.
 */
export interface NovelPluginManifestEntry {
  readonly id: string
  readonly name: string
  readonly site: string
  readonly lang: string
  readonly version: string
  readonly url: string
  readonly iconUrl: string | null
}

/** A plugin repo, as the Sources screen shows it. */
export interface NovelPluginRepo {
  readonly url: string
  readonly addedAt: number
  /** How many plugins its last successful list had; 0 before the first fetch. */
  readonly pluginCount: number
  readonly fetchedAt: number | null
  /** Why the last refresh failed, or null. A stale list still works. */
  readonly error: string | null
  /** Disabling hides its plugins and stops refreshing it; installed sources are untouched. */
  readonly enabled: boolean
  /** The built-in LNReader list: it can be disabled, but never removed. */
  readonly builtin: boolean
}

/** A manifest entry plus the repo it came from, which is what installing needs. */
export interface NovelPluginCatalogueEntry extends NovelPluginManifestEntry {
  readonly repo: string
}

/** Everything the Sources screen needs in one call. */
export interface NovelPluginCatalogue {
  readonly repos: readonly NovelPluginRepo[]
  /** Union of every cached repo list, deduped by id, sorted by name. */
  readonly plugins: readonly NovelPluginCatalogueEntry[]
  /** Ids already installed (they also appear in `novelsSources`). */
  readonly installed: readonly string[]
  /**
   * The version each installed plugin was installed at, keyed by plugin id. The plugin tables
   * only know an id and a name, so the version lives beside the bundle on disk; a missing entry
   * means "installed before versions were recorded" and is not treated as an update.
   */
  readonly installedVersions: Record<string, string>
}

/** One row of a plugin's popular or search list. */
export interface NovelSearchResult {
  readonly name: string
  readonly path: string
  readonly cover: string | null
  readonly author: string | null
}

/** One chapter as a plugin reports it. `path` is what `parseChapter` takes. */
export interface NovelPluginChapter {
  readonly name: string
  readonly path: string
  readonly number: number
  readonly releaseTime: string | null
}

/** A plugin's parsed novel, before the user adds it to the library. */
export interface NovelPluginDetail {
  readonly name: string
  readonly path: string
  readonly cover: string | null
  readonly summary: string | null
  readonly author: string | null
  readonly status: NovelStatus
  readonly genres: readonly string[]
  readonly chapters: readonly NovelPluginChapter[]
}

/** What `novel:repo:add` and `novel:repo:remove` take. */
export interface NovelPluginRepoRequest {
  readonly url: string
}

/** What `novel:repo:set-enabled` takes. */
export interface NovelPluginRepoSetEnabledRequest {
  readonly url: string
  readonly enabled: boolean
}

/** What `novel:plugin:install` takes. */
export interface NovelPluginInstallRequest {
  readonly repoUrl: string
  readonly pluginId: string
}

/** What `novel:plugin:uninstall` takes. */
export interface NovelPluginUninstallRequest {
  readonly pluginId: string
}

/**
 * One plugin's outcome inside a batch install. A failed item never aborts the batch: the
 * renderer shows the count and offers "Retry failed".
 */
export interface NovelPluginInstallOutcome {
  readonly pluginId: string
  readonly name: string
  readonly ok: boolean
  /** Why this one failed; absent when `ok`. */
  readonly error?: string
}

/** Where a batch is in its run. `done` and `cancelled` are the two terminal states. */
export type NovelPluginInstallBatchState = 'started' | 'progress' | 'done' | 'cancelled'

/**
 * Progress pushed on `novel:plugins:install-progress` while a batch runs. The renderer keeps
 * the batch id so it can match events after leaving and re-entering the screen.
 */
export interface NovelPluginInstallProgress {
  readonly batchId: string
  readonly state: NovelPluginInstallBatchState
  /** Items finished so far (successes + failures). */
  readonly completed: number
  readonly total: number
  readonly installed: number
  readonly failed: number
  /** The item that just finished, on `progress` events. */
  readonly pluginId?: string
  readonly pluginName?: string
  readonly ok?: boolean
  readonly error?: string
}

/**
 * What `novel:plugin:install-batch` takes.
 *
 * `batchId` is generated by the renderer so it can cancel and match progress before the invoke
 * resolves. `reinstall` is for Update all: installed plugins are re-downloaded instead of skipped.
 */
export interface NovelPluginInstallBatchRequest {
  readonly batchId: string
  readonly pluginIds: readonly string[]
  readonly reinstall?: boolean
}

/** What `novel:plugin:install-batch` returns. Per-item failures live in `outcomes`. */
export interface NovelPluginInstallBatchResult {
  readonly batchId: string
  readonly outcomes: readonly NovelPluginInstallOutcome[]
  /** True when the user stopped the run before every item was attempted. */
  readonly cancelled: boolean
}

/** What `novel:plugin:install-batch-cancel` takes. */
export interface NovelPluginInstallBatchCancelRequest {
  readonly batchId: string
}

/** What `novel:plugin:add-novel` takes: a plugin's detail, turned into a library row. */
export interface NovelPluginAddNovelRequest {
  readonly pluginId: string
  readonly path: string
}

/** Result of running a plugin method inside the VM sandbox. */
export interface PluginRunResult<T = unknown> {
  readonly ok: boolean
  readonly data?: T
  readonly error?: NovelFailure
}

/** What `novel:plugin:run` takes. */
export interface NovelPluginRunRequest {
  readonly pluginId: string
  readonly method: 'popularNovels' | 'searchNovels' | 'parseNovel' | 'parseChapter'
  readonly args: readonly unknown[]
}
