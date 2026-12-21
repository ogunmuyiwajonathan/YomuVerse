/**
 * Typed engine client (Stage 1b, SYS-02, SYS-03, FR-BRW-08, D-21, D-22).
 *
 * Talks to Suwayomi-Server's GraphQL endpoint at `http://127.0.0.1:<live port>/api/graphql`
 * (`docs/engine-api-notes.md` §2). The port is **injected** — `ENGINE_DEV_PORT` is the only
 * place a port may be hard-coded, and the production port comes from the sidecar's `pickPort`.
 *
 * Everything the transport touches is injected (`fetch`, `sleep`, `now`), so the whole client
 * is unit-tested against a stubbed fetch with no engine, no network and no Java.
 *
 * ## Why the error taxonomy is not generic
 *
 * The engine answers a **bare NPE** for a source id whose extension is gone. The id looks
 * valid — it is derived from package name + language and survives a DB reset — so the failure
 * only shows up at call time (engine-api-notes §5.5). D-22 therefore maps that specific
 * signature to a typed "stale source id" error so callers re-resolve from the live `sources`
 * list (FR-BRW-08) instead of showing a raw NPE or crashing.
 *
 * ## Retry policy
 *
 * One retry, and only for **transient transport** failures (connection refused, 5xx). A 200
 * carrying `errors[]` is never retried: a GraphQL validation error will fail identically on
 * every attempt, and retrying it only delays the error the user needs to see.
 *
 * A **timeout is not retried** (see `isTransient`). The budget has already elapsed, so a second
 * attempt doubles the wait — 15 s becomes ~30 s — and re-queues the same work on the engine
 * while the screen that asked for it has already failed its own `SCREEN_LOAD_TIMEOUT_MS` budget.
 * That gap is what left Browse's Refresh control reading "Refreshing…" long after the screen
 * said the source had timed out.
 */

import { ENGINE_READY_TIMEOUT_MS } from '@shared/config'
import { isRemovedSourceMessage } from '@shared/discovery'
import { LIBRARY_PAGE_SIZE, type BookmarkedChapter, type LibraryToggleResult } from '@shared/library'
import type { DownloadStatus, DownloadedChapters } from '@shared/download'

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** Base class, so a caller can catch everything from the engine with one `instanceof`. */
export class EngineError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = new.target.name
  }
}

/** The engine is not listening, or the connection dropped mid-request. */
export class EngineNetworkError extends EngineError {}

/** The request exceeded the budget. Never retried into an infinite wait. */
export class EngineTimeoutError extends EngineError {}

/** A response arrived with a non-200 status. `status` is kept for the error screen. */
export class EngineHttpError extends EngineError {
  readonly status: number
  constructor(status: number, body: string) {
    super(`engine responded ${status}${body ? `: ${truncate(body)}` : ''}`)
    this.status = status
  }
}

export interface EngineGraphQLErrorDetail {
  readonly message: string
  readonly path?: readonly (string | number)[]
}

/** A 200 response carrying `errors[]`. */
export class EngineGraphQLError extends EngineError {
  readonly errors: readonly EngineGraphQLErrorDetail[]
  constructor(errors: readonly EngineGraphQLErrorDetail[]) {
    super(`engine GraphQL error: ${errors.map((e) => e.message).join('; ')}`)
    this.errors = errors
  }
}

/**
 * D-22: the source id no longer resolves — almost always an uninstalled extension.
 * The caller must re-resolve ids from the live `sources` list, never surface the NPE.
 */
export class EngineStaleSourceError extends EngineError {
  readonly sourceId: string
  constructor(sourceId: string, cause?: unknown) {
    super(
      `source ${sourceId} is not available — re-resolve ids from the live sources list (D-22)`,
      { cause }
    )
    this.sourceId = sourceId
  }
}

function truncate(text: string, max = 200): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

/**
 * The engine's signature for a bad source id (engine-api-notes §5.5). Kotlin throws a bare
 * `NullPointerException` out of `getSourceOrNull(sourceId)!!` with no message of its own, so
 * the match is deliberately loose — this is a heuristic, and it only ever *improves* the
 * error the user sees.
 */
function looksLikeStaleSourceNpe(errors: readonly EngineGraphQLErrorDetail[]): boolean {
  // An NPE with no message of its own is the same signature as one that names the class, and
  // "Missing source <id>" is the third form; the shared predicate owns both spellings.
  return errors.some((e) => e.message.trim() === '' || isRemovedSourceMessage(e.message))
}

// ---------------------------------------------------------------------------
// Domain shapes — SRS 5.2 / engine-api-notes §5
// ---------------------------------------------------------------------------

/**
 * The engine's filter union, with the list position the app assigns (the GraphQL type has no
 * position field: identity is the index inside its parent list).
 */
export type EngineFilter =
  | { readonly __typename: 'CheckBoxFilter'; readonly name: string; readonly default: boolean }
  | {
      readonly __typename: 'SelectFilter'
      readonly name: string
      readonly default: number
      readonly values: readonly string[]
    }
  | { readonly __typename: 'TextFilter'; readonly name: string; readonly default: string }
  | {
      readonly __typename: 'SortFilter'
      readonly name: string
      readonly default: { readonly index: number; readonly ascending: boolean } | null
      readonly values: readonly string[]
    }
  | {
      readonly __typename: 'TriStateFilter'
      readonly name: string
      readonly default: 'IGNORE' | 'INCLUDE' | 'EXCLUDE'
    }
  | { readonly __typename: 'HeaderFilter'; readonly name: string }
  | { readonly __typename: 'SeparatorFilter'; readonly name: string }
  | {
      readonly __typename: 'GroupFilter'
      readonly name: string
      readonly filters: readonly EngineFilter[]
    }

export interface EngineSource {
  readonly id: string
  readonly name: string
  readonly displayName?: string | null
  readonly lang: string
  readonly iconUrl?: string | null
  /** The source site's own address; extensions declare their manga links relative to it. */
  readonly homeUrl?: string | null
  readonly contentWarning?: 'SAFE' | 'MIXED' | 'NSFW' | null
  readonly isNsfw?: boolean | null
  readonly supportsLatest?: boolean
  readonly extensionName?: string | null
  readonly extension?: { readonly pkgName: string; readonly name: string; readonly lang: string } | null
  readonly filters?: readonly EngineFilter[] | null
}

/**
 * `filter.default` cannot be selected under its own name across the filter union: the validator
 * merges the sibling inline fragments and sees Boolean, Int, String and enum under one response
 * key, so it rejects the whole `sources` query (FieldsConflict). Each fragment therefore aliases
 * it (`checkBoxDefault: default`), and this map puts the value back under `default` before any
 * caller sees it — the wire quirk stops at the client.
 */
const FILTER_DEFAULT_ALIASES = {
  CheckBoxFilter: 'checkBoxDefault',
  SelectFilter: 'selectDefault',
  TextFilter: 'textDefault',
  SortFilter: 'sortDefault',
  TriStateFilter: 'triStateDefault'
} as const

type RawFilter = Record<string, unknown> & { readonly __typename?: string }

function restoreFilterDefaults(raw: RawFilter): EngineFilter {
  const alias = FILTER_DEFAULT_ALIASES[raw.__typename as keyof typeof FILTER_DEFAULT_ALIASES]
  const next: Record<string, unknown> = { ...raw }

  if (alias !== undefined && alias in next) {
    next['default'] = next[alias]
    delete next[alias]
  }

  if (Array.isArray(next['filters'])) {
    next['filters'] = (next['filters'] as RawFilter[]).map(restoreFilterDefaults)
  }

  return next as unknown as EngineFilter
}

function restoreSourceFilters(source: EngineSource): EngineSource {
  return {
    ...source,
    // `SourceType` has no `extensionName`; the owning extension arrives as an object, so the
    // display name callers expect is derived here rather than costing a second round-trip.
    ...(source.extensionName == null && source.extension?.name !== undefined
      ? { extensionName: source.extension.name }
      : {}),
    ...(Array.isArray(source.filters)
      ? { filters: (source.filters as unknown as RawFilter[]).map(restoreFilterDefaults) }
      : {})
  }
}

export interface EngineSourceManga {
  readonly id: number
  readonly title: string
  readonly url: string
  readonly realUrl?: string | null
  readonly sourceId?: string | null
  readonly thumbnailUrl?: string | null
  readonly inLibrary?: boolean | null
}

/** One row of a browse page. `mangas` is a **plain list**, not a Relay connection. */
export interface SourceMangaPage {
  readonly hasNextPage: boolean
  readonly mangas: readonly EngineSourceManga[]
}

/**
 * FR-LIB-14: one engine grouping. `name` is optional because the engine can hand back a node it
 * cannot name, and `order` is the engine's own arrangement — the renderer's drag order is local
 * (D-89), so this value is never written back.
 */
export interface EngineCategory {
  readonly id: number
  readonly name?: string
  readonly order?: number
  /**
   * Measured 2026-11-18: the engine's `Default` grouping (id 0) is **virtual**. It reports
   * `default: true`, and `addToCategories: [0]` is accepted and then stores nothing, so a picker
   * that offered it would claim a filing the engine never made.
   */
  readonly default?: boolean
  readonly isDefaultCategory?: boolean
}

export interface EngineManga {
  readonly id: number
  readonly title: string
  readonly url?: string | null
  readonly thumbnailUrl?: string | null
  readonly description?: string | null
  readonly sourceId?: string | null
  readonly author?: string | null
  readonly artist?: string | null
  readonly status?: string | null
  readonly genre?: readonly string[] | null
  readonly inLibrary?: boolean
  /** `LongString` on the engine: epoch milliseconds as a string, or null. */
  readonly inLibraryAt?: string | null
  readonly unreadCount?: number
  /**
   * FR-LIB-16: the newest chapter the source lists, for the Library's latest-chapter sort.
   * `latestUploadedChapter` is the source's own newest; `latestFetchedChapter` is the fallback
   * for a source that reports nothing as uploaded. Either can be null on a title never opened.
   */
  readonly latestUploadedChapter?: {
    readonly chapterNumber?: number | null
    readonly name?: string | null
  } | null
  readonly latestFetchedChapter?: {
    readonly chapterNumber?: number | null
    readonly name?: string | null
  } | null
  /**
   * FR-LIB-14: the engine's own groupings for this title. Requested on the shelf query and on the
   * details query — the shelf because a tab count must cost no second round trip, details because
   * the picker has to show what this title is already filed under.
   */
  readonly categories?: {
    readonly nodes?: ReadonlyArray<{
      readonly id?: number
      readonly name?: string
      readonly order?: number
    }>
  } | null
  readonly source?:
    | {
        readonly id: string
        readonly name: string
        readonly displayName?: string | null
        readonly lang: string
        readonly contentWarning?: 'SAFE' | 'MIXED' | 'NSFW' | null
        readonly homeUrl?: string | null
      }
    | null
}

export interface EngineChapter {
  readonly id: number
  readonly name?: string | null
  readonly chapterNumber?: number | null
  readonly uploadDate?: number | string | null
  readonly scanlator?: string | null
  readonly isRead?: boolean | null
  readonly isDownloaded?: boolean
  readonly isBookmarked?: boolean
  readonly pageCount?: number
  readonly lastPageRead?: number
}

export interface MangaWithChapters {
  readonly manga: EngineManga | null
  readonly chapters: readonly EngineChapter[]
}

/**
 * FR-UPD-01/03: the engine's own library-update job, reduced to what the app shows. `runningTitle`
 * is the first manga the engine reports as RUNNING, which is what the progress line names.
 */
export interface EngineLibraryUpdateStatus {
  readonly isRunning: boolean
  readonly totalJobs: number
  readonly finishedJobs: number
  readonly skippedMangas: number
  readonly skippedCategories: number
  readonly runningTitle: string | null
}

/**
 * `fetchChapterPages` returns **engine-relative paths**, not upstream URLs (§5.2 of the
 * notes). They are resolved against the same loopback origin, so the app never talks to a
 * third-party image host (SYS-06a).
 */
export interface ChapterPages {
  readonly chapterId: number
  readonly pages: readonly string[]
}

export type BrowseKind = 'POPULAR' | 'LATEST' | 'SEARCH'

/** One configured extension index (SRS 5.5 "Repo"). The URL is the identity. */
export interface EngineExtensionStore {
  readonly indexUrl: string
  readonly name: string
  readonly extensionCount?: number | null
}

/**
 * One row of the engine's extension catalogue (FR-EXT-01..03). The list contains both installed
 * extensions and every extension the configured stores offer, which is exactly what the
 * Extensions screen needs: `isInstalled`/`hasUpdate` decide the action.
 */
export interface EngineExtension {
  readonly pkgName: string
  readonly name: string
  readonly lang: string
  readonly versionName: string
  readonly isInstalled: boolean
  readonly hasUpdate: boolean
  readonly isObsolete: boolean
  readonly isNsfw: boolean
  readonly contentWarning?: string | null
  readonly iconUrl?: string | null
  readonly storeIndexUrl?: string | null
  readonly extensionStore?: { readonly name: string } | null
}

// ---------------------------------------------------------------------------
// Operations — documents and shapes live together on purpose
// ---------------------------------------------------------------------------

interface Operation {
  readonly name: string
  readonly document: string
  /** D-22 mapping only applies where a stale source id is actually possible. */
  readonly mapsStaleSource?: boolean
  /**
   * Some mutations are not reads: `addExtensionStore` makes the engine fetch and parse an index
   * before it answers (measured 12.4 s just for the index on the reference connection). The
   * client-wide 15 s read budget would turn a slow network into a false "bad repo" verdict.
   */
  readonly timeoutMs?: number
}

/**
 * Ceiling for one cover download. Real thumbnails here are 300 KB–2 MB; anything past this is
 * a wrong URL (a source answering with an archive or an HTML error page), not a cover.
 */
const MAX_IMAGE_BYTES = 12 * 1024 * 1024

/** Hosts that mean "the engine on this machine", whatever port a stale URL mentions. */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])

/** Health probe used by the sidecar's `probeReady` (SYS-01). */
const PING: Operation = {
  name: 'Ping',
  document: `query Ping { aboutServer { version } }`
}

const LIST_SOURCES: Operation = {
  name: 'ListSources',
  document: `
    fragment FilterNode on Filter {
      __typename
      ... on CheckBoxFilter { name checkBoxDefault: default }
      ... on SelectFilter { name selectDefault: default values }
      ... on TextFilter { name textDefault: default }
      ... on SortFilter { name sortDefault: default { index ascending } values }
      ... on TriStateFilter { name triStateDefault: default }
      ... on HeaderFilter { name }
      ... on SeparatorFilter { name }
      ... on GroupFilter {
        name
        filters {
          __typename
          ... on CheckBoxFilter { name checkBoxDefault: default }
          ... on SelectFilter { name selectDefault: default values }
          ... on TextFilter { name textDefault: default }
          ... on SortFilter { name sortDefault: default { index ascending } values }
          ... on TriStateFilter { name triStateDefault: default }
          ... on HeaderFilter { name }
          ... on SeparatorFilter { name }
          ... on GroupFilter {
            name
            filters {
              __typename
              ... on CheckBoxFilter { name checkBoxDefault: default }
              ... on SelectFilter { name selectDefault: default values }
              ... on TextFilter { name textDefault: default }
              ... on SortFilter { name sortDefault: default { index ascending } values }
              ... on TriStateFilter { name triStateDefault: default }
              ... on HeaderFilter { name }
              ... on SeparatorFilter { name }
            }
          }
        }
      }
    }

    query ListSources {
      sources {
        nodes {
          id
          name
          displayName
          lang
          iconUrl
          homeUrl
          contentWarning
          isNsfw
          supportsLatest
          extension { pkgName name lang }
          filters { ...FilterNode }
        }
      }
    }
  `
}

/**
 * `filters` is a **LIST of FilterChange**, not one object — introspection's `FilterChangeInput!`
 * is misleading (engine-api-notes §5.5). POPULAR and LATEST ignore it; only SEARCH reads it,
 * so it stays optional here.
 */
const SET_LOCAL_SOURCE_PATH: Operation = {
  name: 'SetLocalSourcePath',
  document: `
    mutation SetLocalSourcePath($input: SetSettingsInput!) {
      setSettings(input: $input) { settings { localSourcePath } }
    }
  `
}

const COUNT_SOURCE_MANGA: Operation = {
  name: 'CountSourceManga',
  document: `
    query CountSourceManga($sourceId: String!) {
      mangas(condition: { sourceId: $sourceId }) { totalCount }
    }
  `
}

const FETCH_SOURCE_MANGA: Operation = {
  name: 'FetchSourceManga',
  document: `
    mutation FetchSourceManga($input: FetchSourceMangaInput!) {
      fetchSourceManga(input: $input) {
        hasNextPage
        mangas { id title url realUrl sourceId thumbnailUrl inLibrary }
      }
    }
  `,
  mapsStaleSource: true,
  // Adult sources can be slow; give them 30 s instead of the 15 s default so a sluggish but
  // live source has a real chance to answer before the engine gives up. Timeouts are never
  // retried (isTransient returns false for EngineTimeoutError), so this only extends the
  // single-attempt budget — no retry loop, no "Refreshing…" stuck state.
  timeoutMs: 30_000
}

/**
 * The engine's own shelf (FR-LIB-01), newest addition first. `first` is explicit because the
 * Relay default is not part of the engine's promise; 500 covers a personal library in one answer
 * and the size lives in `@shared/library` so the renderer and the query cannot disagree.
 */
const LIST_LIBRARY: Operation = {
  name: 'LibraryMangas',
  document: `
    query LibraryMangas($first: Int!) {
      mangas(
        condition: { inLibrary: true }
        order: [{ by: IN_LIBRARY_AT, byType: DESC }]
        first: $first
      ) {
        totalCount
        nodes { id title thumbnailUrl unreadCount sourceId inLibrary inLibraryAt status source { id name displayName lang } categories { nodes { id name order } } latestUploadedChapter { chapterNumber name } latestFetchedChapter { chapterNumber name } }
      }
    }
  `
}

/**
 * FR-DET-10: the only library write in the app. `UpdateMangaPatchInput` accepts exactly one
 * field — `inLibrary` — so a toggle cannot quietly change anything else about a title.
 */
const UPDATE_MANGA_LIBRARY: Operation = {
  name: 'UpdateMangaLibrary',
  document: `
    mutation UpdateMangaLibrary($input: UpdateMangaInput!) {
      updateManga(input: $input) { manga { id inLibrary } }
    }
  `
}

/** FR-UPD-10: one engine call marks a whole feed's chapters read (and undoes the same set). */
const UPDATE_CHAPTERS_READ: Operation = {
  name: 'UpdateChaptersRead',
  document: `
    mutation UpdateChaptersRead($input: UpdateChaptersInput!) {
      updateChapters(input: $input) { chapters { id isRead isBookmarked } }
    }
  `
}

const CHAPTER_BOOKMARK: Operation = {
  name: 'ChapterBookmark',
  document: `query ChapterBookmark($id: Int!) { chapter(id: $id) { id isBookmarked } }`
}

/**
 * FR-LIB-14: the engine's own groupings. The shelf query already carries each title's categories,
 * so this list exists for the picker — it needs the categories a title is *not* in.
 */
const LIST_CATEGORIES: Operation = {
  name: 'LibraryCategories',
  document: `
    query LibraryCategories {
      categories { nodes { id name order default isDefaultCategory } }
    }
  `
}

const CREATE_CATEGORY: Operation = {
  name: 'CreateLibraryCategory',
  document: `
    mutation CreateLibraryCategory($input: CreateCategoryInput!) {
      createCategory(input: $input) { category { id name order } }
    }
  `
}

/**
 * The engine's patch is three fields — `addToCategories`, `removeFromCategories`,
 * `clearCategories` — and this client only ever sends the first two. A clear from a stale
 * snapshot would empty every grouping a title has; adding and removing are idempotent and
 * converge instead.
 */
const SET_MANGA_CATEGORIES: Operation = {
  name: 'SetMangaCategories',
  document: `
    mutation SetMangaCategories($input: UpdateMangaCategoriesInput!) {
      updateMangaCategories(input: $input) {
        manga { id categories { nodes { id name order } } }
      }
    }
  `
}

/**
 * Deleting a grouping is the only way to undo a typo, and the only way to remove a probe. The
 * titles inside it stay on the shelf — the engine drops the membership, not the manga — but the
 * grouping itself is gone, so the picker asks first.
 */
const DELETE_CATEGORY: Operation = {
  name: 'DeleteLibraryCategory',
  document: `
    mutation DeleteLibraryCategory($input: DeleteCategoryInput!) {
      deleteCategory(input: $input) { category { id } }
    }
  `
}

/**
 * FR-LIB-06: rename a grouping and/or mark it the default for new additions. The engine's patch
 * takes `name` and `default` (plus update/download inclusion, which this app does not expose); the
 * payload returns the category so the screen adopts the engine's answer, never its own guess.
 */
const UPDATE_CATEGORY: Operation = {
  name: 'UpdateLibraryCategory',
  document: `
    mutation UpdateLibraryCategory($input: UpdateCategoryInput!) {
      updateCategory(input: $input) { category { id name order default isDefaultCategory } }
    }
  `
}

/**
 * V-11 / D-20: `MangaFilterInput` supports `sourceId` and `url`, so a `manga_key`
 * resolves to an engine numeric id. The base64url route fallback is gone.
 */
const MANGA_BY_KEY: Operation = {
  name: 'MangaByKey',
  document: `
    query MangaByKey($filter: MangaFilterInput!) {
      mangas(filter: $filter) { nodes { id title url thumbnailUrl description sourceId } }
    }
  `
}

/** Takes an **existing engine manga id** — not `{ source, url }` (engine-api-notes §5.5). */
const FETCH_MANGA_AND_CHAPTERS: Operation = {
  name: 'FetchMangaAndChapters',
  document: `
    mutation FetchMangaAndChapters($input: FetchMangaAndChaptersInput!) {
      fetchMangaAndChapters(input: $input) {
        manga {
          id
          title
          url
          thumbnailUrl
          description
          sourceId
          author
          artist
          status
          genre
          inLibrary
          unreadCount
          categories { nodes { id name order } }
          source { id name displayName lang contentWarning homeUrl }
        }
        chapters {
          id
          name
          chapterNumber
          uploadDate
          scanlator
          isRead
          isDownloaded
          isBookmarked
          pageCount
          lastPageRead
        }
      }
    }
  `,
  mapsStaleSource: true
}

const FETCH_CHAPTER_PAGES: Operation = {
  name: 'FetchChapterPages',
  document: `
    mutation FetchChapterPages($input: FetchChapterPagesInput!) {
      fetchChapterPages(input: $input) {
        pages
      }
    }
  `
}

/**
 * FR-DL-01: the engine owns the download queue. These four operations are thin passthroughs —
 * no second queue in our DB, so a chapter read offline is exactly what the engine downloaded.
 */
const DOWNLOAD_STATUS: Operation = {
  name: 'DownloadStatus',
  document: `
    query DownloadStatus {
      downloadStatus {
        state
        queue {
          position
          progress
          state
          chapter {
            id
            name
            chapterNumber
            isDownloaded
            manga { id title }
          }
        }
      }
    }
  `
}

const DOWNLOAD_MUTATION_FIELDS = 'downloadStatus { state }'

/**
 * The real "what is stored offline" source: the engine's chapter table, filtered by
 * `isDownloaded`. The download queue is a different fact and empties on Clear — this one survives
 * a restart. `ChapterConditionInput` is in the schema shipped with v2.4.2366.
 */
const LIST_DOWNLOADED_CHAPTERS: Operation = {
  name: 'DownloadedChapters',
  document: `
    query DownloadedChapters($first: Int!) {
      chapters(condition: { isDownloaded: true }, first: $first) {
        totalCount
        nodes { id name chapterNumber isDownloaded manga { id title } }
      }
    }
  `
}

const DOWNLOADED_PAGE_SIZE = 500

/**
 * FR-LIB-17: the shelf's bookmarked chapters in one filtered query — the engine owns the flag
 * (FR-RDR-56), so the Library row never has to guess or fetch every title's chapter list.
 */
const LIST_BOOKMARKED_CHAPTERS: Operation = {
  name: 'BookmarkedChapters',
  document: `
    query BookmarkedChapters($first: Int!, $offset: Int!) {
      chapters(filter: { isBookmarked: { equalTo: true } }, first: $first, offset: $offset) {
        totalCount
        nodes { id name chapterNumber pageCount lastReadAt manga { id title thumbnailUrl sourceId } }
      }
    }
  `
}

/**
 * FR-DL-09: one title's chapter rows, read from the engine's local table. `fetchMangaAndChapters`
 * is the wrong tool here: with nothing to fetch the engine answers with an error envelope (and can
 * fail outright), which the transport rightly treats as a failure.
 */
const LIST_MANGA_CHAPTERS: Operation = {
  name: 'MangaChapters',
  document: `
    query MangaChapters($mangaId: Int!, $first: Int!, $offset: Int!) {
      chapters(filter: { mangaId: { equalTo: $mangaId } }, first: $first, offset: $offset) {
        totalCount
        nodes { id name chapterNumber uploadDate isRead isDownloaded isBookmarked scanlator pageCount lastPageRead }
      }
    }
  `
}

/**
 * FR-UPD-01/03: the engine's own library refresh. Its resolver starts the job and answers with the
 * status snapshot; the caller polls `libraryUpdateStatus` for progress and can stop it with
 * `updateStop`. The budget covers an engine that runs the first source before answering.
 */
const UPDATE_LIBRARY: Operation = {
  name: 'UpdateLibrary',
  document: `
    mutation UpdateLibrary($input: UpdateLibraryInput!) {
      updateLibrary(input: $input) {
        updateStatus {
          jobsInfo { isRunning totalJobs finishedJobs skippedMangasCount skippedCategoriesCount }
          mangaUpdates { status manga { id title } }
        }
      }
    }
  `,
  timeoutMs: 30_000
}

const LIBRARY_UPDATE_STATUS: Operation = {
  name: 'LibraryUpdateStatus',
  document: `
    query LibraryUpdateStatus {
      libraryUpdateStatus {
        jobsInfo { isRunning totalJobs finishedJobs skippedMangasCount skippedCategoriesCount }
        mangaUpdates { status manga { id title } }
      }
    }
  `
}

const UPDATE_STOP: Operation = {
  name: 'UpdateStop',
  document: `
    mutation UpdateStop($input: UpdateStopInput!) {
      updateStop(input: $input) { clientMutationId }
    }
  `
}

const CHAPTER_MANGA: Operation = {
  name: 'ChapterManga',
  document: `query ChapterManga($id: Int!) { chapter(id: $id) { mangaId } }`
}

const CHAPTER_PAGE_SIZE = 500

const ENQUEUE_DOWNLOAD: Operation = {
  name: 'EnqueueDownload',
  document: `
    mutation EnqueueDownload($input: EnqueueChapterDownloadInput!) {
      enqueueChapterDownload(input: $input) { ${DOWNLOAD_MUTATION_FIELDS} }
    }
  `
}

const DEQUEUE_DOWNLOAD: Operation = {
  name: 'DequeueDownload',
  document: `
    mutation DequeueDownload($input: DequeueChapterDownloadInput!) {
      dequeueChapterDownload(input: $input) { ${DOWNLOAD_MUTATION_FIELDS} }
    }
  `
}

const DELETE_DOWNLOADED_CHAPTER: Operation = {
  name: 'DeleteDownloadedChapter',
  document: `
    mutation DeleteDownloadedChapter($input: DeleteDownloadedChapterInput!) {
      deleteDownloadedChapter(input: $input) { clientMutationId }
    }
  `
}

const DELETE_DOWNLOADED_CHAPTERS: Operation = {
  name: 'DeleteDownloadedChapters',
  document: `
    mutation DeleteDownloadedChapters($input: DeleteDownloadedChaptersInput!) {
      deleteDownloadedChapters(input: $input) { clientMutationId }
    }
  `
}

const SET_DOWNLOADER: Operation = {
  name: 'SetDownloader',
  document: `
    mutation SetDownloader($started: Boolean!) {
      started: startDownloader(input: {}) @include(if: $started) { ${DOWNLOAD_MUTATION_FIELDS} }
      stopped: stopDownloader(input: {}) @skip(if: $started) { ${DOWNLOAD_MUTATION_FIELDS} }
    }
  `
}

const ENQUEUE_DOWNLOADS: Operation = {
  name: 'EnqueueDownloads',
  document: `
    mutation EnqueueDownloads($input: EnqueueChapterDownloadsInput!) {
      enqueueChapterDownloads(input: $input) { ${DOWNLOAD_MUTATION_FIELDS} }
    }
  `
}

const REORDER_DOWNLOAD: Operation = {
  name: 'ReorderDownload',
  document: `
    mutation ReorderDownload($input: ReorderChapterDownloadInput!) {
      reorderChapterDownload(input: $input) { ${DOWNLOAD_MUTATION_FIELDS} }
    }
  `
}

const CLEAR_DOWNLOADER: Operation = {
  name: 'ClearDownloader',
  document: `
    mutation ClearDownloader {
      clearDownloader(input: {}) { ${DOWNLOAD_MUTATION_FIELDS} }
    }
  `
}

/**
 * FR-DATA-05 / D-18: the engine owns its page and cover caches; the only sanctioned way to empty
 * them is this mutation. Schema checked against engine v2.4.2366: the input carries
 * `cachedPages`, `cachedThumbnails` and `downloadedThumbnails` (all optional booleans) and the
 * payload echoes which caches it cleared.
 */
const CLEAR_CACHED_IMAGES: Operation = {
  name: 'ClearCachedImages',
  document: `
    mutation ClearCachedImages($input: ClearCachedImagesInput!) {
      clearCachedImages(input: $input) {
        cachedPages
        cachedThumbnails
        downloadedThumbnails
      }
    }
  `
}

/**
 * SYS-11/SYS-12: `settings.json` owns the repo list, the engine holds a cache. These three
 * operations are the whole reconcile surface — the app never parses an index (FR-EXT-04a).
 */
const LIST_EXTENSION_STORES: Operation = {
  name: 'ListExtensionStores',
  document: `
    query ListExtensionStores {
      extensionStores { nodes { indexUrl name extensions { totalCount } } }
    }
  `
}

const LIST_EXTENSIONS: Operation = {
  name: 'ListExtensions',
  document: `
    query ListExtensions {
      extensions {
        nodes {
          pkgName
          name
          lang
          versionName
          isInstalled
          hasUpdate
          isObsolete
          isNsfw
          contentWarning
          iconUrl
          storeIndexUrl
          extensionStore { name }
        }
      }
    }
  `
}

/**
 * FR-EXT-02/03: install, update and uninstall are one mutation with a different patch flag.
 * An install/update downloads the jar inside the resolver, so it gets the same 120 s budget as
 * adding a store (D-59's lesson: a slow network is not a failure).
 */
const UPDATE_EXTENSION: Operation = {
  name: 'UpdateExtension',
  document: `
    mutation UpdateExtension($input: UpdateExtensionInput!) {
      updateExtension(input: $input) {
        extension {
          pkgName
          name
          lang
          versionName
          isInstalled
          hasUpdate
          isObsolete
          isNsfw
          contentWarning
          iconUrl
          storeIndexUrl
          extensionStore { name }
        }
      }
    }
  `,
  timeoutMs: 120_000
}

const ADD_EXTENSION_STORE: Operation = {
  name: 'AddExtensionStore',
  document: `
    mutation AddExtensionStore($input: AddExtensionStoreInput!) {
      addExtensionStore(input: $input) {
        extensionStore { indexUrl }
      }
    }
  `,
  // The engine fetches the index inside this resolver; a slow host must not be reported as a
  // rejected repo. 120 s is generous on purpose: it runs after the engine is ready.
  timeoutMs: 120_000
}

/** Removing a store may also remove its extensions; only the integration test calls this today. */
const REMOVE_EXTENSION_STORE: Operation = {
  name: 'RemoveExtensionStore',
  document: `
    mutation RemoveExtensionStore($input: RemoveExtensionStoreInput!) {
      removeExtensionStore(input: $input) {
        extensionStore { indexUrl }
      }
    }
  `
}

/**
 * V-16: the store list and the extension catalogue are two different tables. Adding a store
 * fetches and parses one index, but the catalogue rows only appear after this mutation walks
 * **every** configured store — without it a fresh setup reads 0 extensions from every repo until
 * the engine restarts. It revalidates each index over the network, so it gets the store budget.
 */
const FETCH_EXTENSIONS: Operation = {
  name: 'FetchExtensions',
  document: `
    mutation FetchExtensions($input: FetchExtensionsInput!) {
      fetchExtensions(input: $input) {
        clientMutationId
      }
    }
  `,
  timeoutMs: 180_000
}

// ---------------------------------------------------------------------------
// Backup and restore (FR-DATA-06/07)
// ---------------------------------------------------------------------------

const CREATE_BACKUP: Operation = {
  name: 'CreateBackup',
  document: `mutation CreateBackup { createBackup { url } }`,
  // The engine zips the entire library before it answers — work, not a read. Full flags by
  // default: the app archive must contain the whole engine backup (FR-DATA-06), not a subset.
  timeoutMs: 120_000
}

const RESTORE_BACKUP: Operation = {
  name: 'RestoreBackup',
  document: `
    mutation RestoreBackup($input: RestoreBackupInput!) {
      restoreBackup(input: $input) {
        id
        status { mangaProgress state totalManga }
      }
    }
  `,
  // The upload is a GraphQL multipart body (the engine's `Upload` scalar) and the engine parses
  // the archive before answering, so this gets the store-scale budget rather than the read one.
  timeoutMs: 120_000
}

const RESTORE_STATUS: Operation = {
  name: 'RestoreStatus',
  document: `
    query RestoreStatus($id: String!) {
      restoreStatus(id: $id) { mangaProgress state totalManga }
    }
  `
}

/** Ceiling for downloading the zip `createBackup` just wrote. */
const BACKUP_DOWNLOAD_MS = 60_000

/** Every state the engine's restore job can be in (`schema.graphql`: BackupRestoreState). */
const RESTORE_STATES = [
  'IDLE',
  'SUCCESS',
  'FAILURE',
  'RESTORING_CATEGORIES',
  'RESTORING_MANGA',
  'RESTORING_META',
  'RESTORING_SETTINGS'
] as const

export type EngineBackupRestoreState = (typeof RESTORE_STATES)[number]

export interface EngineBackupRestoreStatus {
  readonly state: EngineBackupRestoreState
  readonly mangaProgress: number
  readonly totalManga: number
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

export interface EngineClientOptions {
  /** The live port from the sidecar. Never hard-coded here. */
  readonly port: number
  /** BASIC_AUTH credentials (SYS-02). Omitted when the engine runs with `authMode=NONE`. */
  readonly credentials?: { readonly username: string; readonly password: string } | null
  readonly fetchImpl?: typeof fetch
  readonly timeoutMs?: number
  readonly sleepMs?: number
  /** Retries **after** the first attempt. Default 1. */
  readonly maxRetries?: number
  /** FR-ENGINE-PERF: how long a cacheable read is served from memory. Default 3 s. */
  readonly readCacheTtlMs?: number
  /** Clock seam for the read cache; defaults to `Date.now`. */
  readonly now?: () => number
}

export interface EngineClient {
  ping(): Promise<string | null>
  sources(): Promise<EngineSource[]>
  /** FR-DL-08: point the engine's built-in Local source at one folder ('' clears it). */
  setLocalSourcePath(path: string): Promise<void>
  /** FR-DL-08: how many titles the engine holds for one source. */
  sourceMangaCount(sourceId: string): Promise<number>
  fetchSourceManga(input: {
    source: string
    type: BrowseKind
    page?: number
    /** The engine's own field name is `query`; `searchQuery` is rejected by its validator. */
    query?: string
    /** FilterChangeInput list; only SEARCH reads it. */
    filters?: readonly unknown[]
  }): Promise<SourceMangaPage>
  /** Resolve a `manga_key` to an engine numeric id (V-11). Null when not found. */
  mangaByKey(input: { mangaKey: string; sourceId: string }): Promise<EngineManga | null>
  mangaWithChapters(input: {
    mangaId: number
    fetchManga?: boolean
    fetchChapters?: boolean
  }): Promise<MangaWithChapters>
  /** FR-DL-09: one title's chapters from the local table, no source fetch. */
  mangaChapters(mangaId: number): Promise<readonly EngineChapter[]>
  /** FR-UPD-01/03: start the engine's library update job and return its first status. */
  updateLibrary(categories?: readonly number[]): Promise<EngineLibraryUpdateStatus>
  /** FR-UPD-03: poll the running library update job (or the last one). */
  libraryUpdateStatus(): Promise<EngineLibraryUpdateStatus>
  /** FR-UPD-03: ask the engine to stop the running library update (Cancel). */
  stopLibraryUpdate(): Promise<void>
  /** The manga a chapter belongs to, for warming/pruning its title's cached details. */
  chapterMangaId(chapterId: number): Promise<number | null>
  /** FR-LIB-01: the engine's shelf, newest addition first, thumbnails already absolute. */
  libraryMangas(): Promise<EngineManga[]>
  /** FR-DET-10: put one title on the shelf or take it off; null when the engine lost the id. */
  setMangaInLibrary(mangaId: number, inLibrary: boolean): Promise<LibraryToggleResult | null>
  /** FR-LIB-14: every grouping the engine holds, in its own order. */
  libraryCategories(): Promise<EngineCategory[]>
  /** FR-LIB-14: a new grouping; null when the engine answered without one. */
  createLibraryCategory(name: string): Promise<EngineCategory | null>
  /**
   * FR-LIB-14: file one title into and out of groupings. Sends only the two set operations, so a
   * stale screen cannot clear a grouping it never saw. Null when the engine lost the id.
   */
  setMangaCategories(input: {
    mangaId: number
    add: readonly number[]
    remove: readonly number[]
  }): Promise<{ mangaId: number; categories: readonly EngineCategory[] } | null>
  /** FR-LIB-14: delete a grouping; true when the engine accepted the id. */
  deleteLibraryCategory(categoryId: number): Promise<boolean>
  /** FR-LIB-06: rename and/or set the default grouping; null when the engine refused the id. */
  updateLibraryCategory(
    categoryId: number,
    patch: { name?: string; default?: boolean }
  ): Promise<EngineCategory | null>
  fetchChapterPages(input: { chapterId: number; format?: string }): Promise<ChapterPages>
  /** FR-UPD-10: mark a set of chapters read/unread in one engine call. */
  setChaptersRead(ids: readonly number[], isRead: boolean): Promise<void>
  /** FR-RDR-56: engine-owned bookmark on the open chapter. */
  chapterBookmarked(id: number): Promise<boolean>
  setChapterBookmarked(id: number, bookmarked: boolean): Promise<void>
  /** FR-DL-01: engine-owned downloader state and queue, newest state straight from the engine. */
  downloadStatus(): Promise<DownloadStatus>
  /** Every chapter the engine has on disk, independent of the queue. */
  downloadedChapters(): Promise<DownloadedChapters>
  /** FR-LIB-17: every bookmarked chapter (shelved or not — a bookmark is an explicit save), for the Library row. */
  bookmarkedChapters(): Promise<readonly BookmarkedChapter[]>
  /** FR-DL-02: queue one chapter by its engine id. */
  enqueueDownload(chapterId: number): Promise<void>
  /** Remove one queued chapter (does not delete an already downloaded file). */
  dequeueDownload(chapterId: number): Promise<void>
  /** Delete a stored chapter file from the engine (permanent; distinct from dequeue). */
  deleteDownloadedChapter(chapterId: number): Promise<void>
  /** Delete several stored chapter files in one engine write. */
  deleteDownloadedChapters(chapterIds: readonly number[]): Promise<void>
  /** Start or stop the engine's downloader; queued items survive a stop. */
  setDownloader(started: boolean): Promise<void>
  /** FR-DL-02: queue several chapters in one engine write (single-character batches). */
  enqueueDownloads(chapterIds: readonly number[]): Promise<void>
  /** FR-DL-02: move one queued chapter to a zero-based position in the queue. */
  reorderDownload(chapterId: number, to: number): Promise<void>
  /** Empty the queue. Downloaded files are untouched; FR-DL-02's Clear. */
  clearDownloader(): Promise<void>
  /**
   * FR-DATA-05: ask the engine to drop its image caches. Only the flags set to true are cleared;
   * downloaded chapter files are never touched by this mutation.
   */
  clearCachedImages(input: {
    pages?: boolean
    thumbnails?: boolean
    downloadedThumbnails?: boolean
  }): Promise<{ pages: boolean; thumbnails: boolean; downloadedThumbnails: boolean }>
  /** Absolute URL for an engine-relative page path (SYS-06a: same loopback origin). */
  pageUrl(relativePath: string): string
  /** The engine's cached extension stores (SYS-11/SYS-12). */
  extensionStores(): Promise<EngineExtensionStore[]>
  /** Installed + store catalogue rows (FR-EXT-01). */
  extensions(): Promise<EngineExtension[]>
  /** FR-EXT-02/03: install, update or uninstall exactly one package. */
  updateExtension(pkgName: string, action: 'install' | 'update' | 'uninstall'): Promise<EngineExtension | null>
  addExtensionStore(indexUrl: string): Promise<void>
  removeExtensionStore(indexUrl: string): Promise<void>
  /** Rebuilds the catalogue from every configured store (V-16). Slow: one network sweep. */
  fetchExtensions(): Promise<void>
  /** One extension's icon as a `data:` URL, or null when the store ships none. */
  extensionIcon(pkgName: string): Promise<string | null>
  /**
   * Raw bytes of a cover, fetched with the engine's credentials (SYS-06a).
   *
   * The renderer cannot ask for this itself: an `<img>` cannot carry BASIC_AUTH, which is why
   * Chromium injects it for the renderer's own image requests. Main has no such injector, so it
   * sends the header here and hands the renderer a resized data URL instead.
   */
  coverBytes(url: string, budgetMs?: number): Promise<{ bytes: Buffer; mime: string } | null>

  /**
   * FR-DATA-06: the engine's own library backup as zip bytes — the `createBackup` mutation,
   * then a download of the `url` it returns. A non-zip answer (an HTML error page from a stale
   * URL) is rejected here so it can never be written into an app archive.
   */
  createBackupBytes(budgetMs?: number): Promise<Buffer>
  /**
   * FR-DATA-07: hand the engine a backup zip as a GraphQL multipart `Upload`, returning the
   * job id to poll with `backupRestoreStatus`. The engine runs the restore asynchronously.
   */
  restoreBackupBytes(zip: Buffer, filename?: string): Promise<string>
  /** Poll a restore job. `null` means the engine does not know that id (already forgotten). */
  backupRestoreStatus(id: string): Promise<EngineBackupRestoreStatus | null>
}

interface GraphQLEnvelope<T> {
  readonly data?: T | null
  readonly errors?: readonly EngineGraphQLErrorDetail[]
}

function basicAuth(credentials: { username: string; password: string }): string {
  const raw = `${credentials.username}:${credentials.password}`
  // Node's Buffer is available in the main process; this never runs in the renderer.
  return `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`
}

/** Transient transport failures worth one more attempt — a timeout deliberately is not one. */
function isTransient(error: EngineError): boolean {
  if (error instanceof EngineNetworkError) return true
  // Not transient: the budget already elapsed. Retrying doubles a 15 s wait to ~30 s and
  // re-queues engine-side work after the caller's own screen budget has expired.
  if (error instanceof EngineTimeoutError) return false
  if (error instanceof EngineHttpError) return error.status >= 500
  return false
}

/**
 * FR-ENGINE-PERF: identical in-flight reads share one request. Shared by every client instance,
 * because the app builds one client per IPC call and a per-client map would never see the second
 * caller. Entries are removed as soon as their request settles, so nothing is ever served stale.
 */
const inFlightReads = new Map<string, Promise<unknown>>()

/**
 * FR-ENGINE-PERF: a small, bounded read cache in front of the engine.
 *
 * Only operations that are safe to repeat are listed: local table reads that change only through
 * a mutation we make ourselves. Every mutation clears the whole cache, so nothing survives an
 * action that could have changed it, and the TTL bounds what a background change (a download
 * finishing, an extension updating) can keep hidden. Live reads (download status, restore
 * status, source network calls, page lists) are never cached.
 */
const CACHEABLE_OPERATIONS = new Set([
  'ListSources',
  'LibraryMangas',
  'MangaChapters',
  'LibraryCategories',
  'DownloadedChapters'
])
const READ_CACHE_MAX_ENTRIES = 100
const READ_CACHE_DEFAULT_TTL_MS = 3_000
interface ReadCacheEntry {
  readonly value: unknown
  readonly expiresAt: number
}
const readCache = new Map<string, ReadCacheEntry>()

/** Test seam: the cache is process-wide, so a test can start from a known state. */
export function resetEngineReadCache(): void {
  readCache.clear()
}

interface RawLibraryUpdateStatus {
  readonly jobsInfo: {
    readonly isRunning: boolean
    readonly totalJobs: number
    readonly finishedJobs: number
    readonly skippedMangasCount: number
    readonly skippedCategoriesCount: number
  } | null
  readonly mangaUpdates:
    | readonly {
        readonly status: string
        readonly manga: { readonly id: number; readonly title: string } | null
      }[]
    | null
}

function toLibraryUpdateStatus(
  raw: RawLibraryUpdateStatus | null | undefined
): EngineLibraryUpdateStatus {
  const jobs = raw?.jobsInfo
  const runningTitle =
    raw?.mangaUpdates?.find((row) => row.status === 'RUNNING' && row.manga !== null)?.manga?.title ??
    null
  return {
    isRunning: jobs?.isRunning === true,
    totalJobs: jobs?.totalJobs ?? 0,
    finishedJobs: jobs?.finishedJobs ?? 0,
    skippedMangas: jobs?.skippedMangasCount ?? 0,
    skippedCategories: jobs?.skippedCategoriesCount ?? 0,
    runningTitle
  }
}

export function createEngineClient(options: EngineClientOptions): EngineClient {
  const readCacheTtlMs = options.readCacheTtlMs ?? READ_CACHE_DEFAULT_TTL_MS
  const now = options.now ?? ((): number => Date.now())
  const {
    port,
    credentials = null,
    fetchImpl = fetch,
    timeoutMs = 15_000,
    sleepMs = 250,
    maxRetries = 1
  } = options

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    // Fail fast rather than building a nonsense URL: the sidecar supplies a real port.
    throw new EngineError(`invalid engine port: ${String(port)}`)
  }

  const origin = `http://127.0.0.1:${port}`
  const endpoint = `${origin}/api/graphql`
  const pageUrl = (relativePath: string): string => {
    // The engine really answers with `/api/v1/...` paths (docs/engine-api-notes.md §3.6), while
    // older fixtures used bare paths. Normalise both without ever doubling the prefix.
    const clean = relativePath.replace(/^\/+/, '')
    return clean.startsWith('api/v1/') ? `${origin}/${clean}` : `${origin}/api/v1/${clean}`
  }

  /**
   * `thumbnailUrl` comes back as an engine-relative path (`/api/v1/manga/1/thumbnail`). An
   * `<img>` in the renderer would resolve that against the app's own origin — `file://` in a
   * build, the Vite server in dev — so the cover never loads. Normalising it here gives every
   * caller a URL that works, and `installEngineAuthHeaders` already adds the credential for
   * loopback requests (D-01).
   */
  const imageUrl = (value: string | null | undefined): string | null => {
    if (!value) return null
    if (/^https?:\/\//i.test(value)) return retargetLoopback(value)
    return value.startsWith('/') ? `${origin}${value}` : pageUrl(value)
  }

  /**
   * The engine listens on a new loopback port every launch, and a list fetched before a restart
   * carries the old one. Anything pointing at a loopback origin is re-pointed at the engine that
   * is actually running now; a real remote URL is left alone.
   */
  const retargetLoopback = (value: string): string => {
    try {
      const parsed = new URL(value)
      if (!LOOPBACK_HOSTS.has(parsed.hostname)) return value
      return `${origin}${parsed.pathname}${parsed.search}`
    } catch {
      return value
    }
  }

  async function execute<TData>(
    operation: Operation,
    variables: Record<string, unknown>,
    runId: string,
    form?: FormData
  ): Promise<TData> {
    const headers: Record<string, string> = { accept: 'application/json' }
    let body: string | FormData
    if (form === undefined) {
      headers['content-type'] = 'application/json'
      body = JSON.stringify({
        operationName: operation.name,
        query: operation.document,
        variables
      })
    } else {
      // Multipart upload (GraphQL request for the `Upload` scalar): fetch derives the boundary
      // itself — a hand-set content-type would break it. `form` already carries operationName,
      // query and variables, so `variables` here is unused by design.
      body = form
    }
    if (credentials) headers['authorization'] = basicAuth(credentials)

    const controller = new AbortController()
    let timedOut = false
    const budgetMs = operation.timeoutMs ?? timeoutMs
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, budgetMs)

    let response: Response
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal
      })
    } catch (error) {
      if (timedOut) {
        throw new EngineTimeoutError(
          `engine request timed out after ${budgetMs} ms (${operation.name})`,
          { cause: error }
        )
      }
      // Connection refused is the normal "engine is not running" signal. Say so plainly
      // instead of surfacing an opaque ECONNREFUSED to the UI.
      throw new EngineNetworkError(
        `cannot reach the engine at ${origin} — it may not be running (${operation.name})`,
        { cause: error }
      )
    } finally {
      clearTimeout(timer)
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '')
      throw new EngineHttpError(response.status, text)
    }

    let envelope: GraphQLEnvelope<TData>
    try {
      envelope = (await response.json()) as GraphQLEnvelope<TData>
    } catch (error) {
      throw new EngineError(`engine returned a non-JSON body (${operation.name})`, {
        cause: error
      })
    }

    if (envelope.errors && envelope.errors.length > 0) {
      // Never retried: a GraphQL error is deterministic for these variables.
      if (operation.mapsStaleSource && looksLikeStaleSourceNpe(envelope.errors)) {
        throw new EngineStaleSourceError(runId, new EngineGraphQLError(envelope.errors))
      }
      throw new EngineGraphQLError(envelope.errors)
    }

    if (envelope.data === undefined || envelope.data === null) {
      throw new EngineGraphQLError([
        { message: `engine returned no data for ${operation.name}` }
      ])
    }

    return envelope.data
  }

  async function withRetry<T>(
    operation: Operation,
    variables: Record<string, unknown>,
    runId: string,
    form?: FormData
  ): Promise<T> {
    const isMutation =
      form === undefined && operation.document.trimStart().startsWith('mutation')
    // A mutation can change anything a read returned, so it drops the whole cache first.
    if (isMutation) readCache.clear()

    const identity = `${origin}|${operation.name}|${JSON.stringify(variables)}`
    const cacheKey =
      form === undefined && CACHEABLE_OPERATIONS.has(operation.name) ? identity : null
    if (cacheKey !== null) {
      const hit = readCache.get(cacheKey)
      if (hit !== undefined) {
        if (hit.expiresAt > now()) return hit.value as T
        readCache.delete(cacheKey)
      }
    }

    const load = async (): Promise<T> => {
      const value = await retrying<T>(operation, variables, runId, form)
      if (cacheKey !== null) {
        if (readCache.size >= READ_CACHE_MAX_ENTRIES) {
          const oldest = readCache.keys().next().value
          if (oldest !== undefined) readCache.delete(oldest)
        }
        readCache.set(cacheKey, { value, expiresAt: now() + readCacheTtlMs })
      }
      return value
    }

    // Two callers asking the same read at the same moment share one request.
    if (form !== undefined || isMutation) return load()
    const existing = inFlightReads.get(identity)
    if (existing !== undefined) return existing as Promise<T>
    const tracked = load().finally(() => {
      inFlightReads.delete(identity)
    })
    inFlightReads.set(identity, tracked)
    return tracked
  }

  async function retrying<T>(
    operation: Operation,
    variables: Record<string, unknown>,
    runId: string,
    form?: FormData
  ): Promise<T> {
    let lastError: EngineError | null = null
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await execute<T>(operation, variables, runId, form)
      } catch (error) {
        const engineError =
          error instanceof EngineError ? error : new EngineError(String(error), { cause: error })
        lastError = engineError
        if (!isTransient(engineError) || attempt === maxRetries) throw engineError
        await new Promise((resolve) => setTimeout(resolve, sleepMs))
      }
    }
    // Unreachable: the loop either returns or throws.
    throw lastError ?? new EngineError('engine request failed')
  }

  return {
    async ping(): Promise<string | null> {
      const data = await withRetry<{ aboutServer: { version: string } | null }>(PING, {}, 'ping')
      return data.aboutServer?.version ?? null
    },

    async sources(): Promise<EngineSource[]> {
      // `sources` is a SourceNodeList, not a bare array (engine v2.4).
      const data = await withRetry<{ sources: { nodes: EngineSource[] } | null }>(
        LIST_SOURCES,
        {},
        'sources'
      )
      return (data.sources?.nodes ?? []).map(restoreSourceFilters)
    },

    fetchSourceManga(input): Promise<SourceMangaPage> {
      const variables: Record<string, unknown> = {
        input: {
          source: input.source,
          type: input.type,
          page: input.page ?? 1,
          // SEARCH only; POPULAR and LATEST ignore it (engine-api-notes §5.4). The field is
          // `query` in `FetchSourceMangaInput` — sending `searchQuery` fails validation.
          ...(input.query === undefined ? {} : { query: input.query }),
          ...(input.filters === undefined || input.filters.length === 0
            ? {}
            : { filters: input.filters })
        }
      }
      return withRetry<{ fetchSourceManga: SourceMangaPage | null }>(
        FETCH_SOURCE_MANGA,
        variables,
        input.source
      ).then((data) => {
        const page = data.fetchSourceManga ?? { hasNextPage: false, mangas: [] }
        return {
          ...page,
          mangas: page.mangas.map((manga) => ({
            ...manga,
            thumbnailUrl: imageUrl(manga.thumbnailUrl)
          }))
        }
      })
    },

    async mangaByKey(input): Promise<EngineManga | null> {
      const variables: Record<string, unknown> = {
        filter: { sourceId: { equalTo: input.sourceId }, url: { equalTo: input.mangaKey } }
      }
      const data = await withRetry<{ mangas: { nodes: EngineManga[] } | null }>(
        MANGA_BY_KEY,
        variables,
        input.sourceId
      )
      const found = data.mangas?.nodes[0]
      return found ? { ...found, thumbnailUrl: imageUrl(found.thumbnailUrl) } : null
    },

    mangaWithChapters(input): Promise<MangaWithChapters> {
      const variables: Record<string, unknown> = {
        input: {
          id: input.mangaId,
          fetchManga: input.fetchManga ?? true,
          fetchChapters: input.fetchChapters ?? true
        }
      }
      return withRetry<{ fetchMangaAndChapters: MangaWithChapters | null }>(
        FETCH_MANGA_AND_CHAPTERS,
        variables,
        String(input.mangaId)
      ).then((data) => {
        const result = data.fetchMangaAndChapters ?? { manga: null, chapters: [] }
        return {
          ...result,
          manga: result.manga
            ? { ...result.manga, thumbnailUrl: imageUrl(result.manga.thumbnailUrl) }
            : null
        }
      })
    },

    async setLocalSourcePath(path: string): Promise<void> {
      await withRetry<{ setSettings: { settings: { localSourcePath: string } } }>(
        SET_LOCAL_SOURCE_PATH,
        { input: { settings: { localSourcePath: path } } },
        'local-source'
      )
    },

    async sourceMangaCount(sourceId: string): Promise<number> {
      const data = await withRetry<{ mangas: { totalCount: number } | null }>(
        COUNT_SOURCE_MANGA,
        { sourceId },
        `source-count:${sourceId}`
      )
      return data.mangas?.totalCount ?? 0
    },

    async libraryMangas(): Promise<EngineManga[]> {
      const data = await withRetry<{ mangas: { nodes: EngineManga[] } | null }>(
        LIST_LIBRARY,
        { first: LIBRARY_PAGE_SIZE },
        'library'
      )
      return (data.mangas?.nodes ?? []).map((manga) => ({
        ...manga,
        thumbnailUrl: imageUrl(manga.thumbnailUrl)
      }))
    },

    async setMangaInLibrary(
      mangaId: number,
      inLibrary: boolean
    ): Promise<LibraryToggleResult | null> {
      const data = await withRetry<{
        updateManga: { manga: { id: number; inLibrary: boolean } | null } | null
      }>(UPDATE_MANGA_LIBRARY, { input: { id: mangaId, patch: { inLibrary } } }, String(mangaId))
      const manga = data.updateManga?.manga
      return manga ? { mangaId: manga.id, inLibrary: manga.inLibrary === true } : null
    },

    async libraryCategories(): Promise<EngineCategory[]> {
      const data = await withRetry<{
        categories: { nodes: readonly EngineCategory[] } | null
      }>(LIST_CATEGORIES, {}, 'categories')
      return [...(data.categories?.nodes ?? [])]
    },

    async createLibraryCategory(name: string): Promise<EngineCategory | null> {
      const data = await withRetry<{
        createCategory: { category: EngineCategory | null } | null
      }>(CREATE_CATEGORY, { input: { name } }, `category:${name}`)
      return data.createCategory?.category ?? null
    },

    async setMangaCategories(input): Promise<{
      mangaId: number
      categories: readonly EngineCategory[]
    } | null> {
      const data = await withRetry<{
        updateMangaCategories: {
          manga: { id: number; categories?: { nodes?: readonly EngineCategory[] } | null } | null
        } | null
      }>(
        SET_MANGA_CATEGORIES,
        {
          input: {
            id: input.mangaId,
            patch: {
              addToCategories: [...input.add],
              removeFromCategories: [...input.remove]
            }
          }
        },
        String(input.mangaId)
      )
      const manga = data.updateMangaCategories?.manga
      if (!manga) return null
      return { mangaId: manga.id, categories: [...(manga.categories?.nodes ?? [])] }
    },

    async deleteLibraryCategory(categoryId: number): Promise<boolean> {
      const data = await withRetry<{
        deleteCategory: { category: { id: number } | null } | null
      }>(DELETE_CATEGORY, { input: { categoryId } }, `category:${categoryId}`)
      return data.deleteCategory?.category?.id === categoryId
    },

    async updateLibraryCategory(categoryId, patch): Promise<EngineCategory | null> {
      const data = await withRetry<{
        updateCategory: { category: EngineCategory | null } | null
      }>(UPDATE_CATEGORY, { input: { id: categoryId, patch } }, `category:${categoryId}`)
      return data.updateCategory?.category ?? null
    },

    async fetchChapterPages(input): Promise<ChapterPages> {
      const variables: Record<string, unknown> = {
        input: { chapterId: input.chapterId, format: input.format ?? 'image' }
      }
      const data = await withRetry<{
        fetchChapterPages: { pages: readonly string[] } | null
      }>(FETCH_CHAPTER_PAGES, variables, String(input.chapterId))
      // The payload carries no id of its own; the input is the authority (schema.graphql).
      return { chapterId: input.chapterId, pages: data.fetchChapterPages?.pages ?? [] }
    },

    async setChaptersRead(ids: readonly number[], isRead: boolean): Promise<void> {
      if (ids.length === 0) return
      await withRetry(
        UPDATE_CHAPTERS_READ,
        { input: { ids: [...ids], patch: { isRead } } },
        'setChaptersRead'
      )
    },

    async chapterBookmarked(id: number): Promise<boolean> {
      const data = await withRetry<{ chapter: { isBookmarked: boolean } | null }>(
        CHAPTER_BOOKMARK,
        { id },
        'chapterBookmark'
      )
      return data.chapter?.isBookmarked === true
    },

    async setChapterBookmarked(id: number, bookmarked: boolean): Promise<void> {
      await withRetry(
        UPDATE_CHAPTERS_READ,
        { input: { ids: [id], patch: { isBookmarked: bookmarked } } },
        'setChapterBookmarked'
      )
    },

    async downloadStatus(): Promise<DownloadStatus> {
      const data = await withRetry<{ downloadStatus: DownloadStatus | null }>(
        DOWNLOAD_STATUS,
        {},
        'downloadStatus'
      )
      return data.downloadStatus ?? { state: 'STOPPED', queue: [] }
    },

    async mangaChapters(mangaId: number): Promise<readonly EngineChapter[]> {
      const rows: EngineChapter[] = []
      let offset = 0
      for (;;) {
        const data = await withRetry<{
          chapters:
            | {
                totalCount: number | null
                nodes:
                  | readonly {
                      id: number
                      name?: string | null
                      chapterNumber: number | null
                      uploadDate?: number | string | null
                      isRead: boolean
                      isDownloaded?: boolean
                      isBookmarked?: boolean
                      scanlator?: string | null
                      pageCount?: number
                      lastPageRead?: number
                    }[]
                  | null
              }
            | null
        }>(
          LIST_MANGA_CHAPTERS,
          { mangaId, first: CHAPTER_PAGE_SIZE, offset },
          `mangaChapters:${mangaId}`
        )
        const nodes = data.chapters?.nodes ?? []
        rows.push(
          ...nodes.map((node) => ({
            id: node.id,
            name: node.name ?? null,
            chapterNumber: node.chapterNumber ?? null,
            uploadDate: node.uploadDate ?? null,
            isRead: node.isRead === true,
            isDownloaded: node.isDownloaded === true,
            isBookmarked: node.isBookmarked === true,
            scanlator: node.scanlator ?? null,
            pageCount: node.pageCount ?? 0,
            lastPageRead: node.lastPageRead ?? 0
          }))
        )
        const total = data.chapters?.totalCount ?? rows.length
        if (nodes.length === 0 || rows.length >= total) break
        offset += nodes.length
      }
      return rows
    },

    async updateLibrary(categories?: readonly number[]): Promise<EngineLibraryUpdateStatus> {
      const input: Record<string, unknown> =
        categories === undefined || categories.length === 0 ? {} : { categories: [...categories] }
      const data = await withRetry<{
        updateLibrary: { updateStatus: RawLibraryUpdateStatus | null } | null
      }>(UPDATE_LIBRARY, { input }, 'updateLibrary')
      return toLibraryUpdateStatus(data.updateLibrary?.updateStatus)
    },

    async libraryUpdateStatus(): Promise<EngineLibraryUpdateStatus> {
      const data = await withRetry<{ libraryUpdateStatus: RawLibraryUpdateStatus | null }>(
        LIBRARY_UPDATE_STATUS,
        {},
        'libraryUpdateStatus'
      )
      return toLibraryUpdateStatus(data.libraryUpdateStatus)
    },

    async stopLibraryUpdate(): Promise<void> {
      await withRetry(UPDATE_STOP, { input: {} }, 'stopLibraryUpdate')
    },

    async chapterMangaId(chapterId: number): Promise<number | null> {
      const data = await withRetry<{ chapter: { mangaId: number | null } | null }>(
        CHAPTER_MANGA,
        { id: chapterId },
        'chapterManga'
      )
      const id = data.chapter?.mangaId
      return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null
    },

    async downloadedChapters(): Promise<DownloadedChapters> {
      const data = await withRetry<{
        chapters: { totalCount: number | null; nodes: readonly DownloadedChapters['chapters'][number][] | null } | null
      }>(LIST_DOWNLOADED_CHAPTERS, { first: DOWNLOADED_PAGE_SIZE }, 'downloadedChapters')
      const nodes = data.chapters?.nodes ?? []
      return {
        totalCount: data.chapters?.totalCount ?? nodes.length,
        chapters: nodes.map((chapter) => ({
          id: chapter.id,
          name: chapter.name,
          chapterNumber: chapter.chapterNumber ?? null,
          isDownloaded: chapter.isDownloaded === true,
          manga: { id: chapter.manga.id, title: chapter.manga.title }
        }))
      }
    },

    async bookmarkedChapters(): Promise<readonly BookmarkedChapter[]> {
      const rows: BookmarkedChapter[] = []
      let offset = 0
      for (;;) {
        const data = await withRetry<{
          chapters: {
            totalCount: number | null
            nodes: readonly {
              id: number
              name: string
              chapterNumber: number | null
              pageCount: number
              lastReadAt: string
              manga: { id: number; title: string; thumbnailUrl: string | null; sourceId: string } | null
            }[] | null
          } | null
        }>(LIST_BOOKMARKED_CHAPTERS, { first: CHAPTER_PAGE_SIZE, offset }, 'bookmarkedChapters')
        const nodes = data.chapters?.nodes ?? []
        for (const node of nodes) {
          if (node.manga === null) continue
          rows.push({
            chapterId: node.id,
            chapterName: node.name,
            chapterNumber: node.chapterNumber ?? null,
            pageCount: node.pageCount,
            lastReadAt: node.lastReadAt,
            mangaId: node.manga.id,
            mangaTitle: node.manga.title,
            thumbnailUrl: node.manga.thumbnailUrl,
            sourceId: node.manga.sourceId
          })
        }
        const total = data.chapters?.totalCount ?? rows.length
        if (nodes.length === 0 || rows.length >= total) break
        offset += nodes.length
      }
      return rows
    },

    async enqueueDownload(chapterId: number): Promise<void> {
      await withRetry(
        ENQUEUE_DOWNLOAD,
        { input: { id: chapterId } },
        `enqueue:${chapterId}`
      )
    },

    async dequeueDownload(chapterId: number): Promise<void> {
      await withRetry(
        DEQUEUE_DOWNLOAD,
        { input: { id: chapterId } },
        `dequeue:${chapterId}`
      )
    },

    async deleteDownloadedChapter(chapterId: number): Promise<void> {
      await withRetry(
        DELETE_DOWNLOADED_CHAPTER,
        { input: { id: chapterId } },
        `deleteDownloaded:${chapterId}`
      )
    },

    async deleteDownloadedChapters(chapterIds: readonly number[]): Promise<void> {
      if (chapterIds.length === 0) return
      await withRetry(
        DELETE_DOWNLOADED_CHAPTERS,
        { input: { ids: chapterIds } },
        `deleteDownloadedMany:${chapterIds.length}`
      )
    },

    async setDownloader(started: boolean): Promise<void> {
      await withRetry(SET_DOWNLOADER, { started }, started ? 'startDownloader' : 'stopDownloader')
    },

    async enqueueDownloads(chapterIds: readonly number[]): Promise<void> {
      if (chapterIds.length === 0) return
      await withRetry(
        ENQUEUE_DOWNLOADS,
        { input: { ids: chapterIds } },
        `enqueueMany:${chapterIds.length}`
      )
    },

    async reorderDownload(chapterId: number, to: number): Promise<void> {
      await withRetry(
        REORDER_DOWNLOAD,
        { input: { chapterId, to } },
        `reorder:${chapterId}->${to}`
      )
    },

    async clearDownloader(): Promise<void> {
      await withRetry(CLEAR_DOWNLOADER, {}, 'clearDownloader')
    },

    async clearCachedImages(input): Promise<{
      pages: boolean
      thumbnails: boolean
      downloadedThumbnails: boolean
    }> {
      const variables = {
        input: {
          cachedPages: input.pages ?? false,
          cachedThumbnails: input.thumbnails ?? false,
          downloadedThumbnails: input.downloadedThumbnails ?? false
        }
      }
      const data = await withRetry<{
        clearCachedImages: {
          cachedPages: boolean
          cachedThumbnails: boolean
          downloadedThumbnails: boolean
        } | null
      }>(CLEAR_CACHED_IMAGES, variables, 'clearCachedImages')
      const payload = data.clearCachedImages
      return {
        pages: payload?.cachedPages ?? false,
        thumbnails: payload?.cachedThumbnails ?? false,
        downloadedThumbnails: payload?.downloadedThumbnails ?? false
      }
    },

    async extensionStores(): Promise<EngineExtensionStore[]> {
      const data = await withRetry<{
        extensionStores: { nodes: (EngineExtensionStore & { extensions?: { totalCount: number } })[] } | null
      }>(LIST_EXTENSION_STORES, {}, 'extensionStores')
      return (data.extensionStores?.nodes ?? []).map((store) => ({
        indexUrl: store.indexUrl,
        name: store.name,
        extensionCount: store.extensions?.totalCount ?? null
      }))
    },

    async extensions(): Promise<EngineExtension[]> {
      const data = await withRetry<{ extensions: { nodes: EngineExtension[] } | null }>(
        LIST_EXTENSIONS,
        {},
        'extensions'
      )
      return data.extensions?.nodes ?? []
    },

    async updateExtension(pkgName, action): Promise<EngineExtension | null> {
      const patch =
        action === 'install'
          ? { install: true }
          : action === 'update'
            ? { update: true }
            : { uninstall: true }
      const data = await withRetry<{ updateExtension: { extension: EngineExtension | null } | null }>(
        UPDATE_EXTENSION,
        { input: { id: pkgName, patch } },
        pkgName
      )
      return data.updateExtension?.extension ?? null
    },

    async addExtensionStore(indexUrl: string): Promise<void> {
      await withRetry(ADD_EXTENSION_STORE, { input: { indexUrl } }, indexUrl)
    },

    async removeExtensionStore(indexUrl: string): Promise<void> {
      // The payload's `extensionStore` is nullable: removing an absent URL is not an error.
      await withRetry(REMOVE_EXTENSION_STORE, { input: { indexUrl } }, indexUrl)
    },

    async fetchExtensions(): Promise<void> {
      // The payload carries only `clientMutationId`; the result is observed by re-reading.
      await withRetry(FETCH_EXTENSIONS, { input: {} }, 'fetchExtensions')
    },

    /**
     * Extension icons are plain images behind the engine's BASIC_AUTH (CSP allows `data:` but a
     * renderer `<img>` cannot carry the credentials). Fetching here and handing the renderer a
     * data URL keeps the password in main.
     */
    async extensionIcon(pkgName: string): Promise<string | null> {
      const trimmed = pkgName.trim()
      if (trimmed === '') return null

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await fetchImpl(
          `${origin}/api/v1/extension/icon/${encodeURIComponent(trimmed)}`,
          {
            headers: credentials ? { authorization: basicAuth(credentials) } : {},
            signal: controller.signal
          }
        )
        if (!response.ok) return null
        const mime = (response.headers.get('content-type') ?? 'image/png').split(';')[0]
        const bytes = Buffer.from(await response.arrayBuffer())
        if (bytes.byteLength === 0) return null
        return `data:${mime};base64,${bytes.toString('base64')}`
      } catch {
        // A missing icon is cosmetic: the renderer falls back to the initial.
        return null
      } finally {
        clearTimeout(timer)
      }
    },

    /**
     * Cover bytes for the thumbnail cache (see `src/main/images/covers.ts`).
     *
     * Same shape as `extensionIcon`, with one difference that matters: a cover may legitimately
     * be an absolute CDN URL, which must NOT receive the engine's credential. The header is
     * therefore attached only when the resolved URL is this engine's own origin.
     *
     * `budgetMs` exists because the engine fetches the source image with no timeout of its own.
     * One unreachable title can therefore hold the request open until the client-wide budget
     * expires; the cover cache gives it a shorter one so a single hang cannot keep a build slot.
     */
    async coverBytes(
      url: string,
      budgetMs = timeoutMs
    ): Promise<{ bytes: Buffer; mime: string } | null> {
      const target = imageUrl(url.trim())
      if (target === null || !/^https?:\/\//i.test(target)) return null

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), budgetMs)
      try {
        const response = await fetchImpl(target, {
          headers:
            credentials && target.startsWith(`${origin}/`)
              ? { authorization: basicAuth(credentials) }
              : {},
          signal: controller.signal
        })
        if (!response.ok) return null
        const bytes = Buffer.from(await response.arrayBuffer())
        if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return null
        return {
          bytes,
          mime: (response.headers.get('content-type') ?? 'image/jpeg').split(';')[0]
        }
      } catch {
        // A missing cover is cosmetic: the renderer keeps its letter block.
        return null
      } finally {
        clearTimeout(timer)
      }
    },

    /**
     * FR-DATA-06: create the engine's backup and download it.
     *
     * Two transports for one job: the mutation makes the engine zip its library and answer
     * with a `url`, then the bytes are fetched the same way `coverBytes` does — with the
     * launch credential only when the URL resolves to this engine's own origin (SYS-06a).
     */
    async createBackupBytes(budgetMs = BACKUP_DOWNLOAD_MS): Promise<Buffer> {
      const data = await withRetry<{ createBackup: { url: string } | null }>(
        CREATE_BACKUP,
        {},
        'create-backup'
      )
      const url = data.createBackup?.url
      if (typeof url !== 'string' || url === '') {
        throw new EngineError('engine createBackup returned no url')
      }
      // The engine names its current port; a stale one from an earlier answer is re-pointed.
      const target = retargetLoopback(url.trim())

      const controller = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, budgetMs)
      try {
        const response = await fetchImpl(target, {
          headers:
            credentials && target.startsWith(`${origin}/`)
              ? { authorization: basicAuth(credentials) }
              : {},
          signal: controller.signal
        })
        if (!response.ok) {
          const text = await response.text().catch(() => '')
          throw new EngineHttpError(response.status, text)
        }
        const bytes = Buffer.from(await response.arrayBuffer())
        // `PK`: a wrong or rewritten URL can answer 200 with an HTML page, and that page must
        // never become an archive entry the restore path later trusts.
        if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
          throw new EngineError('engine backup download is not a zip archive')
        }
        return bytes
      } catch (error) {
        if (timedOut) {
          throw new EngineTimeoutError(
            `engine backup download timed out after ${budgetMs} ms`,
            { cause: error }
          )
        }
        if (error instanceof EngineError) throw error
        throw new EngineNetworkError(`cannot download the engine backup from ${origin}`, {
          cause: error
        })
      } finally {
        clearTimeout(timer)
      }
    },

    /**
     * FR-DATA-07: upload the archive for an engine-side restore.
     *
     * The multipart body follows the GraphQL multipart request spec the engine's `Upload`
     * scalar speaks: an `operations` envelope with `variables.input.backup: null`, a `map`
     * pointing part `0` at that variable, then the file itself. Nothing else is written —
     * the caller restores `yomuverse.db` and `settings.json` itself.
     */
    async restoreBackupBytes(zip: Buffer, filename = 'backup.zip'): Promise<string> {
      if (zip.byteLength === 0) throw new EngineError('refusing to restore an empty backup')

      const form = new FormData()
      form.append(
        'operations',
        JSON.stringify({
          operationName: 'RestoreBackup',
          query: RESTORE_BACKUP.document,
          variables: { input: { backup: null } }
        })
      )
      form.append('map', JSON.stringify({ '0': ['variables.input.backup'] }))
      form.append('0', new Blob([new Uint8Array(zip)], { type: 'application/zip' }), filename)

      const data = await withRetry<{ restoreBackup: { id: string } | null }>(
        RESTORE_BACKUP,
        {},
        'restore-backup',
        form
      )
      const id = data.restoreBackup?.id
      if (typeof id !== 'string' || id === '') {
        throw new EngineError('engine restoreBackup returned no id')
      }
      return id
    },

    /** FR-DATA-07/09: one poll of a restore job; an unknown id reads as `null`, never a throw. */
    async backupRestoreStatus(id: string): Promise<EngineBackupRestoreStatus | null> {
      const data = await withRetry<{
        restoreStatus: { state: string; mangaProgress: number; totalManga: number } | null
      }>(RESTORE_STATUS, { id }, 'restore-status')
      const status = data.restoreStatus
      if (status === null || status === undefined) return null
      if (!(RESTORE_STATES as readonly string[]).includes(status.state)) {
        throw new EngineError(`engine reported an unknown restore state: ${status.state}`)
      }
      return {
        state: status.state as EngineBackupRestoreState,
        mangaProgress: status.mangaProgress,
        totalManga: status.totalManga
      }
    },

    pageUrl
  }
}

/** Re-exported so the sidecar can share the readiness budget (SYS-01, D-19). */
export { ENGINE_READY_TIMEOUT_MS }