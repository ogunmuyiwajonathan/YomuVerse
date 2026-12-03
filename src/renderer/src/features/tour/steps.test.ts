import { describe, expect, it } from 'vitest'

import { APP_TOUR_STEPS, READER_TOUR_STEPS, stepsFor } from './steps'

describe('tour steps', () => {
  it('app tour has five hybrid steps in the SRS order', () => {
    expect(APP_TOUR_STEPS).toHaveLength(5)
    expect(APP_TOUR_STEPS.map((s) => s.id)).toEqual([
      'sidebar',
      'add-repo',
      'discover',
      'add-library',
      'download-chapter'
    ])
    expect(APP_TOUR_STEPS.map((s) => s.mode)).toEqual(['next', 'action', 'next', 'action', 'action'])
  })

  it('reader tour is at most five next-only steps and never claims middle-click', () => {
    expect(READER_TOUR_STEPS.length).toBeLessThanOrEqual(5)
    expect(READER_TOUR_STEPS.every((s) => s.mode === 'next')).toBe(true)
    for (const step of READER_TOUR_STEPS) {
      expect(step.body.toLowerCase()).not.toContain('middle')
      expect(step.body.toLowerCase()).not.toContain('middle-click')
    }
  })

  it('every step has non-empty id, target, title and body', () => {
    for (const step of [...APP_TOUR_STEPS, ...READER_TOUR_STEPS]) {
      expect(step.id).toBeTruthy()
      expect(step.target).toBeTruthy()
      expect(step.title).toBeTruthy()
      expect(step.body).toBeTruthy()
    }
  })

  it('stepsFor returns the right list', () => {
    expect(stepsFor('app')).toBe(APP_TOUR_STEPS)
    expect(stepsFor('reader')).toBe(READER_TOUR_STEPS)
  })
})
