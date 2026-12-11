/**
 * FR-UI-09 / FR-RDR-50 tour overlay.
 *
 * Node environment (no DOM test library): interactive paths are asserted through the
 * pure placement helper and the tour store; the card itself renders with
 * renderToStaticMarkup and an injected `rect`.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { APP_TOUR_STEPS, READER_TOUR_STEPS } from './steps'
import { TourOverlay, placeCard, scrimCells } from './touroverlay'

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
      onSkipStep={vi.fn()}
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

  it('steps aside while a waiting step waits for its page, so the user can open it', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[6], index: 6, rect: null })
    expect(html).toContain('data-testid="tour-card"')
    // Hybrid: Next is always there — doing the action is a bonus, never required.
    expect(html).toContain('data-testid="tour-next"')
    // No hole to aim at yet: no dim and no blockers, so the page underneath stays fully
    // clickable — the user has to be able to open the title page the step is waiting for.
    expect(html).not.toContain('data-testid="tour-blocker"')
    expect(html).not.toContain('data-testid="tour-scrim"')
    // An info step with a missing anchor keeps the full blocker (the host skips it instead).
    const info = renderOverlay({ rect: null })
    expect(info).toContain('data-testid="tour-blocker"')
  })

  it('offers Back from the second anchored step', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[3], index: 3 })
    expect(html).toContain('data-testid="tour-back"')
    expect(html).toContain(`Step 3 of ${ANCHORED}`)
  })

  it('hides Next on an action step and shows the "Your turn" hint with Skip step', () => {
    const action = { ...APP_TOUR_STEPS[3], kind: 'click' as const }
    const html = renderOverlay({ step: action, index: 3 })
    expect(action.kind).toBe('click')
    expect(html).not.toContain('data-testid="tour-next"')
    expect(html).toContain('data-testid="tour-action-hint"')
    expect(html).toContain('Your turn')
    expect(html).toContain('data-testid="tour-skip-step"')
  })

  it('marks the success beat on the card and the spotlight', () => {
    const html = renderOverlay({
      step: { ...APP_TOUR_STEPS[3], kind: 'click' as const },
      index: 3,
      celebrate: true
    })
    expect(html).toContain('data-celebrate="true"')
    expect(html).toContain('Done')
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

  it('lets clicks fall through the hole and blocks them everywhere else', () => {
    const html = renderOverlay()
    // The root and every decorative layer pass clicks through; only the blocker cells and the
    // card itself take them.
    expect(tagOf(html, 'data-testid="tour-overlay"')).toContain('pointer-events-none')
    expect(tagOf(html, 'data-testid="tour-scrim"')).toContain('pointer-events-none')
    expect(tagOf(html, 'data-testid="tour-spotlight"')).toContain('pointer-events-none')
    expect(tagOf(html, 'data-testid="tour-card"')).toContain('pointer-events-auto')
    const blockerTags = html.match(/<div[^>]*data-testid="tour-blocker"[^>]*>/g) ?? []
    expect(blockerTags.length).toBeGreaterThan(0)
    for (const tag of blockerTags) expect(tag).toContain('pointer-events-auto')

    // The same geometry the click test uses live: no blocker cell may contain the hole centre
    // (the fake rect plus its 8 px padding is centred on 150,120), and every outside point must
    // be covered by exactly the empty space.
    const rects = blockerTags.map((tag) => {
      const pick = (name: string): number => {
        const value = Number(new RegExp(`${name}:([\\d.]+)`).exec(tag)?.[1])
        if (Number.isNaN(value)) throw new Error(`blocker cell is missing ${name}`)
        return value
      }
      return { top: pick('top'), left: pick('left'), width: pick('width'), height: pick('height') }
    })
    const covered = (x: number, y: number): boolean =>
      rects.some(
        (r) => x >= r.left && x < r.left + r.width && y >= r.top && y < r.top + r.height
      )
    expect(covered(150, 120)).toBe(false)
    expect(covered(10, 10)).toBe(true)
    expect(covered(700, 500)).toBe(true)
    expect(covered(50, 120)).toBe(true)
  })

  it('builds the blocker from the empty space, so several holes stay live at once', () => {
    const coveredBy = (
      cells: ReturnType<typeof scrimCells>,
      x: number,
      y: number
    ): boolean =>
      cells.some(
        (c) => x >= c.left && x < c.left + c.width && y >= c.top && y < c.top + c.height
      )

    // One hole: the cells tile the whole window except the hole itself.
    const one = scrimCells([{ top: 100, left: 100, width: 100, height: 40, radius: 12 }], 800, 600)
    expect(coveredBy(one, 150, 120)).toBe(false)
    expect(coveredBy(one, 10, 10)).toBe(true)
    expect(coveredBy(one, 790, 590)).toBe(true)
    const area = one.reduce((sum, c) => sum + c.width * c.height, 0)
    expect(area).toBe(800 * 600 - 100 * 40)

    // Two holes (the Repos tab plus the add-repo form): both stay live, the space between them
    // stays blocked.
    const two = scrimCells(
      [
        { top: 100, left: 100, width: 100, height: 40, radius: 12 },
        { top: 300, left: 400, width: 200, height: 50, radius: 8 }
      ],
      800,
      600
    )
    expect(coveredBy(two, 150, 120)).toBe(false)
    expect(coveredBy(two, 500, 325)).toBe(false)
    expect(coveredBy(two, 250, 200)).toBe(true)
    expect(coveredBy(two, 500, 120)).toBe(true)

    // No hole yet (anchor not measured): one full-window cell, so nothing underneath is clickable.
    expect(scrimCells([], 800, 600)).toEqual([{ top: 0, left: 0, width: 800, height: 600 }])

    // A hole that runs off the window edge (the rail) is clamped, not spilled outside.
    const railCells = scrimCells(
      [{ top: -20, left: -20, width: 300, height: 760, radius: 12 }],
      800,
      600
    )
    expect(coveredBy(railCells, 100, 300)).toBe(false)
    expect(coveredBy(railCells, 500, 300)).toBe(true)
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
