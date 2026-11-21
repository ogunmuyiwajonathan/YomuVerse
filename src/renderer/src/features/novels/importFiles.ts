/**
 * Shared import pipeline for the Novels library (FR-NOV-03).
 *
 * The ONE entry point used by the "+" button, the top-right Import button, and drag-and-drop.
 * It reuses the existing main-process pipeline (`novels:import:start` → `importNovelFiles`):
 * renderer-side `File` objects are resolved to filesystem paths via
 * `webUtils.getPathForFile` (never the deprecated `File.path`) and handed to the same IPC
 * handler the top-right Import button has always used. No second import pipeline is written.
 *
 * Progress (`novels:import:progress`) is still observed by `NovelsLayout`, which owns the
 * "Importing…" status and per-file error toasts; this module owns the batch outcome toasts.
 */

import { toast } from '@/store/toasts'
import type { NovelImportOutcome } from '@shared/novel'

/** Extensions the import pipeline understands (kept in sync with main's SUPPORTED_EXTENSIONS). */
const SUPPORTED_EXTENSIONS = new Set([
  '.epub',
  '.txt',
  '.md',
  '.markdown',
  '.html',
  '.htm',
  '.docx'
])

/** Lower-cased extension of a file name, or '' when it has none. */
function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot === -1 ? '' : fileName.slice(dot).toLowerCase()
}

/**
 * Import a batch of `File` objects. Invalid extensions are skipped and reported; valid ones
 * are handed to the existing import pipeline. One bad file never aborts the rest —
 * `importNovelFiles` continues past per-file errors.
 */
export async function importFiles(files: readonly File[]): Promise<void> {
  const valid: File[] = []
  const skipped: string[] = []
  for (const file of files) {
    if (SUPPORTED_EXTENSIONS.has(fileExtension(file.name))) {
      valid.push(file)
    } else {
      skipped.push(file.name)
    }
  }

  if (skipped.length > 0) {
    const listed = skipped.slice(0, 5).join(', ')
    const more = skipped.length > 5 ? ` and ${skipped.length - 5} more` : ''
    toast.error('Some files were skipped', `${listed}${more} aren't supported`)
  }
  if (valid.length === 0) return

  const paths = await Promise.all(valid.map((file) => window.api.getPathForFile(file)))

  const result = await window.api.novelsImportStart({ paths })
  if (!result.ok) {
    toast.error('Import failed', result.error.message)
    return
  }

  const outcomes: readonly NovelImportOutcome[] = result.data
  const fresh = outcomes.filter((r) => !r.wasDuplicate)
  const duplicates = outcomes.filter((r) => r.wasDuplicate)
  const titles = (rows: readonly { title: string }[]): string =>
    rows.map((r) => r.title).slice(0, 3).join(', ')

  if (fresh.length === 0) {
    // Every picked file was already in the library — nothing was added.
    toast.info('Already in your library', `${titles(duplicates)} — nothing was added.`)
    return
  }
  if (duplicates.length > 0) {
    toast.success(
      fresh.length === 1 ? 'Novel imported' : `${fresh.length} novels imported`,
      `${titles(fresh)} · ${duplicates.length} already in your library`
    )
    return
  }
  toast.success(
    fresh.length === 1 ? 'Novel imported' : `${fresh.length} novels imported`,
    titles(fresh)
  )
}
