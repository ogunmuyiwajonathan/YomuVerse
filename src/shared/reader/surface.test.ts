import { describe, expect, it } from 'vitest'

import {
  DEFAULT_CUSTOM_BACKGROUND,
  colorToHex6,
  parseReaderColor,
  readerColorAlpha,
  readerSurfaceColor,
  withReaderColorAlpha
} from './surface'

describe('parseReaderColor', () => {
  it('expands short hex and lowercases long hex', () => {
    expect(parseReaderColor('#abc')).toBe('#aabbcc')
    expect(parseReaderColor('#A1B2C3')).toBe('#a1b2c3')
  })

  it('reads a hex alpha into rgba', () => {
    expect(parseReaderColor('#11223380')).toBe('rgba(17, 34, 51, 0.502)')
    expect(parseReaderColor('#0000')).toBe('rgba(0, 0, 0, 0)')
  })

  it('reads rgb() and rgba()', () => {
    expect(parseReaderColor('rgb(10, 20, 30)')).toBe('#0a141e')
    expect(parseReaderColor('  RGBA( 10 , 20 , 30 , 0.4 ) ')).toBe('rgba(10, 20, 30, 0.4)')
  })

  it('rejects anything that is not a safe colour', () => {
    expect(parseReaderColor('red')).toBeNull()
    expect(parseReaderColor('#12')).toBeNull()
    expect(parseReaderColor('#gggggg')).toBeNull()
    expect(parseReaderColor('rgb(300, 0, 0)')).toBeNull()
    expect(parseReaderColor('rgba(1, 2, 3, 2)')).toBeNull()
    expect(parseReaderColor('rgb(1, 2,)')).toBeNull()
    expect(parseReaderColor('')).toBeNull()
  })
})

describe('colorToHex6', () => {
  it('gives the colour input a hex value even for rgba', () => {
    expect(colorToHex6('rgba(10, 20, 30, 0.4)')).toBe('#0a141e')
    expect(colorToHex6('#abc')).toBe('#aabbcc')
    expect(colorToHex6('nope')).toBeNull()
  })
})

describe('alpha helpers', () => {
  it('reads the current alpha, defaulting to opaque', () => {
    expect(readerColorAlpha('rgba(1, 2, 3, 0.25)')).toBe(0.25)
    expect(readerColorAlpha('#11223380')).toBeCloseTo(0.502, 3)
    expect(readerColorAlpha('#112233')).toBe(1)
    expect(readerColorAlpha('nope')).toBe(1)
  })

  it('keeps the colour and replaces the alpha', () => {
    expect(withReaderColorAlpha('#112233', 0.5)).toBe('rgba(17, 34, 51, 0.5)')
    expect(withReaderColorAlpha('rgba(1, 2, 3, 0.25)', 1)).toBe('#010203')
    expect(withReaderColorAlpha('nope', 0.5)).toBeNull()
  })
})

describe('readerSurfaceColor', () => {
  it('leaves the themed background alone for Default', () => {
    expect(readerSurfaceColor('default', DEFAULT_CUSTOM_BACKGROUND)).toBeNull()
  })

  it('returns the fixed presets', () => {
    expect(readerSurfaceColor('black', DEFAULT_CUSTOM_BACKGROUND)).toBe('#000000')
    expect(readerSurfaceColor('light', DEFAULT_CUSTOM_BACKGROUND)).toBe('#f4f4f5')
    expect(readerSurfaceColor('sepia', DEFAULT_CUSTOM_BACKGROUND)).toBe('#8a6247')
  })

  it('normalises a custom colour and falls back on a broken one', () => {
    expect(readerSurfaceColor('custom', 'rgba(1, 2, 3, 0.5)')).toBe('rgba(1, 2, 3, 0.5)')
    expect(readerSurfaceColor('custom', 'not a colour')).toBe(DEFAULT_CUSTOM_BACKGROUND)
  })
})
