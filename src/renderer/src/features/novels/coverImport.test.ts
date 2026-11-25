import { describe, expect, it } from 'vitest'

import {
  canImportCover,
  checkCoverFile,
  COVER_MAX_HEIGHT,
  COVER_MAX_SOURCE_BYTES,
  COVER_MAX_WIDTH,
  coverTargetSize
} from './coverImport'

describe('canImportCover', () => {
  it('offers the control only for a local novel with no cover', () => {
    expect(canImportCover({ source: 'local', thumbnail: null })).toBe(true)
    expect(canImportCover({ source: 'local', thumbnail: '' })).toBe(true)
    expect(canImportCover({ source: 'local', thumbnail: 'data:image/jpeg;base64,x' })).toBe(false)
  })

  it('never offers to replace a plugin novel cover', () => {
    expect(canImportCover({ source: 'plugin-repo', thumbnail: null })).toBe(false)
    expect(canImportCover({ source: 'plugin-repo', thumbnail: 'https://x/cover.jpg' })).toBe(false)
  })
})

describe('cover import guards', () => {
  it('accepts real images', () => {
    expect(checkCoverFile({ type: 'image/png', size: 100 })).toBeNull()
    expect(checkCoverFile({ type: 'IMAGE/JPEG', size: 100 })).toBeNull()
    expect(checkCoverFile({ type: 'image/webp', size: 100 })).toBeNull()
  })

  it('rejects non-images and enormous files before decoding', () => {
    expect(checkCoverFile({ type: 'text/plain', size: 10 })).toBe('not-an-image')
    expect(checkCoverFile({ type: '', size: 10 })).toBe('not-an-image')
    expect(checkCoverFile({ type: 'image/png', size: COVER_MAX_SOURCE_BYTES + 1 })).toBe('too-large')
  })

  it('fits a wide image to the cover width and keeps its aspect', () => {
    expect(coverTargetSize(1600, 800)).toEqual({ width: 480, height: 240 })
  })

  it('fits a tall image to the cover height', () => {
    expect(coverTargetSize(400, 1200)).toEqual({ width: 240, height: 720 })
  })

  it('never upscales a small image', () => {
    expect(coverTargetSize(200, 300)).toEqual({ width: 200, height: 300 })
  })

  it('falls back to the cover box for bad dimensions', () => {
    expect(coverTargetSize(0, 0)).toEqual({ width: COVER_MAX_WIDTH, height: COVER_MAX_HEIGHT })
    expect(coverTargetSize(Number.NaN, 100)).toEqual({ width: COVER_MAX_WIDTH, height: COVER_MAX_HEIGHT })
  })
})
