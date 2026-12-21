/**
 * Stage 2 discovery contract — shared by the engine client (main), the IPC bridge and the
 * renderer (FR-EXT, FR-BRW, FR-DET, FR-NSFW, FR-COM).
 *
 * Pure data and pure helpers only: no Node, no DOM, no engine calls. Everything here can be
 * unit-tested and can cross the context bridge unchanged (SYS-07).
 *
 * The engine's own three-state `ContentWarning` is the only adult signal the app is allowed to
 * use (D-17 / FR-NSFW-03). There is deliberately **no per-manga rating** in this file: the
 * engine does not provide one, and inventing one would misrepresent the source.
 */

/**
 * Only a type, so the pair with `library.ts` (which imports `MangaStatus` from here) is erased at
 * build time and never becomes a runtime cycle (SYS-07).
 */
import type { LibraryCategory } from './library'

export type ContentWarning = 'SAFE' | 'MIXED' | 'NSFW'

export type MangaStatus =
  | 'UNKNOWN'
  | 'ONGOING'
  | 'COMPLETED'
  | 'LICENSED'
  | 'PUBLISHING_FINISHED'
  | 'CANCELLED'
  | 'ON_HIATUS'

// ---------------------------------------------------------------------------
// API results
// ---------------------------------------------------------------------------

/**
 * A failure the screen can act on. IPC cannot preserve custom Error classes, so every engine
 * call answers with this union instead of throwing across the bridge.
 */
export type DiscoveryFailureKind =
  /** FR-BRW-08 / D-24: the source id is no longer in the engine's loaded list. */
  | 'source_unavailable'
  | 'not_found'
  | 'engine_unavailable'
  | 'failed'

export interface DiscoveryFailure {
  readonly kind: DiscoveryFailureKind
  readonly message: string
}

export type DiscoveryResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: DiscoveryFailure }

export function failure(kind: DiscoveryFailureKind, message: string): {
  ok: false
  error: DiscoveryFailure
} {
  return { ok: false, error: { kind, message } }
}

export function success<T>(data: T): { ok: true; data: T } {
  return { ok: true, data }
}

/** What a screen says when a source id outlived its extension (FR-BRW-08, D-22). */
export const SOURCE_REMOVED_MESSAGE = 'This source is no longer installed.'

/**
 * The engine's two ways of saying "that source id is not loaded" (D-22). Neither is typed, so the
 * text is the only signal:
 *
 *  - a bare `NullPointerException` out of `getSourceOrNull(id)!!`, with no message of its own;
 *  - `Missing source <id>` from a resolver that looks the id up itself — captured live from
 *    `discoveryDetails` after its extension was uninstalled.
 *
 * Both arrive as ordinary GraphQL errors. Left alone they reach the user as "the engine didn't
 * understand that request", which blames the app for something the user can fix.
 */
export function isRemovedSourceMessage(message: string): boolean {
  return /Missing source\b/i.test(message) || /NullPointerException|\bNPE\b/i.test(message)
}

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

/** A loaded `SourceType`. One extension can expose dozens of these (D-16). */
export interface DiscoverySource {
  readonly id: string
  readonly name: string
  readonly displayName: string
  readonly lang: string
  readonly iconUrl: string | null
  /** The source site's own address, used to resolve the relative links extensions return. */
  readonly homeUrl: string | null
  readonly contentWarning: ContentWarning
  readonly supportsLatest: boolean
  readonly extension: {
    readonly pkgName: string
    readonly name: string
    readonly lang: string
  }
  /** FR-BRW-04: the source's own filter controls, already position-mapped. */
  readonly filters: readonly SourceFilter[]
}

/** A source grouped under the extension that provides it (FR-BRW-01). */
export interface SourceGroup {
  readonly pkgName: string
  readonly name: string
  readonly lang: string
  readonly sources: readonly DiscoverySource[]
}

// ---------------------------------------------------------------------------
// Extensions + repositories
// ---------------------------------------------------------------------------

export interface DiscoveryExtension {
  readonly pkgName: string
  readonly name: string
  readonly lang: string
  readonly versionName: string
  readonly isInstalled: boolean
  readonly hasUpdate: boolean
  readonly isObsolete: boolean
  readonly contentWarning: ContentWarning
  readonly iconUrl: string | null
  readonly storeIndexUrl: string | null
  readonly storeName: string | null
}

export interface DiscoveryStore {
  readonly indexUrl: string
  readonly name: string
  readonly extensionCount: number
}

export interface ExtensionInventory {
  readonly extensions: readonly DiscoveryExtension[]
  readonly stores: readonly DiscoveryStore[]
}

export type ExtensionAction = 'install' | 'update' | 'uninstall'

export interface ExtensionActionRequest {
  readonly pkgName: string
  readonly action: ExtensionAction
}

// ---------------------------------------------------------------------------
// Browse
// ---------------------------------------------------------------------------

export type BrowseKind = 'POPULAR' | 'LATEST' | 'SEARCH'

/** A browse row. Only fields the engine really provides — no ratings, no view counts. */
export interface BrowseManga {
  readonly id: number
  readonly title: string
  readonly thumbnailUrl: string | null
  readonly inLibrary: boolean
}

export interface BrowsePage {
  readonly page: number
  readonly hasNextPage: boolean
  readonly mangas: readonly BrowseManga[]
}

export interface BrowseRequest {
  readonly sourceId: string
  readonly kind: BrowseKind
  readonly page: number
  readonly query?: string
  readonly filters?: readonly FilterChange[]
}

/**
 * The page that follows `result` in auto mode, or `undefined` when the list has reached its end.
 *
 * A failed page ends the chain too: the failure is shown at the end of the list with its own
 * Retry, and asking again on the user's behalf would only hide the reason it stopped.
 */
export function nextBrowsePage(result: DiscoveryResult<BrowsePage> | undefined): number | undefined {
  if (result === undefined || !result.ok) return undefined
  return result.data.hasNextPage ? result.data.page + 1 : undefined
}

// ---------------------------------------------------------------------------
// Source filters (FR-BRW-04)
// ---------------------------------------------------------------------------

export type TriState = 'IGNORE' | 'INCLUDE' | 'EXCLUDE'

export interface SortSelection {
  readonly index: number
  readonly ascending: boolean
}

export type SourceFilter =
  | { readonly kind: 'checkbox'; readonly position: number; readonly name: string; readonly default: boolean }
  | {
      readonly kind: 'select'
      readonly position: number
      readonly name: string
      readonly default: number
      readonly values: readonly string[]
    }
  | { readonly kind: 'text'; readonly position: number; readonly name: string; readonly default: string }
  | {
      readonly kind: 'sort'
      readonly position: number
      readonly name: string
      readonly default: SortSelection | null
      readonly values: readonly string[]
    }
  | {
      readonly kind: 'tristate'
      readonly position: number
      readonly name: string
      readonly default: TriState
    }
  | { readonly kind: 'header'; readonly position: number; readonly name: string }
  | { readonly kind: 'separator'; readonly position: number; readonly name: string }
  | {
      readonly kind: 'group'
      readonly position: number
      readonly name: string
      readonly children: readonly SourceFilter[]
    }

/** One element of the engine's `filters: [FilterChangeInput!]` list. */
export interface FilterChange {
  readonly position: number
  readonly checkBoxState?: boolean
  readonly selectState?: number
  readonly textState?: string
  readonly triState?: TriState
  readonly sortState?: SortSelection | null
  readonly groupChange?: FilterChange
}

/**
 * A filter value, keyed by its dotted path (`"4"`, `"4.1"`), so a group child never collides
 * with a top-level filter. Values are primitives so the map survives structured cloning.
 */
export type FilterValue = boolean | number | string | SortSelection | null

export type FilterValues = Readonly<Record<string, FilterValue>>

const FILTER_CONTROL_KINDS = new Set(['checkbox', 'select', 'text', 'sort', 'tristate'])

/** Every control's initial value, including nested group children. */
export function initialFilterValues(filters: readonly SourceFilter[]): FilterValues {
  const values: Record<string, FilterValue> = {}
  const walk = (list: readonly SourceFilter[], prefix: string): void => {
    for (const filter of list) {
      const key = prefix === '' ? String(filter.position) : `${prefix}.${filter.position}`
      if (filter.kind === 'group') {
        walk(filter.children, key)
      } else if ('default' in filter) {
        values[key] = filter.default
      }
    }
  }
  walk(filters, '')
  return values
}

function changeFor(
  filter: Extract<SourceFilter, { kind: 'checkbox' | 'select' | 'text' | 'sort' | 'tristate' }>,
  value: FilterValue | undefined
): FilterChange {
  switch (filter.kind) {
    case 'checkbox':
      return { position: filter.position, checkBoxState: typeof value === 'boolean' ? value : filter.default }
    case 'select':
      return { position: filter.position, selectState: typeof value === 'number' ? value : filter.default }
    case 'text':
      return { position: filter.position, textState: typeof value === 'string' ? value : filter.default }
    case 'tristate':
      return {
        position: filter.position,
        triState:
          value === 'INCLUDE' || value === 'EXCLUDE' || value === 'IGNORE' ? value : filter.default
      }
    case 'sort': {
      const selection =
        typeof value === 'object' && value !== null && 'index' in value
          ? (value as SortSelection)
          : filter.default
      return { position: filter.position, sortState: selection }
    }
  }
}

/**
 * How many filters the user has actually set.
 *
 * `buildFilterChanges` answers "what does the engine need", which includes every control at its
 * default - Asura alone declares five, so the raw length is always 5 and a badge built from it
 * says nothing. This counts only the controls whose stored value differs from their declared
 * default, which is what "3 filters applied" should mean.
 */
export function countActiveFilters(
  filters: readonly SourceFilter[],
  values: FilterValues
): number {
  let count = 0
  const changed = (filter: SourceFilter, value: FilterValue | undefined): boolean => {
    if (value === undefined) return false
    const fallback = 'default' in filter ? filter.default : undefined
    if (fallback === undefined) return true
    return JSON.stringify(fallback) !== JSON.stringify(value)
  }

  for (const filter of filters) {
    if (filter.kind === 'group') {
      for (const child of filter.children) {
        if (!FILTER_CONTROL_KINDS.has(child.kind)) continue
        if (changed(child, values[`${filter.position}.${child.position}`])) count += 1
      }
      continue
    }
    if (!FILTER_CONTROL_KINDS.has(filter.kind)) continue
    if (changed(filter, values[String(filter.position)])) count += 1
  }
  return count
}

/**
 * Convert the controls' state into the engine's list.
 *
 * POPULAR and LATEST ignore filters entirely (engine notes §5.5), so this only matters for
 * SEARCH. It is still a pure function with its own tests: a wrong `position` silently changes
 * which source filter the engine applies, which is worse than an error.
 */
export function buildFilterChanges(
  filters: readonly SourceFilter[],
  values: FilterValues
): FilterChange[] {
  const changes: FilterChange[] = []
  for (const filter of filters) {
    const key = String(filter.position)
    if (filter.kind === 'group') {
      const children: FilterChange[] = []
      for (const child of filter.children) {
        if (!FILTER_CONTROL_KINDS.has(child.kind)) continue
        const control = child as Extract<SourceFilter, { kind: 'checkbox' | 'select' | 'text' | 'sort' | 'tristate' }>
        const value = values[`${key}.${child.position}`]
        // Only send a child the user actually touched; an untouched group must stay untouched.
        if (value === undefined) continue
        children.push(changeFor(control, value))
      }
      if (children.length > 0) {
        for (const groupChange of children) changes.push({ position: filter.position, groupChange })
      }
      continue
    }
    if (!FILTER_CONTROL_KINDS.has(filter.kind)) continue
    changes.push(changeFor(filter as Extract<SourceFilter, { kind: 'checkbox' | 'select' | 'text' | 'sort' | 'tristate' }>, values[key]))
  }
  return changes
}

/** Which control kinds carry state — used by the panel to know what to render. */
export function isFilterControl(filter: SourceFilter): boolean {
  return filter.kind !== 'header' && filter.kind !== 'separator'
}

// ---------------------------------------------------------------------------
// Manga + chapters (FR-DET)
// ---------------------------------------------------------------------------

export interface DiscoveryChapter {
  readonly id: number
  readonly name: string
  readonly chapterNumber: number | null
  readonly isRead: boolean
  readonly isDownloaded: boolean
  readonly isBookmarked: boolean
  readonly uploadDate: number | null
  readonly scanlator: string | null
  readonly pageCount: number
  readonly lastPageRead: number
}

export interface DiscoveryManga {
  readonly id: number
  readonly title: string
  readonly thumbnailUrl: string | null
  readonly description: string | null
  readonly author: string | null
  readonly artist: string | null
  readonly status: MangaStatus
  readonly genre: readonly string[]
  readonly inLibrary: boolean
  readonly unreadCount: number
  /**
   * FR-LIB-14: the engine groupings this title is filed under, in engine order. Empty for a title
   * that is not on the shelf and for one filed nowhere, which is most of them.
   */
  readonly categories: readonly LibraryCategory[]
  readonly source: {
    readonly id: string
    readonly name: string
    readonly displayName: string
    readonly lang: string
    readonly contentWarning: ContentWarning
    readonly homeUrl: string | null
  } | null
}

export interface MangaDetails {
  readonly manga: DiscoveryManga
  readonly chapters: readonly DiscoveryChapter[]
  /**
   * True when this answer came from the local details cache (offline or engine/source failure)
   * instead of a live source fetch (owner, 2026-12-21). Only downloaded titles are cached.
   */
  readonly cached?: boolean
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * A source's own website, if it is safe to hand to the system browser.
 *
 * The Details SOURCE row offers it as "read this on the site". Only an absolute http(s) address
 * qualifies — the one scheme NFR-07 lets the app open externally. Anything else (`file:`,
 * `javascript:`, `ftp:`, a relative path, or no home page at all) becomes null, and the row stays
 * plain text: a source without a usable site simply has no link. Extension data is untrusted, so
 * the scheme is checked rather than merely whether the value parses.
 */
export function externalSiteUrl(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null
  return isHttpUrl(value) ? value : null
}

/** Oldest-first or newest-first; both keep numbered chapters ordered by their number. */
export type ChapterSortDirection = 'asc' | 'desc'

/** A run of chapter numbers the source does not list, e.g. `{ from: 14, to: 16 }`. */
export interface ChapterGap {
  readonly from: number
  readonly to: number
}

/**
 * Chapter order for the Details list.
 *
 * The engine returns chapters newest-first, but a chapter's `chapterNumber` is the only thing a
 * reader actually navigates by, and sources number chapters inconsistently - some send `12.5`
 * for a bonus, some send `null`. So: numbered chapters sort numerically, `null` and non-finite
 * numbers go last in both directions (a special is not "chapter 0"), and two chapters with the
 * same number fall back to the newer upload first so the order is stable.
 */
export function sortChapters(
  chapters: readonly DiscoveryChapter[],
  direction: ChapterSortDirection
): DiscoveryChapter[] {
  const sign = direction === 'asc' ? 1 : -1
  const numbered = (chapter: DiscoveryChapter): number | null =>
    chapter.chapterNumber !== null && Number.isFinite(chapter.chapterNumber)
      ? chapter.chapterNumber
      : null
  return [...chapters].sort((a, b) => {
    const an = numbered(a)
    const bn = numbered(b)
    if (an === null && bn === null) return (b.uploadDate ?? 0) - (a.uploadDate ?? 0)
    if (an === null) return 1
    if (bn === null) return -1
    if (an !== bn) return (an - bn) * sign
    return (b.uploadDate ?? 0) - (a.uploadDate ?? 0)
  })
}

/**
 * Gaps in the numbered sequence, so a title that silently lost chapters 14-16 can say so.
 *
 * Only whole numbers between the lowest and highest listed chapter count — a fractional chapter
 * (12.5) is a bonus, not evidence that 12 and 13 are present, and a missing `chapterNumber`
 * cannot be placed in the sequence at all.
 */
export function missingChapterRanges(chapters: readonly DiscoveryChapter[]): ChapterGap[] {
  const numbers = [
    ...new Set(
      chapters
        .map((chapter) => chapter.chapterNumber)
        .filter((n): n is number => n !== null && Number.isInteger(n) && n >= 0)
    )
  ].sort((a, b) => a - b)

  const gaps: ChapterGap[] = []
  for (let i = 1; i < numbers.length; i += 1) {
    const previous = numbers[i - 1]
    const current = numbers[i]
    if (previous === undefined || current === undefined) continue
    if (current - previous > 1) gaps.push({ from: previous + 1, to: current - 1 })
  }
  return gaps
}

/** `12`, or `14–16` when a whole run is missing. */
export function formatChapterGap(gap: ChapterGap): string {
  return gap.from === gap.to ? String(gap.from) : `${gap.from}–${gap.to}`
}

export interface ChapterReadRequest {
  readonly chapterId: number
  readonly isRead: boolean
}

// ---------------------------------------------------------------------------
// Adult-content rules (FR-NSFW-01, D-17)
// ---------------------------------------------------------------------------

/**
 * While adult content is off, `NSFW` is hidden everywhere and `MIXED` stays visible with a
 * badge + a one-time notice. `SAFE` always shows.
 */
export function isVisibleUnderAdult(
  warning: ContentWarning,
  showAdultContent: boolean
): boolean {
  return warning !== 'NSFW' || showAdultContent
}

/** `MIXED` needs the badge more than `SAFE` does; `NSFW` is hidden until enabled. */
export function needsWarningBadge(warning: ContentWarning): boolean {
  return warning !== 'SAFE'
}

export function isAdultLocked(warning: ContentWarning, showAdultContent: boolean): boolean {
  return warning === 'NSFW' && !showAdultContent
}

// ---------------------------------------------------------------------------
// Language filter (FR-EXT-01, FR-BRW-01)
// ---------------------------------------------------------------------------

/** The language filter defaults to English, not to "all" (FR-EXT-01, FR-BRW-01). */
export const DEFAULT_LANGUAGE = 'en'
export const ALL_LANGUAGES = 'all'

/**
 * An extension or source whose engine `lang` is `all` is multi-language: its per-language
 * sources carry the real language. Treat `all` as matching every filter so a multilingual
 * extension is never invisible.
 */
export function matchesLanguage(lang: string, selected: string): boolean {
  if (selected === ALL_LANGUAGES) return true
  const normalised = lang.trim().toLowerCase()
  return normalised === selected.toLowerCase() || normalised === ALL_LANGUAGES
}

/** Distinct, sorted language codes for a filter dropdown. Always includes English + all. */
export function languageOptions(values: readonly string[]): string[] {
  const seen = new Set<string>([DEFAULT_LANGUAGE, ALL_LANGUAGES])
  for (const value of values) {
    const lang = value.trim().toLowerCase()
    if (lang !== '') seen.add(lang)
  }
  return [...seen].sort((a, b) => {
    if (a === ALL_LANGUAGES) return 1
    if (b === ALL_LANGUAGES) return -1
    if (a === DEFAULT_LANGUAGE) return -1
    if (b === DEFAULT_LANGUAGE) return 1
    return a.localeCompare(b)
  })
}

// ---------------------------------------------------------------------------
// Grouping + de-duplication
// ---------------------------------------------------------------------------

/** One installed extension exposes many per-language source rows; group them (D-16). */
export function groupSourcesByExtension(
  sources: readonly DiscoverySource[]
): SourceGroup[] {
  const groups = new Map<string, { pkgName: string; name: string; lang: string; sources: DiscoverySource[] }>()
  for (const source of sources) {
    const existing = groups.get(source.extension.pkgName)
    if (existing) {
      existing.sources.push(source)
      continue
    }
    groups.set(source.extension.pkgName, {
      pkgName: source.extension.pkgName,
      name: source.extension.name,
      lang: source.extension.lang,
      sources: [source]
    })
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      sources: [...group.sources].sort((a, b) => a.lang.localeCompare(b.lang))
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The store URL YomuVerse was seeded with (`index.min.json`) is a deprecation stub in at least
 * one major repo (D-59). The UI uses this only to *warn*; it never rewrites the URL before
 * handing it to the engine (FR-EXT-04a).
 */
export function looksLikeStubIndex(indexUrl: string): boolean {
  return /\/index\.min\.json(?:[?#].*)?$/i.test(indexUrl)
}

/** A repo URL's host, for the untrusted-code dialog. Never used as validation. */
export function repoHost(indexUrl: string): string {
  try {
    return new URL(indexUrl).host
  } catch {
    return indexUrl
  }
}
