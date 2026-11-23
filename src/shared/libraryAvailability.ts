/**
 * FR-LIB-11: whether a shelf row's source extension is still installed.
 *
 * The library keeps every title it was told to keep, including ones whose source has since been
 * uninstalled. Hiding them would destroy the progress and unread data the reader accumulated, so
 * the shelf marks them and refuses to open them until the extension is back.
 *
 * The signal is the engine's **loaded source list** (`discoverySources()`), not the extension
 * catalogue: a shelf row carries the engine's numeric `sourceId`, and a source only appears in the
 * loaded list while its extension is installed. Matching by extension package name would be wrong
 * — the row's id is a number like `2900023289777642714`, never a package string. The answer is
 * derived, never persisted: an extension can be reinstalled at any moment.
 */

import type { DiscoverySource } from './discovery'
import type { LibraryEntry } from './library'

/** The engine's loaded source ids — exactly the sources whose extension is still installed. */
export function loadedSourceIds(sources: readonly DiscoverySource[]): ReadonlySet<string> {
  return new Set(sources.map((source) => String(source.id)))
}

/**
 * True only when the row names a source and the engine no longer has it loaded.
 *
 * `null` means "the source list has not arrived yet" rather than "nothing is installed", so the
 * shelf shows no badge while loading — guessing from an empty list would brand every title as
 * broken for the first few frames. A row with no source id is local manga, which is never missing.
 */
export function hasMissingSource(
  entry: LibraryEntry,
  loaded: ReadonlySet<string> | null
): boolean {
  if (loaded === null || entry.sourceId === null) return false
  return !loaded.has(entry.sourceId)
}

/** How many shelf rows are currently unopenable — for a one-line notice above the grid. */
export function missingSourceCount(
  entries: readonly LibraryEntry[],
  loaded: ReadonlySet<string> | null
): number {
  if (loaded === null) return 0
  return entries.reduce((count, entry) => count + (hasMissingSource(entry, loaded) ? 1 : 0), 0)
}
