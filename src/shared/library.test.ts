import { describe, expect, it } from 'vitest'

import {
  libraryActionLabel,
  libraryCountLabel,
  libraryToggleLabel,
  LIBRARY_PAGE_SIZE
} from './library'

describe('libraryCountLabel', () => {
  it('says nothing rather than zero', () => {
    expect(libraryCountLabel(0)).toBe('No titles yet')
  })

  it('keeps one title singular', () => {
    expect(libraryCountLabel(1)).toBe('1 title')
  })

  it('counts the shelf', () => {
    expect(libraryCountLabel(2)).toBe('2 titles')
    expect(libraryCountLabel(148)).toBe('148 titles')
  })
})

describe('libraryToggleLabel', () => {
  it('names the action when the title is not on the shelf', () => {
    expect(libraryToggleLabel(false)).toBe('Add to library')
  })

  it('names the state when it is', () => {
    expect(libraryToggleLabel(true)).toBe('In library')
  })
})

describe('libraryActionLabel', () => {
  it('always names what the click does, never the state', () => {
    expect(libraryActionLabel(false)).toBe('Add to library')
    expect(libraryActionLabel(true)).toBe('Remove from library')
  })
})

describe('LIBRARY_PAGE_SIZE', () => {
  it('is large enough that a normal shelf arrives in one answer', () => {
    expect(LIBRARY_PAGE_SIZE).toBeGreaterThanOrEqual(300)
  })
})
