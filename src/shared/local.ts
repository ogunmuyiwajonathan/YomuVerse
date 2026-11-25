/**
 * FR-DL-05: Suwayomi has no local source, so a dropped comic archive is unpacked by the app and
 * read here. These shapes travel across the preload bridge, so they live in `shared` rather than
 * next to the main-process unpacker.
 */

export interface LocalArchive {
  readonly id: string
  readonly name: string
  readonly pages: readonly string[]
}

/** A drop either opens an archive or says why it could not; the toast shows the reason. */
export type LocalArchiveResult =
  | { readonly ok: true; readonly archive: LocalArchive }
  | { readonly ok: false; readonly message: string }

export const LOCAL_ARCHIVE_EXTENSIONS = ['.cbz', '.zip'] as const

/** The drop target answers to these two names only; `.cbr` and `.pdf` are not page archives. */
export function isArchiveName(name: string): boolean {
  const lower = name.toLowerCase()
  return LOCAL_ARCHIVE_EXTENSIONS.some((extension) => lower.endsWith(extension))
}
