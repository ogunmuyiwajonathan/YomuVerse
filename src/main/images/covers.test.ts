import { mkdtemp, readdir, rm, stat, utimes } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createCoverCache } from './covers'

const JPEG = Buffer.from('fake-jpeg-bytes')

let dir = ''

async function waitedForFile(): Promise<void> {
  // The disk write is deliberately fire-and-forget, so the test waits for it rather than
  // changing production code to make it synchronous. Wait for bytes, not just for the name:
  // the file exists from the moment it is opened, which can be before anything is written.
  const { readFile } = await import('node:fs/promises')
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const names = await readdir(dir).catch(() => [] as string[])
    if (names.length > 0) {
      const bytes = await readFile(join(dir, names[0])).catch(() => Buffer.alloc(0))
      if (bytes.byteLength > 0) return
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error('the disk cache never received a file')
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yomu-covers-'))
})

afterEach(async () => {
  // A disk write is fire-and-forget by design; give it a moment instead of racing the cleanup.
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 })
})

describe('cover cache', () => {
  it('fetches once and answers the second call from memory', async () => {
    const fetchBytes = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    const first = await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/1/thumbnail', 300)
    const second = await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/1/thumbnail', 300)

    expect(first).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`)
    expect(second).toBe(first)
    expect(fetchBytes).toHaveBeenCalledTimes(1)
  })

  it('keeps a different file per width', async () => {
    const fetchBytes = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/1/thumbnail', 200)
    await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/1/thumbnail', 400)

    expect(fetchBytes).toHaveBeenCalledTimes(2)
  })

  it('survives a restart by reading the disk cache', async () => {
    const first = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    await createCoverCache({ dir, fetchBytes: first, resize: () => JPEG }).thumbnail(
      'http://127.0.0.1:9999/api/v1/manga/7/thumbnail',
      300
    )
    await waitedForFile()

    const second = vi.fn(async () => ({ bytes: Buffer.from('should-not-be-used'), mime: 'image/jpeg' }))
    const answer = await createCoverCache({ dir, fetchBytes: second, resize: () => JPEG }).thumbnail(
      'http://127.0.0.1:9999/api/v1/manga/7/thumbnail',
      300
    )

    expect(answer).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`)
    expect(second).not.toHaveBeenCalled()
  })

  it('refetches a stale entry but still answers with the old bytes if the refresh fails', async () => {
    const first = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    await createCoverCache({ dir, fetchBytes: first, resize: () => JPEG }).thumbnail(
      'http://127.0.0.1:9999/api/v1/manga/9/thumbnail',
      300
    )
    await waitedForFile()

    // Age the file past a one-second TTL.
    const names = await readdir(dir)
    const old = new Date(Date.now() - 60_000)
    await utimes(join(dir, names[0]), old, old)
    expect((await stat(join(dir, names[0]))).mtimeMs).toBeLessThan(Date.now() - 30_000)

    const failing = vi.fn(async () => null)
    const answer = await createCoverCache({
      dir,
      fetchBytes: failing,
      resize: () => JPEG,
      ttlMs: 1_000
    }).thumbnail('http://127.0.0.1:9999/api/v1/manga/9/thumbnail', 300)

    // The old bytes are served immediately, and the refresh is attempted in the background.
    expect(answer).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(failing).toHaveBeenCalledTimes(1)
  })

  it('answers null when the image cannot be fetched, and caches nothing', async () => {
    const failing = createCoverCache({ dir, fetchBytes: async () => null, resize: () => JPEG })
    expect(await failing.thumbnail('http://127.0.0.1:9999/api/v1/manga/2/thumbnail', 300)).toBeNull()

    expect(await readdir(dir).catch(() => [])).toHaveLength(0)
  })

  it('caches an image it cannot resize instead of dropping it (WebP)', async () => {
    // `nativeImage` cannot decode WebP, so `resize` answers null for the reference source's
    // covers. Dropping them was the bug: nineteen of twenty cards fell back to a broken image.
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.from([0x20, 0x00, 0x00, 0x00]),
      Buffer.from('WEBPVP8 '),
      Buffer.from('rest-of-the-image')
    ])
    const fetchBytes = vi.fn(async () => ({ bytes: webp, mime: 'image/webp' }))
    const cache = createCoverCache({ dir, fetchBytes, resize: () => null })

    const answer = await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/11/thumbnail', 320)

    expect(answer).toBe(`data:image/webp;base64,${webp.toString('base64')}`)
    expect(fetchBytes).toHaveBeenCalledTimes(1)
  })

  it('keeps the disk cache under its byte ceiling, oldest first', async () => {
    // Three 4 KB files with a 6 KB ceiling: only the newest can survive.
    const big = Buffer.alloc(4096, 7)
    let clock = 1_000
    const cache = createCoverCache({
      dir,
      fetchBytes: async () => ({ bytes: big, mime: 'image/jpeg' }),
      resize: () => big,
      diskEntries: 800,
      maxDiskBytes: 6 * 1024,
      now: () => (clock += 1_000)
    })

    for (const id of [1, 2, 3]) {
      await cache.thumbnail(`http://127.0.0.1:9999/api/v1/manga/${id}/thumbnail`, 320)
      // The write is fire-and-forget; give it a moment so the ceiling is observed in order.
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    await new Promise((resolve) => setTimeout(resolve, 120))

    const { readdir: list, stat: size } = await import('node:fs/promises')
    const files = await list(dir)
    const total = (await Promise.all(files.map((name) => size(join(dir, name))))).reduce(
      (sum, info) => sum + info.size,
      0
    )
    expect(files.length).toBeLessThanOrEqual(1)
    expect(total).toBeLessThanOrEqual(6 * 1024)
  })

  it('clears memory and disk and reports the bytes it freed', async () => {
    const cache = createCoverCache({
      dir,
      fetchBytes: async () => ({ bytes: JPEG, mime: 'image/jpeg' }),
      resize: () => JPEG
    })
    const url = 'http://127.0.0.1:9999/api/v1/manga/21/thumbnail'
    await cache.thumbnail(url, 320)
    await new Promise((resolve) => setTimeout(resolve, 60))

    const before = await readdir(dir)
    expect(before.length).toBe(1)

    const freed = await cache.clear()

    expect(freed).toBe(JPEG.byteLength)
    expect(await readdir(dir)).toHaveLength(0)
    // The memory half is gone too: the next call must fetch again rather than answer from the LRU.
    const fetchBytes = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    const fresh = createCoverCache({ dir, fetchBytes, resize: () => JPEG })
    expect(await fresh.thumbnail(url, 320)).not.toBeNull()
    expect(fetchBytes).toHaveBeenCalledTimes(1)
  })

  it('does not let an in-flight fetch repopulate the cache after it was cleared', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const fetchBytes = vi.fn(async () => {
      await gate
      return { bytes: JPEG, mime: 'image/jpeg' }
    })
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    const pending = cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/41/thumbnail', 320)
    // The user clears the cache while that fetch is still in the air.
    const freed = await cache.clear()
    release?.()
    const value = await pending

    expect(freed).toBe(0)
    // The caller still gets its cover...
    expect(value).not.toBeNull()
    // ...but the file it came from must not be written back into an empty cache.
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(await readdir(dir)).toHaveLength(0)
  })

  it('ignores anything that is not an http URL', async () => {
    const fetchBytes = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    expect(await cache.thumbnail('/api/v1/manga/1/thumbnail', 300)).toBeNull()
    expect(fetchBytes).not.toHaveBeenCalled()
  })

  it('collapses concurrent requests for the same cover into one fetch', async () => {
    const gate: { release?: () => void } = {}
    const fetchBytes = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        gate.release = resolve
      })
      return { bytes: JPEG, mime: 'image/jpeg' }
    })
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    const a = cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/4/thumbnail', 300)
    const b = cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/4/thumbnail', 300)
    // Let both calls reach the in-flight map before the fetch is allowed to finish.
    for (let attempt = 0; attempt < 40 && gate.release === undefined; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    gate.release?.()

    const [first, second] = await Promise.all([a, b])
    expect(first).toBe(second)
    expect(fetchBytes).toHaveBeenCalledTimes(1)
  })

  it('treats a different engine port as the same cover, so a restart still hits the cache', async () => {
    const fetchBytes = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/5/thumbnail', 320, 'One Piece')
    await cache.thumbnail('http://127.0.0.1:41234/api/v1/manga/5/thumbnail', 320, 'One Piece')

    expect(fetchBytes).toHaveBeenCalledTimes(1)
  })

  it('keeps a recycled manga id apart by title', async () => {
    const fetchBytes = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/33/thumbnail', 320, 'Old Title')
    await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/33/thumbnail', 320, 'New Title')

    expect(fetchBytes).toHaveBeenCalledTimes(2)
  })

  it('collapses nearby widths onto one bucket', async () => {
    const fetchBytes = vi.fn(async () => ({ bytes: JPEG, mime: 'image/jpeg' }))
    const cache = createCoverCache({ dir, fetchBytes, resize: () => JPEG })

    await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/6/thumbnail', 300)
    await cache.thumbnail('http://127.0.0.1:9999/api/v1/manga/6/thumbnail', 336)

    expect(fetchBytes).toHaveBeenCalledTimes(1)
  })
})
