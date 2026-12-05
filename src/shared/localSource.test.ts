import { describe, expect, it } from 'vitest'

import { LOCAL_SOURCE_PACKAGE, localSourceFolderName, localSourceSummary } from './localSource'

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