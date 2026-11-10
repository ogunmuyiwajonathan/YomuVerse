import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { ZipFormatError, assertSafeEntryName, createZip, readZip } from './zip'

const TEXT = Buffer.from('the quick brown fox jumps over the lazy dog', 'utf8')
const BINARY = Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37) % 256))
/** Genuinely incompressible, so the writer's store fallback is deterministic. */
const RANDOM = randomBytes(2048)

describe('createZip / readZip round trip', () => {
  it('round-trips text, binary and an empty file', () => {
    const archive = createZip([
      { name: 'manifest.json', data: TEXT },
      { name: 'yomuverse.db', data: BINARY },
      { name: 'empty.txt', data: Buffer.alloc(0) }
    ])
    const entries = readZip(archive)
    expect(entries.map((entry) => entry.name)).toEqual([
      'manifest.json',
      'yomuverse.db',
      'empty.txt'
    ])
    expect(entries[0].data.equals(TEXT)).toBe(true)
    expect(entries[1].data.equals(BINARY)).toBe(true)
    expect(entries[2].data.length).toBe(0)
  })

  it('round-trips a unicode entry name', () => {
    const archive = createZip([{ name: '設定.json', data: TEXT }])
    expect(readZip(archive)[0].name).toBe('設定.json')
  })

  it('stores incompressible data instead of inflating it', () => {
    const archive = createZip([{ name: 'x.bin', data: RANDOM }])
    // A stored entry keeps its full payload between the 30-byte local header + 5-byte name and
    // the 46-byte central header + name + 22-byte EOCD, so the total can only reach this size
    // when the writer took the store fallback.
    expect(archive.length).toBeGreaterThanOrEqual(30 + 5 + 2048 + 46 + 5 + 22)
    expect(readZip(archive)[0].data.equals(RANDOM)).toBe(true)
  })

  it('compresses repetitive data (deflate path)', () => {
    const repetitive = Buffer.from('yomu '.repeat(5000), 'utf8')
    const archive = createZip([{ name: 'big.txt', data: repetitive }])
    expect(archive.length).toBeLessThan(repetitive.length / 2)
    expect(readZip(archive)[0].data.equals(repetitive)).toBe(true)
  })
})

describe('archive integrity', () => {
  it('rejects a payload whose bytes were corrupted', () => {
    // RANDOM is stored uncompressed (see above), so the byte flipped here is payload, not
    // compressed stream: the reader must reach the CRC check and fail on it.
    const archive = createZip([{ name: 'yomuverse.db', data: RANDOM }])
    const nameLength = Buffer.byteLength('yomuverse.db', 'utf8')
    archive[30 + nameLength + 4] ^= 0xff
    expect(() => readZip(archive)).toThrow(/checksum mismatch/)
  })

  it('rejects a truncated archive', () => {
    const archive = createZip([{ name: 'a.txt', data: TEXT }])
    expect(() => readZip(archive.subarray(0, archive.length - 10))).toThrow(ZipFormatError)
  })

  it('rejects bytes that are not a ZIP at all', () => {
    expect(() => readZip(Buffer.from('not a zip, sorry', 'utf8'))).toThrow(
      /no end-of-central-directory/
    )
  })

  it('rejects duplicate entry names', () => {
    expect(() =>
      createZip([
        { name: 'a.txt', data: TEXT },
        { name: 'a.txt', data: TEXT }
      ])
    ).toThrow(/duplicate entry/)
  })

  it('rejects more than 65535 entries', () => {
    const entries = Array.from({ length: 0x10000 }, (_, i) => ({
      name: `f${i}.txt`,
      data: TEXT
    }))
    expect(() => createZip(entries)).toThrow(/too many entries/)
  })
})

describe('zip-slip', () => {
  it('rejects unsafe names on write', () => {
    for (const name of ['../evil.txt', 'a/../../b', '/etc/passwd', 'C:\\x.txt', 'a\\b', '']) {
      expect(() => createZip([{ name, data: TEXT }]), name).toThrow(ZipFormatError)
    }
  })

  it('assertSafeEntryName accepts ordinary relative names', () => {
    for (const name of ['manifest.json', 'engine/backup.zip', 'a/b/c.txt']) {
      expect(() => assertSafeEntryName(name), name).not.toThrow()
    }
  })

  it('throws when a parsed entry name escapes the archive root', () => {
    // Build a valid archive, then rewrite the name to a traversal path in both headers —
    // exactly what a hand-crafted hostile ZIP would carry.
    const original = 'file.txt'
    const hostile = '../x.txt'
    expect(original.length).toBe(hostile.length)
    const archive = createZip([{ name: original, data: TEXT }])
    let cursor = archive.indexOf(original, 0)
    while (cursor !== -1) {
      archive.write(hostile, cursor, 'utf8')
      cursor = archive.indexOf(original, cursor + 1)
    }
    expect(() => readZip(archive)).toThrow(/escapes the archive root/)
  })
})

describe('round trip against the file system', () => {
  let dir = ''

  afterEach(async () => {
    if (dir !== '') await rm(dir, { recursive: true, force: true })
    dir = ''
  })

  it('writes an archive that another reader opens', async () => {
    dir = await mkdtemp(join(tmpdir(), 'yomu-zip-'))
    const archive = createZip([{ name: 'settings.json', data: TEXT }])
    const path = join(dir, 'backup.zip')
    await writeFile(path, archive)
    const reopened = readZip(await readFile(path))
    expect(reopened[0].data.equals(TEXT)).toBe(true)
  })
})
