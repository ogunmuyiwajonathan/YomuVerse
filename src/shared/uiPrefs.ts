/**
 * The registry behind `settings.ui.viewPrefs` (FR-UI-04).
 *
 * A screen's layout choice — list or grid, which sort, which tab, which source — is a user
 * preference, not component state. React state dies the moment the screen unmounts, and this app
 * unmounts every screen on navigation, so "remember how I left it" has to be written down.
 *
 * Why a registry instead of one typed field per screen: the next screen to need this should add
 * one line here, not a schema migration. The cost is that `viewPrefs` is a string map on disk;
 * the registry is what makes it typed and validated at the boundary, so a hand-edited
 * `settings.json` can never put a garbage value into a screen.
 *
 * Persistence rules (SRS 2.5 / NFR-08):
 * - never `localStorage` or `sessionStorage`; the value travels through `settings:get/set`
 * - unknown keys and out-of-range values are dropped on load, so an older build can read a
 *   newer file without choking
 * - transient input (a typed search, a filter form, "show more" count) is deliberately NOT here
 */

/** Keys whose value must be one of a fixed list. */
export const VIEW_PREF_CHOICES = {
  extensionsTab: ['extensions', 'repos'],
  extensionsView: ['list', 'grid'],
  extensionsSort: ['az', 'za', 'store', 'lang'],
  browseKind: ['POPULAR', 'LATEST', 'SEARCH'],
  /**
   * Stage 4.5 (D-68): Browse has a Discover | Sources tab strip once Discover ships. Sources is the
   * default, so an unchanged or older profile lands on today's screen — a stale value is dropped by
   * `validateViewPrefs` and falls back to this entry's default.
   */
  browseTab: ['sources', 'discover'],
  browseView: ['list', 'grid'],
  /**
   * FR-BRW-03 allows either pagination style, so the choice is the user's: `pages` asks for one
   * page at a time and steps with Prev/Next, `auto` appends the next page when the list nears its
   * end and never shows a page button.
   */
  browsePaging: ['pages', 'auto'],
  /** Details lists chapters by number, so the direction is a user choice like the view mode. */
  detailsChapterSort: ['desc', 'asc'],
  /**
   * The Downloads manga page's chapter order. Same reasoning as the Details sort: reading order is
   * a layout choice, and re-picking it after every visit was the only thing missing once the list
   * gained a toggle.
   */
  downloadsChapterOrder: ['oldest', 'newest'],
  /**
   * FR-LIB-13: the shelf's sort, filter and grid size are layout choices, so they survive a
   * restart. `downloaded` is deliberately not a stored filter — the chip is inert until Stage 5
   * owns the download store, so a stale value could only ever hide the whole shelf.
   *
   * `manual` (FR-LIB-15) is the reader's own arrangement; dragging a card selects it.
   */
  librarySort: ['added', 'title', 'lastRead', 'latest', 'unread', 'manual'],
  libraryFilter: ['all', 'unread', 'completed', 'favourites'],
  libraryGridSize: ['2', '3', '4', '5', '6']
} as const satisfies Record<string, readonly string[]>

/** Keys whose value is free text, but still bounded. */
export const VIEW_PREF_FREE_TEXT = ['browseSource'] as const

/**
 * Keys whose value is a comma-separated list of engine ids (FR-LIB-15).
 *
 * The hand arrangement can hold hundreds of ids, so it cannot share the 200-character cap that
 * suits a single source id. It still gets a ceiling, and the shape is checked: digits joined by
 * commas, or nothing at all.
 */
export const VIEW_PREF_ID_LISTS = ['libraryCardOrder', 'libraryCategoryOrder'] as const

/** Roughly 600 ids: more than `LIBRARY_PAGE_SIZE`, and small enough for a settings line. */
const ID_LIST_MAX = 8000

type ChoiceKey = keyof typeof VIEW_PREF_CHOICES
type FreeTextKey = (typeof VIEW_PREF_FREE_TEXT)[number]
type IdListKey = (typeof VIEW_PREF_ID_LISTS)[number]

/** The typed shape of a preference, derived from the registry above. */
export type ViewPrefValues = { [K in ChoiceKey]: (typeof VIEW_PREF_CHOICES)[K][number] } & {
  [K in FreeTextKey]: string
} & { [K in IdListKey]: string }

export type ViewPrefKey = keyof ViewPrefValues

/** Browse's remembered tab (FR-DSC-01): `sources` is today's screen, `discover` the catalogue. */
export type BrowseTab = ViewPrefValues['browseTab']

/** Free text is bounded so a hand-edited file cannot grow without limit. */
const FREE_TEXT_MAX = 200

/** What a fresh profile resolves to. Also the fallback for a key an older file does not have. */
export const DEFAULT_VIEW_PREFS: { readonly [K in ViewPrefKey]: ViewPrefValues[K] } = {
  extensionsTab: 'extensions',
  extensionsView: 'grid',
  extensionsSort: 'az',
  browseKind: 'POPULAR',
  browseTab: 'sources',
  browseView: 'grid',
  browsePaging: 'pages',
  detailsChapterSort: 'desc',
  downloadsChapterOrder: 'oldest',
  librarySort: 'added',
  libraryFilter: 'all',
  libraryGridSize: '6',
  libraryCardOrder: '',
  libraryCategoryOrder: '',
  browseSource: ''
}

export function isViewPrefKey(key: string): key is ViewPrefKey {
  return (
    key in VIEW_PREF_CHOICES ||
    (VIEW_PREF_FREE_TEXT as readonly string[]).includes(key) ||
    (VIEW_PREF_ID_LISTS as readonly string[]).includes(key)
  )
}

/** True when `value` is acceptable for `key`. Unknown keys are never acceptable. */
export function isValidViewPref(key: string, value: unknown): boolean {
  if (typeof value !== 'string') return false
  if ((VIEW_PREF_FREE_TEXT as readonly string[]).includes(key)) {
    return value.length <= FREE_TEXT_MAX
  }
  if ((VIEW_PREF_ID_LISTS as readonly string[]).includes(key)) {
    return value.length <= ID_LIST_MAX && (value === '' || /^\d+(,\d+)*$/.test(value))
  }
  if (!isViewPrefKey(key)) return false
  const choices = (VIEW_PREF_CHOICES as Record<string, readonly string[]>)[key]
  return choices?.includes(value) === true
}

/**
 * Validate the stored map into something a screen can trust.
 *
 * Bad entries are dropped individually rather than resetting the whole map: one stale key from an
 * older build must not forget the other four preferences.
 */
export function validateViewPrefs(input: unknown): Record<string, string> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {}
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (isValidViewPref(key, value)) out[key] = value as string
  }
  return out
}
