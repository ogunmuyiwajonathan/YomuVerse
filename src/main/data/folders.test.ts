import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { checkFolder, resolveDownloadsDir } from './folders.js'

const dirs: string[] = []
async function temp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'yomu-folder-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('resolveDownloadsDir', () => {
  it('defaults under the Data folder', () => {
    expect(resolveDownloadsDir('D:/Yomu', null)).toBe(join('D:/Yomu', 'downloads'))
    expect(resolveDownloadsDir('D:/Yomu', '   ')).toBe(join('D:/Yomu', 'downloads'))
  })

  it('uses the saved folder when one is set', () => {
    expect(resolveDownloadsDir('D:/Yomu', 'E:/Manga')).toBe('E:/Manga')
  })
})

describe('checkFolder (FR-SETUP-02)', () => {
  it('creates a missing folder and proves it writable', async () => {
    const parent = await temp()
    const target = join(parent, 'nested', 'data')
    const result = await checkFolder(target)

    expect(result).toMatchObject({ path: target, ok: true, writable: true, message: null })
    expect(result.freeBytes).toBeGreaterThan(0)
    expect(result.totalBytes).toBeGreaterThanOrEqual(result.freeBytes)
  })

  it('reports a path that cannot be a folder instead of throwing', async () => {
    const parent = await temp()
    const file = join(parent, 'not-a-folder')
    await writeFile(file, 'x')

    const result = await checkFolder(file)
    expect(result.ok).toBe(false)
    expect(result.writable).toBe(false)
    expect(result.message).toMatch(/could not be created|not writable/u)
  })

  it('rejects a blank path with a message the wizard can show', async () => {
    const result = await checkFolder('   ')
    expect(result).toMatchObject({ ok: false, writable: false, message: 'Choose a folder first.' })
  })
})
