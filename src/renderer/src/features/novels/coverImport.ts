/**
 * Cover import for local novels (FR-NOV-04 follow-up).
 *
 * An imported TXT has no cover, so the shelf shows a generated gradient. The owner can pick an
 * image file and use it as the cover. EPUB covers are already stored as `data:` URLs on the novel
 * row, so the imported image is bounded and encoded the same way — no new IPC channel, no new
 * dependency, and the Data-folder move/backup story stays unchanged.
 */

/** Covers are shelf thumbnails: 480x720 is sharp on a 220px card without bloating the database. */
export const COVER_MAX_WIDTH = 480
export const COVER_MAX_HEIGHT = 720
export const COVER_QUALITY = 0.82
/** Reject absurd files before decoding them; the canvas re-encode keeps the stored value far smaller. */
export const COVER_MAX_SOURCE_BYTES = 12 * 1024 * 1024

export const COVER_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif'

/** Only a local novel with no cover of its own may take an imported one. */
export function canImportCover(novel: {
  readonly source: string
  readonly thumbnail: string | null
}): boolean {
  return novel.source === 'local' && (novel.thumbnail === null || novel.thumbnail === '')
}

export type CoverFileProblem = 'not-an-image' | 'too-large' | null

/** Pure guard so the UI can reject a file before touching the canvas. */
export function checkCoverFile(file: { readonly type: string; readonly size: number }): CoverFileProblem {
  if (!file.type.toLowerCase().startsWith('image/')) return 'not-an-image'
  if (file.size > COVER_MAX_SOURCE_BYTES) return 'too-large'
  return null
}

/** Fit inside the cover box, preserving aspect ratio. Never upscale. */
export function coverTargetSize(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: COVER_MAX_WIDTH, height: COVER_MAX_HEIGHT }
  }
  const scale = Math.min(1, COVER_MAX_WIDTH / width, COVER_MAX_HEIGHT / height)
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}

/** Decode the picked image, cap its size and return a JPEG data URL ready for metadata:edit. */
export async function fileToCoverDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = objectUrl
    await image.decode()
    const target = coverTargetSize(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = target.width
    canvas.height = target.height
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('This browser cannot resize the image')
    context.drawImage(image, 0, 0, target.width, target.height)
    const dataUrl = canvas.toDataURL('image/jpeg', COVER_QUALITY)
    canvas.width = 0
    canvas.height = 0
    return dataUrl
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
