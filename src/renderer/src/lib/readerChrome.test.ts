import { describe, expect, it } from 'vitest'

import { readerChromeFill, readerChromeStyle } from './readerChrome'

describe('reader chrome style (FR-RDR-52)', () => {
  it('paints the shipped surface at 100 %', () => {
    expect(readerChromeStyle(100)).toEqual({
      backgroundColor: 'color-mix(in oklab, var(--color-surface) 90%, transparent)',
      borderColor: 'color-mix(in oklab, var(--color-border) 100%, transparent)',
      backdropFilter: 'blur(8px)'
    })
  })

  it('lets the page through and adds blur at 50 %', () => {
    expect(readerChromeStyle(50)).toEqual({
      backgroundColor: 'color-mix(in oklab, var(--color-surface) 45%, transparent)',
      borderColor: 'color-mix(in oklab, var(--color-border) 50%, transparent)',
      backdropFilter: 'blur(16px)'
    })
  })

  it('leaves a pill its own border, so hover:border-accent keeps working', () => {
    expect(readerChromeFill(70)).toEqual({
      backgroundColor: 'color-mix(in oklab, var(--color-surface-raised) 63%, transparent)',
      backdropFilter: 'blur(13px)'
    })
    expect(readerChromeFill(70)).not.toHaveProperty('borderColor')
  })

  it('can paint a pill on the bar surface too', () => {
    expect(readerChromeFill(85, '--color-surface').backgroundColor).toBe(
      'color-mix(in oklab, var(--color-surface) 77%, transparent)'
    )
  })

  it('never emits a half step for a value off the ladder', () => {
    expect(readerChromeStyle(73)).toEqual(readerChromeStyle(70))
    expect(readerChromeFill(0)).toEqual(readerChromeFill(50))
  })
})
