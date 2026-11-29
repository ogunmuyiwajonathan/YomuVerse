/**
 * Remote covers, fetched in main.
 *
 * The renderer's CSP allows `data:` images but no remote host, so a plugin cover has to arrive as
 * a data URL. Covers are optional decoration: every failure path returns null and the shelf falls
 * back to the generated gradient cover, which is why this never throws.
 *
 * Covers are capped so one absurd image cannot fill the database or the memory cache.
 */

const MAX_COVER_BYTES = 400 * 1024
const COVER_TIMEOUT_MS = 10_000
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif'
])

/** Fetch one cover as a data URL, or null when it is missing, too big or not an image. */
export async function fetchCoverDataUrl(
  url: string | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = COVER_TIMEOUT_MS
): Promise<string | null> {
  if (url === null || !/^https?:\/\//iu.test(url)) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { signal: controller.signal })
    if (!response.ok) return null
    const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!ALLOWED_TYPES.has(type)) return null
    const declared = Number(response.headers.get('content-length') ?? '0')
    if (declared > MAX_COVER_BYTES) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_COVER_BYTES) return null
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
