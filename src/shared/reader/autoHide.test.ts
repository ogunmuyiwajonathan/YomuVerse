import { describe, expect, it } from 'vitest'

import {
  AUTO_HIDE_DOWN_PX,
  AUTO_HIDE_IDLE_MS,
  AUTO_HIDE_SCROLL_MS,
  AUTO_HIDE_TOP_EDGE_PX,
  autoHideDecision,
  autoHideDelay,
  type AutoHideInput
} from './autoHide'

function input(overrides: Partial<AutoHideInput> = {}): AutoHideInput {
  return {
    mode: 'auto',
    scrollTop: 1200,
    downTravel: 200,
    pointerY: null,
    busy: false,
    autoMoving: false,
    focusMode: false,
    pageTurns: 0,
    ...overrides
  }
}

describe('reader auto-hide decision (FR-RDR-37)', () => {
  it('never hides in Always mode', () => {
    expect(autoHideDecision(input({ mode: 'always' }))).toBe('show')
  })

  it('leaves focus mode alone — F and Full screen own that visibility', () => {
    expect(autoHideDecision(input({ focusMode: true }))).toBe('keep')
  })

  it('keeps the chrome while a menu, drawer, jump field or error needs it', () => {
    expect(autoHideDecision(input({ busy: true }))).toBe('show')
  })

  it('keeps the chrome while auto-scroll runs, so the gear stays reachable', () => {
    expect(autoHideDecision(input({ autoMoving: true }))).toBe('show')
  })

  it('reveals at the top of the chapter, however far it travelled before', () => {
    expect(autoHideDecision(input({ scrollTop: 0, downTravel: 900 }))).toBe('show')
    expect(autoHideDecision(input({ scrollTop: 8 }))).toBe('show')
    expect(autoHideDecision(input({ scrollTop: 9 }))).toBe('hide')
  })

  it('reveals when the pointer is near the top edge', () => {
    expect(autoHideDecision(input({ pointerY: AUTO_HIDE_TOP_EDGE_PX }))).toBe('show')
    expect(autoHideDecision(input({ pointerY: AUTO_HIDE_TOP_EDGE_PX + 1 }))).toBe('hide')
    expect(autoHideDecision(input({ pointerY: null }))).toBe('hide')
  })

  it('reveals on any real upward scroll', () => {
    expect(autoHideDecision(input({ downTravel: -20 }))).toBe('show')
    expect(autoHideDecision(input({ downTravel: -2 }))).toBe('show')
    expect(autoHideDecision(input({ downTravel: -1 }))).toBe('keep')
  })

  it('only hides after real downward travel, and holds otherwise', () => {
    expect(autoHideDecision(input({ downTravel: AUTO_HIDE_DOWN_PX }))).toBe('hide')
    expect(autoHideDecision(input({ downTravel: AUTO_HIDE_DOWN_PX - 1 }))).toBe('keep')
    expect(autoHideDecision(input({ downTravel: 0 }))).toBe('keep')
  })

  it('uses the novel reader’s 1.5 s idle, not its 2.5 s, for manga', () => {
    expect(AUTO_HIDE_IDLE_MS).toBe(1500)
  })

  it('hides quickly after a downward scroll, but not after a silent page turn', () => {
    // Owner report 2026-12-02: the bar trailed the page for a second and a half while scrolling
    // down. A real scroll now hides it almost at once; a fitted page turn has no scroll to read
    // intent from, so it keeps the calm idle delay.
    expect(AUTO_HIDE_SCROLL_MS).toBe(200)
    expect(autoHideDelay(true)).toBe(AUTO_HIDE_SCROLL_MS)
    expect(autoHideDelay(false)).toBe(AUTO_HIDE_IDLE_MS)
  })

  it('hides after a forward page turn even when a fitted page never scrolls', () => {
    // Fit-to-height/original can put the whole page on screen: no scrollTop delta in either
    // reading direction, so reading progress itself has to arm the idle hide.
    expect(autoHideDecision(input({ scrollTop: 0, downTravel: 0, pageTurns: 1 }))).toBe('hide')
    expect(autoHideDecision(input({ scrollTop: 0, downTravel: 0, pageTurns: 0 }))).toBe('show')
  })

  it('lets explicit intents beat a forward page turn', () => {
    expect(autoHideDecision(input({ pageTurns: 1, busy: true }))).toBe('show')
    expect(autoHideDecision(input({ pageTurns: 1, autoMoving: true }))).toBe('show')
    expect(autoHideDecision(input({ pageTurns: 1, pointerY: AUTO_HIDE_TOP_EDGE_PX }))).toBe('show')
    expect(autoHideDecision(input({ pageTurns: 1, downTravel: -20 }))).toBe('show')
    expect(autoHideDecision(input({ pageTurns: 1, focusMode: true }))).toBe('keep')
    expect(autoHideDecision(input({ pageTurns: 1, mode: 'always' }))).toBe('show')
  })
})
