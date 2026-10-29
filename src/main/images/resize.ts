import { nativeImage } from 'electron'

/**
 * Decode a cover and re-encode it at the width the UI will draw (FR-BRW-05).
 *
 * Electron's `nativeImage` decodes in native code, so this never blocks the renderer and never
 * puts a multi-megapixel bitmap on the GPU just to show a 176 px card. Quality 82 is the point
 * where a cover at 2× display size is indistinguishable from the source at card size.
 */
const JPEG_QUALITY = 82

export function resizeCoverToJpeg(bytes: Buffer, width: number): Buffer | null {
  const image = nativeImage.createFromBuffer(bytes)
  if (image.isEmpty()) return null

  const size = image.getSize()
  if (size.width <= 0 || size.height <= 0) return null

  // Never upscale: a small source cover would only get blurrier and bigger.
  const scaled = width < size.width ? image.resize({ width, quality: 'good' }) : image
  const jpeg = scaled.toJPEG(JPEG_QUALITY)
  return jpeg.byteLength === 0 ? null : jpeg
}
