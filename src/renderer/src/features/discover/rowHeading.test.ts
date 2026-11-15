import { describe, expect, it } from 'vitest'

import { ROW_HEADING_CLASS, SEE_ALL_LINK_CLASS, seeAllAriaLabel } from './rowHeading'

describe('the row heading and its See all link (owner report 2026-11-15)', () => {
  it('names every row in the link, so the control is not just "See all"', () => {
    expect(seeAllAriaLabel('Trending now')).toBe('See all Trending now titles')
    expect(seeAllAriaLabel('Sports')).toBe('See all Sports titles')
  })

  it('centres the word in the 32 px hit target instead of leaving it at the top', () => {
    // The bug: `min-height` on an inline box blockified it and the text stayed at the top, so the
    // tint painted a 32 px pill with 16 px of empty space under the word.
    expect(SEE_ALL_LINK_CLASS).toContain('inline-flex')
    expect(SEE_ALL_LINK_CLASS).toContain('items-center')
    expect(SEE_ALL_LINK_CLASS).toContain('hit-target')
    expect(SEE_ALL_LINK_CLASS).not.toContain('items-baseline')
  })

  it('gives the tint equal padding around the word', () => {
    expect(SEE_ALL_LINK_CLASS).toContain('px-2.5')
    expect(SEE_ALL_LINK_CLASS).toContain('py-1.5')
    expect(SEE_ALL_LINK_CLASS).toContain('rounded-md')
    expect(SEE_ALL_LINK_CLASS).toContain('hover:bg-hover-tint')
  })

  it('transitions colour over 120 ms and nothing that changes the layout', () => {
    expect(SEE_ALL_LINK_CLASS).toContain('transition-colors')
    expect(SEE_ALL_LINK_CLASS).toContain('duration-[120ms]')
    expect(SEE_ALL_LINK_CLASS).toContain('motion-reduce:transition-none')
    for (const forbidden of [
      'hover:p-',
      'hover:m-',
      'hover:w-',
      'hover:h-',
      'hover:translate',
      'hover:scale',
      'hover:text-lg',
      'hover:border-2',
      'transition-all'
    ]) {
      expect(SEE_ALL_LINK_CLASS).not.toContain(forbidden)
    }
  })

  it('keeps the heading and the link on one centred axis at a stable height', () => {
    expect(ROW_HEADING_CLASS).toContain('items-center')
    expect(ROW_HEADING_CLASS).toContain('min-h-8')
    expect(ROW_HEADING_CLASS).not.toContain('items-baseline')
  })
})
