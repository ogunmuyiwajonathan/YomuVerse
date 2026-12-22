import { describe, expect, it } from 'vitest'

import {
  APP_TOUR_STEPS,
  READER_TOUR_STEPS,
  isCardStep,
  progressOf,
  stepsFor,
  type TourAction
} from './steps'

const byId = (id: string): (typeof APP_TOUR_STEPS)[number] | undefined =>
  APP_TOUR_STEPS.find((s) => s.id === id)

describe('tour steps', () => {
  it('app tour is a welcome card, seven anchored stops and a closing card', () => {
    const anchored = APP_TOUR_STEPS.filter((s) => !isCardStep(s))
    expect(anchored).toHaveLength(7)
    expect(APP_TOUR_STEPS).toHaveLength(9)
    expect(APP_TOUR_STEPS.map((s) => s.id)).toEqual([
      'welcome',
      'sidebar',
      'library',
      'extensions',
      'discover',
      'search',
      'details',
      'download',
      'finish'
    ])
    expect(APP_TOUR_STEPS.every((s) => s.tour === 'app')).toBe(true)
    // The tour carries the user across the app: rail, Library, Extensions (step 3), then
    // Discover. The title page is the one screen the tour reaches by clicking a card, and the
    // download stop names that same demo title so a fast-forwarded step still lands on it.
    const screens = new Set(anchored.map((s) => s.route ?? '').filter((route) => route !== ''))
    expect(screens).toEqual(new Set(['/library', '/extensions', '/browse', '/manga/900201']))
  })

  it('every anchored step is performed by the director, never gated on the user', () => {
    // No step is click-gated: every anchored step is info kind, so Next/Esc/Back always work.
    expect(APP_TOUR_STEPS.filter((s) => s.kind === 'click')).toHaveLength(0)
    const anchored = APP_TOUR_STEPS.filter((s) => !isCardStep(s))
    for (const step of anchored) {
      expect(step.script?.length ?? 0).toBeGreaterThan(0)
    }
    const actionsOf = (id: string): readonly TourAction[] => byId(id)?.script ?? []
    // Extensions: type the demo repo link, confirm the dialog, install the first demo source.
    const ext = actionsOf('extensions')
    expect(ext.some((a) => a.type === 'type' && a.anchor === 'repos-add')).toBe(true)
    expect(ext.some((a) => a.type === 'click' && a.anchor === 'confirm-dialog-confirm')).toBe(true)
    expect(ext.some((a) => a.type === 'click' && a.anchor === 'extension-install')).toBe(true)
    // Discover: Sources tab, picker, first option. Search is its own step: kind, type, submit.
    const disc = actionsOf('discover')
    expect(disc.some((a) => a.type === 'click' && a.anchor === 'browse-sources-tab')).toBe(true)
    expect(disc.some((a) => a.type === 'click' && a.anchor === 'browse-source-option')).toBe(true)
    const search = actionsOf('search')
    expect(search.some((a) => a.type === 'click' && a.anchor === 'browse-kind-search')).toBe(true)
    expect(search.some((a) => a.type === 'type' && a.anchor === 'browse-search-input')).toBe(true)
    expect(search.some((a) => a.type === 'click' && a.anchor === 'browse-search-submit')).toBe(true)
    // Details + download: open the title, add it, download two chapters, show the queue.
    expect(
      actionsOf('details').some((a) => a.type === 'click' && a.anchor === 'title-add-library')
    ).toBe(true)
    const dl = actionsOf('download')
    expect(dl.filter((a) => a.type === 'click' && a.anchor === 'chapter-download')).toHaveLength(2)
    expect(dl.some((a) => a.type === 'navigate' && a.route === '/downloads')).toBe(true)
  })

  it('counts the anchored steps only, so the cards do not dilute "Step 3 of 7"', () => {
    expect(progressOf('app', 0)).toBeNull() // welcome
    expect(progressOf('app', 1)).toEqual({ index: 0, total: 7 })
    expect(progressOf('app', 3)).toEqual({ index: 2, total: 7 }) // extensions is step 3
    expect(progressOf('app', 7)).toEqual({ index: 6, total: 7 })
    expect(progressOf('app', 8)).toBeNull() // finish
    expect(progressOf('app', 99)).toBeNull()
  })

  it('every title is five words or fewer and every body fits two lines', () => {
    for (const step of [...APP_TOUR_STEPS, ...READER_TOUR_STEPS]) {
      expect(step.title.split(/\s+/).length).toBeLessThanOrEqual(5)
      expect(step.body.split(/\s+/).length).toBeLessThanOrEqual(30)
      expect(step.body.endsWith('.')).toBe(true)
    }
  })

  it('reader tour is four scripted info steps and never claims middle-click', () => {
    expect(READER_TOUR_STEPS.map((s) => s.id)).toEqual([
      'back-title',
      'fit-zoom',
      'counter-scrubber',
      'gear'
    ])
    expect(READER_TOUR_STEPS.every((s) => s.kind === 'info')).toBe(true)
    for (const step of READER_TOUR_STEPS) {
      expect(step.body.toLowerCase()).not.toContain('middle')
      expect(step.script?.length ?? 0).toBeGreaterThan(0)
    }
    // The gear step opens the settings drawer, toggles the fit section, and closes it again.
    const gear = READER_TOUR_STEPS.find((s) => s.id === 'gear')
    const gearActions = (gear?.script ?? []).filter((a) => a.type === 'click')
    expect(gearActions.map((a) => (a.type === 'click' ? a.anchor : ''))).toEqual([
      'reader-gear',
      'reader-settings-fit',
      'reader-settings-close'
    ])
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
