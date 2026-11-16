import { describe, expect, it } from 'vitest'

import { hiddenTagCount, TAGS_BEFORE_MORE, visibleTags } from './tags'

const MANY = Array.from({ length: 20 }, (_, index) => `tag-${index + 1}`)
const FEW = ['action', 'drama']

describe('title-page tags', () => {
  it('prints every tag while the list fits', () => {
    expect(visibleTags(FEW, false)).toEqual(FEW)
    expect(hiddenTagCount(FEW)).toBe(0)
  })

  it('prints the first eight and counts the rest', () => {
    const shown = visibleTags(MANY, false)
    expect(shown).toHaveLength(TAGS_BEFORE_MORE)
    expect(shown[0]).toBe('tag-1')
    expect(shown[shown.length - 1]).toBe('tag-8')
    expect(hiddenTagCount(MANY)).toBe(12)
  })

  it('prints them all once expanded, and still reports the count', () => {
    expect(visibleTags(MANY, true)).toEqual(MANY)
    expect(hiddenTagCount(MANY)).toBe(12)
  })
})
