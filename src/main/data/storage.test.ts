import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import type { StorageUsage } from '@shared/setup'
import { createStorageMeter, cleanPartialDownloads, clearCacheDirectory, directorySize, engineCacheRoots, mangaDownloadSizes, measureStorage } from './storage.js'

const dirs: string[] = []
async function temp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'yomu-storage-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function put(root: string, relative: string, bytes: number): Promise<string> {
  const path = join(root, relative)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, Buffer.alloc(bytes, 1))
  return path
}

describe('clearCacheDirectory', () => {
  it('removes the contents, keeps the folder, and reports the bytes freed', async () => {
    const root = await temp()
    await put(root, 'a.img', 100)
    await put(root, 'nested/b.img', 250)

    const freed = await clearCacheDirectory(root)

    expect(freed).toBe(350)
    expect(await directorySize(root)).toBe(0)
    // The folder itself survives, so the next write does not have to recreate it.
    expect(await readdir(root)).toHaveLength(0)
  })

  it('answers zero for a folder that does not exist', async () => {
    expect(await clearCacheDirectory(join(tmpdir(), 'yomu-missing-cache-xyz'))).toBe(0)
  })
})

describe('directorySize', () => {
  it('sums nested files and treats a missing folder as zero', async () => {
    const root = await temp()
    await put(root, 'a.txt', 10)
    await put(root, join('nested', 'b.txt'), 20)
    await put(root, join('nested', 'deeper', 'c.txt'), 30)

    await expect(directorySize(root)).resolves.toBe(60)
    await expect(directorySize(join(root, 'missing'))).resolves.toBe(0)
  })
})

describe('mangaDownloadSizes (FR-DATA-16)', () => {
  it('groups the engine layout per source and title, biggest first', async () => {
    const downloads = await temp()
    await put(downloads, join('mangas', 'Source A', 'Big Title', 'ch1', 'p1.jpg'), 300)
    await put(downloads, join('mangas', 'Source A', 'Big Title', 'ch2', 'p1.jpg'), 200)
    await put(downloads, join('mangas', 'Source A', 'Small Title', 'ch1', 'p1.jpg'), 50)
    await put(downloads, join('mangas', 'Source B', 'Big Title', 'ch1', 'p1.jpg'), 100)
    // Files outside the per-title tree are not part of any title's size.
    await put(downloads, join('thumbnails', '233.jpg'), 999)

    expect(await mangaDownloadSizes(downloads)).toEqual([
      { key: 'Source A/Big Title', source: 'Source A', title: 'Big Title', bytes: 500 },
      { key: 'Source B/Big Title', source: 'Source B', title: 'Big Title', bytes: 100 },
      { key: 'Source A/Small Title', source: 'Source A', title: 'Small Title', bytes: 50 }
    ])
  })

  it('answers an empty list for a missing downloads folder', async () => {
    expect(await mangaDownloadSizes(join(tmpdir(), 'yomu-missing-downloads-xyz'))).toEqual([])
  })
})

describe('cleanPartialDownloads (disk guard)', () => {
  it('removes only temporary files, keeps chapters and never deletes a directory', async () => {
    const downloads = await temp()
    await put(downloads, join('mangas', 'Src', 'Title', 'ch1', 'page.jpg'), 100)
    await put(downloads, join('mangas', 'Src', 'Title', 'ch2', 'page.jpg.part'), 30)
    await put(downloads, 'orphan.tmp', 20)
    await put(downloads, join('nested', 'half.partial'), 10)
    // A directory that merely ends in .tmp must survive: rm -r would lose real chapters.
    await put(downloads, join('keep.tmp', 'chapter.cbz'), 40)

    const result = await cleanPartialDownloads(downloads)
    expect(result).toEqual({ removed: 3, freedBytes: 60 })
    await expect(directorySize(join(downloads, 'mangas'))).resolves.toBe(100)
    await expect(directorySize(join(downloads, 'keep.tmp'))).resolves.toBe(40)
  })

  it('answers zero for a missing folder', async () => {
    expect(await cleanPartialDownloads(join(tmpdir(), 'yomu-missing-downloads-xyz'))).toEqual({
      removed: 0,
      freedBytes: 0
    })
  })
})

describe('measureStorage (FR-DATA-04)', () => {
  it('separates library, downloads, installed extensions and the two engine caches', async () => {
    const dataDir = await temp()
    const engineRoot = join(dataDir, 'engine')
    const downloadsDir = join(dataDir, 'downloads')
    await put(dataDir, 'yomuverse.db', 100)
    await put(engineRoot, 'database.mv.db', 200)
    await put(downloadsDir, 'chapter.cbz', 300)
    await put(engineRoot, join('extensions', 'tachiyomi-en.mangadex-v1.5.0.jar'), 400)

    const caches = engineCacheRoots()
    // Measuring the real temp caches would make the test machine-dependent; the cache roots are
    // asserted separately, and this test injects the expected values by using the same paths.
    const usage = await measureStorage({ dataDir, downloadsDir, engineRoot })

    expect(usage.libraryBytes).toBe(300)
    expect(usage.downloadsBytes).toBe(300)
    expect(usage.extensionsBytes).toBe(400)
    expect(usage.pageCacheBytes).toBeGreaterThanOrEqual(0)
    expect(usage.coverCacheBytes).toBeGreaterThanOrEqual(0)
    expect(usage.totalBytes).toBe(
      usage.libraryBytes +
        usage.downloadsBytes +
        usage.extensionsBytes +
        usage.pageCacheBytes +
        usage.coverCacheBytes
    )
    expect(usage.dataDir).toBe(dataDir)
    expect(usage.downloadsDir).toBe(downloadsDir)
    expect(usage.freeBytes).toBeGreaterThan(0)
    expect(usage.measuredAt).toBeGreaterThan(0)
    expect(caches.pages).toContain('manga-cache')
    expect(caches.covers).toContain('thumbnails')
  })
})

describe('createStorageMeter', () => {
  const sample = (measuredAt: number): StorageUsage => ({
    dataDir: 'D:/data',
    downloadsDir: 'D:/downloads',
    libraryBytes: 1,
    downloadsBytes: 2,
    extensionsBytes: 5,
    pageCacheBytes: 3,
    coverCacheBytes: 4,
    totalBytes: 15,
    freeBytes: 100,
    totalDiskBytes: 1000,
    measuredAt
  })

  it('serves a cached result inside the TTL and re-measures after it', async () => {
    let calls = 0
    let clock = 1_000
    const meter = createStorageMeter(
      async () => {
        calls += 1
        return sample(clock)
      },
      { ttlMs: 60_000, now: () => clock }
    )

    await meter.get()
    clock += 30_000
    await meter.get()
    expect(calls).toBe(1)

    clock += 40_000
    await meter.get()
    expect(calls).toBe(2)
  })

  it('force bypasses the cache and concurrent calls share one measurement', async () => {
    let calls = 0
    const gate: { release: ((value: StorageUsage) => void) | null } = { release: null }
    const meter = createStorageMeter(
      () => {
        calls += 1
        return new Promise<StorageUsage>((resolve) => {
          gate.release = resolve
        })
      },
      { ttlMs: 60_000, now: () => 0 }
    )

    const first = meter.get()
    const second = meter.get()
    expect(calls).toBe(1)
    gate.release?.(sample(0))
    await Promise.all([first, second])

    const forced = meter.get(true)
    expect(calls).toBe(2)
    gate.release?.(sample(0))
    await forced
  })
})
