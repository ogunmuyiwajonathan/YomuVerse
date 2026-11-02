import { describe, expect, it } from 'vitest'
import { countActiveFilters, isRemovedSourceMessage, nextBrowsePage, type SourceFilter } from './discovery'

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

describe('countActiveFilters', () => {
  const filters: readonly SourceFilter[] = [
    { kind: 'select', position: 1, name: 'Status', default: 0, values: ['All', 'Ongoing'] },
    { kind: 'checkbox', position: 2, name: 'Completed only', default: false },
    { kind: 'text', position: 3, name: 'Author', default: '' },
    {
      kind: 'sort',
      position: 4,
      name: 'Sort By',
      default: { index: 0, ascending: true },
      values: ['Latest', 'Title']
    },
    {
      kind: 'group',
      position: 5,
      name: 'Genres',
      children: [{ kind: 'tristate', position: 1, name: 'Action', default: 'IGNORE' }]
    }
  ]

  it('counts nothing when every control is still at its default', () => {
    expect(countActiveFilters(filters, {})).toBe(0)
    // A value written back to its default is not an applied filter.
    expect(countActiveFilters(filters, { '1': 0, '2': false, '3': '' })).toBe(0)
    expect(countActiveFilters(filters, { '4': { index: 0, ascending: true } })).toBe(0)
  })

  it('counts each control the user changed, including group children', () => {
    expect(countActiveFilters(filters, { '1': 1 })).toBe(1)
    expect(countActiveFilters(filters, { '1': 1, '2': true, '3': 'Oda' })).toBe(3)
    expect(countActiveFilters(filters, { '4': { index: 1, ascending: false } })).toBe(1)
    expect(countActiveFilters(filters, { '5.1': 'EXCLUDE' })).toBe(1)
  })
})

describe('nextBrowsePage', () => {
  const page = (number: number, hasNextPage: boolean) => ({
    ok: true as const,
    data: { page: number, hasNextPage, mangas: [] }
  })

  it('asks for the page the source says exists', () => {
    expect(nextBrowsePage(page(1, true))).toBe(2)
    expect(nextBrowsePage(page(7, true))).toBe(8)
  })

  it('stops at the end of the list', () => {
    expect(nextBrowsePage(page(3, false))).toBeUndefined()
    expect(nextBrowsePage(undefined)).toBeUndefined()
  })

  it('stops on a failed page so the failure is never hidden', () => {
    expect(
      nextBrowsePage({ ok: false, error: { kind: 'source_unavailable', message: 'gone' } })
    ).toBeUndefined()
  })
})
