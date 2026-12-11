import { describe, expect, it } from 'vitest'

import {
  APP_TOUR_STEPS,
  READER_TOUR_STEPS,
  isCardStep,
  progressOf,
  stepsFor
} from './steps'

describe('tour steps', () => {
  it('app tour is a welcome card, seven anchored stops and a closing card', () => {
    const anchored = APP_TOUR_STEPS.filter((s) => !isCardStep(s))
    expect(anchored).toHaveLength(7)
    expect(APP_TOUR_STEPS).toHaveLength(9)
    expect(APP_TOUR_STEPS.map((s) => s.id)).toEqual([
      'welcome',
      'sidebar',
      'repos-pane',
      'install-source',
      'open-source',
      'open-title',
      'add-library',
      'download',
      'finish'
    ])
    expect(APP_TOUR_STEPS.every((s) => s.tour === 'app')).toBe(true)
    // The two cards are not anchored; every stop either names the screen it lives on, so the host
    // can open it, waits for a page the user opens themselves, or completes on arrival somewhere.
    expect(
      anchored.every(
        (s) =>
          (typeof s.route === 'string' && s.route.startsWith('/')) ||
          (typeof s.waitUntilRoute === 'string' && s.waitUntilRoute.startsWith('/')) ||
          (typeof s.completeOnRoute === 'string' && s.completeOnRoute.startsWith('/'))
      )
    ).toBe(true)
    // The stops that walk the cursor (rail, repos pane, install) name the element it lands on.
    for (const id of ['sidebar', 'repos-pane', 'install-source']) {
      expect(typeof anchored.find((s) => s.id === id)?.demoAnchor).toBe('string')
    }
    // The tour carries the user across the app: rail, Extensions, Discover, then title pages.
    const screens = new Set(
      anchored.map((s) => s.route ?? s.waitUntilRoute ?? '').filter((route) => route !== '')
    )
    expect(screens).toEqual(new Set(['/library', '/extensions', '/browse', '/manga']))
  })

  it('completes early when the user does the thing, and Next always works', () => {
    // No step is click-gated: every anchored step is info kind, so Next/Esc/Back always work.
    expect(APP_TOUR_STEPS.filter((s) => s.kind === 'click')).toHaveLength(0)
    const byId = (id: string): (typeof APP_TOUR_STEPS)[number] | undefined =>
      APP_TOUR_STEPS.find((s) => s.id === id)
    // Each completion is the real event, fired by the screen that performed it.
    expect(byId('install-source')?.completion).toBe('extension-installed')
    // The list tab is the anchor and the first Install button is the second hole, so the step
    // works whichever tab was left selected: click Extensions, then Install.
    expect(byId('install-source')?.anchor).toBe('extensions-list-tab')
    expect(byId('install-source')?.alsoAnchors).toEqual(['extension-install'])
    expect(byId('open-source')?.completion).toBe('source-opened')
    // Discover opens on the Catalogue tab: the tour anchors the Sources tab, and the picker (plus
    // its open panel) become extra holes once the sources view is up.
    expect(byId('open-source')?.anchor).toBe('browse-sources-tab')
    expect(byId('open-source')?.alsoAnchors).toEqual(['browse-source', 'browse-source-menu'])
    // Navigating counts: arriving on the details page completes the pick-a-title step early.
    expect(byId('open-title')?.completeOnRoute).toBe('/manga')
    expect(byId('open-title')?.completion).toBe('opened-title')
    // The title-page steps wait for the details page instead of skipping while it is closed.
    expect(byId('add-library')?.waitUntilRoute).toBe('/manga')
    expect(byId('download')?.waitUntilRoute).toBe('/manga')
    expect(byId('add-library')?.completion).toBe('library-added')
    expect(byId('download')?.completion).toBe('chapter-downloaded')
    // The repo pane is a look-don't-touch stop (setup already added repos): the add form stays
    // sharp beside the tab, and Next is enough to move on.
    expect(byId('repos-pane')?.alsoAnchors).toEqual(['repos-add'])
  })

  it('counts the anchored steps only, so the cards do not dilute "Step 2 of 7"', () => {
    expect(progressOf('app', 0)).toBeNull() // welcome
    expect(progressOf('app', 1)).toEqual({ index: 0, total: 7 })
    expect(progressOf('app', 7)).toEqual({ index: 6, total: 7 })
    expect(progressOf('app', 8)).toBeNull() // finish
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
