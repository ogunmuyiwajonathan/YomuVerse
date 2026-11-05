import { describe, expect, it } from 'vitest'

import {
  CATEGORIES_EMPTY_STATE,
  DOWNLOADS_EMPTY_STATE,
  LIBRARY_EMPTY_STATE,
  RECENT_EMPTY_STATE,
  STATISTICS_EMPTY_STATE,
  UPDATES_EMPTY_STATE
} from './empty-states'

const ALL = [
  LIBRARY_EMPTY_STATE,
  UPDATES_EMPTY_STATE,
  RECENT_EMPTY_STATE,
  DOWNLOADS_EMPTY_STATE,
  CATEGORIES_EMPTY_STATE,
  STATISTICS_EMPTY_STATE
]

const FORBIDDEN = /engine|graphql|repo\w*|extension/i

describe('designed empty states (FR-UI-05)', () => {
  it.each(ALL)('has a short title, one message and one action — $title', (state) => {
    expect(state.title.trim().length).toBeGreaterThan(0)
    expect(state.title.length).toBeLessThanOrEqual(40)
    expect(state.description.trim().length).toBeGreaterThan(0)
    expect(state.description.length).toBeLessThanOrEqual(180)
    expect(state.actionLabel.trim().length).toBeGreaterThan(0)
  })

  it.each(ALL)('copy never uses forbidden jargon — $title', (state) => {
    const copy = `${state.title} ${state.description} ${state.actionLabel}`
    expect(copy).not.toMatch(FORBIDDEN)
  })

  it.each([
    [LIBRARY_EMPTY_STATE, 'Browse manga', '/browse'] as const,
    [UPDATES_EMPTY_STATE, 'Browse manga', '/browse'] as const,
    [RECENT_EMPTY_STATE, 'Browse manga', '/browse'] as const,
    [DOWNLOADS_EMPTY_STATE, 'Browse manga', '/browse'] as const,
    [STATISTICS_EMPTY_STATE, 'Browse manga', '/browse'] as const
  ])('routes its action to %s', (state, label, target) => {
    expect(state.actionLabel).toBe(label)
    expect(state.actionTo).toBe(target)
  })

  it('offers Add a category for Categories and no fake route', () => {
    expect(CATEGORIES_EMPTY_STATE.actionLabel).toBe('Add a category')
    expect('actionTo' in CATEGORIES_EMPTY_STATE).toBe(false)
  })
})
