import { describe, expect, it } from 'vitest'
import { isRemovedSourceMessage } from './discovery'

/**
 * The strings below are the ones the engine actually produced, captured on 2026-10-26 after
 * uninstalling the Akaza Scans extension with its Details page still open.
 */
describe('isRemovedSourceMessage', () => {
  it('recognises the engine’s "Missing source <id>" answer', () => {
    expect(
      isRemovedSourceMessage('engine GraphQL error: Missing source 8513894820944573933')
    ).toBe(true)
  })

  it('recognises the bare NPE a stale id throws', () => {
    expect(isRemovedSourceMessage('java.lang.NullPointerException')).toBe(true)
    expect(isRemovedSourceMessage('NullPointerException')).toBe(true)
    expect(isRemovedSourceMessage('engine GraphQL error: NPE')).toBe(true)
  })

  it('leaves ordinary failures alone', () => {
    expect(isRemovedSourceMessage('Could not connect to asuracomic.net')).toBe(false)
    expect(isRemovedSourceMessage('The source timed out. Retry in a moment.')).toBe(false)
    // Our own copy must never re-trigger the classification that produces it.
    expect(isRemovedSourceMessage('This source is no longer installed.')).toBe(false)
    expect(isRemovedSourceMessage('Missing chapters for this title')).toBe(false)
  })
})
