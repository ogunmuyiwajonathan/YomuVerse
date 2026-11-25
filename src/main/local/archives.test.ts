import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import JSZip from 'jszip'
import { afterEach, describe, expect, it } from 'vitest'

import { openArchiveBytes, openArchiveFile, readArchiveInfo } from './archives'

const dirs: string[] = []

async function dataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'yomu-archive-'))
  dirs.push(dir)
  return dir
}

async function zipOf(entries: Record<string, string>): Promise<Buffer> {
  const zip = new JSZip()
  for (const [name, body] of Object.entries(entries)) zip.file(name, body)
  return zip.generateAsync({ type: 'nodebuffer' })
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('local archives (FR-DL-05)', () => {
  it('keeps image pages in natural order and skips non-images', async () => {
    const root = await dataDir()
    const bytes = await zipOf({
      '10.jpg': 'ten',
      '2.png': 'two',
      '__MACOSX/._2.png': 'metadata',
      'readme.txt': 'not a page',
      'nested/1.webp': 'one'
    })
    const archive = await openArchiveBytes(root, 'Chapter 12', bytes)
    expect(archive.name).toBe('Chapter 12')
    expect(archive.pages).toHaveLength(3)
    expect(archive.pages).toEqual(['0001.webp', '0002.png', '0003.jpg'])
  })

  it('shows the file name without its archive extension', async () => {
    const root = await dataDir()
    const bytes = await zipOf({ '1.png': 'one' })
    expect((await openArchiveBytes(root, 'Synthetic Vol 1.CBZ', bytes)).name).toBe('Synthetic Vol 1')
    expect((await openArchiveBytes(root, 'folder/scan.zip', bytes)).name).toBe('scan')
    expect((await openArchiveBytes(root, '   ', bytes)).name).toBe('Untitled archive')
  })

  it('refuses an archive with no page images', async () => {
    const root = await dataDir()
    const bytes = await zipOf({ 'readme.txt': 'nothing to paint' })
    await expect(openArchiveBytes(root, 'Empty', bytes)).rejects.toThrow(/no page images/i)
  })

  it('opens a file by path and reopens it by id', async () => {
    const root = await dataDir()
    const file = join(root, 'Dropped.zip')
    await writeFile(file, await zipOf({ '1.jpg': 'one', '2.jpg': 'two' }))
    const archive = await openArchiveFile(root, file)
    expect(archive.name).toBe('Dropped')
    expect(archive.pages).toEqual(['0001.jpg', '0002.jpg'])

    const reopened = await readArchiveInfo(root, archive.id)
    expect(reopened).toEqual(archive)
  })

  it('rejects a non-archive extension and an unknown id', async () => {
    const root = await dataDir()
    await expect(openArchiveFile(root, join(root, 'book.rar'))).rejects.toThrow(/\.cbz or \.zip/)
    await expect(readArchiveInfo(root, 'not-an-id')).rejects.toThrow(/not one of ours/)
    await expect(readArchiveInfo(root, '0123456789abcdef')).rejects.toThrow(/not unpacked/)
  })
})
