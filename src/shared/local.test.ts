import { describe, expect, it } from 'vitest'

import { isArchiveName, LOCAL_ARCHIVE_EXTENSIONS } from './local'

describe('isArchiveName (FR-DL-05)', () => {
  it('accepts .cbz and .zip in any case', () => {
    expect(isArchiveName('one-piece-01.cbz')).toBe(true)
    expect(isArchiveName('Berserk Vol 1.ZIP')).toBe(true)
    expect(isArchiveName('scan.CbZ')).toBe(true)
  })

  it('rejects names that only look like archives', () => {
    expect(isArchiveName('chapter.cbr')).toBe(false)
    expect(isArchiveName('book.pdf')).toBe(false)
    expect(isArchiveName('notes.zipx')).toBe(false)
    expect(isArchiveName('cbz')).toBe(false)
    expect(isArchiveName('')).toBe(false)
  })

  it('keeps the accepted extension list short and lower-case', () => {
    expect([...LOCAL_ARCHIVE_EXTENSIONS]).toEqual(['.cbz', '.zip'])
  })
})
