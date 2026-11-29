/**
 * Local manga screenshots (owner 2026-11-30): one captured *page image*, never a UI screenshot.
 * The files live under the app Data folder; this is metadata for the virtual Library shelf.
 */

export interface ScreenshotMeta {
  readonly mangaId: number | null
  readonly mangaTitle: string
  readonly chapterId: number | null
  readonly chapterTitle: string
  readonly pageNumber: number
  readonly sourceUrl: string | null
}

export interface ScreenshotEntry extends ScreenshotMeta {
  readonly id: number
  readonly filePath: string
  readonly bytes: number
  readonly createdAt: number
}

export interface ScreenshotSaveRequest extends ScreenshotMeta {
  /** Raw page bytes as they came from the engine or the local archive. */
  readonly bytes: Uint8Array
}
