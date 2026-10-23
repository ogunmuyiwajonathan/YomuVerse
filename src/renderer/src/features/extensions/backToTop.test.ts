import { describe, expect, it } from 'vitest'

import { BACK_TO_TOP_AFTER, shouldShowBackToTop } from './backToTop'

describe('shouldShowBackToTop', () => {
  it('stays hidden at the top', () => {
    expect(shouldShowBackToTop(0)).toBe(false)
  })

  it('stays hidden just below the threshold', () => {
    expect(shouldShowBackToTop(BACK_TO_TOP_AFTER - 1)).toBe(false)
  })

  it('appears at the threshold and stays visible deeper down', () => {
    expect(shouldShowBackToTop(BACK_TO_TOP_AFTER)).toBe(true)
    expect(shouldShowBackToTop(4_000)).toBe(true)
  })
})
