/**
 * GENERATED from the pinned Suwayomi-Server introspection by `npm run engine:codegen`.
 * Engine v2.4.2366. Do not edit by hand: re-run the generator after a deliberate bump.
 *
 * Scalars without a built-in mapping are `unknown` on purpose - the schema does not say
 * what JS type they serialize to, and guessing is how clients get subtle bugs.
 */

export interface AboutServerPayload {
  readonly buildTime?: unknown
  readonly buildType?: string
  readonly discord?: string
  readonly github?: string
  readonly name?: string
  readonly platformInfo?: PlatformInfo
  readonly revision?: string
  readonly version?: string
}

export interface AboutWebUI {
  readonly channel?: WebUIChannel
  readonly tag?: string
  readonly updateTimestamp?: unknown
}

export interface AddExtensionStoreInput {
  readonly clientMutationId?: string
  readonly indexUrl?: string
}

export interface AddExtensionStorePayload {
  readonly clientMutationId?: string
  readonly extensionStore?: ExtensionStoreType
}

export type AuthMode = 'NONE' | 'BASIC_AUTH' | 'SIMPLE_LOGIN' | 'UI_LOGIN'

export type BackupRestoreState = 'IDLE' | 'SUCCESS' | 'FAILURE' | 'RESTORING_CATEGORIES' | 'RESTORING_MANGA' | 'RESTORING_META' | 'RESTORING_SETTINGS'

export interface BackupRestoreStatus {
  readonly mangaProgress?: number
  readonly state?: BackupRestoreState
  readonly totalManga?: number
}

export interface BindTrackInput {
  readonly clientMutationId?: string
  readonly mangaId?: number
  readonly private?: boolean
  readonly remoteId?: unknown
  readonly trackerId?: number
}

export interface BindTrackPayload {
  readonly clientMutationId?: string
  readonly trackRecord?: TrackRecordType
}

export interface BindTrackRecordInput {
  readonly clientMutationId?: string
  readonly mangaId?: number
  readonly trackRecordId?: number
}

export interface BindTrackRecordPayload {
  readonly clientMutationId?: string
  readonly trackRecord?: TrackRecordType
}

export interface BooleanFilterInput {
  readonly distinctFrom?: boolean
  readonly distinctFromAll?: Array<boolean>
  readonly distinctFromAny?: Array<boolean>
  readonly equalTo?: boolean
  readonly greaterThan?: boolean
  readonly greaterThanOrEqualTo?: boolean
  readonly in?: Array<boolean>
  readonly isNull?: boolean
  readonly lessThan?: boolean
  readonly lessThanOrEqualTo?: boolean
  readonly notDistinctFrom?: boolean
  readonly notEqualTo?: boolean
  readonly notEqualToAll?: Array<boolean>
  readonly notEqualToAny?: Array<boolean>
  readonly notIn?: Array<boolean>
}

export interface CategoryConditionInput {
  readonly default?: boolean
  readonly id?: number
  readonly name?: string
  readonly order?: number
}

export interface CategoryEdge {
  readonly cursor?: unknown
  readonly node?: CategoryType
}

export interface CategoryFilterInput {
  readonly and?: Array<CategoryFilterInput>
  readonly default?: BooleanFilterInput
  readonly id?: IntFilterInput
  readonly name?: StringFilterInput
  readonly not?: CategoryFilterInput
  readonly or?: Array<CategoryFilterInput>
  readonly order?: IntFilterInput
}

export type CategoryJobStatus = 'UPDATING' | 'SKIPPED'

export interface CategoryMetaType {
  readonly category?: CategoryType
  readonly categoryId?: number
  readonly key?: string
  readonly value?: string
}

export interface CategoryMetaTypeInput {
  readonly categoryId?: number
  readonly key?: string
  readonly value?: string
}

export interface CategoryNodeList {
  readonly edges?: Array<CategoryEdge>
  readonly nodes?: Array<CategoryType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type CategoryOrderBy = 'ID' | 'NAME' | 'ORDER'

export interface CategoryOrderInput {
  readonly by?: CategoryOrderBy
  readonly byType?: SortOrder
}

export interface CategoryType {
  readonly default?: boolean
  readonly id?: number
  readonly includeInDownload?: IncludeOrExclude
  readonly includeInUpdate?: IncludeOrExclude
  readonly isDefaultCategory?: boolean
  readonly mangas?: MangaNodeList
  readonly meta?: Array<CategoryMetaType>
  readonly name?: string
  readonly order?: number
}

export interface CategoryUpdateType {
  readonly category?: CategoryType
  readonly status?: CategoryJobStatus
}

export type CbzMediaType = 'MODERN' | 'LEGACY' | 'COMPATIBLE'

export interface ChapterConditionInput {
  readonly chapterNumber?: number
  readonly fetchedAt?: unknown
  readonly id?: number
  readonly isBookmarked?: boolean
  readonly isDownloaded?: boolean
  readonly isRead?: boolean
  readonly lastPageRead?: number
  readonly lastReadAt?: unknown
  readonly mangaId?: number
  readonly name?: string
  readonly pageCount?: number
  readonly realUrl?: string
  readonly scanlator?: string
  readonly sourceOrder?: number
  readonly uploadDate?: unknown
  readonly url?: string
}

export interface ChapterDownloadReorderInput {
  readonly chapterId?: number
  readonly to?: number
}

export interface ChapterEdge {
  readonly cursor?: unknown
  readonly node?: ChapterType
}

export interface ChapterFilterInput {
  readonly and?: Array<ChapterFilterInput>
  readonly chapterNumber?: DoubleFilterInput
  readonly fetchedAt?: LongFilterInput
  readonly id?: IntFilterInput
  readonly inLibrary?: BooleanFilterInput
  readonly isBookmarked?: BooleanFilterInput
  readonly isDownloaded?: BooleanFilterInput
  readonly isRead?: BooleanFilterInput
  readonly lastPageRead?: IntFilterInput
  readonly lastReadAt?: LongFilterInput
  readonly mangaId?: IntFilterInput
  readonly name?: StringFilterInput
  readonly not?: ChapterFilterInput
  readonly or?: Array<ChapterFilterInput>
  readonly pageCount?: IntFilterInput
  readonly realUrl?: StringFilterInput
  readonly scanlator?: StringFilterInput
  readonly sourceOrder?: IntFilterInput
  readonly uploadDate?: LongFilterInput
  readonly url?: StringFilterInput
}

export interface ChapterMetaType {
  readonly chapter?: ChapterType
  readonly chapterId?: number
  readonly key?: string
  readonly value?: string
}

export interface ChapterMetaTypeInput {
  readonly chapterId?: number
  readonly key?: string
  readonly value?: string
}

export interface ChapterNodeList {
  readonly edges?: Array<ChapterEdge>
  readonly nodes?: Array<ChapterType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type ChapterOrderBy = 'ID' | 'SOURCE_ORDER' | 'NAME' | 'UPLOAD_DATE' | 'CHAPTER_NUMBER' | 'LAST_READ_AT' | 'FETCHED_AT'

export interface ChapterOrderInput {
  readonly by?: ChapterOrderBy
  readonly byType?: SortOrder
}

export interface ChapterType {
  readonly chapterNumber?: number
  readonly fetchedAt?: unknown
  readonly id?: number
  readonly isBookmarked?: boolean
  readonly isDownloaded?: boolean
  readonly isRead?: boolean
  readonly lastPageRead?: number
  readonly lastReadAt?: unknown
  readonly manga?: MangaType
  readonly mangaId?: number
  readonly meta?: Array<ChapterMetaType>
  readonly name?: string
  readonly pageCount?: number
  readonly realUrl?: string
  readonly scanlator?: string
  readonly sourceOrder?: number
  readonly uploadDate?: unknown
  readonly url?: string
}

export interface CheckBoxFilter {
  readonly default?: boolean
  readonly name?: string
}

export interface CheckBoxPreference {
  readonly currentValue?: boolean
  readonly default?: boolean
  readonly enabled?: boolean
  readonly key?: string
  readonly summary?: string
  readonly title?: string
  readonly visible?: boolean
}

export interface CheckForServerUpdatesPayload {
  readonly channel?: string
  readonly tag?: string
  readonly url?: string
}

export interface ClearCachedImagesInput {
  readonly cachedPages?: boolean
  readonly cachedThumbnails?: boolean
  readonly clientMutationId?: string
  readonly downloadedThumbnails?: boolean
}

export interface ClearCachedImagesPayload {
  readonly cachedPages?: boolean
  readonly cachedThumbnails?: boolean
  readonly clientMutationId?: string
  readonly downloadedThumbnails?: boolean
}

export interface ClearCookiesAndCacheInput {
  readonly clientMutationId?: string
}

export interface ClearCookiesAndCachePayload {
  readonly clientMutationId?: string
}

export interface ClearDownloaderInput {
  readonly clientMutationId?: string
}

export interface ClearDownloaderPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface ConnectKoSyncAccountInput {
  readonly clientMutationId?: string
  readonly password?: string
  readonly serverAddress?: string
  readonly username?: string
}

export type ContentWarning = 'SAFE' | 'MIXED' | 'NSFW'

export interface ContentWarningFilterInput {
  readonly distinctFrom?: ContentWarning
  readonly distinctFromAll?: Array<ContentWarning>
  readonly distinctFromAny?: Array<ContentWarning>
  readonly equalTo?: ContentWarning
  readonly greaterThan?: ContentWarning
  readonly greaterThanOrEqualTo?: ContentWarning
  readonly in?: Array<ContentWarning>
  readonly isNull?: boolean
  readonly lessThan?: ContentWarning
  readonly lessThanOrEqualTo?: ContentWarning
  readonly notDistinctFrom?: ContentWarning
  readonly notEqualTo?: ContentWarning
  readonly notEqualToAll?: Array<ContentWarning>
  readonly notEqualToAny?: Array<ContentWarning>
  readonly notIn?: Array<ContentWarning>
}

export interface CreateBackupInput {
  readonly clientMutationId?: string
  readonly flags?: PartialBackupFlagsInput
}

export interface CreateBackupPayload {
  readonly clientMutationId?: string
  readonly url?: string
}

export interface CreateCategoryInput {
  readonly clientMutationId?: string
  readonly default?: boolean
  readonly includeInDownload?: IncludeOrExclude
  readonly includeInUpdate?: IncludeOrExclude
  readonly name?: string
  readonly order?: number
}

export interface CreateCategoryPayload {
  readonly category?: CategoryType
  readonly clientMutationId?: string
}

export type DatabaseType = 'H2' | 'POSTGRESQL'

export interface DeleteCategoryInput {
  readonly categoryId?: number
  readonly clientMutationId?: string
}

export interface DeleteCategoryMetaInput {
  readonly categoryId?: number
  readonly clientMutationId?: string
  readonly key?: string
}

export interface DeleteCategoryMetaPayload {
  readonly category?: CategoryType
  readonly clientMutationId?: string
  readonly meta?: CategoryMetaType
}

export interface DeleteCategoryMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<DeleteCategoryMetasItemInput>
}

export interface DeleteCategoryMetasItemInput {
  readonly categoryIds?: Array<number>
  readonly keys?: Array<string>
  readonly prefixes?: Array<string>
}

export interface DeleteCategoryMetasPayload {
  readonly categories?: Array<CategoryType>
  readonly clientMutationId?: string
  readonly metas?: Array<CategoryMetaType>
}

export interface DeleteCategoryPayload {
  readonly category?: CategoryType
  readonly clientMutationId?: string
  readonly mangas?: Array<MangaType>
}

export interface DeleteChapterMetaInput {
  readonly chapterId?: number
  readonly clientMutationId?: string
  readonly key?: string
}

export interface DeleteChapterMetaPayload {
  readonly chapter?: ChapterType
  readonly clientMutationId?: string
  readonly meta?: ChapterMetaType
}

export interface DeleteChapterMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<DeleteChapterMetasItemInput>
}

export interface DeleteChapterMetasItemInput {
  readonly chapterIds?: Array<number>
  readonly keys?: Array<string>
  readonly prefixes?: Array<string>
}

export interface DeleteChapterMetasPayload {
  readonly chapters?: Array<ChapterType>
  readonly clientMutationId?: string
  readonly metas?: Array<ChapterMetaType>
}

export interface DeleteDownloadedChapterInput {
  readonly clientMutationId?: string
  readonly id?: number
}

export interface DeleteDownloadedChapterPayload {
  readonly chapters?: ChapterType
  readonly clientMutationId?: string
}

export interface DeleteDownloadedChaptersInput {
  readonly clientMutationId?: string
  readonly ids?: Array<number>
}

export interface DeleteDownloadedChaptersPayload {
  readonly chapters?: Array<ChapterType>
  readonly clientMutationId?: string
}

export interface DeleteGlobalMetaInput {
  readonly clientMutationId?: string
  readonly key?: string
}

export interface DeleteGlobalMetaPayload {
  readonly clientMutationId?: string
  readonly meta?: GlobalMetaType
}

export interface DeleteGlobalMetasInput {
  readonly clientMutationId?: string
  readonly keys?: Array<string>
  readonly prefixes?: Array<string>
}

export interface DeleteGlobalMetasPayload {
  readonly clientMutationId?: string
  readonly metas?: Array<GlobalMetaType>
}

export interface DeleteMangaMetaInput {
  readonly clientMutationId?: string
  readonly key?: string
  readonly mangaId?: number
}

export interface DeleteMangaMetaPayload {
  readonly clientMutationId?: string
  readonly manga?: MangaType
  readonly meta?: MangaMetaType
}

export interface DeleteMangaMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<DeleteMangaMetasItemInput>
}

export interface DeleteMangaMetasItemInput {
  readonly keys?: Array<string>
  readonly mangaIds?: Array<number>
  readonly prefixes?: Array<string>
}

export interface DeleteMangaMetasPayload {
  readonly clientMutationId?: string
  readonly mangas?: Array<MangaType>
  readonly metas?: Array<MangaMetaType>
}

export interface DeleteSourceMetaInput {
  readonly clientMutationId?: string
  readonly key?: string
  readonly sourceId?: unknown
}

export interface DeleteSourceMetaPayload {
  readonly clientMutationId?: string
  readonly meta?: SourceMetaType
  readonly source?: SourceType
}

export interface DeleteSourceMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<DeleteSourceMetasItemInput>
}

export interface DeleteSourceMetasItemInput {
  readonly keys?: Array<string>
  readonly prefixes?: Array<string>
  readonly sourceIds?: Array<unknown>
}

export interface DeleteSourceMetasPayload {
  readonly clientMutationId?: string
  readonly metas?: Array<SourceMetaType>
  readonly sources?: Array<SourceType>
}

export interface DequeueChapterDownloadInput {
  readonly clientMutationId?: string
  readonly id?: number
}

export interface DequeueChapterDownloadPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface DequeueChapterDownloadsInput {
  readonly clientMutationId?: string
  readonly ids?: Array<number>
}

export interface DequeueChapterDownloadsPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface DoubleFilterInput {
  readonly distinctFrom?: number
  readonly distinctFromAll?: Array<number>
  readonly distinctFromAny?: Array<number>
  readonly equalTo?: number
  readonly greaterThan?: number
  readonly greaterThanOrEqualTo?: number
  readonly in?: Array<number>
  readonly isNull?: boolean
  readonly lessThan?: number
  readonly lessThanOrEqualTo?: number
  readonly notDistinctFrom?: number
  readonly notEqualTo?: number
  readonly notEqualToAll?: Array<number>
  readonly notEqualToAny?: Array<number>
  readonly notIn?: Array<number>
}

export interface DownloadChangedInput {
  readonly maxUpdates?: number
}

export interface DownloadEdge {
  readonly cursor?: unknown
  readonly node?: DownloadType
}

export type DownloaderState = 'STARTED' | 'STOPPED'

export interface DownloadNodeList {
  readonly edges?: Array<DownloadEdge>
  readonly nodes?: Array<DownloadType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type DownloadState = 'QUEUED' | 'DOWNLOADING' | 'FINISHED' | 'ERROR'

export interface DownloadStatus {
  readonly queue?: Array<DownloadType>
  readonly state?: DownloaderState
}

export interface DownloadType {
  readonly chapter?: ChapterType
  readonly manga?: MangaType
  readonly position?: number
  readonly progress?: number
  readonly state?: DownloadState
  readonly tries?: number
}

export interface DownloadUpdate {
  readonly download?: DownloadType
  readonly type?: DownloadUpdateType
}

export interface DownloadUpdates {
  readonly initial?: Array<DownloadType>
  readonly omittedUpdates?: boolean
  readonly state?: DownloaderState
  readonly updates?: Array<DownloadUpdate>
}

export type DownloadUpdateType = 'QUEUED' | 'DEQUEUED' | 'PAUSED' | 'STOPPED' | 'PROGRESS' | 'FINISHED' | 'ERROR' | 'POSITION'

export interface Edge {
  readonly cursor?: unknown
  readonly node?: Node
}

export interface EditTextPreference {
  readonly currentValue?: string
  readonly default?: string
  readonly dialogMessage?: string
  readonly dialogTitle?: string
  readonly enabled?: boolean
  readonly key?: string
  readonly summary?: string
  readonly text?: string
  readonly title?: string
  readonly visible?: boolean
}

export interface EnqueueChapterDownloadInput {
  readonly clientMutationId?: string
  readonly id?: number
}

export interface EnqueueChapterDownloadPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface EnqueueChapterDownloadsInput {
  readonly clientMutationId?: string
  readonly ids?: Array<number>
}

export interface EnqueueChapterDownloadsPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface ExtensionConditionInput {
  readonly apkName?: string
  readonly apkUrl?: string
  readonly contentWarning?: ContentWarning
  readonly extensionLib?: string
  readonly hasUpdate?: boolean
  readonly iconUrl?: string
  readonly isInstalled?: boolean
  readonly isObsolete?: boolean
  readonly jarUrl?: string
  readonly lang?: string
  readonly name?: string
  readonly pkgName?: string
  readonly storeIndexUrl?: string
  readonly versionCode?: number
  readonly versionCodeLong?: unknown
  readonly versionName?: string
}

export interface ExtensionEdge {
  readonly cursor?: unknown
  readonly node?: ExtensionType
}

export interface ExtensionFilterInput {
  readonly and?: Array<ExtensionFilterInput>
  readonly apkName?: StringFilterInput
  readonly apkUrl?: StringFilterInput
  readonly contentWarning?: ContentWarningFilterInput
  readonly extensionLib?: StringFilterInput
  readonly hasUpdate?: BooleanFilterInput
  readonly iconUrl?: StringFilterInput
  readonly isInstalled?: BooleanFilterInput
  readonly isObsolete?: BooleanFilterInput
  readonly jarUrl?: StringFilterInput
  readonly lang?: StringFilterInput
  readonly name?: StringFilterInput
  readonly not?: ExtensionFilterInput
  readonly or?: Array<ExtensionFilterInput>
  readonly pkgName?: StringFilterInput
  readonly storeIndexUrl?: StringFilterInput
  readonly versionCodeLong?: LongFilterInput
  readonly versionName?: StringFilterInput
}

export interface ExtensionNodeList {
  readonly edges?: Array<ExtensionEdge>
  readonly nodes?: Array<ExtensionType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type ExtensionOrderBy = 'PKG_NAME' | 'NAME' | 'APK_NAME'

export interface ExtensionOrderInput {
  readonly by?: ExtensionOrderBy
  readonly byType?: SortOrder
}

export interface ExtensionStoreConditionInput {
  readonly id?: number
  readonly indexUrl?: string
  readonly name?: string
}

export interface ExtensionStoreEdge {
  readonly cursor?: unknown
  readonly node?: ExtensionStoreType
}

export interface ExtensionStoreFilterInput {
  readonly and?: Array<ExtensionStoreFilterInput>
  readonly indexUrl?: StringFilterInput
  readonly name?: StringFilterInput
  readonly not?: ExtensionStoreFilterInput
  readonly or?: Array<ExtensionStoreFilterInput>
}

export interface ExtensionStoreNodeList {
  readonly edges?: Array<ExtensionStoreEdge>
  readonly nodes?: Array<ExtensionStoreType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type ExtensionStoreOrderBy = 'NAME' | 'INDEX_URL'

export interface ExtensionStoreOrderInput {
  readonly by?: ExtensionStoreOrderBy
  readonly byType?: SortOrder
}

export interface ExtensionStoreType {
  readonly badgeLabel?: string
  readonly contactDiscord?: string
  readonly contactWebsite?: string
  readonly extensionListUrl?: string
  readonly extensions?: ExtensionNodeList
  readonly indexUrl?: string
  readonly isLegacy?: boolean
  readonly name?: string
  readonly signingKey?: string
}

export interface ExtensionType {
  readonly apkName?: string
  readonly apkUrl?: string
  readonly contentWarning?: ContentWarning
  readonly extensionLib?: string
  readonly extensionStore?: ExtensionStoreType
  readonly hasUpdate?: boolean
  readonly iconUrl?: string
  readonly isInstalled?: boolean
  readonly isNsfw?: boolean
  readonly isObsolete?: boolean
  readonly jarUrl?: string
  readonly lang?: string
  readonly name?: string
  readonly pkgName?: string
  readonly repo?: string
  readonly source?: SourceNodeList
  readonly storeIndexUrl?: string
  readonly versionCode?: number
  readonly versionCodeLong?: unknown
  readonly versionName?: string
}

export interface FetchChapterPagesInput {
  readonly chapterId?: number
  readonly clientMutationId?: string
  readonly format?: string
}

export interface FetchChapterPagesPayload {
  readonly chapter?: ChapterType
  readonly clientMutationId?: string
  readonly pages?: Array<string>
  readonly syncConflict?: SyncConflictInfoType
}

export interface FetchChaptersInput {
  readonly clientMutationId?: string
  readonly mangaId?: number
}

export interface FetchChaptersPayload {
  readonly chapters?: Array<ChapterType>
  readonly clientMutationId?: string
}

export interface FetchExtensionsInput {
  readonly clientMutationId?: string
}

export interface FetchExtensionsPayload {
  readonly clientMutationId?: string
  readonly extensions?: Array<ExtensionType>
  readonly extensionStores?: Array<ExtensionStoreType>
}

export interface FetchMangaAndChaptersInput {
  readonly clientMutationId?: string
  readonly fetchChapters?: boolean
  readonly fetchManga?: boolean
  readonly id?: number
}

export interface FetchMangaAndChaptersPayload {
  readonly chapters?: Array<ChapterType>
  readonly clientMutationId?: string
  readonly manga?: MangaType
}

export interface FetchMangaInput {
  readonly clientMutationId?: string
  readonly id?: number
}

export interface FetchMangaPayload {
  readonly clientMutationId?: string
  readonly manga?: MangaType
}

export interface FetchSourceMangaInput {
  readonly clientMutationId?: string
  readonly filters?: Array<FilterChangeInput>
  readonly page?: number
  readonly query?: string
  readonly source?: unknown
  readonly type?: FetchSourceMangaType
}

export interface FetchSourceMangaPayload {
  readonly clientMutationId?: string
  readonly hasNextPage?: boolean
  readonly mangas?: Array<MangaType>
}

export type FetchSourceMangaType = 'SEARCH' | 'POPULAR' | 'LATEST'

export interface FetchTrackInput {
  readonly clientMutationId?: string
  readonly recordId?: number
}

export interface FetchTrackPayload {
  readonly clientMutationId?: string
  readonly trackRecord?: TrackRecordType
}

export type Filter = CheckBoxFilter | GroupFilter | HeaderFilter | SelectFilter | SeparatorFilter | SortFilter | TextFilter | TriStateFilter

export interface FilterChangeInput {
  readonly checkBoxState?: boolean
  readonly groupChange?: FilterChangeInput
  readonly position?: number
  readonly selectState?: number
  readonly sortState?: SortSelectionInput
  readonly textState?: string
  readonly triState?: TriState
}

export interface GlobalMetaNodeList {
  readonly edges?: Array<MetaEdge>
  readonly nodes?: Array<GlobalMetaType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export interface GlobalMetaType {
  readonly key?: string
  readonly value?: string
}

export interface GlobalMetaTypeInput {
  readonly key?: string
  readonly value?: string
}

export interface GroupFilter {
  readonly filters?: Array<Filter>
  readonly name?: string
}

export interface HeaderFilter {
  readonly name?: string
}

export type IncludeOrExclude = 'EXCLUDE' | 'INCLUDE' | 'UNSET'

export interface InstallExternalExtensionInput {
  readonly clientMutationId?: string
  readonly extensionFile?: unknown
}

export interface InstallExternalExtensionPayload {
  readonly clientMutationId?: string
  readonly extension?: ExtensionType
}

export interface IntFilterInput {
  readonly distinctFrom?: number
  readonly distinctFromAll?: Array<number>
  readonly distinctFromAny?: Array<number>
  readonly equalTo?: number
  readonly greaterThan?: number
  readonly greaterThanOrEqualTo?: number
  readonly in?: Array<number>
  readonly isNull?: boolean
  readonly lessThan?: number
  readonly lessThanOrEqualTo?: number
  readonly notDistinctFrom?: number
  readonly notEqualTo?: number
  readonly notEqualToAll?: Array<number>
  readonly notEqualToAny?: Array<number>
  readonly notIn?: Array<number>
}

export interface JvmInfo {
  readonly javaVersion?: string
  readonly vmName?: string
  readonly vmVendor?: string
  readonly vmVersion?: string
}

export type KoreaderSyncChecksumMethod = 'BINARY' | 'FILENAME'

export type KoreaderSyncConflictStrategy = 'PROMPT' | 'KEEP_LOCAL' | 'KEEP_REMOTE' | 'DISABLED'

export type KoreaderSyncLegacyStrategy = 'PROMPT' | 'SILENT' | 'SEND' | 'RECEIVE' | 'DISABLED'

export interface KoSyncConnectPayload {
  readonly clientMutationId?: string
  readonly message?: string
  readonly status?: KoSyncStatusPayload
}

export interface KoSyncStatusPayload {
  readonly isLoggedIn?: boolean
  readonly serverAddress?: string
  readonly username?: string
}

export interface LastUpdateTimestampPayload {
  readonly timestamp?: unknown
}

export interface LibraryUpdateStatus {
  readonly categoryUpdates?: Array<CategoryUpdateType>
  readonly jobsInfo?: UpdaterJobsInfoType
  readonly mangaUpdates?: Array<MangaUpdateType>
}

export interface LibraryUpdateStatusChangedInput {
  readonly maxUpdates?: number
}

export interface ListPreference {
  readonly currentValue?: string
  readonly default?: string
  readonly enabled?: boolean
  readonly entries?: Array<string>
  readonly entryValues?: Array<string>
  readonly key?: string
  readonly summary?: string
  readonly title?: string
  readonly visible?: boolean
}

export interface LoginInput {
  readonly clientMutationId?: string
  readonly password?: string
  readonly username?: string
}

export interface LoginPayload {
  readonly accessToken?: string
  readonly clientMutationId?: string
  readonly refreshToken?: string
}

export interface LoginTrackerCredentialsInput {
  readonly clientMutationId?: string
  readonly password?: string
  readonly trackerId?: number
  readonly username?: string
}

export interface LoginTrackerCredentialsPayload {
  readonly clientMutationId?: string
  readonly isLoggedIn?: boolean
  readonly tracker?: TrackerType
}

export interface LoginTrackerOAuthInput {
  readonly callbackUrl?: string
  readonly clientMutationId?: string
  readonly trackerId?: number
}

export interface LoginTrackerOAuthPayload {
  readonly clientMutationId?: string
  readonly isLoggedIn?: boolean
  readonly tracker?: TrackerType
}

export interface LogoutKoSyncAccountInput {
  readonly clientMutationId?: string
}

export interface LogoutKoSyncAccountPayload {
  readonly clientMutationId?: string
  readonly status?: KoSyncStatusPayload
}

export interface LogoutTrackerInput {
  readonly clientMutationId?: string
  readonly trackerId?: number
}

export interface LogoutTrackerPayload {
  readonly clientMutationId?: string
  readonly isLoggedIn?: boolean
  readonly tracker?: TrackerType
}

export interface LongFilterInput {
  readonly distinctFrom?: unknown
  readonly distinctFromAll?: Array<unknown>
  readonly distinctFromAny?: Array<unknown>
  readonly equalTo?: unknown
  readonly greaterThan?: unknown
  readonly greaterThanOrEqualTo?: unknown
  readonly in?: Array<unknown>
  readonly isNull?: boolean
  readonly lessThan?: unknown
  readonly lessThanOrEqualTo?: unknown
  readonly notDistinctFrom?: unknown
  readonly notEqualTo?: unknown
  readonly notEqualToAll?: Array<unknown>
  readonly notEqualToAny?: Array<unknown>
  readonly notIn?: Array<unknown>
}

export interface MangaConditionInput {
  readonly artist?: string
  readonly author?: string
  readonly categoryIds?: Array<number>
  readonly chaptersLastFetchedAt?: unknown
  readonly description?: string
  readonly genre?: Array<string>
  readonly id?: number
  readonly initialized?: boolean
  readonly inLibrary?: boolean
  readonly inLibraryAt?: unknown
  readonly lastFetchedAt?: unknown
  readonly realUrl?: string
  readonly sourceId?: unknown
  readonly status?: MangaStatus
  readonly thumbnailUrl?: string
  readonly title?: string
  readonly url?: string
}

export interface MangaEdge {
  readonly cursor?: unknown
  readonly node?: MangaType
}

export interface MangaFilterInput {
  readonly and?: Array<MangaFilterInput>
  readonly artist?: StringFilterInput
  readonly author?: StringFilterInput
  readonly categoryId?: IntFilterInput
  readonly chaptersLastFetchedAt?: LongFilterInput
  readonly description?: StringFilterInput
  readonly genre?: StringFilterInput
  readonly id?: IntFilterInput
  readonly initialized?: BooleanFilterInput
  readonly inLibrary?: BooleanFilterInput
  readonly inLibraryAt?: LongFilterInput
  readonly lastFetchedAt?: LongFilterInput
  readonly not?: MangaFilterInput
  readonly or?: Array<MangaFilterInput>
  readonly realUrl?: StringFilterInput
  readonly sourceId?: LongFilterInput
  readonly status?: MangaStatusFilterInput
  readonly thumbnailUrl?: StringFilterInput
  readonly title?: StringFilterInput
  readonly url?: StringFilterInput
}

export type MangaJobStatus = 'PENDING' | 'RUNNING' | 'COMPLETE' | 'FAILED' | 'SKIPPED'

export interface MangaMetaType {
  readonly key?: string
  readonly manga?: MangaType
  readonly mangaId?: number
  readonly value?: string
}

export interface MangaMetaTypeInput {
  readonly key?: string
  readonly mangaId?: number
  readonly value?: string
}

export interface MangaNodeList {
  readonly edges?: Array<MangaEdge>
  readonly nodes?: Array<MangaType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type MangaOrderBy = 'ID' | 'TITLE' | 'IN_LIBRARY_AT' | 'LAST_FETCHED_AT'

export interface MangaOrderInput {
  readonly by?: MangaOrderBy
  readonly byType?: SortOrder
}

export type MangaStatus = 'UNKNOWN' | 'ONGOING' | 'COMPLETED' | 'LICENSED' | 'PUBLISHING_FINISHED' | 'CANCELLED' | 'ON_HIATUS'

export interface MangaStatusFilterInput {
  readonly distinctFrom?: MangaStatus
  readonly distinctFromAll?: Array<MangaStatus>
  readonly distinctFromAny?: Array<MangaStatus>
  readonly equalTo?: MangaStatus
  readonly greaterThan?: MangaStatus
  readonly greaterThanOrEqualTo?: MangaStatus
  readonly in?: Array<MangaStatus>
  readonly isNull?: boolean
  readonly lessThan?: MangaStatus
  readonly lessThanOrEqualTo?: MangaStatus
  readonly notDistinctFrom?: MangaStatus
  readonly notEqualTo?: MangaStatus
  readonly notEqualToAll?: Array<MangaStatus>
  readonly notEqualToAny?: Array<MangaStatus>
  readonly notIn?: Array<MangaStatus>
}

export interface MangaType {
  readonly age?: unknown
  readonly artist?: string
  readonly author?: string
  readonly bookmarkCount?: number
  readonly categories?: CategoryNodeList
  readonly chapters?: ChapterNodeList
  readonly chaptersAge?: unknown
  readonly chaptersLastFetchedAt?: unknown
  readonly description?: string
  readonly downloadCount?: number
  readonly firstUnreadChapter?: ChapterType
  readonly genre?: Array<string>
  readonly hasDuplicateChapters?: boolean
  readonly highestNumberedChapter?: ChapterType
  readonly id?: number
  readonly initialized?: boolean
  readonly inLibrary?: boolean
  readonly inLibraryAt?: unknown
  readonly lastFetchedAt?: unknown
  readonly lastReadChapter?: ChapterType
  readonly latestFetchedChapter?: ChapterType
  readonly latestReadChapter?: ChapterType
  readonly latestUploadedChapter?: ChapterType
  readonly meta?: Array<MangaMetaType>
  readonly realUrl?: string
  readonly source?: SourceType
  readonly sourceId?: unknown
  readonly status?: MangaStatus
  readonly thumbnailUrl?: string
  readonly thumbnailUrlLastFetched?: unknown
  readonly title?: string
  readonly trackRecords?: TrackRecordNodeList
  readonly unreadCount?: number
  readonly updateStrategy?: UpdateStrategy
  readonly url?: string
}

export interface MangaUpdateType {
  readonly manga?: MangaType
  readonly status?: MangaJobStatus
}

export interface MetaConditionInput {
  readonly key?: string
  readonly value?: string
}

export interface MetaEdge {
  readonly cursor?: unknown
  readonly node?: GlobalMetaType
}

export interface MetaFilterInput {
  readonly and?: Array<MetaFilterInput>
  readonly key?: StringFilterInput
  readonly not?: MetaFilterInput
  readonly or?: Array<MetaFilterInput>
  readonly value?: StringFilterInput
}

export interface MetaInput {
  readonly key?: string
  readonly value?: string
}

export type MetaOrderBy = 'KEY' | 'VALUE'

export interface MetaOrderInput {
  readonly by?: MetaOrderBy
  readonly byType?: SortOrder
}

export interface MetaType {
  readonly key?: string
  readonly value?: string
}

export interface MultiSelectListPreference {
  readonly currentValue?: Array<string>
  readonly default?: Array<string>
  readonly dialogMessage?: string
  readonly dialogTitle?: string
  readonly enabled?: boolean
  readonly entries?: Array<string>
  readonly entryValues?: Array<string>
  readonly key?: string
  readonly summary?: string
  readonly title?: string
  readonly visible?: boolean
}

export interface Mutation {
  readonly addExtensionStore?: AddExtensionStorePayload
  readonly bindTrack?: BindTrackPayload
  readonly bindTrackRecord?: BindTrackRecordPayload
  readonly clearCachedImages?: ClearCachedImagesPayload
  readonly clearCookiesAndCache?: ClearCookiesAndCachePayload
  readonly clearDownloader?: ClearDownloaderPayload
  readonly connectKoSyncAccount?: KoSyncConnectPayload
  readonly createBackup?: CreateBackupPayload
  readonly createCategory?: CreateCategoryPayload
  readonly deleteCategory?: DeleteCategoryPayload
  readonly deleteCategoryMeta?: DeleteCategoryMetaPayload
  readonly deleteCategoryMetas?: DeleteCategoryMetasPayload
  readonly deleteChapterMeta?: DeleteChapterMetaPayload
  readonly deleteChapterMetas?: DeleteChapterMetasPayload
  readonly deleteDownloadedChapter?: DeleteDownloadedChapterPayload
  readonly deleteDownloadedChapters?: DeleteDownloadedChaptersPayload
  readonly deleteGlobalMeta?: DeleteGlobalMetaPayload
  readonly deleteGlobalMetas?: DeleteGlobalMetasPayload
  readonly deleteMangaMeta?: DeleteMangaMetaPayload
  readonly deleteMangaMetas?: DeleteMangaMetasPayload
  readonly deleteSourceMeta?: DeleteSourceMetaPayload
  readonly deleteSourceMetas?: DeleteSourceMetasPayload
  readonly dequeueChapterDownload?: DequeueChapterDownloadPayload
  readonly dequeueChapterDownloads?: DequeueChapterDownloadsPayload
  readonly enqueueChapterDownload?: EnqueueChapterDownloadPayload
  readonly enqueueChapterDownloads?: EnqueueChapterDownloadsPayload
  readonly fetchChapterPages?: FetchChapterPagesPayload
  readonly fetchChapters?: FetchChaptersPayload
  readonly fetchExtensions?: FetchExtensionsPayload
  readonly fetchManga?: FetchMangaPayload
  readonly fetchMangaAndChapters?: FetchMangaAndChaptersPayload
  readonly fetchSourceManga?: FetchSourceMangaPayload
  readonly fetchTrack?: FetchTrackPayload
  readonly installExternalExtension?: InstallExternalExtensionPayload
  readonly login?: LoginPayload
  readonly loginTrackerCredentials?: LoginTrackerCredentialsPayload
  readonly loginTrackerOAuth?: LoginTrackerOAuthPayload
  readonly logoutKoSyncAccount?: LogoutKoSyncAccountPayload
  readonly logoutTracker?: LogoutTrackerPayload
  readonly pullKoSyncProgress?: PullKoSyncProgressPayload
  readonly pushKoSyncProgress?: PushKoSyncProgressPayload
  readonly refreshToken?: RefreshTokenPayload
  readonly removeExtensionStore?: RemoveExtensionStorePayload
  readonly reorderChapterDownload?: ReorderChapterDownloadPayload
  readonly reorderChapterDownloads?: ReorderChapterDownloadPayload
  readonly resetSettings?: ResetSettingsPayload
  readonly resetWebUIUpdateStatus?: WebUIUpdateStatus
  readonly restoreBackup?: RestoreBackupPayload
  readonly setCategoryMeta?: SetCategoryMetaPayload
  readonly setCategoryMetas?: SetCategoryMetasPayload
  readonly setChapterMeta?: SetChapterMetaPayload
  readonly setChapterMetas?: SetChapterMetasPayload
  readonly setGlobalMeta?: SetGlobalMetaPayload
  readonly setGlobalMetas?: SetGlobalMetasPayload
  readonly setMangaMeta?: SetMangaMetaPayload
  readonly setMangaMetas?: SetMangaMetasPayload
  readonly setSettings?: SetSettingsPayload
  readonly setSourceMeta?: SetSourceMetaPayload
  readonly setSourceMetas?: SetSourceMetasPayload
  readonly startDownloader?: StartDownloaderPayload
  readonly startSync?: StartSyncPayload
  readonly stopDownloader?: StopDownloaderPayload
  readonly trackProgress?: TrackProgressPayload
  readonly unbindTrack?: UnbindTrackPayload
  readonly updateCategories?: UpdateCategoriesPayload
  readonly updateCategory?: UpdateCategoryPayload
  readonly updateCategoryManga?: UpdateCategoryMangaPayload
  readonly updateCategoryOrder?: UpdateCategoryOrderPayload
  readonly updateChapter?: UpdateChapterPayload
  readonly updateChapters?: UpdateChaptersPayload
  readonly updateExtension?: UpdateExtensionPayload
  readonly updateExtensions?: UpdateExtensionsPayload
  readonly updateLibrary?: UpdateLibraryPayload
  readonly updateLibraryManga?: UpdateLibraryMangaPayload
  readonly updateManga?: UpdateMangaPayload
  readonly updateMangaCategories?: UpdateMangaCategoriesPayload
  readonly updateMangas?: UpdateMangasPayload
  readonly updateMangasCategories?: UpdateMangasCategoriesPayload
  readonly updateSourcePreference?: UpdateSourcePreferencePayload
  readonly updateStop?: UpdateStopPayload
  readonly updateTrack?: UpdateTrackPayload
  readonly updateWebUI?: WebUIUpdatePayload
}

export type Node = CategoryMetaType | CategoryType | ChapterMetaType | ChapterType | DownloadType | DownloadUpdate | ExtensionStoreType | ExtensionType | GlobalMetaType | MangaMetaType | MangaType | PartialSettingsType | SettingsType | SourceMetaType | SourceType | TrackRecordType | TrackerType

export interface NodeList {
  readonly edges?: Array<Edge>
  readonly nodes?: Array<Node>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export interface OSInfo {
  readonly build?: string
  readonly name?: string
  readonly version?: string
}

export interface PageInfo {
  readonly endCursor?: unknown
  readonly hasNextPage?: boolean
  readonly hasPreviousPage?: boolean
  readonly startCursor?: unknown
}

export interface PartialBackupFlagsInput {
  readonly includeCategories?: boolean
  readonly includeChapters?: boolean
  readonly includeClientData?: boolean
  readonly includeHistory?: boolean
  readonly includeManga?: boolean
  readonly includeServerSettings?: boolean
  readonly includeTracking?: boolean
}

export interface PartialSettingsType {
  readonly authMode?: AuthMode
  readonly authPassword?: string
  readonly authUsername?: string
  readonly autoBackupIncludeCategories?: boolean
  readonly autoBackupIncludeChapters?: boolean
  readonly autoBackupIncludeClientData?: boolean
  readonly autoBackupIncludeHistory?: boolean
  readonly autoBackupIncludeManga?: boolean
  readonly autoBackupIncludeServerSettings?: boolean
  readonly autoBackupIncludeTracking?: boolean
  readonly autoDownloadAheadLimit?: number
  readonly autoDownloadIgnoreReUploads?: boolean
  readonly autoDownloadNewChapters?: boolean
  readonly autoDownloadNewChaptersLimit?: number
  readonly backupInterval?: number
  readonly backupPath?: string
  readonly backupTime?: string
  readonly backupTTL?: number
  readonly basicAuthEnabled?: boolean
  readonly basicAuthPassword?: string
  readonly basicAuthUsername?: string
  readonly databasePassword?: string
  readonly databaseType?: DatabaseType
  readonly databaseUrl?: string
  readonly databaseUsername?: string
  readonly debugLogsEnabled?: boolean
  readonly downloadAsCbz?: boolean
  readonly downloadConversions?: Array<SettingsDownloadConversionType>
  readonly downloadsPath?: string
  readonly electronPath?: string
  readonly excludeCompleted?: boolean
  readonly excludeEntryWithUnreadChapters?: boolean
  readonly excludeNotStarted?: boolean
  readonly excludeUnreadChapters?: boolean
  readonly extensionRepos?: Array<string>
  readonly flareSolverrAsResponseFallback?: boolean
  readonly flareSolverrEnabled?: boolean
  readonly flareSolverrSessionName?: string
  readonly flareSolverrSessionTtl?: number
  readonly flareSolverrTimeout?: number
  readonly flareSolverrUrl?: string
  readonly globalUpdateInterval?: number
  readonly gqlDebugLogsEnabled?: boolean
  readonly initialOpenInBrowserEnabled?: boolean
  readonly ip?: string
  readonly jwtAudience?: string
  readonly jwtRefreshExpiry?: unknown
  readonly jwtTokenExpiry?: unknown
  readonly kcefEnabled?: boolean
  readonly koreaderSyncChecksumMethod?: KoreaderSyncChecksumMethod
  readonly koreaderSyncDeviceId?: string
  readonly koreaderSyncPercentageTolerance?: number
  readonly koreaderSyncServerUrl?: string
  readonly koreaderSyncStrategy?: KoreaderSyncLegacyStrategy
  readonly koreaderSyncStrategyBackward?: KoreaderSyncConflictStrategy
  readonly koreaderSyncStrategyForward?: KoreaderSyncConflictStrategy
  readonly koreaderSyncUserkey?: string
  readonly koreaderSyncUsername?: string
  readonly localSourcePath?: string
  readonly maxLogFiles?: number
  readonly maxLogFileSize?: string
  readonly maxLogFolderSize?: string
  readonly maxSourcesInParallel?: number
  readonly opdsCbzMimetype?: CbzMediaType
  readonly opdsChapterSortOrder?: SortOrder
  readonly opdsEnablePageReadProgress?: boolean
  readonly opdsItemsPerPage?: number
  readonly opdsMarkAsReadOnDownload?: boolean
  readonly opdsShowOnlyDownloadedChapters?: boolean
  readonly opdsShowOnlyUnreadChapters?: boolean
  readonly opdsSkipChapterMetadataFeed?: boolean
  readonly opdsUseBinaryFileSizes?: boolean
  readonly port?: number
  readonly serveConversions?: Array<SettingsDownloadConversionType>
  readonly socksProxyEnabled?: boolean
  readonly socksProxyHost?: string
  readonly socksProxyPassword?: string
  readonly socksProxyPort?: string
  readonly socksProxyUsername?: string
  readonly socksProxyVersion?: number
  readonly syncDataCategories?: boolean
  readonly syncDataChapters?: boolean
  readonly syncDataHistory?: boolean
  readonly syncDataManga?: boolean
  readonly syncDataTracking?: boolean
  readonly syncInterval?: unknown
  readonly syncYomiApiKey?: string
  readonly syncYomiEnabled?: boolean
  readonly syncYomiHost?: string
  readonly systemTrayEnabled?: boolean
  readonly updateMangas?: boolean
  readonly useHikariConnectionPool?: boolean
  readonly webUIChannel?: WebUIChannel
  readonly webUIFlavor?: WebUIFlavor
  readonly webUIInterface?: WebUIInterface
  readonly webUIUpdateCheckInterval?: number
}

export interface PartialSettingsTypeInput {
  readonly authMode?: AuthMode
  readonly authPassword?: string
  readonly authUsername?: string
  readonly autoBackupIncludeCategories?: boolean
  readonly autoBackupIncludeChapters?: boolean
  readonly autoBackupIncludeClientData?: boolean
  readonly autoBackupIncludeHistory?: boolean
  readonly autoBackupIncludeManga?: boolean
  readonly autoBackupIncludeServerSettings?: boolean
  readonly autoBackupIncludeTracking?: boolean
  readonly autoDownloadIgnoreReUploads?: boolean
  readonly autoDownloadNewChapters?: boolean
  readonly autoDownloadNewChaptersLimit?: number
  readonly backupInterval?: number
  readonly backupPath?: string
  readonly backupTime?: string
  readonly backupTTL?: number
  readonly databasePassword?: string
  readonly databaseType?: DatabaseType
  readonly databaseUrl?: string
  readonly databaseUsername?: string
  readonly debugLogsEnabled?: boolean
  readonly downloadAsCbz?: boolean
  readonly downloadConversions?: Array<SettingsDownloadConversionTypeInput>
  readonly downloadsPath?: string
  readonly electronPath?: string
  readonly excludeCompleted?: boolean
  readonly excludeEntryWithUnreadChapters?: boolean
  readonly excludeNotStarted?: boolean
  readonly excludeUnreadChapters?: boolean
  readonly flareSolverrAsResponseFallback?: boolean
  readonly flareSolverrEnabled?: boolean
  readonly flareSolverrSessionName?: string
  readonly flareSolverrSessionTtl?: number
  readonly flareSolverrTimeout?: number
  readonly flareSolverrUrl?: string
  readonly globalUpdateInterval?: number
  readonly initialOpenInBrowserEnabled?: boolean
  readonly ip?: string
  readonly jwtAudience?: string
  readonly jwtRefreshExpiry?: unknown
  readonly jwtTokenExpiry?: unknown
  readonly kcefEnabled?: boolean
  readonly koreaderSyncChecksumMethod?: KoreaderSyncChecksumMethod
  readonly koreaderSyncPercentageTolerance?: number
  readonly koreaderSyncStrategyBackward?: KoreaderSyncConflictStrategy
  readonly koreaderSyncStrategyForward?: KoreaderSyncConflictStrategy
  readonly localSourcePath?: string
  readonly maxLogFiles?: number
  readonly maxLogFileSize?: string
  readonly maxLogFolderSize?: string
  readonly maxSourcesInParallel?: number
  readonly opdsCbzMimetype?: CbzMediaType
  readonly opdsChapterSortOrder?: SortOrder
  readonly opdsEnablePageReadProgress?: boolean
  readonly opdsItemsPerPage?: number
  readonly opdsMarkAsReadOnDownload?: boolean
  readonly opdsShowOnlyDownloadedChapters?: boolean
  readonly opdsShowOnlyUnreadChapters?: boolean
  readonly opdsSkipChapterMetadataFeed?: boolean
  readonly opdsUseBinaryFileSizes?: boolean
  readonly port?: number
  readonly serveConversions?: Array<SettingsDownloadConversionTypeInput>
  readonly socksProxyEnabled?: boolean
  readonly socksProxyHost?: string
  readonly socksProxyPassword?: string
  readonly socksProxyPort?: string
  readonly socksProxyUsername?: string
  readonly socksProxyVersion?: number
  readonly syncDataCategories?: boolean
  readonly syncDataChapters?: boolean
  readonly syncDataHistory?: boolean
  readonly syncDataManga?: boolean
  readonly syncDataTracking?: boolean
  readonly syncInterval?: unknown
  readonly syncYomiApiKey?: string
  readonly syncYomiEnabled?: boolean
  readonly syncYomiHost?: string
  readonly systemTrayEnabled?: boolean
  readonly updateMangas?: boolean
  readonly useHikariConnectionPool?: boolean
  readonly webUIChannel?: WebUIChannel
  readonly webUIFlavor?: WebUIFlavor
  readonly webUIInterface?: WebUIInterface
  readonly webUIUpdateCheckInterval?: number
}

export interface PlatformInfo {
  readonly arch?: string
  readonly headless?: boolean
  readonly jvm?: JvmInfo
  readonly os?: OSInfo
}

export type Preference = CheckBoxPreference | EditTextPreference | ListPreference | MultiSelectListPreference | SwitchPreference

export interface PullKoSyncProgressInput {
  readonly chapterId?: number
  readonly clientMutationId?: string
}

export interface PullKoSyncProgressPayload {
  readonly chapter?: ChapterType
  readonly clientMutationId?: string
  readonly syncConflict?: SyncConflictInfoType
}

export interface PushKoSyncProgressInput {
  readonly chapterId?: number
  readonly clientMutationId?: string
}

export interface PushKoSyncProgressPayload {
  readonly chapter?: ChapterType
  readonly clientMutationId?: string
  readonly success?: boolean
}

export interface Query {
  readonly aboutServer?: AboutServerPayload
  readonly aboutWebUI?: AboutWebUI
  readonly categories?: CategoryNodeList
  readonly category?: CategoryType
  readonly chapter?: ChapterType
  readonly chapters?: ChapterNodeList
  readonly checkForServerUpdates?: Array<CheckForServerUpdatesPayload>
  readonly checkForWebUIUpdate?: WebUIUpdateCheck
  readonly downloadStatus?: DownloadStatus
  readonly extension?: ExtensionType
  readonly extensions?: ExtensionNodeList
  readonly extensionStore?: ExtensionStoreType
  readonly extensionStores?: ExtensionStoreNodeList
  readonly getWebUIUpdateStatus?: WebUIUpdateStatus
  readonly koSyncStatus?: KoSyncStatusPayload
  readonly lastSyncStatus?: SyncStatus
  readonly lastUpdateTimestamp?: LastUpdateTimestampPayload
  readonly libraryUpdateStatus?: LibraryUpdateStatus
  readonly manga?: MangaType
  readonly mangas?: MangaNodeList
  readonly meta?: GlobalMetaType
  readonly metas?: GlobalMetaNodeList
  readonly restoreStatus?: BackupRestoreStatus
  readonly searchTracker?: SearchTrackerPayload
  readonly settings?: SettingsType
  readonly source?: SourceType
  readonly sources?: SourceNodeList
  readonly tracker?: TrackerType
  readonly trackers?: TrackerNodeList
  readonly trackRecord?: TrackRecordType
  readonly trackRecords?: TrackRecordNodeList
  readonly updateStatus?: UpdateStatus
  readonly validateBackup?: ValidateBackupResult
}

export interface RefreshTokenInput {
  readonly clientMutationId?: string
  readonly refreshToken?: string
}

export interface RefreshTokenPayload {
  readonly accessToken?: string
  readonly clientMutationId?: string
}

export interface RemoveExtensionStoreInput {
  readonly clientMutationId?: string
  readonly indexUrl?: string
}

export interface RemoveExtensionStorePayload {
  readonly clientMutationId?: string
  readonly extensionStore?: ExtensionStoreType
}

export interface ReorderChapterDownloadInput {
  readonly chapterId?: number
  readonly clientMutationId?: string
  readonly to?: number
}

export interface ReorderChapterDownloadPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface ReorderChapterDownloadsInput {
  readonly clientMutationId?: string
  readonly reorders?: Array<ChapterDownloadReorderInput>
}

export interface ResetSettingsInput {
  readonly clientMutationId?: string
}

export interface ResetSettingsPayload {
  readonly clientMutationId?: string
  readonly settings?: SettingsType
}

export interface RestoreBackupInput {
  readonly backup?: unknown
  readonly clientMutationId?: string
  readonly flags?: PartialBackupFlagsInput
}

export interface RestoreBackupPayload {
  readonly clientMutationId?: string
  readonly id?: string
  readonly status?: BackupRestoreStatus
}

export interface SearchTrackerInput {
  readonly query?: string
  readonly trackerId?: number
}

export interface SearchTrackerPayload {
  readonly trackSearches?: Array<TrackSearchType>
}

export interface SelectFilter {
  readonly default?: number
  readonly name?: string
  readonly values?: Array<string>
}

export interface SeparatorFilter {
  readonly name?: string
}

export interface SetCategoryMetaInput {
  readonly clientMutationId?: string
  readonly meta?: CategoryMetaTypeInput
}

export interface SetCategoryMetaPayload {
  readonly clientMutationId?: string
  readonly meta?: CategoryMetaType
}

export interface SetCategoryMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<SetCategoryMetasItemInput>
}

export interface SetCategoryMetasItemInput {
  readonly categoryIds?: Array<number>
  readonly metas?: Array<MetaInput>
}

export interface SetCategoryMetasPayload {
  readonly categories?: Array<CategoryType>
  readonly clientMutationId?: string
  readonly metas?: Array<CategoryMetaType>
}

export interface SetChapterMetaInput {
  readonly clientMutationId?: string
  readonly meta?: ChapterMetaTypeInput
}

export interface SetChapterMetaPayload {
  readonly clientMutationId?: string
  readonly meta?: ChapterMetaType
}

export interface SetChapterMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<SetChapterMetasItemInput>
}

export interface SetChapterMetasItemInput {
  readonly chapterIds?: Array<number>
  readonly metas?: Array<MetaInput>
}

export interface SetChapterMetasPayload {
  readonly chapters?: Array<ChapterType>
  readonly clientMutationId?: string
  readonly metas?: Array<ChapterMetaType>
}

export interface SetGlobalMetaInput {
  readonly clientMutationId?: string
  readonly meta?: GlobalMetaTypeInput
}

export interface SetGlobalMetaPayload {
  readonly clientMutationId?: string
  readonly meta?: GlobalMetaType
}

export interface SetGlobalMetasInput {
  readonly clientMutationId?: string
  readonly metas?: Array<MetaInput>
}

export interface SetGlobalMetasPayload {
  readonly clientMutationId?: string
  readonly metas?: Array<GlobalMetaType>
}

export interface SetMangaMetaInput {
  readonly clientMutationId?: string
  readonly meta?: MangaMetaTypeInput
}

export interface SetMangaMetaPayload {
  readonly clientMutationId?: string
  readonly meta?: MangaMetaType
}

export interface SetMangaMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<SetMangaMetasItemInput>
}

export interface SetMangaMetasItemInput {
  readonly mangaIds?: Array<number>
  readonly metas?: Array<MetaInput>
}

export interface SetMangaMetasPayload {
  readonly clientMutationId?: string
  readonly mangas?: Array<MangaType>
  readonly metas?: Array<MangaMetaType>
}

export interface SetSettingsInput {
  readonly clientMutationId?: string
  readonly settings?: PartialSettingsTypeInput
}

export interface SetSettingsPayload {
  readonly clientMutationId?: string
  readonly settings?: SettingsType
}

export interface SetSourceMetaInput {
  readonly clientMutationId?: string
  readonly meta?: SourceMetaTypeInput
}

export interface SetSourceMetaPayload {
  readonly clientMutationId?: string
  readonly meta?: SourceMetaType
}

export interface SetSourceMetasInput {
  readonly clientMutationId?: string
  readonly items?: Array<SetSourceMetasItemInput>
}

export interface SetSourceMetasItemInput {
  readonly metas?: Array<MetaInput>
  readonly sourceIds?: Array<unknown>
}

export interface SetSourceMetasPayload {
  readonly clientMutationId?: string
  readonly metas?: Array<SourceMetaType>
  readonly sources?: Array<SourceType>
}

export interface Settings {
  readonly authMode?: AuthMode
  readonly authPassword?: string
  readonly authUsername?: string
  readonly autoBackupIncludeCategories?: boolean
  readonly autoBackupIncludeChapters?: boolean
  readonly autoBackupIncludeClientData?: boolean
  readonly autoBackupIncludeHistory?: boolean
  readonly autoBackupIncludeManga?: boolean
  readonly autoBackupIncludeServerSettings?: boolean
  readonly autoBackupIncludeTracking?: boolean
  readonly autoDownloadAheadLimit?: number
  readonly autoDownloadIgnoreReUploads?: boolean
  readonly autoDownloadNewChapters?: boolean
  readonly autoDownloadNewChaptersLimit?: number
  readonly backupInterval?: number
  readonly backupPath?: string
  readonly backupTime?: string
  readonly backupTTL?: number
  readonly basicAuthEnabled?: boolean
  readonly basicAuthPassword?: string
  readonly basicAuthUsername?: string
  readonly databasePassword?: string
  readonly databaseType?: DatabaseType
  readonly databaseUrl?: string
  readonly databaseUsername?: string
  readonly debugLogsEnabled?: boolean
  readonly downloadAsCbz?: boolean
  readonly downloadConversions?: Array<SettingsDownloadConversion>
  readonly downloadsPath?: string
  readonly electronPath?: string
  readonly excludeCompleted?: boolean
  readonly excludeEntryWithUnreadChapters?: boolean
  readonly excludeNotStarted?: boolean
  readonly excludeUnreadChapters?: boolean
  readonly extensionRepos?: Array<string>
  readonly flareSolverrAsResponseFallback?: boolean
  readonly flareSolverrEnabled?: boolean
  readonly flareSolverrSessionName?: string
  readonly flareSolverrSessionTtl?: number
  readonly flareSolverrTimeout?: number
  readonly flareSolverrUrl?: string
  readonly globalUpdateInterval?: number
  readonly gqlDebugLogsEnabled?: boolean
  readonly initialOpenInBrowserEnabled?: boolean
  readonly ip?: string
  readonly jwtAudience?: string
  readonly jwtRefreshExpiry?: unknown
  readonly jwtTokenExpiry?: unknown
  readonly kcefEnabled?: boolean
  readonly koreaderSyncChecksumMethod?: KoreaderSyncChecksumMethod
  readonly koreaderSyncDeviceId?: string
  readonly koreaderSyncPercentageTolerance?: number
  readonly koreaderSyncServerUrl?: string
  readonly koreaderSyncStrategy?: KoreaderSyncLegacyStrategy
  readonly koreaderSyncStrategyBackward?: KoreaderSyncConflictStrategy
  readonly koreaderSyncStrategyForward?: KoreaderSyncConflictStrategy
  readonly koreaderSyncUserkey?: string
  readonly koreaderSyncUsername?: string
  readonly localSourcePath?: string
  readonly maxLogFiles?: number
  readonly maxLogFileSize?: string
  readonly maxLogFolderSize?: string
  readonly maxSourcesInParallel?: number
  readonly opdsCbzMimetype?: CbzMediaType
  readonly opdsChapterSortOrder?: SortOrder
  readonly opdsEnablePageReadProgress?: boolean
  readonly opdsItemsPerPage?: number
  readonly opdsMarkAsReadOnDownload?: boolean
  readonly opdsShowOnlyDownloadedChapters?: boolean
  readonly opdsShowOnlyUnreadChapters?: boolean
  readonly opdsSkipChapterMetadataFeed?: boolean
  readonly opdsUseBinaryFileSizes?: boolean
  readonly port?: number
  readonly serveConversions?: Array<SettingsDownloadConversion>
  readonly socksProxyEnabled?: boolean
  readonly socksProxyHost?: string
  readonly socksProxyPassword?: string
  readonly socksProxyPort?: string
  readonly socksProxyUsername?: string
  readonly socksProxyVersion?: number
  readonly syncDataCategories?: boolean
  readonly syncDataChapters?: boolean
  readonly syncDataHistory?: boolean
  readonly syncDataManga?: boolean
  readonly syncDataTracking?: boolean
  readonly syncInterval?: unknown
  readonly syncYomiApiKey?: string
  readonly syncYomiEnabled?: boolean
  readonly syncYomiHost?: string
  readonly systemTrayEnabled?: boolean
  readonly updateMangas?: boolean
  readonly useHikariConnectionPool?: boolean
  readonly webUIChannel?: WebUIChannel
  readonly webUIFlavor?: WebUIFlavor
  readonly webUIInterface?: WebUIInterface
  readonly webUIUpdateCheckInterval?: number
}

export interface SettingsDownloadConversion {
  readonly callTimeout?: unknown
  readonly compressionLevel?: number
  readonly connectTimeout?: unknown
  readonly headers?: Array<SettingsDownloadConversionHeader>
  readonly mimeType?: string
  readonly target?: string
}

export interface SettingsDownloadConversionHeader {
  readonly name?: string
  readonly value?: string
}

export interface SettingsDownloadConversionHeaderType {
  readonly name?: string
  readonly value?: string
}

export interface SettingsDownloadConversionHeaderTypeInput {
  readonly name?: string
  readonly value?: string
}

export interface SettingsDownloadConversionType {
  readonly callTimeout?: unknown
  readonly compressionLevel?: number
  readonly connectTimeout?: unknown
  readonly headers?: Array<SettingsDownloadConversionHeaderType>
  readonly mimeType?: string
  readonly target?: string
}

export interface SettingsDownloadConversionTypeInput {
  readonly callTimeout?: unknown
  readonly compressionLevel?: number
  readonly connectTimeout?: unknown
  readonly headers?: Array<SettingsDownloadConversionHeaderTypeInput>
  readonly mimeType?: string
  readonly target?: string
}

export interface SettingsType {
  readonly authMode?: AuthMode
  readonly authPassword?: string
  readonly authUsername?: string
  readonly autoBackupIncludeCategories?: boolean
  readonly autoBackupIncludeChapters?: boolean
  readonly autoBackupIncludeClientData?: boolean
  readonly autoBackupIncludeHistory?: boolean
  readonly autoBackupIncludeManga?: boolean
  readonly autoBackupIncludeServerSettings?: boolean
  readonly autoBackupIncludeTracking?: boolean
  readonly autoDownloadAheadLimit?: number
  readonly autoDownloadIgnoreReUploads?: boolean
  readonly autoDownloadNewChapters?: boolean
  readonly autoDownloadNewChaptersLimit?: number
  readonly backupInterval?: number
  readonly backupPath?: string
  readonly backupTime?: string
  readonly backupTTL?: number
  readonly basicAuthEnabled?: boolean
  readonly basicAuthPassword?: string
  readonly basicAuthUsername?: string
  readonly databasePassword?: string
  readonly databaseType?: DatabaseType
  readonly databaseUrl?: string
  readonly databaseUsername?: string
  readonly debugLogsEnabled?: boolean
  readonly downloadAsCbz?: boolean
  readonly downloadConversions?: Array<SettingsDownloadConversionType>
  readonly downloadsPath?: string
  readonly electronPath?: string
  readonly excludeCompleted?: boolean
  readonly excludeEntryWithUnreadChapters?: boolean
  readonly excludeNotStarted?: boolean
  readonly excludeUnreadChapters?: boolean
  readonly extensionRepos?: Array<string>
  readonly flareSolverrAsResponseFallback?: boolean
  readonly flareSolverrEnabled?: boolean
  readonly flareSolverrSessionName?: string
  readonly flareSolverrSessionTtl?: number
  readonly flareSolverrTimeout?: number
  readonly flareSolverrUrl?: string
  readonly globalUpdateInterval?: number
  readonly gqlDebugLogsEnabled?: boolean
  readonly initialOpenInBrowserEnabled?: boolean
  readonly ip?: string
  readonly jwtAudience?: string
  readonly jwtRefreshExpiry?: unknown
  readonly jwtTokenExpiry?: unknown
  readonly kcefEnabled?: boolean
  readonly koreaderSyncChecksumMethod?: KoreaderSyncChecksumMethod
  readonly koreaderSyncDeviceId?: string
  readonly koreaderSyncPercentageTolerance?: number
  readonly koreaderSyncServerUrl?: string
  readonly koreaderSyncStrategy?: KoreaderSyncLegacyStrategy
  readonly koreaderSyncStrategyBackward?: KoreaderSyncConflictStrategy
  readonly koreaderSyncStrategyForward?: KoreaderSyncConflictStrategy
  readonly koreaderSyncUserkey?: string
  readonly koreaderSyncUsername?: string
  readonly localSourcePath?: string
  readonly maxLogFiles?: number
  readonly maxLogFileSize?: string
  readonly maxLogFolderSize?: string
  readonly maxSourcesInParallel?: number
  readonly opdsCbzMimetype?: CbzMediaType
  readonly opdsChapterSortOrder?: SortOrder
  readonly opdsEnablePageReadProgress?: boolean
  readonly opdsItemsPerPage?: number
  readonly opdsMarkAsReadOnDownload?: boolean
  readonly opdsShowOnlyDownloadedChapters?: boolean
  readonly opdsShowOnlyUnreadChapters?: boolean
  readonly opdsSkipChapterMetadataFeed?: boolean
  readonly opdsUseBinaryFileSizes?: boolean
  readonly port?: number
  readonly serveConversions?: Array<SettingsDownloadConversionType>
  readonly socksProxyEnabled?: boolean
  readonly socksProxyHost?: string
  readonly socksProxyPassword?: string
  readonly socksProxyPort?: string
  readonly socksProxyUsername?: string
  readonly socksProxyVersion?: number
  readonly syncDataCategories?: boolean
  readonly syncDataChapters?: boolean
  readonly syncDataHistory?: boolean
  readonly syncDataManga?: boolean
  readonly syncDataTracking?: boolean
  readonly syncInterval?: unknown
  readonly syncYomiApiKey?: string
  readonly syncYomiEnabled?: boolean
  readonly syncYomiHost?: string
  readonly systemTrayEnabled?: boolean
  readonly updateMangas?: boolean
  readonly useHikariConnectionPool?: boolean
  readonly webUIChannel?: WebUIChannel
  readonly webUIFlavor?: WebUIFlavor
  readonly webUIInterface?: WebUIInterface
  readonly webUIUpdateCheckInterval?: number
}

export interface SortFilter {
  readonly default?: SortSelection
  readonly name?: string
  readonly values?: Array<string>
}

export type SortOrder = 'ASC' | 'DESC' | 'ASC_NULLS_FIRST' | 'DESC_NULLS_FIRST' | 'ASC_NULLS_LAST' | 'DESC_NULLS_LAST'

export interface SortSelection {
  readonly ascending?: boolean
  readonly index?: number
}

export interface SortSelectionInput {
  readonly ascending?: boolean
  readonly index?: number
}

export interface SourceConditionInput {
  readonly contentWarning?: ContentWarning
  readonly id?: unknown
  readonly lang?: string
  readonly name?: string
}

export interface SourceEdge {
  readonly cursor?: unknown
  readonly node?: SourceType
}

export interface SourceFilterInput {
  readonly and?: Array<SourceFilterInput>
  readonly contentWarning?: ContentWarningFilterInput
  readonly id?: LongFilterInput
  readonly lang?: StringFilterInput
  readonly name?: StringFilterInput
  readonly not?: SourceFilterInput
  readonly or?: Array<SourceFilterInput>
}

export interface SourceMetaType {
  readonly key?: string
  readonly source?: SourceType
  readonly sourceId?: unknown
  readonly value?: string
}

export interface SourceMetaTypeInput {
  readonly key?: string
  readonly sourceId?: unknown
  readonly value?: string
}

export interface SourceNodeList {
  readonly edges?: Array<SourceEdge>
  readonly nodes?: Array<SourceType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type SourceOrderBy = 'ID' | 'NAME' | 'LANG'

export interface SourceOrderInput {
  readonly by?: SourceOrderBy
  readonly byType?: SortOrder
}

export interface SourcePreferenceChangeInput {
  readonly checkBoxState?: boolean
  readonly editTextState?: string
  readonly listState?: string
  readonly multiSelectState?: Array<string>
  readonly position?: number
  readonly switchState?: boolean
}

export interface SourceType {
  readonly baseUrl?: string
  readonly contentWarning?: ContentWarning
  readonly displayName?: string
  readonly extension?: ExtensionType
  readonly filters?: Array<Filter>
  readonly homeUrl?: string
  readonly iconUrl?: string
  readonly id?: unknown
  readonly isConfigurable?: boolean
  readonly isNsfw?: boolean
  readonly lang?: string
  readonly manga?: MangaNodeList
  readonly meta?: Array<SourceMetaType>
  readonly name?: string
  readonly preferences?: Array<Preference>
  readonly supportsLatest?: boolean
}

export interface StartDownloaderInput {
  readonly clientMutationId?: string
}

export interface StartDownloaderPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface StartSyncInput {
  readonly clientMutationId?: string
}

export interface StartSyncPayload {
  readonly clientMutationId?: string
  readonly result?: StartSyncResult
}

export type StartSyncResult = 'SUCCESS' | 'SYNC_IN_PROGRESS' | 'SYNC_DISABLED'

export interface StopDownloaderInput {
  readonly clientMutationId?: string
}

export interface StopDownloaderPayload {
  readonly clientMutationId?: string
  readonly downloadStatus?: DownloadStatus
}

export interface StringFilterInput {
  readonly distinctFrom?: string
  readonly distinctFromAll?: Array<string>
  readonly distinctFromAny?: Array<string>
  readonly distinctFromInsensitive?: string
  readonly distinctFromInsensitiveAll?: Array<string>
  readonly distinctFromInsensitiveAny?: Array<string>
  readonly endsWith?: string
  readonly endsWithAll?: Array<string>
  readonly endsWithAny?: Array<string>
  readonly endsWithInsensitive?: string
  readonly endsWithInsensitiveAll?: Array<string>
  readonly endsWithInsensitiveAny?: Array<string>
  readonly equalTo?: string
  readonly greaterThan?: string
  readonly greaterThanInsensitive?: string
  readonly greaterThanOrEqualTo?: string
  readonly greaterThanOrEqualToInsensitive?: string
  readonly in?: Array<string>
  readonly includes?: string
  readonly includesAll?: Array<string>
  readonly includesAny?: Array<string>
  readonly includesInsensitive?: string
  readonly includesInsensitiveAll?: Array<string>
  readonly includesInsensitiveAny?: Array<string>
  readonly inInsensitive?: Array<string>
  readonly isNull?: boolean
  readonly lessThan?: string
  readonly lessThanInsensitive?: string
  readonly lessThanOrEqualTo?: string
  readonly lessThanOrEqualToInsensitive?: string
  readonly like?: string
  readonly likeAll?: Array<string>
  readonly likeAny?: Array<string>
  readonly likeInsensitive?: string
  readonly likeInsensitiveAll?: Array<string>
  readonly likeInsensitiveAny?: Array<string>
  readonly notDistinctFrom?: string
  readonly notDistinctFromInsensitive?: string
  readonly notEndsWith?: string
  readonly notEndsWithAll?: Array<string>
  readonly notEndsWithAny?: Array<string>
  readonly notEndsWithInsensitive?: string
  readonly notEndsWithInsensitiveAll?: Array<string>
  readonly notEndsWithInsensitiveAny?: Array<string>
  readonly notEqualTo?: string
  readonly notEqualToAll?: Array<string>
  readonly notEqualToAny?: Array<string>
  readonly notIn?: Array<string>
  readonly notIncludes?: string
  readonly notIncludesAll?: Array<string>
  readonly notIncludesAny?: Array<string>
  readonly notIncludesInsensitive?: string
  readonly notIncludesInsensitiveAll?: Array<string>
  readonly notIncludesInsensitiveAny?: Array<string>
  readonly notInInsensitive?: Array<string>
  readonly notLike?: string
  readonly notLikeAll?: Array<string>
  readonly notLikeAny?: Array<string>
  readonly notLikeInsensitive?: string
  readonly notLikeInsensitiveAll?: Array<string>
  readonly notLikeInsensitiveAny?: Array<string>
  readonly notStartsWith?: string
  readonly notStartsWithAll?: Array<string>
  readonly notStartsWithAny?: Array<string>
  readonly notStartsWithInsensitive?: string
  readonly notStartsWithInsensitiveAll?: Array<string>
  readonly notStartsWithInsensitiveAny?: Array<string>
  readonly startsWith?: string
  readonly startsWithAll?: Array<string>
  readonly startsWithAny?: Array<string>
  readonly startsWithInsensitive?: string
  readonly startsWithInsensitiveAll?: Array<string>
  readonly startsWithInsensitiveAny?: Array<string>
}

export interface Subscription {
  readonly downloadChanged?: DownloadStatus
  readonly downloadStatusChanged?: DownloadUpdates
  readonly libraryUpdateStatusChanged?: UpdaterUpdates
  readonly syncStatusChanged?: SyncStatus
  readonly updateStatusChanged?: UpdateStatus
  readonly webUIUpdateStatusChange?: WebUIUpdateStatus
}

export interface SwitchPreference {
  readonly currentValue?: boolean
  readonly default?: boolean
  readonly enabled?: boolean
  readonly key?: string
  readonly summary?: string
  readonly title?: string
  readonly visible?: boolean
}

export interface SyncConflictInfoType {
  readonly deviceName?: string
  readonly remotePage?: number
}

export type SyncState = 'STARTED' | 'CREATING_BACKUP' | 'DOWNLOADING' | 'MERGING' | 'UPLOADING' | 'RESTORING' | 'SUCCESS' | 'ERROR'

export interface SyncStatus {
  readonly backupRestoreId?: string
  readonly endDate?: unknown
  readonly errorMessage?: string
  readonly startDate?: unknown
  readonly state?: SyncState
}

export interface TextFilter {
  readonly default?: string
  readonly name?: string
}

export interface TrackerConditionInput {
  readonly icon?: string
  readonly id?: number
  readonly isLoggedIn?: boolean
  readonly name?: string
}

export interface TrackerEdge {
  readonly cursor?: unknown
  readonly node?: TrackerType
}

export interface TrackerNodeList {
  readonly edges?: Array<TrackerEdge>
  readonly nodes?: Array<TrackerType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type TrackerOrderBy = 'ID' | 'NAME' | 'IS_LOGGED_IN'

export interface TrackerOrderInput {
  readonly by?: TrackerOrderBy
  readonly byType?: SortOrder
}

export interface TrackerType {
  readonly authUrl?: string
  readonly icon?: string
  readonly id?: number
  readonly isLoggedIn?: boolean
  readonly isTokenExpired?: boolean
  readonly name?: string
  readonly scores?: Array<string>
  readonly statuses?: Array<TrackStatusType>
  readonly supportsPrivateTracking?: boolean
  readonly supportsReadingDates?: boolean
  readonly supportsTrackDeletion?: boolean
  readonly trackRecords?: TrackRecordNodeList
}

export interface TrackProgressInput {
  readonly clientMutationId?: string
  readonly mangaId?: number
}

export interface TrackProgressPayload {
  readonly clientMutationId?: string
  readonly trackRecords?: Array<TrackRecordType>
}

export interface TrackRecordConditionInput {
  readonly finishDate?: unknown
  readonly id?: number
  readonly lastChapterRead?: number
  readonly libraryId?: unknown
  readonly mangaId?: number
  readonly private?: boolean
  readonly remoteId?: unknown
  readonly remoteUrl?: string
  readonly score?: number
  readonly startDate?: unknown
  readonly status?: number
  readonly title?: string
  readonly totalChapters?: number
  readonly trackerId?: number
}

export interface TrackRecordEdge {
  readonly cursor?: unknown
  readonly node?: TrackRecordType
}

export interface TrackRecordFilterInput {
  readonly and?: Array<TrackRecordFilterInput>
  readonly finishDate?: LongFilterInput
  readonly id?: IntFilterInput
  readonly lastChapterRead?: DoubleFilterInput
  readonly libraryId?: LongFilterInput
  readonly mangaId?: IntFilterInput
  readonly not?: TrackRecordFilterInput
  readonly or?: Array<TrackRecordFilterInput>
  readonly private?: BooleanFilterInput
  readonly remoteId?: LongFilterInput
  readonly remoteUrl?: StringFilterInput
  readonly score?: DoubleFilterInput
  readonly startDate?: LongFilterInput
  readonly status?: IntFilterInput
  readonly title?: StringFilterInput
  readonly totalChapters?: IntFilterInput
  readonly trackerId?: IntFilterInput
}

export interface TrackRecordNodeList {
  readonly edges?: Array<TrackRecordEdge>
  readonly nodes?: Array<TrackRecordType>
  readonly pageInfo?: PageInfo
  readonly totalCount?: number
}

export type TrackRecordOrderBy = 'ID' | 'MANGA_ID' | 'TRACKER_ID' | 'REMOTE_ID' | 'TITLE' | 'LAST_CHAPTER_READ' | 'TOTAL_CHAPTERS' | 'SCORE' | 'START_DATE' | 'FINISH_DATE' | 'PRIVATE'

export interface TrackRecordOrderInput {
  readonly by?: TrackRecordOrderBy
  readonly byType?: SortOrder
}

export interface TrackRecordType {
  readonly displayScore?: string
  readonly finishDate?: unknown
  readonly id?: number
  readonly lastChapterRead?: number
  readonly libraryId?: unknown
  readonly manga?: MangaType
  readonly mangaId?: number
  readonly private?: boolean
  readonly remoteId?: unknown
  readonly remoteUrl?: string
  readonly score?: number
  readonly startDate?: unknown
  readonly status?: number
  readonly title?: string
  readonly totalChapters?: number
  readonly tracker?: TrackerType
  readonly trackerId?: number
}

export interface TrackSearchType {
  readonly coverUrl?: string
  readonly displayScore?: string
  readonly finishedReadingDate?: unknown
  readonly id?: number
  readonly lastChapterRead?: number
  readonly libraryId?: unknown
  readonly private?: boolean
  readonly publishingStatus?: string
  readonly publishingType?: string
  readonly remoteId?: unknown
  readonly score?: number
  readonly startDate?: string
  readonly startedReadingDate?: unknown
  readonly status?: number
  readonly summary?: string
  readonly title?: string
  readonly totalChapters?: number
  readonly tracker?: TrackerType
  readonly trackerId?: number
  readonly trackingUrl?: string
}

export interface TrackStatusType {
  readonly name?: string
  readonly value?: number
}

export type TriState = 'IGNORE' | 'INCLUDE' | 'EXCLUDE'

export interface TriStateFilter {
  readonly default?: TriState
  readonly name?: string
}

export interface UnbindTrackInput {
  readonly clientMutationId?: string
  readonly deleteRemoteTrack?: boolean
  readonly recordId?: number
}

export interface UnbindTrackPayload {
  readonly clientMutationId?: string
  readonly trackRecord?: TrackRecordType
}

export interface UpdateCategoriesInput {
  readonly clientMutationId?: string
  readonly ids?: Array<number>
  readonly patch?: UpdateCategoryPatchInput
}

export interface UpdateCategoriesPayload {
  readonly categories?: Array<CategoryType>
  readonly clientMutationId?: string
}

export interface UpdateCategoryInput {
  readonly clientMutationId?: string
  readonly id?: number
  readonly patch?: UpdateCategoryPatchInput
}

export interface UpdateCategoryMangaInput {
  readonly categories?: Array<number>
  readonly clientMutationId?: string
}

export interface UpdateCategoryMangaPayload {
  readonly clientMutationId?: string
  readonly updateStatus?: UpdateStatus
}

export interface UpdateCategoryOrderInput {
  readonly clientMutationId?: string
  readonly id?: number
  readonly position?: number
}

export interface UpdateCategoryOrderPayload {
  readonly categories?: Array<CategoryType>
  readonly clientMutationId?: string
}

export interface UpdateCategoryPatchInput {
  readonly default?: boolean
  readonly includeInDownload?: IncludeOrExclude
  readonly includeInUpdate?: IncludeOrExclude
  readonly name?: string
}

export interface UpdateCategoryPayload {
  readonly category?: CategoryType
  readonly clientMutationId?: string
}

export interface UpdateChapterInput {
  readonly clientMutationId?: string
  readonly id?: number
  readonly patch?: UpdateChapterPatchInput
}

export interface UpdateChapterPatchInput {
  readonly isBookmarked?: boolean
  readonly isRead?: boolean
  readonly lastPageRead?: number
}

export interface UpdateChapterPayload {
  readonly chapter?: ChapterType
  readonly clientMutationId?: string
}

export interface UpdateChaptersInput {
  readonly clientMutationId?: string
  readonly ids?: Array<number>
  readonly patch?: UpdateChapterPatchInput
}

export interface UpdateChaptersPayload {
  readonly chapters?: Array<ChapterType>
  readonly clientMutationId?: string
}

export interface UpdateExtensionInput {
  readonly clientMutationId?: string
  readonly id?: string
  readonly patch?: UpdateExtensionPatchInput
}

export interface UpdateExtensionPatchInput {
  readonly install?: boolean
  readonly uninstall?: boolean
  readonly update?: boolean
}

export interface UpdateExtensionPayload {
  readonly clientMutationId?: string
  readonly extension?: ExtensionType
}

export interface UpdateExtensionsInput {
  readonly clientMutationId?: string
  readonly ids?: Array<string>
  readonly patch?: UpdateExtensionPatchInput
}

export interface UpdateExtensionsPayload {
  readonly clientMutationId?: string
  readonly extensions?: Array<ExtensionType>
}

export interface UpdateLibraryInput {
  readonly categories?: Array<number>
  readonly clientMutationId?: string
}

export interface UpdateLibraryMangaInput {
  readonly clientMutationId?: string
}

export interface UpdateLibraryMangaPayload {
  readonly clientMutationId?: string
  readonly updateStatus?: UpdateStatus
}

export interface UpdateLibraryPayload {
  readonly clientMutationId?: string
  readonly updateStatus?: LibraryUpdateStatus
}

export interface UpdateMangaCategoriesInput {
  readonly clientMutationId?: string
  readonly id?: number
  readonly patch?: UpdateMangaCategoriesPatchInput
}

export interface UpdateMangaCategoriesPatchInput {
  readonly addToCategories?: Array<number>
  readonly clearCategories?: boolean
  readonly removeFromCategories?: Array<number>
}

export interface UpdateMangaCategoriesPayload {
  readonly clientMutationId?: string
  readonly manga?: MangaType
}

export interface UpdateMangaInput {
  readonly clientMutationId?: string
  readonly id?: number
  readonly patch?: UpdateMangaPatchInput
}

export interface UpdateMangaPatchInput {
  readonly inLibrary?: boolean
}

export interface UpdateMangaPayload {
  readonly clientMutationId?: string
  readonly manga?: MangaType
}

export interface UpdateMangasCategoriesInput {
  readonly clientMutationId?: string
  readonly ids?: Array<number>
  readonly patch?: UpdateMangaCategoriesPatchInput
}

export interface UpdateMangasCategoriesPayload {
  readonly clientMutationId?: string
  readonly mangas?: Array<MangaType>
}

export interface UpdateMangasInput {
  readonly clientMutationId?: string
  readonly ids?: Array<number>
  readonly patch?: UpdateMangaPatchInput
}

export interface UpdateMangasPayload {
  readonly clientMutationId?: string
  readonly mangas?: Array<MangaType>
}

export interface UpdaterJobsInfoType {
  readonly finishedJobs?: number
  readonly isRunning?: boolean
  readonly skippedCategoriesCount?: number
  readonly skippedMangasCount?: number
  readonly totalJobs?: number
}

export interface UpdaterUpdates {
  readonly categoryUpdates?: Array<CategoryUpdateType>
  readonly initial?: LibraryUpdateStatus
  readonly jobsInfo?: UpdaterJobsInfoType
  readonly mangaUpdates?: Array<MangaUpdateType>
  readonly omittedUpdates?: boolean
}

export interface UpdateSourcePreferenceInput {
  readonly change?: SourcePreferenceChangeInput
  readonly clientMutationId?: string
  readonly source?: unknown
}

export interface UpdateSourcePreferencePayload {
  readonly clientMutationId?: string
  readonly preferences?: Array<Preference>
  readonly source?: SourceType
}

export type UpdateState = 'IDLE' | 'DOWNLOADING' | 'FINISHED' | 'ERROR'

export interface UpdateStatus {
  readonly completeJobs?: UpdateStatusType
  readonly failedJobs?: UpdateStatusType
  readonly isRunning?: boolean
  readonly pendingJobs?: UpdateStatusType
  readonly runningJobs?: UpdateStatusType
  readonly skippedCategories?: UpdateStatusCategoryType
  readonly skippedJobs?: UpdateStatusType
  readonly updatingCategories?: UpdateStatusCategoryType
}

export interface UpdateStatusCategoryType {
  readonly categories?: CategoryNodeList
}

export interface UpdateStatusType {
  readonly mangas?: MangaNodeList
}

export interface UpdateStopInput {
  readonly clientMutationId?: string
}

export interface UpdateStopPayload {
  readonly clientMutationId?: string
}

export type UpdateStrategy = 'ALWAYS_UPDATE' | 'ONLY_FETCH_ONCE'

export interface UpdateTrackInput {
  readonly clientMutationId?: string
  readonly finishDate?: unknown
  readonly lastChapterRead?: number
  readonly private?: boolean
  readonly recordId?: number
  readonly scoreString?: string
  readonly startDate?: unknown
  readonly status?: number
}

export interface UpdateTrackPayload {
  readonly clientMutationId?: string
  readonly trackRecord?: TrackRecordType
}

export interface ValidateBackupInput {
  readonly backup?: unknown
}

export interface ValidateBackupResult {
  readonly missingSources?: Array<ValidateBackupSource>
  readonly missingTrackers?: Array<ValidateBackupTracker>
}

export interface ValidateBackupSource {
  readonly id?: unknown
  readonly name?: string
}

export interface ValidateBackupTracker {
  readonly name?: string
}

export type WebUIChannel = 'BUNDLED' | 'STABLE' | 'PREVIEW'

export type WebUIFlavor = 'WEBUI' | 'VUI' | 'CUSTOM'

export type WebUIInterface = 'BROWSER' | 'ELECTRON'

export interface WebUIUpdateCheck {
  readonly channel?: WebUIChannel
  readonly tag?: string
  readonly updateAvailable?: boolean
}

export interface WebUIUpdateInfo {
  readonly channel?: WebUIChannel
  readonly tag?: string
}

export interface WebUIUpdateInput {
  readonly clientMutationId?: string
}

export interface WebUIUpdatePayload {
  readonly clientMutationId?: string
  readonly updateStatus?: WebUIUpdateStatus
}

export interface WebUIUpdateStatus {
  readonly info?: WebUIUpdateInfo
  readonly progress?: number
  readonly state?: UpdateState
}
