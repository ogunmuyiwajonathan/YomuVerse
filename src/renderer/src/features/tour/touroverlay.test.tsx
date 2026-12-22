// @vitest-environment jsdom
/**
 * FR-UI-09 / FR-RDR-50 tour overlay.
 *
 * Static markup tests render with `renderToStaticMarkup`; interactive paths (key guard,
 * keyboard drag, close confirm, finish-card actions) mount into jsdom.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { APP_TOUR_STEPS, READER_TOUR_STEPS } from './steps'
import {
  TourOverlay,
  clampCardOffset,
  isTourKeyAllowed,
  nudgeCardOffset,
  placeCard,
  primaryFinishesTour,
  tourKeyDisposition
} from './touroverlay'

const fakeRect = {
  top: 100,
  left: 100,
  bottom: 140,
  right: 200,
  width: 100,
  height: 40,
  x: 100,
  y: 100,
  toJSON: () => ({})
} as DOMRect

/** The first anchored step: the rail. The welcome card is index 0 and has no anchor. */
const rail = APP_TOUR_STEPS[1]
/** The welcome and finish cards are not counted in "Step N of M". */
const ANCHORED = APP_TOUR_STEPS.length - 2

/** The whole opening tag that contains `needle`, so a test can read its classes and style. */
function tagOf(html: string, needle: string): string {
  const at = html.indexOf(needle)
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1)
}

function renderOverlay(overrides: Partial<Parameters<typeof TourOverlay>[0]> = {}): string {
  return renderToStaticMarkup(
    <TourOverlay
      step={rail}
      index={1}
      total={APP_TOUR_STEPS.length}
      onNext={vi.fn()}
      onBack={vi.fn()}
      onFinish={vi.fn()}
      onEndTour={vi.fn()}
      onPause={vi.fn()}
      rect={fakeRect}
      {...overrides}
    />
  )
}

describe('TourOverlay', () => {
  it('renders the step card with its icon, progress and controls', () => {
    const html = renderOverlay()
    expect(html).toContain('data-testid="tour-card"')
    expect(html).toContain(rail.title)
    expect(html).toContain(`Step 1 of ${ANCHORED}`)
    expect(html).toContain('data-testid="tour-next"')
    expect(html).toContain('data-testid="tour-skip-tour"')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    // An info step has one primary and a quiet skip; Back appears from the second step and
    // Skip step belongs to action steps only.
    expect(html).not.toContain('data-testid="tour-back"')
    expect(html).not.toContain('data-testid="tour-skip-step"')
  })

  it('shows the shortcut as keycaps', () => {
    const html = renderOverlay()
    expect(html).toContain('data-testid="tour-keycaps"')
    expect(html).toContain('Ctrl')
    expect(html).toContain('B')
  })

  it('still renders the card when the rect is missing, so the tour is never invisible', () => {
    const html = renderOverlay({ rect: null })
    expect(html).toContain('data-testid="tour-card"')
    expect(html).toContain(rail.title)
    // No spotlight ring while the anchor is not measured.
    expect(html).not.toContain('data-testid="tour-spotlight"')
  })

  it('shields the whole page even while its anchor is missing, so page clicks do nothing', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[4], index: 4, rect: null })
    expect(html).toContain('data-testid="tour-card"')
    // Automatic tour: Next is always there, and the full-window shield (not cut-out blockers)
    // covers the page even before the anchor mounts.
    expect(html).toContain('data-testid="tour-next"')
    expect(html).toContain('data-testid="tour-shield"')
    expect(html).not.toContain('data-testid="tour-blocker"')
    const info = renderOverlay({ rect: null })
    expect(info).toContain('data-testid="tour-shield"')
    expect(info).not.toContain('data-testid="tour-blocker"')
  })

  it('offers Back from the second anchored step', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[3], index: 3 })
    expect(html).toContain('data-testid="tour-back"')
    expect(html).toContain(`Step 3 of ${ANCHORED}`)
  })

  it('shows Next on every step kind and never a Your-turn hint or Skip step', () => {
    const action = { ...APP_TOUR_STEPS[3], kind: 'click' as const }
    const html = renderOverlay({ step: action, index: 3 })
    expect(action.kind).toBe('click')
    // Automatic tour: even a click-kind step is presented, not waited on.
    expect(html).toContain('data-testid="tour-next"')
    expect(html).not.toContain('data-testid="tour-action-hint"')
    expect(html).not.toContain('Your turn')
    expect(html).not.toContain('data-testid="tour-skip-step"')
  })

  it('marks the success beat on the card and the spotlight', () => {
    const html = renderOverlay({
      step: { ...APP_TOUR_STEPS[3], kind: 'click' as const },
      index: 3,
      celebrate: true
    })
    expect(html).toContain('data-celebrate="true"')
    expect(html).not.toContain('data-testid="tour-action-hint"')
    // A completed action step stops pulsing the ring.
    expect(html).not.toContain('motion-safe:animate-pulse')
  })

  it('welcomes with two choices and no step chrome', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[0], index: 0 })
    expect(html).toContain('data-testid="tour-welcome"')
    expect(html).toContain('Welcome to YomuVerse')
    expect(html).toContain('Take the 1-minute tour')
    expect(html).toContain('data-testid="tour-skip-tour"')
    expect(html).not.toContain('data-testid="tour-back"')
    expect(html).not.toContain('data-testid="tour-progress"')
  })

  it('closes with next steps and where to replay', () => {
    const finish = APP_TOUR_STEPS[APP_TOUR_STEPS.length - 1]
    const html = renderOverlay({ step: finish, index: APP_TOUR_STEPS.length - 1 })
    expect(html).toContain('data-testid="tour-finish"')
    expect(html).toContain('You’re set')
    expect(html.match(/data-testid="tour-next-step"/g)).toHaveLength(3)
    expect(html).toContain('data-testid="tour-replay-note"')
    expect(html).toContain('Finish')
  })

  it('labels the last reader step Finish', () => {
    const last = READER_TOUR_STEPS[READER_TOUR_STEPS.length - 1]
    const html = renderOverlay({
      step: last,
      index: READER_TOUR_STEPS.length - 1,
      total: READER_TOUR_STEPS.length
    })
    expect(html).toContain('Finish')
    expect(html).toContain(`Step ${READER_TOUR_STEPS.length} of ${READER_TOUR_STEPS.length}`)
  })

  it('dims through one masked scrim and never blurs, so the target stays crisp', () => {
    const html = renderOverlay()
    const scrim = tagOf(html, 'data-testid="tour-scrim"')
    // One element carries the dim, and the same clip path cuts the target out of it.
    expect(scrim).toContain('rgba(8, 11, 22, 0.68)')
    expect(scrim).toContain('clip-path:path(')
    expect(html.match(/clip-path:/g)).toHaveLength(1)
    // Regression: the scrim used to carry a backdrop blur, and Chromium does not clip a
    // backdrop-filter with clip-path, so the target inside its own hole came out fuzzy. There is
    // no blur anywhere in the overlay now.
    expect(html).not.toMatch(/backdrop-blur/)
    expect(html).not.toMatch(/blur-lg|blur-sm|blur-xl|blur-\[/)
    expect(html).not.toContain('filter:')
    // The accent ring is drawn above the scrim, never under it.
    expect(html.indexOf('data-testid="tour-spotlight"')).toBeGreaterThan(
      html.indexOf('data-testid="tour-scrim"')
    )
  })

  it('shields the whole page: only the card takes real clicks, the hole is visual only', () => {
    const html = renderOverlay()
    // The root and every decorative layer pass clicks through; the full-window shield and the
    // card itself take them. There are no cut-out blocker cells in the automatic tour.
    expect(tagOf(html, 'data-testid="tour-overlay"')).toContain('pointer-events-none')
    expect(tagOf(html, 'data-testid="tour-scrim"')).toContain('pointer-events-none')
    expect(tagOf(html, 'data-testid="tour-spotlight"')).toContain('pointer-events-none')
    expect(tagOf(html, 'data-testid="tour-card"')).toContain('pointer-events-auto')
    const shield = tagOf(html, 'data-testid="tour-shield"')
    expect(shield).toContain('pointer-events-auto')
    expect(shield).toContain('inset-0')
    expect(html).not.toContain('data-testid="tour-blocker"')
  })

  it('keeps the scrim outline fixed, so a resize cannot animate uncovered bands', () => {
    const small = tagOf(renderOverlay(), 'data-testid="tour-scrim"')
    const big = tagOf(
      renderOverlay({
        rect: { ...fakeRect, width: 900, height: 300, right: 1000, bottom: 400 } as DOMRect
      }),
      'data-testid="tour-scrim"'
    )
    // The outer rectangle is a constant far outside any window; only the holes are interpolated.
    expect(small).toContain('M-9999,-9999H9999V9999H-9999Z')
    expect(big).toContain('M-9999,-9999H9999V9999H-9999Z')
    // Nothing window-sized is baked into the path, so a resize changes only the holes.
    expect(small.slice(small.indexOf('M-9999'))).toMatch(/^M-9999,-9999H9999V9999H-9999Z/)
  })

  it('punches a rounded hole with four corners, so the cut-out is not a hard box', () => {
    const html = renderOverlay()
    const scrim = tagOf(html, 'data-testid="tour-scrim"')
    const path = scrim.slice(scrim.indexOf('clip-path:path('))
    // The window rectangle plus one hole per slot, each hole rounded with four arcs.
    expect(path.match(/A[\d.]+,[\d.]+ 0 0 0 /g)?.length).toBe(12)
  })

  it('moves the card with a transform, so a step change glides instead of reflowing', () => {
    const html = renderOverlay()
    const card = tagOf(html, 'data-testid="tour-card"')
    expect(card).toContain('transform:translate3d(')
    expect(card).toContain('transition:transform')
  })

  it('cross-fades the step body so new copy arrives with the glide', () => {
    const html = renderOverlay()
    expect(tagOf(html, 'data-testid="tour-body"')).toContain('tour-step-in')
  })

  it('never shows the demo chip on the automatic tour card', () => {
    for (const [i, step] of APP_TOUR_STEPS.entries()) {
      const html = renderOverlay({ step, index: i })
      expect(html).not.toContain('data-testid="tour-demo-chip"')
      expect(html).not.toContain('Demo — sample content')
    }
  })

  it('puts a keyboard-reachable drag button and a close button on the card', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[3], index: 3 })
    const handle = tagOf(html, 'data-testid="tour-drag-handle"')
    expect(handle).toContain('<button')
    expect(handle).toContain('type="button"')
    expect(handle).toContain('aria-label="Move tour card"')
    expect(handle).not.toContain('aria-hidden="true"')
    expect(handle).toContain('cursor-grab')
    expect(handle).toContain('touch-none')
    expect(html).toContain('data-testid="tour-close"')
    expect(html).toContain('aria-label="Close tour"')
    // The centred welcome card has the same controls.
    const welcome = renderOverlay({ step: APP_TOUR_STEPS[0], index: 0 })
    expect(welcome).toContain('data-testid="tour-drag-handle"')
    expect(welcome).toContain('data-testid="tour-close"')
  })

  it('renders Forwarding… with Next disabled while a forwarded run is settling', () => {
    const base = renderOverlay({ step: APP_TOUR_STEPS[2], index: 2 })
    expect(tagOf(base, 'data-testid="tour-next"')).not.toContain('disabled')
    expect(base).toContain('>Next<')

    const html = renderOverlay({ step: APP_TOUR_STEPS[2], index: 2, forwarding: true })
    const next = tagOf(html, 'data-testid="tour-next"')
    expect(next).toContain('disabled=""')
    expect(html).toContain('Forwarding...')
    // Back stays usable while forwarding: pressing it cancels the pending forward and steps back.
    const back = tagOf(html, 'data-testid="tour-back"')
    expect(back).not.toContain('disabled')
    expect(back).toContain('cursor-pointer')
  })

  it('keeps the closing card direct-finish while the last scripted step advances first', () => {
    const finish = APP_TOUR_STEPS[APP_TOUR_STEPS.length - 1]
    const gear = READER_TOUR_STEPS[READER_TOUR_STEPS.length - 1]
    expect(finish.kind).toBe('finish')
    expect(primaryFinishesTour(finish)).toBe(true)
    expect(gear.id).toBe('gear')
    expect(gear.kind).toBe('info')
    // Route through the forward controller first: its settle calls the host finish.
    expect(primaryFinishesTour(gear)).toBe(false)
    expect(primaryFinishesTour(APP_TOUR_STEPS[0])).toBe(false)
  })

  it('renders the shield and scrim unconditionally, with no app-dialog yield', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[4], index: 4, rect: null })
    expect(html).toContain('data-testid="tour-shield"')
    expect(html).toContain('data-testid="tour-scrim"')
    // There is no separate blocker element: the only clickable thing is the card.
    expect(html).not.toContain('data-testid="tour-blocker"')
    expect(tagOf(html, 'data-testid="tour-shield"')).toContain('pointer-events-auto')
  })
})

describe('isTourKeyAllowed', () => {
  const key = (
    k: string,
    mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}
  ) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods })

  it('lets only the tour keys through', () => {
    for (const k of ['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'Escape']) {
      expect(isTourKeyAllowed(key(k))).toBe(true)
    }
    expect(isTourKeyAllowed(key('Tab', { shiftKey: true }))).toBe(true)
  })

  it('blocks app shortcuts, modifier combos and other keys', () => {
    expect(isTourKeyAllowed(key('?'))).toBe(false)
    expect(isTourKeyAllowed(key('b', { ctrlKey: true }))).toBe(false)
    expect(isTourKeyAllowed(key('k', { ctrlKey: true }))).toBe(false)
    expect(isTourKeyAllowed(key('Enter', { ctrlKey: true }))).toBe(false)
    expect(isTourKeyAllowed(key('ArrowLeft', { altKey: true }))).toBe(false)
    expect(isTourKeyAllowed(key('ArrowRight', { metaKey: true }))).toBe(false)
    expect(isTourKeyAllowed(key('ArrowRight', { shiftKey: true }))).toBe(false)
    expect(isTourKeyAllowed(key('a'))).toBe(false)
  })

  it('handles tour keys and blocks the rest, except native keys in an editable field', () => {
    // The overlay handles these first and then stops them before any app listener can react.
    for (const k of ['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'Escape']) {
      expect(tourKeyDisposition(key(k), false)).toBe('handle')
    }
    // App shortcuts are prevented and stopped outright.
    expect(tourKeyDisposition(key('?'), false)).toBe('block')
    expect(tourKeyDisposition(key('b', { ctrlKey: true }), false)).toBe('block')
    // A field inside the card keeps native typing/caret keys while still isolated from the app.
    for (const k of ['a', 'Enter', ' ', 'ArrowLeft', 'Escape']) {
      expect(tourKeyDisposition(key(k), true)).toBe('editable')
    }
  })
})

describe('clampCardOffset', () => {
  const base = { x: 200, y: 200, width: 380, height: 240 }

  it('returns zero for an undragged card and keeps an in-bounds offset', () => {
    expect(clampCardOffset(base, null, 1280, 720)).toEqual({ dx: 0, dy: 0 })
    expect(clampCardOffset(base, { dx: 20, dy: 30 }, 1280, 720)).toEqual({ dx: 20, dy: 30 })
  })

  it('clamps to the window edges and the top reserve', () => {
    expect(clampCardOffset(base, { dx: -1000, dy: -1000 }, 1280, 720)).toEqual({
      dx: -188,
      dy: -144
    })
    expect(clampCardOffset(base, { dx: 1000, dy: 1000 }, 1280, 720)).toEqual({
      dx: 688,
      dy: 268
    })
  })
})

describe('nudgeCardOffset', () => {
  const base = { x: 314, y: 200, width: 380, height: 268 }

  it('moves by one step per arrow key and clamps at the window edges', () => {
    expect(nudgeCardOffset(base, null, 'ArrowRight', 1024, 768)).toEqual({ dx: 10, dy: 0 })
    expect(nudgeCardOffset(base, null, 'ArrowLeft', 1024, 768)).toEqual({ dx: -10, dy: 0 })
    expect(nudgeCardOffset(base, null, 'ArrowUp', 1024, 768)).toEqual({ dx: 0, dy: -10 })
    expect(nudgeCardOffset(base, null, 'ArrowDown', 1024, 768)).toEqual({ dx: 0, dy: 10 })
    // Right edge: 1024 - 12 - 380 - 314 = 318. Nudging past it stays clamped.
    expect(nudgeCardOffset(base, { dx: 318, dy: 0 }, 'ArrowRight', 1024, 768)).toEqual({
      dx: 318,
      dy: 0
    })
    expect(nudgeCardOffset(base, { dx: -302, dy: -144 }, 'ArrowLeft', 1024, 768)).toEqual({
      dx: -302,
      dy: -144
    })
  })
})

describe('placeCard', () => {
  const hole = { top: 300, left: 100, width: 200, height: 40, radius: 12 }

  it('places a right-hand card beside the target, clear of it', () => {
    const p = placeCard(hole, 'right', 240)
    expect(p.side).toBe('right')
    // GAP (14) past the target's right edge, vertically centred on it.
    expect(p.x).toBe(314)
    expect(p.y).toBe(200)
    expect(p.width).toBe(380)
    expect(p.sheet).toBe(false)
    // The arrow points at the target's centre.
    expect(p.arrow).toBe(120)
  })

  it('flips a preferred side that has no room, so the card never covers the target', () => {
    const low = { top: 600, left: 400, width: 200, height: 40, radius: 12 }
    const p = placeCard(low, 'bottom', 240)
    // 126 px of room below the target is not a card: it goes above instead.
    expect(p.side).toBe('top')
    expect(p.y).toBe(600 - 14 - 240)
  })

  it('keeps the card inside the window when the target sits at the edge', () => {
    const p = placeCard({ top: 100, left: 10, width: 100, height: 40, radius: 12 }, 'bottom', 200)
    expect(p.x).toBe(12)
    expect(p.arrow).toBeGreaterThan(24)
  })
})

describe('TourOverlay DOM interactions', () => {
  const mounted: { root: Root; container: HTMLDivElement }[] = []

  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn()
      }))
    })
  })

  afterEach(() => {
    for (const { root, container } of mounted.splice(0)) {
      act(() => root.unmount())
      container.remove()
    }
  })

  function mountOverlay(overrides: Partial<Parameters<typeof TourOverlay>[0]> = {}) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const calls = {
      onNext: vi.fn(),
      onBack: vi.fn(),
      onFinish: vi.fn(),
      onEndTour: vi.fn(),
      onPause: vi.fn(),
      onFinishStep: vi.fn()
    }
    act(() => {
      root.render(
        <TourOverlay
          step={rail}
          index={1}
          total={APP_TOUR_STEPS.length}
          rect={fakeRect}
          {...calls}
          {...overrides}
        />
      )
    })
    mounted.push({ root, container })
    return { container, ...calls }
  }

  it('window-capture guard stops app window-bubble listeners on blocked keys', () => {
    const { container, onNext } = mountOverlay()
    const appKey = vi.fn()
    window.addEventListener('keydown', appKey)
    try {
      const card = container.querySelector<HTMLElement>('[data-testid="tour-card"]')!
      const blocked = new KeyboardEvent('keydown', {
        key: '?',
        bubbles: true,
        cancelable: true
      })
      act(() => {
        card.dispatchEvent(blocked)
      })
      expect(blocked.defaultPrevented).toBe(true)
      expect(appKey).not.toHaveBeenCalled()

      const handled = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true
      })
      act(() => {
        card.dispatchEvent(handled)
      })
      expect(onNext).toHaveBeenCalledTimes(1)
      expect(appKey).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', appKey)
    }
  })

  it('drag button nudges with arrow keys instead of stepping Back, and clamps', () => {
    const { container, onBack, onNext } = mountOverlay()
    const handle = container.querySelector<HTMLButtonElement>('[data-testid="tour-drag-handle"]')!
    const card = container.querySelector<HTMLElement>('[data-testid="tour-card"]')!
    expect(handle.tagName).toBe('BUTTON')
    expect(handle.getAttribute('aria-label')).toBe('Move tour card')
    expect(handle.tabIndex).toBe(0)

    const initial = card.style.transform
    act(() => {
      handle.focus()
      handle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })
      )
    })
    const movedLeft = card.style.transform
    expect(movedLeft).not.toBe(initial)
    expect(onBack).not.toHaveBeenCalled()

    act(() => {
      for (let i = 0; i < 100; i++) {
        handle.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
        )
      }
    })
    const clamped = card.style.transform
    act(() => {
      handle.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
      )
    })
    expect(card.style.transform).toBe(clamped)
    expect(onNext).not.toHaveBeenCalled()
    expect(onBack).not.toHaveBeenCalled()
  })

  it('close opens the leave confirm and only End tour calls onEndTour', () => {
    const { container, onEndTour, onPause } = mountOverlay({
      step: APP_TOUR_STEPS[3],
      index: 3
    })
    expect(container.querySelector('[data-testid="tour-pause-confirm"]')).toBeNull()
    const close = container.querySelector<HTMLButtonElement>('[data-testid="tour-close"]')!
    act(() => {
      close.click()
    })
    expect(container.querySelector('[data-testid="tour-pause-confirm"]')).not.toBeNull()
    expect(onEndTour).not.toHaveBeenCalled()
    expect(onPause).not.toHaveBeenCalled()
    const end = container.querySelector<HTMLButtonElement>('[data-testid="tour-end"]')!
    act(() => {
      end.click()
    })
    expect(onEndTour).toHaveBeenCalledTimes(1)
    expect(onPause).not.toHaveBeenCalled()
  })

  it('closing card shortcut action asks the host to open shortcuts', () => {
    const finish = APP_TOUR_STEPS[APP_TOUR_STEPS.length - 1]
    const { container, onFinishStep, onFinish } = mountOverlay({
      step: finish,
      index: APP_TOUR_STEPS.length - 1
    })
    const shortcuts = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[data-testid="tour-next-step"]')
    ).find((button) => button.textContent?.includes('See all shortcuts'))
    expect(shortcuts).toBeDefined()
    act(() => {
      shortcuts?.click()
    })
    expect(onFinishStep).toHaveBeenCalledWith('shortcuts')
    expect(onFinish).not.toHaveBeenCalled()
  })
})
