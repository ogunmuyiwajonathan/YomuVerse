import { describe, expect, it } from 'vitest'

import { APP_TOUR_STEPS, READER_TOUR_STEPS, stepsFor } from './steps'

describe('tour steps', () => {
  it('app tour has five steps on screens that exist on a fresh install', () => {
    expect(APP_TOUR_STEPS).toHaveLength(5)
    expect(APP_TOUR_STEPS.map((s) => s.id)).toEqual([
      'sidebar',
      'library-start',
      'global-search',
      'browse-kinds',
      'add-repo'
    ])
    expect(APP_TOUR_STEPS.every((s) => s.tour === 'app')).toBe(true)
    // Every app step names the screen its anchor lives on, so the host can navigate first.
    expect(APP_TOUR_STEPS.every((s) => typeof s.route === 'string' && s.route.startsWith('/'))).toBe(
      true
    )
  })

  it('only the repo step waits on a real action', () => {
    const actions = APP_TOUR_STEPS.filter((s) => s.kind !== 'info')
    expect(actions.map((s) => s.id)).toEqual(['add-repo'])
    expect(actions[0].completion).toBe('repo-added')
    expect(actions[0].hint).toBeTruthy()
  })

  it('reader tour is at most five info steps and never claims middle-click', () => {
    expect(READER_TOUR_STEPS.length).toBeLessThanOrEqual(5)
    expect(READER_TOUR_STEPS.every((s) => s.kind === 'info')).toBe(true)
    for (const step of READER_TOUR_STEPS) {
      expect(step.body.toLowerCase()).not.toContain('middle')
    }
  })

  it('every step has non-empty id, anchor, title and body', () => {
    for (const step of [...APP_TOUR_STEPS, ...READER_TOUR_STEPS]) {
      expect(step.id).toBeTruthy()
      expect(step.anchor).toBeTruthy()
      expect(step.title).toBeTruthy()
      expect(step.body).toBeTruthy()
    }
  })

  it('stepsFor returns the right list', () => {
    expect(stepsFor('app')).toBe(APP_TOUR_STEPS)
    expect(stepsFor('reader')).toBe(READER_TOUR_STEPS)
  })
})
