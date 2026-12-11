/**
 * Disk usage for the Data and storage screen (FR-DATA-04).
 *
 * Two rules shape this module:
 *
 *  1. **The engine owns its caches.** Suwayomi keeps them under
 *     `<os.tmpdir()>/Tachidesk/{manga-cache,thumbnails}` (its `ApplicationDirs` builds those
 *     paths from `java.io.tmpdir`), not under the Data folder. We measure exactly those two
 *     folders, so the numbers are the engine's, not a guess.
 *  2. **The disabled CEF runtime is not YomuVerse data** (SYS-13). Nothing outside the categories
 *     below is counted, so a stray `kcef` folder can never appear as app usage.
 *
 * Walking a cache can take a while on a cold disk, so callers get a meter with a short TTL
 * rather than a fresh walk on every render.
 */

import { readdir, rm, stat, statfs } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { MangaDownloadSize } from '@shared/api'
import type { StorageUsage } from '@shared/setup'

export interface StorageInputs {
  readonly dataDir: string
  readonly downloadsDir: string
  /** `<Data folder>/engine` — the engine's library database lives here. */
  readonly engineRoot: string
  /** YomuVerse's own resized-cover cache; derived data, safe to clear. */
  readonly coversDir?: string
}

/** Recursive size of a directory; missing paths and unreadable entries count as zero. */
export async function directorySize(root: string): Promise<number> {
  let total = 0
  const stack = [root]

  while (stack.length > 0) {
    const dir = stack.pop()
    if (dir === undefined) break

    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }

    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(path)
      } else if (entry.isFile()) {
        try {
          total += (await stat(path)).size
        } catch {
          // A file removed mid-walk is not a reason to fail the whole panel.
        }
      }
    }
  }

  return total
}

async function fileSize(path: string): Promise<number> {
  try {
    const info = await stat(path)
    return info.isFile() ? info.size : 0
  } catch {
    return 0
  }
}

/** The two engine cache roots, resolved the same way the engine resolves them. */
export function engineCacheRoots(tempDir: string = tmpdir()): { pages: string; covers: string } {
  return {
    pages: join(tempDir, 'Tachidesk', 'manga-cache'),
    covers: join(tempDir, 'Tachidesk', 'thumbnails')
  }
}

/**
 * Empties a cache folder without touching the folder itself, answering the bytes freed.
 *
 * Used for data that can be rebuilt by refetching: the engine's thumbnail cache and our own
 * resized covers. It never deletes a library row, a download or a reading position, which is why
 * the Data screen can offer it as a plain button.
 */
export async function clearCacheDirectory(root: string): Promise<number> {
  let freed = 0
  try {
    const entries = await readdir(root, { withFileTypes: true })
    for (const entry of entries) {
      const path = join(root, entry.name)
      const bytes = entry.isDirectory() ? await directorySize(path) : await fileSize(path)
      try {
        await rm(path, { recursive: true, force: true })
        freed += bytes
      } catch {
        // A locked file stays where it is; the caller re-measures and reports the truth.
      }
    }
  } catch {
    // No folder yet means nothing to clear.
  }
  return freed
}

export async function measureStorage(inputs: StorageInputs): Promise<StorageUsage> {
  const caches = engineCacheRoots()

  const [
    appDb,
    engineDb,
    downloadsBytes,
    extensionsBytes,
    pageCacheBytes,
    engineCoversBytes,
    ownCoversBytes
  ] = await Promise.all([
    fileSize(join(inputs.dataDir, 'yomuverse.db')),
    fileSize(join(inputs.engineRoot, 'database.mv.db')),
    directorySize(inputs.downloadsDir),
    // FR-DATA-04: installed extensions are engine-owned files on disk. Leaving them out made
    // the panel's "measured total" understate real usage and hid a whole category.
    directorySize(join(inputs.engineRoot, 'extensions')),
    directorySize(caches.pages),
    directorySize(caches.covers),
    // Our own resized covers are a second cache the panel used to hide entirely.
    inputs.coversDir === undefined ? Promise.resolve(0) : directorySize(inputs.coversDir)
  ])
  const coverCacheBytes = engineCoversBytes + ownCoversBytes

  let freeBytes = 0
  let totalDiskBytes = 0
  try {
    const stats = await statfs(inputs.dataDir)
    freeBytes = Number(stats.bavail) * Number(stats.bsize)
    totalDiskBytes = Number(stats.blocks) * Number(stats.bsize)
  } catch {
    // The panel can still show what it measured.
  }

  const libraryBytes = appDb + engineDb
  const totalBytes = libraryBytes + downloadsBytes + extensionsBytes + pageCacheBytes + coverCacheBytes

  return {
    dataDir: inputs.dataDir,
    downloadsDir: inputs.downloadsDir,
    libraryBytes,
    downloadsBytes,
    extensionsBytes,
    pageCacheBytes,
    coverCacheBytes,
    totalBytes,
    freeBytes,
    totalDiskBytes,
    measuredAt: Date.now()
  }
}

/**
 * FR-DATA-16: downloads grouped per title.
 *
 * The engine stores files at `<downloads>/mangas/<source>/<title>/<chapter>/…`, so the two levels
 * under `mangas` name exactly one title. Sorted biggest first: the storage manager exists to find
 * the top consumers. A missing folder is an empty list, never an error.
 */
export async function mangaDownloadSizes(
  downloadsDir: string
): Promise<readonly MangaDownloadSize[]> {
  const root = join(downloadsDir, 'mangas')
  let sources
  try {
    sources = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const sizes: MangaDownloadSize[] = []
  for (const source of sources) {
    if (!source.isDirectory()) continue
    const sourceDir = join(root, source.name)
    let titles
    try {
      titles = await readdir(sourceDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const title of titles) {
      if (!title.isDirectory()) continue
      sizes.push({
        key: `${source.name}/${title.name}`,
        source: source.name,
        title: title.name,
        bytes: await directorySize(join(sourceDir, title.name))
      })
    }
  }
  return sizes.sort((a, b) => b.bytes - a.bytes)
}

/**
 * Disk guard: remove the leftovers a crash mid-write leaves in the Downloads folder
 * (`.tmp`, `.part`, `.partial`). Only clearly temporary **files** are touched - never a
 * directory, whatever its name - and only this folder is walked, so the library, settings and
 * stored chapters cannot be lost. Call it at startup, before the engine runs.
 */
export async function cleanPartialDownloads(
  downloadsDir: string
): Promise<{ removed: number; freedBytes: number }> {
  let removed = 0
  let freedBytes = 0
  const walk = async (dir: string): Promise<void> => {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(path)
        continue
      }
      if (!entry.isFile() || !/\.(tmp|part|partial)$/iu.test(entry.name)) continue
      try {
        const info = await stat(path)
        await rm(path, { force: true })
        removed += 1
        freedBytes += info.size
      } catch {
        // A locked file stays; the next launch tries again.
      }
    }
  }
  await walk(downloadsDir)
  return { removed, freedBytes }
}

export interface StorageMeter {
  /** Cached for `ttlMs`; `force` re-measures immediately. Concurrent calls share one walk. */
  get(force?: boolean): Promise<StorageUsage>
}

export function createStorageMeter(
  measure: () => Promise<StorageUsage>,
  options: { ttlMs?: number; now?: () => number } = {}
): StorageMeter {
  const ttlMs = options.ttlMs ?? 60_000
  const now = options.now ?? (() => Date.now())
  let cached: StorageUsage | null = null
  let inFlight: Promise<StorageUsage> | null = null

  return {
    async get(force = false): Promise<StorageUsage> {
      if (!force && cached !== null && now() - cached.measuredAt < ttlMs) return cached
      if (inFlight !== null) return inFlight

      inFlight = measure()
        .then((usage) => {
          cached = usage
          return usage
        })
        .finally(() => {
          inFlight = null
        })
      return inFlight
    }
  }
}
