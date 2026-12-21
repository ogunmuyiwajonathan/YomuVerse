import {
  SOURCE_REMOVED_MESSAGE,
  failure,
  isRemovedSourceMessage,
  success,
  type BrowsePage,
  type BrowseRequest,
  type ContentWarning,
  type DiscoveryChapter,
  type DiscoveryManga,
  type DiscoveryResult,
  type DiscoverySource,
  type MangaDetails,
  type MangaStatus,
  type SourceFilter
} from '@shared/discovery'
import {
  EngineNetworkError,
  EngineStaleSourceError,
  EngineTimeoutError,
  type EngineChapter,
  type EngineClient,
  type EngineFilter,
  type EngineManga,
  type EngineSource
} from '@main/engine/client'
import type { ChapterPageUrls } from '@shared/reader/chapter'
import { MAX_CATEGORY_NAME } from '@shared/categories'
import type { CategoryUpdateRequest, CategoryUpdateResult } from '@shared/categories'
import {
  MAX_CATEGORY_FLIP,
  type CategoryAssignRequest,
  type CategoryAssignResult,
  type CategoryCreateRequest,
  type CategoryCreateResult,
  type CategoryDeleteRequest,
  type CategoryDeleteResult,
  type LibraryCategory,
  type LibraryEntry,
  type LibraryToggleRequest,
  type LibraryToggleResult
} from '@shared/library'

/** The validated engine boundary, injected so this module has no lifecycle knowledge. */
export interface DiscoveryServiceOptions {
  withClient<T>(work: (client: EngineClient) => Promise<T>): Promise<T>
}

export interface DiscoveryService {
  sources(): Promise<DiscoveryResult<readonly DiscoverySource[]>>
  browse(request: BrowseRequest): Promise<DiscoveryResult<BrowsePage>>
  details(mangaId: number): Promise<DiscoveryResult<MangaDetails>>
  chapterPages(chapterId: number): Promise<DiscoveryResult<ChapterPageUrls>>
  library(): Promise<DiscoveryResult<readonly LibraryEntry[]>>
  setLibrary(request: LibraryToggleRequest): Promise<DiscoveryResult<LibraryToggleResult>>
  /** FR-LIB-14: the engine's groupings, named and trimmed, for the picker. */
  categories(): Promise<DiscoveryResult<readonly LibraryCategory[]>>
  createCategory(request: CategoryCreateRequest): Promise<DiscoveryResult<CategoryCreateResult>>
  setCategories(request: CategoryAssignRequest): Promise<DiscoveryResult<CategoryAssignResult>>
  deleteCategory(request: CategoryDeleteRequest): Promise<DiscoveryResult<CategoryDeleteResult>>
  updateCategory(request: CategoryUpdateRequest): Promise<DiscoveryResult<CategoryUpdateResult>>
}

const CONTENT_WARNINGS: readonly ContentWarning[] = ['SAFE', 'MIXED', 'NSFW']
const MANGA_STATUSES: readonly MangaStatus[] = [
  'UNKNOWN',
  'ONGOING',
  'COMPLETED',
  'LICENSED',
  'PUBLISHING_FINISHED',
  'CANCELLED',
  'ON_HIATUS'
]

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function warningOf(source: {
  readonly contentWarning?: string | null
  readonly isNsfw?: boolean | null
}): ContentWarning {
  if (source.contentWarning && CONTENT_WARNINGS.includes(source.contentWarning as ContentWarning)) {
    return source.contentWarning as ContentWarning
  }
  return source.isNsfw ? 'NSFW' : 'SAFE'
}

function statusOf(value: string | null | undefined): MangaStatus {
  return MANGA_STATUSES.includes(value as MangaStatus) ? (value as MangaStatus) : 'UNKNOWN'
}

function positionFilters(filters: readonly EngineFilter[] | null | undefined): SourceFilter[] {
  if (!filters) return []
  return filters.map((filter, position) => toSourceFilter(filter, position))
}

function toSourceFilter(filter: EngineFilter, position: number): SourceFilter {
  switch (filter.__typename) {
    case 'CheckBoxFilter':
      return { kind: 'checkbox', position, name: filter.name, default: filter.default }
    case 'SelectFilter':
      return {
        kind: 'select',
        position,
        name: filter.name,
        default: filter.default,
        values: filter.values
      }
    case 'TextFilter':
      return { kind: 'text', position, name: filter.name, default: filter.default }
    case 'SortFilter':
      return {
        kind: 'sort',
        position,
        name: filter.name,
        default: filter.default,
        values: filter.values
      }
    case 'TriStateFilter':
      return { kind: 'tristate', position, name: filter.name, default: filter.default }
    case 'HeaderFilter':
      return { kind: 'header', position, name: filter.name }
    case 'SeparatorFilter':
      return { kind: 'separator', position, name: filter.name }
    case 'GroupFilter':
      return {
        kind: 'group',
        position,
        name: filter.name,
        children: filter.filters.map((child, index) => toSourceFilter(child, index))
      }
  }
}

export function toDiscoverySource(source: EngineSource): DiscoverySource {
  const extension = source.extension ?? {
    pkgName: source.extensionName ?? source.id,
    name: source.extensionName ?? 'Unknown extension',
    lang: source.lang
  }
  return {
    id: source.id,
    name: source.name,
    displayName: source.displayName ?? source.name,
    lang: source.lang,
    iconUrl: source.iconUrl ?? null,
    homeUrl: source.homeUrl ?? null,
    contentWarning: warningOf(source),
    supportsLatest: source.supportsLatest ?? true,
    extension,
    filters: positionFilters(source.filters)
  }
}

export function toDiscoveryChapter(chapter: EngineChapter): DiscoveryChapter {
  const uploaded =
    typeof chapter.uploadDate === 'number'
      ? chapter.uploadDate
      : typeof chapter.uploadDate === 'string' && chapter.uploadDate !== ''
        ? Number(chapter.uploadDate)
        : null
  return {
    id: chapter.id,
    name: chapter.name ?? `Chapter ${chapter.chapterNumber ?? chapter.id}`,
    chapterNumber: chapter.chapterNumber ?? null,
    isRead: chapter.isRead === true,
    isDownloaded: chapter.isDownloaded === true,
    isBookmarked: chapter.isBookmarked === true,
    uploadDate: uploaded !== null && Number.isFinite(uploaded) ? uploaded : null,
    scanlator: chapter.scanlator ?? null,
    pageCount: chapter.pageCount ?? 0,
    lastPageRead: chapter.lastPageRead ?? 0
  }
}

function toManga(manga: EngineManga): DiscoveryManga {
  const source = manga.source
  return {
    id: manga.id,
    title: manga.title,
    thumbnailUrl: manga.thumbnailUrl ?? null,
    description: manga.description ?? null,
    author: manga.author ?? null,
    artist: manga.artist ?? null,
    status: statusOf(manga.status),
    genre: manga.genre ?? [],
    inLibrary: manga.inLibrary === true,
    unreadCount: manga.unreadCount ?? 0,
    categories: libraryCategories(manga.categories?.nodes),
    source: source
      ? {
          id: source.id,
          name: source.name,
          displayName: source.displayName ?? source.name,
          lang: source.lang,
          contentWarning: warningOf(source),
          homeUrl: source.homeUrl ?? null
        }
      : null
  }
}

/**
 * The shelf row reduced to what a card prints (FR-LIB-01). `inLibrary` is not repeated: every
 * row here is on the shelf by construction.
 */
export function toLibraryEntry(manga: EngineManga): LibraryEntry {
  return {
    id: manga.id,
    title: manga.title,
    thumbnailUrl: manga.thumbnailUrl ?? null,
    unreadCount: manga.unreadCount ?? 0,
    sourceId: manga.sourceId ?? manga.source?.id ?? null,
    sourceName: manga.source ? manga.source.displayName || manga.source.name : null,
    status: statusOf(manga.status),
    inLibraryAt: libraryStamp(manga.inLibraryAt),
    categories: libraryCategories(manga.categories?.nodes),
    latestChapterNumber:
      manga.latestUploadedChapter?.chapterNumber ??
      manga.latestFetchedChapter?.chapterNumber ??
      null
  }
}

/**
 * FR-LIB-14: the engine returns a category node per grouping, sometimes without a name. A node
 * that cannot name itself is dropped rather than shown as an empty tab, and the name is trimmed
 * because the engine stores whatever the source typed.
 */
function libraryCategories(
  nodes:
    | ReadonlyArray<{
        readonly id?: number
        readonly name?: string
        readonly default?: boolean
        readonly isDefaultCategory?: boolean
      }>
    | undefined
): LibraryCategory[] {
  const out: LibraryCategory[] = []
  const seen = new Set<number>()
  for (const node of nodes ?? []) {
    if (node.id === undefined || !Number.isSafeInteger(node.id) || seen.has(node.id)) continue
    const name = node.name?.trim() ?? ''
    if (name === '') continue
    seen.add(node.id)
    out.push({
      id: node.id,
      name,
      ...(node.default === true || node.isDefaultCategory === true ? { default: true } : {})
    })
  }
  return out
}

/**
 * `inLibraryAt` is a `LongString` of **epoch seconds** (measured 2026-11-16: Overgeared's row read
 * `1794910102` for 17 Nov 2026). `LibraryEntry` carries milliseconds so a screen never has to know
 * that, and a value that already looks like milliseconds is passed through rather than multiplied
 * into the year 58000.
 */
function libraryStamp(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) return null
  return value < 1_000_000_000_000 ? value * 1000 : value
}

/**
 * Translate a transport/GraphQL failure into the screen's vocabulary. The one special case is
 * D-22: a resolved-then-uninstalled source gets its own kind so the screen can say exactly one
 * sentence instead of leaking an engine stack trace.
 */
function errorOf(error: unknown, sourceUnavailable: boolean): DiscoveryResult<never> {
  const message = messageOf(error)
  // D-22: two engine signatures, one situation. The flag covers an id that is no longer in the
  // loaded list; the message check covers the same id reaching the engine anyway and coming back
  // as a bare NPE or "Missing source <id>". Left alone, that second shape reaches the user as
  // "the engine didn't understand that request", which blames the app for something they can fix.
  if (
    sourceUnavailable ||
    error instanceof EngineStaleSourceError ||
    isRemovedSourceMessage(message)
  ) {
    return failure('source_unavailable', SOURCE_REMOVED_MESSAGE)
  }
  if (error instanceof EngineTimeoutError) {
    // The loopback link is fine - the engine answered other calls. What ran out of time is the
    // engine's own fetch from the source site, so this must not claim the engine is missing.
    return failure('failed', 'The source timed out. Retry in a moment.')
  }
  if (error instanceof EngineNetworkError) {
    return failure('engine_unavailable', 'The engine is not reachable yet. Retry in a moment.')
  }
  if (/not ready/i.test(message)) {
    return failure('engine_unavailable', message)
  }
  return failure('failed', message)
}

export function createDiscoveryService(options: DiscoveryServiceOptions): DiscoveryService {
  return {
    async sources(): Promise<DiscoveryResult<readonly DiscoverySource[]>> {
      try {
        const rows = await options.withClient((client) => client.sources())
        return success(rows.map(toDiscoverySource))
      } catch (error) {
        return errorOf(error, false)
      }
    },

    async browse(request: BrowseRequest): Promise<DiscoveryResult<BrowsePage>> {
      try {
        const page = await options.withClient((client) =>
          client.fetchSourceManga({
            source: request.sourceId,
            type: request.kind,
            page: request.page,
            ...(request.query === undefined ? {} : { query: request.query }),
            ...(request.filters === undefined ? {} : { filters: request.filters })
          })
        )
        return success({
          page: request.page,
          hasNextPage: page.hasNextPage,
          mangas: page.mangas.map((manga) => ({
            id: manga.id,
            title: manga.title,
            thumbnailUrl: manga.thumbnailUrl ?? null,
            inLibrary: manga.inLibrary === true
          }))
        })
      } catch (error) {
        return errorOf(error, false)
      }
    },

    async details(mangaId: number): Promise<DiscoveryResult<MangaDetails>> {
      try {
        const result = await options.withClient((client) =>
          client.mangaWithChapters({ mangaId, fetchManga: true, fetchChapters: true })
        )
        if (!result.manga) return failure('not_found', 'That title is no longer available.')
        return success({
          manga: toManga(result.manga),
          chapters: result.chapters.map(toDiscoveryChapter)
        })
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-RDR-01/02: the page URLs for one chapter.
     *
     * The engine answers with relative paths (§5.2 of the engine notes); they are resolved here
     * so the renderer never has to guess an origin and the CSP keeps seeing loopback only.
     */
    async chapterPages(chapterId: number): Promise<DiscoveryResult<ChapterPageUrls>> {
      try {
        const result = await options.withClient(async (client) => {
          const chapter = await client.fetchChapterPages({ chapterId })
          return {
            chapterId: chapter.chapterId,
            pages: chapter.pages.map((page) => client.pageUrl(page))
          }
        })
        return success(result)
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-LIB-01: the shelf, straight from the engine's `inLibrary` rows. There is no second list
     * in the renderer, so a title read in the reader cannot leave the card showing a stale count.
     */
    async library(): Promise<DiscoveryResult<readonly LibraryEntry[]>> {
      try {
        const rows = await options.withClient((client) => client.libraryMangas())
        return success(rows.map(toLibraryEntry))
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-DET-10: the reversible half of the library — the screen answers with an Undo toast
     * (FR-UI-06), never a dialog, because adding or removing a title loses nothing.
     */
    async setLibrary(
      request: LibraryToggleRequest
    ): Promise<DiscoveryResult<LibraryToggleResult>> {
      try {
        const updated = await options.withClient((client) =>
          client.setMangaInLibrary(request.mangaId, request.inLibrary)
        )
        if (!updated) return failure('not_found', 'That title is no longer available.')
        return success(updated)
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-LIB-14: every grouping a title can actually be filed into, for the picker to offer.
     * Reduced with the same rule as a shelf row, so the picker and the tab strip cannot disagree
     * about what a category is called.
     *
     * The engine's virtual `Default` grouping is left out. Measured on v2.4.2366: it answers
     * `default: true`, and adding a title to it is accepted and then stores nothing — offering it
     * would put a checkbox in the picker that reports a filing the engine never made.
     */
    async categories(): Promise<DiscoveryResult<readonly LibraryCategory[]>> {
      try {
        const rows = await options.withClient((client) => client.libraryCategories())
        const fileable = rows.filter(
          (category) => category.default !== true && category.isDefaultCategory !== true
        )
        return success(libraryCategories(fileable))
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-LIB-14: a new grouping. The name is the only thing a reader types, so it is trimmed here
     * rather than trusted — the engine stores exactly what it is given, and a trailing space would
     * make two categories that look identical on the strip.
     */
    async createCategory(
      request: CategoryCreateRequest
    ): Promise<DiscoveryResult<CategoryCreateResult>> {
      const name = request.name.trim()
      if (name === '') return failure('failed', 'Give the category a name.')
      if (name.length > MAX_CATEGORY_NAME) {
        return failure('failed', `Keep it under ${MAX_CATEGORY_NAME} characters.`)
      }
      try {
        const created = await options.withClient((client) => client.createLibraryCategory(name))
        if (!created) return failure('failed', 'The engine did not create that category.')
        const [category] = libraryCategories([created])
        if (!category) return failure('failed', 'The engine did not create that category.')
        return success({ category })
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-LIB-14: file a title into and out of groupings. The engine answers with the title's
     * categories after the write, and that answer is what the screen adopts — a stale picker
     * therefore cannot keep claiming a state the engine refused.
     */
    async setCategories(
      request: CategoryAssignRequest
    ): Promise<DiscoveryResult<CategoryAssignResult>> {
      // Engine ids are non-negative: category **0 is real** — it is the engine's own "Default"
      // grouping, and rejecting it would silently drop the one category every profile starts with.
      const clean = (ids: readonly number[]): number[] => [
        ...new Set(ids.filter((id) => Number.isSafeInteger(id) && id >= 0))
      ]
      const add = clean(request.add)
      const remove = clean(request.remove)
      if (add.length > MAX_CATEGORY_FLIP || remove.length > MAX_CATEGORY_FLIP) {
        return failure('failed', 'That is more categories than one title can change at once.')
      }
      if (add.length === 0 && remove.length === 0) {
        return failure('failed', 'Nothing to change.')
      }
      try {
        const updated = await options.withClient((client) =>
          client.setMangaCategories({ mangaId: request.mangaId, add, remove })
        )
        if (!updated) return failure('not_found', 'That title is no longer available.')
        return success({ mangaId: updated.mangaId, categories: libraryCategories(updated.categories) })
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-LIB-14: remove a grouping. The engine takes the membership with it and leaves every title
     * on the shelf, unfiled — so this asks first (FR-UI-06) rather than offering Undo, because the
     * titles that were in it are exactly what an Undo would have to remember.
     */
    async deleteCategory(
      request: CategoryDeleteRequest
    ): Promise<DiscoveryResult<CategoryDeleteResult>> {
      if (!Number.isSafeInteger(request.categoryId) || request.categoryId < 0) {
        return failure('failed', 'That is not a category.')
      }
      try {
        const deleted = await options.withClient((client) =>
          client.deleteLibraryCategory(request.categoryId)
        )
        if (!deleted) return failure('not_found', 'That category is no longer there.')
        return success({ categoryId: request.categoryId })
      } catch (error) {
        return errorOf(error, false)
      }
    },

    /**
     * FR-LIB-06: rename and/or set the default grouping. A rename is refused when the trimmed name
     * is empty, over the limit, or already used by another grouping — two identical chips on the
     * strip are indistinguishable. The engine's returned category is what the screen adopts.
     */
    async updateCategory(
      request: CategoryUpdateRequest
    ): Promise<DiscoveryResult<CategoryUpdateResult>> {
      if (!Number.isSafeInteger(request.categoryId) || request.categoryId < 0) {
        return failure('failed', 'That is not a category.')
      }
      const hasName = request.name !== undefined
      const hasDefault = request.default !== undefined
      if (!hasName && !hasDefault) return failure('failed', 'Nothing to change.')
      if (hasDefault && typeof request.default !== 'boolean') {
        return failure('failed', 'Default must be true or false.')
      }
      const patch: { name?: string; default?: boolean } = {}
      if (hasName) {
        const name = (request.name ?? '').trim()
        if (name === '') return failure('failed', 'Give the category a name.')
        if (name.length > MAX_CATEGORY_NAME) {
          return failure('failed', `Keep it under ${MAX_CATEGORY_NAME} characters.`)
        }
        patch.name = name
      }
      if (hasDefault) patch.default = request.default
      try {
        if (patch.name !== undefined) {
          const existing = await options.withClient((client) => client.libraryCategories())
          const clash = existing.some(
            (category) =>
              category.id !== request.categoryId &&
              (category.name ?? '').trim().toLowerCase() === patch.name?.toLowerCase()
          )
          if (clash) return failure('failed', 'That name is already in use.')
        }
        const updated = await options.withClient((client) =>
          client.updateLibraryCategory(request.categoryId, patch)
        )
        if (!updated) return failure('not_found', 'That category is no longer there.')
        const [category] = libraryCategories([updated])
        if (!category) return failure('failed', 'The engine did not return that category.')
        return success({ category })
      } catch (error) {
        return errorOf(error, false)
      }
    }
  }
}
