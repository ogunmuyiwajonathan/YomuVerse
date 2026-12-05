/**
 * FR-DL-08: the engine's own Local source, pointed at one folder.
 *
 * Suwayomi ships a built-in Local source (`eu.kanade.tachiyomi.source.local`) that reads a
 * directory tree: each subfolder is a manga and the images inside are its chapters. The app only
 * owns the folder choice and the rescan; indexing, chapter discovery and reading stay the
 * engine's, so a local title behaves exactly like a networked one (Browse, Details, reader,
 * library, downloads).
 */

/** The package name of the engine's built-in Local source. */
export const LOCAL_SOURCE_PACKAGE = 'eu.kanade.tachiyomi.source.local'

/** What Settings shows after a folder is chosen or a rescan finishes. */
export interface LocalSourceStatus {
  /** The folder saved in settings.json, or null when none is chosen. */
  readonly dir: string | null
  /** The engine's source id once it is present in the source list. */
  readonly sourceId: string | null
  /** How many titles the engine holds for that source after the last scan. */
  readonly indexed: number
}

/** `12 titles indexed from this folder.` / `No folder chosen.` */
export function localSourceSummary(status: LocalSourceStatus): string {
  if (status.dir === null) return 'No folder chosen.'
  const count = status.indexed === 1 ? '1 title' : `${status.indexed} titles`
  return `${count} indexed from this folder.`
}

/** The last path segment, for a compact label: `C:\comics\Action` reads as `Action`. */
export function localSourceFolderName(dir: string): string {
  const parts = dir.split(/[\\/]+/).filter(Boolean)
  return parts.at(-1) ?? dir
}