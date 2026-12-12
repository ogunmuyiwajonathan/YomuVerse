/**
 * The library's rows and the one write that changes them (FR-LIB-01, FR-DET-10).
 *
 * The shelf is the engine's own `mangas(condition: { inLibrary: true })` — there is no second
 * list kept in the renderer. That is deliberate: the engine already owns `inLibrary`,
 * `inLibraryAt` and `unreadCount`, and a local copy would drift the moment a chapter is read.
 */

import type { MangaStatus } from './discovery'

/**
 * A shelf grouping as the engine already holds it (FR-LIB-14). FR-LIB-14 only reads these — the
 * Library's tabs are the engine's own categories, never a second list kept in the renderer.
 */
export interface LibraryCategory {
  readonly id: number
  readonly name: string
  /** FR-LIB-06: the engine's default grouping for new additions; undefined on shelf-row nodes. */
  readonly default?: boolean
}

/** One title on the shelf, already reduced to what a card prints. */
export interface LibraryEntry {
  /** The engine's numeric manga id — the `/manga/:id` route takes exactly this. */
  readonly id: number
  readonly title: string
  readonly thumbnailUrl: string | null
  /** The engine's unread count; 0 means no badge. */
  readonly unreadCount: number
  readonly sourceId: string | null
  readonly sourceName: string | null
  /**
   * The source's own series state (`COMPLETED` only when it says so, never inferred from how much
   * the reader has read). FR-LIB-13's Completed filter reads exactly this.
   */
  readonly status: MangaStatus
  /**
   * When the title was added to the shelf, in epoch milliseconds, or null when the engine did not
   * say. FR-LIB-13's "Date added" sort needs this on the row: the query's order is not enough once
   * the user picks a different sort and switches back. The engine stores seconds; the service
   * converts, so every screen sees one unit.
   */
  readonly inLibraryAt: number | null
  /**
   * The engine categories this title is filed under (FR-LIB-14), in engine order. Most titles have
   * none — the engine only files a title when the reader does — so an empty list is normal and is
   * what keeps the Library's tab strip hidden until there is something to tab between.
   */
  readonly categories: readonly LibraryCategory[]
  /**
   * FR-LIB-16: the newest chapter number the source lists (uploaded, else fetched), or null
   * when the engine has not fetched any chapters yet. The latest-chapter sort reads this.
   */
  readonly latestChapterNumber: number | null
}

/**
 * FR-LIB-17: one bookmarked chapter on the shelf, reduced to what its card prints. The bookmark
 * itself is the engine's per-chapter flag (FR-RDR-56, toggled in the reader); this row is only
 * the projection the Library renders to jump back into that chapter.
 */
export interface BookmarkedChapter {
  readonly chapterId: number
  readonly chapterName: string
  readonly chapterNumber: number | null
  readonly pageCount: number
  readonly mangaId: number
  readonly mangaTitle: string
  readonly thumbnailUrl: string | null
  readonly sourceId: string | null
  /** When the chapter was last opened (engine `lastReadAt`), or null when never opened. */
  readonly lastReadAt: string | null
}

/** What `librarySet` takes: the id and the state it should end in. */
export interface LibraryToggleRequest {
  readonly mangaId: number
  readonly inLibrary: boolean
}

/** What the engine confirmed, so the screen never has to guess which state it landed in. */
export interface LibraryToggleResult {
  readonly mangaId: number
  readonly inLibrary: boolean
}

/**
 * FR-LIB-14: filing one title into categories.
 *
 * The engine's `UpdateMangaCategoriesPatchInput` is a pair of set operations — `addToCategories`
 * and `removeFromCategories`, both idempotent — so the renderer sends the difference it wants rather
 * than a replacement list. `clearCategories` is deliberately never sent: a bug in a diff would then
 * empty every grouping a title has instead of doing nothing.
 */
export interface CategoryAssignRequest {
  readonly mangaId: number
  readonly add: readonly number[]
  readonly remove: readonly number[]
}

/** The title's categories after the write, in engine order — the authority the screen adopts. */
export interface CategoryAssignResult {
  readonly mangaId: number
  readonly categories: readonly LibraryCategory[]
}

/** A new grouping. The engine trims nothing, so the service trims before it writes. */
export interface CategoryCreateRequest {
  readonly name: string
}

export interface CategoryCreateResult {
  readonly category: LibraryCategory
}

/**
 * Deleting a grouping. The titles inside it stay on the shelf and become unfiled — the engine
 * drops the membership, not the manga — so this is permanent only for the grouping itself, which is
 * still enough to ask first.
 */
export interface CategoryDeleteRequest {
  readonly categoryId: number
}

export interface CategoryDeleteResult {
  readonly categoryId: number
}

/** What `categoriesSet` writes at most in one call; longer than any shelf would ever need. */
export const MAX_CATEGORY_FLIP = 64

/** Date added, newest first, is the engine's `IN_LIBRARY_AT DESC` order. */
export const LIBRARY_PAGE_SIZE = 500

/**
 * `12 titles` / `1 title` / `No titles yet`.
 *
 * The shelf header says how much is on it; a bare number reads like an error code.
 */
export function libraryCountLabel(count: number): string {
  if (count <= 0) return 'No titles yet'
  return count === 1 ? '1 title' : `${count} titles`
}

/**
 * The action-only label, for controls that show state another way — an icon button with
 * `aria-pressed`, where "In library" would name the state twice and never say what a click does.
 */
export function libraryActionLabel(inLibrary: boolean): string {
  return inLibrary ? 'Remove from library' : 'Add to library'
}

/**
 * One label for the Details toggle. The action and the state are different sentences:
 * "Add to library" is what the click will do, "In library" is where the title already is.
 */
export function libraryToggleLabel(inLibrary: boolean): string {
  return inLibrary ? 'In library' : 'Add to library'
}
