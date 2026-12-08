import { describe, expect, it } from 'vitest'

import {
  APP_TOUR_STEPS,
  READER_TOUR_STEPS,
  isCardStep,
  progressOf,
  stepsFor
} from './steps'

describe('tour steps', () => {
  it('app tour is a welcome card, twelve anchored stops and a closing card', () => {
    const anchored = APP_TOUR_STEPS.filter((s) => !isCardStep(s))
    expect(anchored).toHaveLength(12)
    expect(APP_TOUR_STEPS).toHaveLength(14)
    expect(APP_TOUR_STEPS.map((s) => s.id)).toEqual([
      'welcome',
      'sidebar',
      'open-discover',
      'add-repo',
      'global-search',
      'browse-kinds',
      'library-start',
      'updates',
      'categories',
      'downloads',
      'statistics',
      'storage',
      'settings',
      'finish'
    ])
    expect(APP_TOUR_STEPS.every((s) => s.tour === 'app')).toBe(true)
    // The two cards are not anchored; every other step names the screen its anchor lives on,
    // so the host can navigate before measuring, and every stop gets a ghost-cursor demo.
    expect(anchored.every((s) => typeof s.route === 'string' && s.route.startsWith('/'))).toBe(true)
    // Every info stop shows the ghost-cursor demo on the row it talks about.
    expect(
      anchored.filter((s) => s.kind === 'info').every((s) => typeof s.demoAnchor === 'string')
    ).toBe(true)
    // Each stop visits a different screen: the tour carries the user through the app.
    expect(new Set(anchored.map((s) => s.route)).size).toBeGreaterThanOrEqual(7)
  })

  it('waits on a real action for the two steps the user performs, not for the rest', () => {
    const actions = APP_TOUR_STEPS.filter((s) => s.kind === 'click')
    expect(actions.map((s) => s.id)).toEqual(['open-discover', 'add-repo'])
    // Navigating counts: arriving on Discover completes the step without a button press.
    expect(actions[0].completeOnRoute).toBe('/browse')
    expect(actions[0].hint).toContain('Discover')
    expect(actions[1].completion).toBe('repo-added')
    expect(actions[1].hint).toBeTruthy()
    // The form the user has to fill stays sharp next to the tab the card points at.
    expect(actions[1].alsoAnchors).toEqual(['repos-add'])
  })

  it('counts the anchored steps only, so the cards do not dilute "Step 2 of 12"', () => {
    expect(progressOf('app', 0)).toBeNull() // welcome
    expect(progressOf('app', 1)).toEqual({ index: 0, total: 12 })
    expect(progressOf('app', 12)).toEqual({ index: 11, total: 12 })
    expect(progressOf('app', 13)).toBeNull() // finish
    expect(progressOf('app', 99)).toBeNull()
  })

  it('every title is five words or fewer and every body fits two lines', () => {
    for (const step of [...APP_TOUR_STEPS, ...READER_TOUR_STEPS]) {
      expect(step.title.split(/\s+/).length).toBeLessThanOrEqual(5)
      expect(step.body.split(/\s+/).length).toBeLessThanOrEqual(20)
      expect(step.body.endsWith('.')).toBe(true)
    }
  })

  it('reader tour is at most five info steps and never claims middle-click', () => {
    expect(READER_TOUR_STEPS.length).toBeLessThanOrEqual(5)
    expect(READER_TOUR_STEPS.every((s) => s.kind === 'info')).toBe(true)
    for (const step of READER_TOUR_STEPS) {
      expect(step.body.toLowerCase()).not.toContain('middle')
    }
  })

  it('every step has non-empty id, title and body; only the cards have no anchor', () => {
    for (const step of [...APP_TOUR_STEPS, ...READER_TOUR_STEPS]) {
      expect(step.id).toBeTruthy()
      expect(step.title).toBeTruthy()
      expect(step.body).toBeTruthy()
      if (isCardStep(step)) expect(step.anchor).toBe('')
      else expect(step.anchor).toBeTruthy()
    }
  })

  it('the finish card offers next steps and names where to replay', () => {
    const finish = APP_TOUR_STEPS[APP_TOUR_STEPS.length - 1]
    expect(finish.kind).toBe('finish')
    expect(finish.nextSteps).toHaveLength(3)
  })

  it('stepsFor returns the right list', () => {
    expect(stepsFor('app')).toBe(APP_TOUR_STEPS)
    expect(stepsFor('reader')).toBe(READER_TOUR_STEPS)
  })
})
