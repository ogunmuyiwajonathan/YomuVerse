import { describe, expect, it } from 'vitest'

import { requestDiscoverSearch, takeDiscoverSearch } from './handoff'

describe('the Discover → Sources title hand-off', () => {
  it('is empty until something is requested', () => {
    expect(takeDiscoverSearch()).toBeNull()
  })

  it('delivers a title exactly once', () => {
    requestDiscoverSearch('Sample Title 4')
    expect(takeDiscoverSearch()).toBe('Sample Title 4')
    expect(takeDiscoverSearch()).toBeNull()
  })

  it('replaces a pending title instead of queueing two searches', () => {
    requestDiscoverSearch('Sample Title 2')
    requestDiscoverSearch('Sample Title 9')
    expect(takeDiscoverSearch()).toBe('Sample Title 9')
    expect(takeDiscoverSearch()).toBeNull()
  })
})
