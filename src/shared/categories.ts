/**
 * The Library's category tabs (FR-LIB-14).
 *
 * The categories are the engine's own groupings — the shelf query already answers them per title,
 * so a tab strip with counts costs no second request and no local copy of the catalogue. This
 * module only decides what the strip says and what a tab shows.
 *
 * Tab **order** is stored locally, and that is a deliberate limitation rather than an oversight:
 * the engine's `UpdateCategoryPatchInput` accepts `name`, `default`, `includeInUpdate` and
 * `includeInDownload` — but **no `order`**, and there is no separate reorder mutation. A drag here
 * therefore cannot be saved engine-side, and pretending otherwise (calling `updateCategory` with an
 * ignored field) would look like it worked while silently resetting. So the arrangement lives in
 * `uiPrefs.libraryCategoryOrder`, exactly like the shelf's own card order, and the engine's idea of
 * the order is what a fresh profile and a second device see.
 */

import type { LibraryCategory, LibraryEntry } from './library'
import { formatCardOrder, moveItem, parseCardOrder } from './libraryOrder'

/** Which tab the grid is showing. `all` is always first and is never reordered. */
export type CategoryTabId = 'all' | number

export interface CategoryTab {
  readonly id: CategoryTabId
  readonly label: string
  /** Titles carrying this category — the number the tab prints. */
  readonly count: number
}

/** A tab strip with only `All` is a label, not a choice; below two the screen hides it. */
export const MIN_CATEGORY_TABS = 2

/**
 * The categories the shelf actually uses, distinct by id.
 *
 * Order: the reader's own arrangement first (ids it names, in that order), then the rest in the
 * order the shelf arrived in — that is date added, so a new category appears at the end and never
 * inside an arrangement the reader built.
 */
export function shelfCategories(
  shelf: readonly LibraryEntry[],
  order: readonly number[] = []
): LibraryCategory[] {
  const byId = new Map<number, LibraryCategory>()
  const seen: number[] = []
  for (const entry of shelf) {
    for (const category of entry.categories) {
      if (byId.has(category.id)) continue
      byId.set(category.id, category)
      seen.push(category.id)
    }
  }

  const arranged: LibraryCategory[] = []
  const placed = new Set<number>()
  for (const id of order) {
    const category = byId.get(id)
    if (category === undefined || placed.has(id)) continue
    placed.add(id)
    arranged.push(category)
  }
  for (const id of seen) {
    if (placed.has(id)) continue
    const category = byId.get(id)
    if (category !== undefined) arranged.push(category)
  }
  return arranged
}

/**
 * The strip: `All` with the shelf size, then one chip per category with the number of titles in
 * it. `All` counts every title, including the ones filed nowhere.
 */
export function categoryTabs(
  shelf: readonly LibraryEntry[],
  order: readonly number[] = []
): CategoryTab[] {
  const counts = new Map<number, number>()
  for (const entry of shelf) {
    for (const category of entry.categories) {
      counts.set(category.id, (counts.get(category.id) ?? 0) + 1)
    }
  }
  const tabs: CategoryTab[] = [{ id: 'all', label: 'All', count: shelf.length }]
  for (const category of shelfCategories(shelf, order)) {
    tabs.push({ id: category.id, label: category.name, count: counts.get(category.id) ?? 0 })
  }
  return tabs
}

/** One shelf as the Categories screen lists it. */
export interface CategoryShelfRow {
  readonly id: number
  readonly name: string
  /** Titles filed under it — read off the shelf, so a title filed twice is still one title. */
  readonly count: number
  /** FR-LIB-06: the engine's default grouping for new additions. */
  readonly default?: boolean
}

/** `3 titles`, `1 title`, and the honest wording for a shelf nothing is filed under. */
export function shelfCountLabel(count: number): string {
  if (count === 0) return 'No titles yet'
  return count === 1 ? '1 title' : `${count} titles`
}

/**
 * The shelves the **Categories screen** manages (FR-LIB-06), in the strip's own order.
 *
 * This is deliberately not `categoryTabs()` with `All` dropped: the strip is built from the shelf
 * rows, so a category with nothing filed under it cannot appear there. The management screen has
 * to show those too — an empty shelf is exactly the one the reader wants to delete or fill — so it
 * starts from `categoriesList()` and joins the counts from the shelf.
 */
export function categoryShelfRows(
  categories: readonly LibraryCategory[],
  shelf: readonly LibraryEntry[],
  order: readonly number[] = []
): CategoryShelfRow[] {
  const counts = new Map<number, number>()
  for (const entry of shelf) {
    for (const category of entry.categories) {
      counts.set(category.id, (counts.get(category.id) ?? 0) + 1)
    }
  }
  const byId = new Map(categories.map((category) => [category.id, category]))
  return normalizeCategoryOrder(order, categories).map((id) => {
    const category = byId.get(id)
    return {
      id,
      name: category?.name ?? 'Category',
      count: counts.get(id) ?? 0,
      ...(category?.default === true ? { default: true } : {})
    }
  })
}

/** The rows a tab shows. `all` is the shelf unchanged — an unfiled title belongs to no other tab. */
export function shelfForCategory(
  shelf: readonly LibraryEntry[],
  selected: CategoryTabId
): LibraryEntry[] {
  if (selected === 'all') return [...shelf]
  return shelf.filter((entry) => entry.categories.some((category) => category.id === selected))
}

/**
 * Resolve a stored or clicked selection against the categories that exist right now.
 *
 * A category the engine no longer has would otherwise leave the grid empty with no chip pressed,
 * which reads as a broken shelf rather than a removed grouping. The fallback is `All`.
 */
export function resolveCategory(
  selected: CategoryTabId,
  categories: readonly LibraryCategory[]
): CategoryTabId {
  if (selected === 'all') return 'all'
  return categories.some((category) => category.id === selected) ? selected : 'all'
}

/** The stored `uiPrefs` string, parsed with the same rules as the shelf's card order. */
export function parseCategoryOrder(raw: string | null | undefined): number[] {
  return parseCardOrder(raw)
}

export function formatCategoryOrder(order: readonly number[]): string {
  return formatCardOrder(order)
}

/** The stored order with categories that no longer exist dropped and new ones appended. */
export function normalizeCategoryOrder(
  order: readonly number[],
  categories: readonly LibraryCategory[]
): number[] {
  const present = new Set(categories.map((category) => category.id))
  const kept: number[] = []
  const seen = new Set<number>()
  for (const id of order) {
    if (!present.has(id) || seen.has(id)) continue
    seen.add(id)
    kept.push(id)
  }
  for (const category of categories) {
    if (seen.has(category.id)) continue
    seen.add(category.id)
    kept.push(category.id)
  }
  return kept
}

/** The whole category order with the tab at `from` moved to `to`. */
export function moveCategoryTab(
  order: readonly number[],
  categories: readonly LibraryCategory[],
  from: number,
  to: number
): number[] {
  return moveItem(normalizeCategoryOrder(order, categories), from, to)
}

/** Directions a single row of tabs can travel. */
export type TabMove = 'left' | 'right' | 'top' | 'end'

/** The longest name the picker accepts; the engine stores whatever it is given. */
export const MAX_CATEGORY_NAME = 64

/** FR-LIB-06: rename and/or mark a grouping the default for new additions. */
export interface CategoryUpdateRequest {
  readonly categoryId: number
  readonly name?: string
  readonly default?: boolean
}

export interface CategoryUpdateResult {
  readonly category: LibraryCategory
}

/**
 * The `add` / `remove` pair that turns `current` into `next`.
 *
 * Set arithmetic, not a replacement list: the engine's patch is two idempotent set operations and
 * has no "these are now all my categories" form that would be safe to send from a screen holding a
 * snapshot. Ids are sorted so the same edit always produces the same request.
 */
export function categoryDiff(
  current: readonly number[],
  next: readonly number[]
): { add: number[]; remove: number[] } {
  const before = new Set(current)
  const after = new Set(next)
  const add = [...after].filter((id) => !before.has(id)).sort((a, b) => a - b)
  const remove = [...before].filter((id) => !after.has(id)).sort((a, b) => a - b)
  return { add, remove }
}

/**
 * Whether two id lists name the same set, ignoring order and duplicates.
 *
 * The renderer uses it to compare what it asked the engine for with the categories the engine
 * answered with: the engine can accept a patch and store nothing (its virtual `Default` grouping
 * does exactly that), and a toast must not claim a filing that did not happen.
 */
export function sameCategorySet(a: readonly number[], b: readonly number[]): boolean {
  const left = new Set(a)
  const right = new Set(b)
  if (left.size !== right.size) return false
  for (const id of left) if (!right.has(id)) return false
  return true
}

/**
 * Why a typed name cannot be a category, or null when it can.
 *
 * A blank chip is indistinguishable from a rendering bug, so the picker refuses before it writes
 * and says which rule it broke rather than disabling its own button with no explanation.
 */
export function categoryNameError(raw: string): string | null {
  const name = raw.trim()
  if (name === '') return 'Give the category a name.'
  if (name.length > MAX_CATEGORY_NAME) return `Keep it under ${MAX_CATEGORY_NAME} characters.`
  return null
}

/**
 * Whether the typed name is already taken, or null when it is free.
 *
 * The engine does not enforce this: it will happily store two categories with the same name, and
 * the Library strip then draws two chips a reader cannot tell apart. Case and surrounding space
 * are ignored, because "Reading" and " reading " look like the same shelf. Renaming a category to
 * its own name is not a conflict — only *another* shelf with that name is.
 */
export function categoryNameConflict(
  raw: string,
  names: readonly string[],
  ownName?: string
): string | null {
  const name = raw.trim().toLowerCase()
  if (name === '') return null
  const own = ownName?.trim().toLowerCase()
  const taken = names.some((existing) => {
    const other = existing.trim().toLowerCase()
    return other === name && other !== own
  })
  return taken ? 'That name is already in use.' : null
}

/** Where a tab move lands, or null at the edge — a disabled menu item, not a silent no-op. */
export function tabMoveTarget(index: number, count: number, move: TabMove): number | null {
  if (!Number.isInteger(index) || index < 0 || index >= count) return null
  switch (move) {
    case 'top':
      return index > 0 ? 0 : null
    case 'end':
      return index < count - 1 ? count - 1 : null
    case 'left':
      return index > 0 ? index - 1 : null
    case 'right':
      return index < count - 1 ? index + 1 : null
    default:
      return null
  }
}
