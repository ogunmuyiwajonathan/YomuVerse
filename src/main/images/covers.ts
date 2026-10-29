import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Cover thumbnails, resized once in main and cached twice (FR-BRW-05, owner request: "images
 * should load faster").
 *
 * The engine serves the source's **original** image: measured here at 2000Ã—2700 to 3000Ã—4000,
 * roughly 300 KBâ€“2 MB each, rendered into a 176 px card. Every grid therefore made the renderer
 * decode twenty multi-megapixel JPEGs and upload them to the GPU, and a weak source host could
 * take half a minute for one page of them.
 *
 * Doing the work in main buys three things:
 * - the network copy is fetched once and reused (memory â†’ disk â†’ network, in that order);
 * - a JPEG shrinks by ~95% before the renderer decodes it;
 * - the same bytes survive a restart, because the disk cache is keyed by URL and width, not by
 *   the engine's port (which changes every launch).
 *
 * WebP is the one gap: `nativeImage` cannot decode it, and the reference source serves WebP for
 * most covers. Those are cached untouched rather than dropped - no decode win, but no refetch
 * either - and Chromium decodes them exactly as it did before.
 *
 * The cache is deliberately dumb about freshness: the engine exposes no cover version, so an
 * entry lives for `ttlMs` and is then refetched on first use. A stale entry is still a usable
 * answer when the refetch fails â€” a week-old cover beats an empty box.
 */

export interface CoverSource {
  readonly bytes: Buffer
  readonly mime: string
}

export interface CoverCacheOptions {
  /** Directory for the on-disk half of the cache. Created on first write. */
  readonly dir: string
  /** Authenticated fetch. Returns null for anything that is not a usable image. */
  readonly fetchBytes: (url: string) => Promise<CoverSource | null>
  /** Decode â†’ resize â†’ JPEG. Null when the bytes are not an image Electron can read. */
  readonly resize: (bytes: Buffer, width: number) => Buffer | null
  readonly now?: () => number
  /** Memory entries kept warm. 200 covers is ~8 MB of data URLs. */
  readonly memoryEntries?: number
  /** Files kept on disk before the oldest are removed. */
  readonly diskEntries?: number
  /** Total bytes allowed on disk before the oldest files are removed. */
  readonly maxDiskBytes?: number
  readonly ttlMs?: number
}

export interface CoverCache {
  /**
   * A `data:image/jpeg` URL, or null when the image cannot be produced. Never throws: a cover is
   * cosmetic and must not turn a grid into an error screen.
   *
   * `label` is a short fingerprint of what the URL is supposed to show (the title). It is part of
   * the key, so a recycled manga id cannot serve the previous title's cover.
   */
  thumbnail(url: string, width: number, label?: string): Promise<string | null>

  /**
   * Drops every cached cover, memory and disk, and answers the bytes freed. Covers are derived
   * data: nothing here is a library entry, a download or a reading position, so this is safe to
   * call at any time. The next grid refetches what it needs.
   */
  clear(): Promise<number>
}

const DEFAULT_WIDTH = 320
const MIN_WIDTH = 64
const MAX_WIDTH = 1024
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000
/** 200 MB of covers is ~400 pages of real thumbnails; older files go first past this. */
const DEFAULT_MAX_DISK_BYTES = 200 * 1024 * 1024
/** Four sizes is enough for every place a cover appears; an exact width per box would multiply the cache. */
const WIDTH_BUCKETS = [160, 240, 320, 480] as const
/** Covers in flight at once. A grid of twenty must not open twenty sockets to a weak source host. */
const MAX_BUILDS = 4

function bucketWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_WIDTH
  const clamped = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)))
  let best: number = WIDTH_BUCKETS[0]
  for (const candidate of WIDTH_BUCKETS) {
    if (Math.abs(candidate - clamped) < Math.abs(best - clamped)) best = candidate
  }
  return best
}

/**
 * The engine's port changes on every launch, so it must never be part of a cache key: an
 * un-normalised URL would miss the whole disk cache once per restart. The engine-relative
 * covers are stored as `engine:<path>`; a real CDN URL is kept as-is.
 */
function cacheUrl(url: string): string {
  return url.replace(/^https?:\/\/(?:127\.0\.0\.1|localhost):\d+(?=\/)/i, 'engine:')
}

function dataUrl(jpeg: Buffer): string {
  return `data:${mimeOf(jpeg)};base64,${jpeg.toString('base64')}`
}

/**
 * What is actually in these bytes?
 *
 * `nativeImage` decodes PNG and JPEG on every platform, but **not WebP** â€” and the reference
 * source (Asura Scans) serves WebP for most covers. Resizing those is impossible in main, so the
 * original bytes are cached instead of being thrown away; the data URL must then carry the real
 * mime type or Chromium refuses to draw it.
 */
function mimeOf(bytes: Buffer): string {
  if (bytes.length >= 12) {
    const riff = bytes.subarray(0, 4).toString('latin1')
    const webp = bytes.subarray(8, 12).toString('latin1')
    if (riff === 'RIFF' && webp === 'WEBP') return 'image/webp'
    if (bytes.subarray(4, 8).toString('latin1') === 'ftyp') return 'image/avif'
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg'
  if (bytes.subarray(0, 3).toString('latin1') === 'GIF') return 'image/gif'
  return 'image/jpeg'
}

export function createCoverCache(options: CoverCacheOptions): CoverCache {
  const {
    dir,
    fetchBytes,
    resize,
    now = Date.now,
    memoryEntries = 200,
    diskEntries = 800,
    maxDiskBytes = DEFAULT_MAX_DISK_BYTES,
    ttlMs = DEFAULT_TTL_MS
  } = options

  /** Insertion order is the LRU order: a hit is re-inserted at the end. */
  const memory = new Map<string, string>()
  /** One fetch per URL+width, however many cards ask at once. */
  const inFlight = new Map<string, Promise<string | null>>()
  let writes = 0
  /** Running estimate of what the disk cache holds; refreshed by `prune()`. */
  let diskBytes = 0
  /**
   * Bumped by `clear()`. A build captures it and refuses to write when it has changed, so a
   * fetch that was already in the air when the user cleared the cache cannot put the file back
   * a second later and leave the panel showing a "cleared" cache that is not empty.
   */
  let generation = 0

  /** Bounded parallelism for fetch+decode; queued work is released in order. */
  let running = 0
  const waiting: (() => void)[] = []

  async function withBuildSlot<T>(work: () => Promise<T>): Promise<T> {
    if (running >= MAX_BUILDS) {
      await new Promise<void>((release) => waiting.push(release))
    }
    running += 1
    try {
      return await work()
    } finally {
      running -= 1
      waiting.shift()?.()
    }
  }

  function remember(key: string, value: string): void {
    memory.delete(key)
    memory.set(key, value)
    while (memory.size > memoryEntries) {
      const oldest = memory.keys().next()
      if (oldest.done === true) break
      memory.delete(oldest.value)
    }
  }

  async function readDisk(file: string): Promise<{ jpeg: Buffer; fresh: boolean } | null> {
    try {
      const info = await stat(file)
      const jpeg = await readFile(file)
      return { jpeg, fresh: now() - info.mtimeMs < ttlMs }
    } catch {
      return null
    }
  }

  async function writeDisk(file: string, bytes: Buffer): Promise<void> {
    try {
      await mkdir(dir, { recursive: true })
      await writeFile(file, bytes)
      writes += 1
      diskBytes += bytes.byteLength
      // Housekeeping is amortised: a listing of hundreds of files is not worth doing per cover.
      // The byte ceiling is checked on every write because a handful of large covers can blow
      // past it long before the 64th file.
      if (diskBytes > maxDiskBytes || writes % 64 === 0) {
        const retained = await prune()
        if (retained !== null) diskBytes = retained
      }
    } catch {
      // A read-only or full disk costs speed, never correctness.
    }
  }

  /** Removes the oldest files past either ceiling. Returns the bytes left on disk, or null. */
  async function prune(): Promise<number | null> {
    try {
      const names = await readdir(dir)
      const rows = await Promise.all(
        names.map(async (name) => {
          const file = join(dir, name)
          try {
            const info = await stat(file)
            return { file, at: info.mtimeMs, bytes: info.size }
          } catch {
            return null
          }
        })
      )
      const files = rows.filter((row): row is { file: string; at: number; bytes: number } => row !== null)
      // Newest first; anything past the file ceiling OR the byte ceiling is deleted.
      files.sort((a, b) => b.at - a.at)
      const kept = files.slice(0, diskEntries)
      const doomed = files.slice(diskEntries)
      let total = kept.reduce((sum, row) => sum + row.bytes, 0)
      for (const row of kept) {
        if (total <= maxDiskBytes) break
        total -= row.bytes
        doomed.push(row)
      }
      await Promise.all(doomed.map((row) => unlink(row.file).catch(() => undefined)))
      return total
    } catch {
      // Pruning is best-effort; the next launch tries again.
      return null
    }
  }

  async function build(
    key: string,
    file: string,
    url: string,
    width: number,
    /** The cache generation when this request arrived; see `thumbnail`. */
    mine: number
  ): Promise<string | null> {
    return withBuildSlot(async () => {
      const fetched = await fetchBytes(url)
      if (fetched === null) return null
      /**
       * A resize we cannot do is not a cover we cannot cache. `nativeImage` refuses WebP, which
       * is what the reference source serves for most covers; the original bytes are stored as-is
       * instead. The renderer then decodes the source's own image (as it always did), but the
       * second visit costs no network at all - and every JPEG still shrinks by ~95%.
       */
      const shrunk = resize(fetched.bytes, width)
      const bytes = shrunk !== null && shrunk.byteLength > 0 ? shrunk : fetched.bytes
      if (bytes.byteLength === 0) return null
      const value = dataUrl(bytes)
      // The caller still gets its cover; it just does not rejoin a cache the user emptied.
      if (generation === mine) {
        remember(key, value)
        void writeDisk(file, bytes)
      }
      return value
    })
  }

  return {
    async thumbnail(url: string, requestedWidth: number, label = ''): Promise<string | null> {
      const trimmed = url.trim()
      if (!/^https?:\/\//i.test(trimmed)) return null

      const width = bucketWidth(requestedWidth)
      // The label guards one specific hazard: the engine's manga ids are reused after a data
      // reset, so `/manga/33/thumbnail` can point at a different title. A title that changed
      // simply misses the cache once instead of showing the wrong cover for a week.
      const key = `${width}:${cacheUrl(trimmed)}:${label.trim()}`
      // Captured before the first `await`: a request that arrived before the user cleared the
      // cache must not write its bytes afterwards, however long its fetch takes.
      const mine = generation
      const cached = memory.get(key)
      if (cached !== undefined) {
        remember(key, cached)
        return cached
      }

      // `.img`, not `.jpg`: a WebP cover is cached verbatim, and the mime is sniffed on read.
      const file = join(dir, `${createHash('sha256').update(key).digest('hex')}.img`)
      const disk = await readDisk(file)
      if (disk !== null) {
        const value = dataUrl(disk.jpeg)
        remember(key, value)
        if (disk.fresh) return value
        // Stale but usable: try to refresh, and keep the old bytes if that fails.
        const running = inFlight.get(key)
        if (running !== undefined) return value
        const refresh = build(key, file, trimmed, width, mine)
          .catch(() => null)
          .finally(() => inFlight.delete(key))
        inFlight.set(key, refresh)
        return value
      }

      const running = inFlight.get(key)
      if (running !== undefined) return running

      const work = build(key, file, trimmed, width, mine).finally(() => inFlight.delete(key))
      inFlight.set(key, work)
      return work
    },

    async clear(): Promise<number> {
      memory.clear()
      inFlight.clear()
      generation += 1
      writes = 0
      diskBytes = 0
      let freed = 0
      try {
        const names = await readdir(dir)
        await Promise.all(
          names.map(async (name) => {
            const file = join(dir, name)
            try {
              const info = await stat(file)
              if (!info.isFile()) return
              await unlink(file)
              freed += info.size
            } catch {
              // A file that vanished or is locked simply stays in the total.
            }
          })
        )
      } catch {
        // No cache directory yet: nothing was freed, and nothing is broken.
      }
      return freed
    }
  }
}
