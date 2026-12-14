import { describe, expect, it } from 'vitest'

import {
  LOCAL_SOURCE_PACKAGE,
  isLocalSourcePackage,
  localSourceFolderName,
  localSourceSummary,
  withoutLocalExtension,
  withoutLocalSource
} from './localSource'

describe('localSourceSummary (FR-DL-08)', () => {
  it('says nothing is chosen when the folder is null', () => {
    expect(localSourceSummary({ dir: null, sourceId: null, indexed: 0 })).toBe('No folder chosen.')
  })

  it('counts one title and many titles in plain words', () => {
    expect(localSourceSummary({ dir: 'C:/comics', sourceId: '0', indexed: 1 })).toBe(
      '1 title indexed from this folder.'
    )
    expect(localSourceSummary({ dir: 'C:/comics', sourceId: '0', indexed: 12 })).toBe(
      '12 titles indexed from this folder.'
    )
  })
})

describe('localSourceFolderName', () => {
  it('takes the last segment of either separator style', () => {
    expect(localSourceFolderName('C:\\comics\\Action')).toBe('Action')
    expect(localSourceFolderName('C:/comics/Action/')).toBe('Action')
    expect(localSourceFolderName('Action')).toBe('Action')
  })
})

describe('LOCAL_SOURCE_PACKAGE', () => {
  it('names the engine built-in local source', () => {
    expect(LOCAL_SOURCE_PACKAGE).toBe('eu.kanade.tachiyomi.source.local')
  })
})

describe('withoutLocalSource / withoutLocalExtension', () => {
  const source = (pkgName: string): { id: string; extension: { pkgName: string; name: string; lang: string } } => ({
    id: pkgName,
    extension: { pkgName, name: pkgName, lang: 'en' }
  })
  const extension = (pkgName: string): { pkgName: string; name: string } => ({ pkgName, name: pkgName })

  it('recognises only the exact package', () => {
    expect(isLocalSourcePackage(LOCAL_SOURCE_PACKAGE)).toBe(true)
    expect(isLocalSourcePackage('eu.kanade.tachiyomi.source.local2')).toBe(false)
    expect(isLocalSourcePackage(null)).toBe(false)
    expect(isLocalSourcePackage(undefined)).toBe(false)
  })

  it('hides the built-in local source when no folder is chosen', () => {
    const entries = [source('a.b'), source(LOCAL_SOURCE_PACKAGE)]
    expect(withoutLocalSource(entries, false).map((e) => e.id)).toEqual(['a.b'])
    expect(
      withoutLocalExtension([extension('a.b'), extension(LOCAL_SOURCE_PACKAGE)], false).map(
        (e) => e.pkgName
      )
    ).toEqual(['a.b'])
  })

  it('keeps it when a folder is chosen', () => {
    const entries = [source('a.b'), source(LOCAL_SOURCE_PACKAGE)]
    expect(withoutLocalSource(entries, true)).toEqual(entries)
    expect(
      withoutLocalExtension([extension('a.b'), extension(LOCAL_SOURCE_PACKAGE)], true)
    ).toHaveLength(2)
  })
})