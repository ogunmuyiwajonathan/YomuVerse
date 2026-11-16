/**
 * The library's rows and the one write that changes them (FR-LIB-01, FR-DET-10).
 *
 * The shelf is the engine's own `mangas(condition: { inLibrary: true })` — there is no second
 * list kept in the renderer. That is deliberate: the engine already owns `inLibrary`,
 * `inLibraryAt` and `unreadCount`, and a local copy would drift the moment a chapter is read.
 */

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
