import { describe, expect, it, vi } from 'vitest'

import { claimPopover, holdsPopover, releasePopover } from './popover'

/**
 * The registry is the part of the popover contract that can be checked without a DOM, and it is
 * the part that is easiest to get wrong: a stale release must never free a slot its successor
 * already holds.
 */
describe('popover slot', () => {
  it('opening a second popover dismisses the first', () => {
    const firstDismiss = vi.fn()
    const first = claimPopover({ dismiss: firstDismiss })
    const second = claimPopover({ dismiss: vi.fn() })

    expect(firstDismiss).toHaveBeenCalledTimes(1)
    expect(holdsPopover(first)).toBe(false)
    expect(holdsPopover(second)).toBe(true)

    releasePopover(second)
  })

  it('a stale release leaves the popover that took the slot alone', () => {
    const first = claimPopover({ dismiss: vi.fn() })
    const second = claimPopover({ dismiss: vi.fn() })

    releasePopover(first)

    expect(holdsPopover(second)).toBe(true)
    releasePopover(second)
  })

  it('releasing the holder frees the slot', () => {
    const only = claimPopover({ dismiss: vi.fn() })

    releasePopover(only)

    expect(holdsPopover(only)).toBe(false)
  })

  it('dismissing the same popover twice does not fire the first dismiss again', () => {
    const firstDismiss = vi.fn()
    claimPopover({ dismiss: firstDismiss })
    claimPopover({ dismiss: vi.fn() })
    claimPopover({ dismiss: vi.fn() })

    expect(firstDismiss).toHaveBeenCalledTimes(1)
  })
})
