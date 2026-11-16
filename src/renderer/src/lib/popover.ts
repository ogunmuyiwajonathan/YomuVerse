import { useEffect, useRef, type RefObject } from 'react'

/**
 * One open popover at a time (D-79), the way an OS menu behaves.
 *
 * Two popovers usually live in different components and cannot see each other's state, so the
 * slot has to be module-level. Opening a second one dismisses the first, which also keeps a
 * keyboard-opened panel from stacking under one opened with the mouse.
 */
interface PopoverClaim {
  dismiss: () => void
}

let active: { id: symbol; claim: PopoverClaim } | null = null

/** Take the open slot. Any popover already holding it is dismissed first. */
export function claimPopover(claim: PopoverClaim): symbol {
  const id = Symbol('popover')
  const previous = active
  active = { id, claim }
  if (previous) previous.claim.dismiss()
  return id
}

/** Give the slot back. A stale id — one a later popover already took — is ignored. */
export function releasePopover(id: symbol): void {
  if (active?.id === id) active = null
}

/** Whether `id` still holds the open slot. */
export function holdsPopover(id: symbol): boolean {
  return active?.id === id
}

interface UsePopoverOptions {
  open: boolean
  /** Runs for an outside pointerdown, Escape, and another popover opening. */
  onDismiss: () => void
  /** Where Escape puts focus back, normally the trigger. */
  returnFocusTo?: RefObject<HTMLElement | null>
}

/**
 * The dismissal rules every popover in the app shares: outside pointerdown, Escape, and a second
 * popover opening. Attach the returned ref to the element that wraps **both** the trigger and
 * the panel, so a click on the trigger toggles instead of closing and immediately reopening.
 *
 * `pointerdown` rather than `click` means a press that starts outside closes the panel before
 * the page reacts, and a drag that begins inside it never dismisses anything. The panel itself
 * unmounts on close (its entrance animation is pure CSS), so no closed panel ever adds height to
 * a scroll area — the bug that made the Browse filter panel look 9,000 px longer than it was.
 */
export function usePopover({
  open,
  onDismiss,
  returnFocusTo
}: UsePopoverOptions): RefObject<HTMLDivElement | null> {
  const rootRef = useRef<HTMLDivElement>(null)
  const dismissRef = useRef(onDismiss)

  useEffect(() => {
    dismissRef.current = onDismiss
  })

  useEffect(() => {
    if (!open) return
    const id = claimPopover({ dismiss: () => dismissRef.current() })

    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) dismissRef.current()
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // The popover owns this Escape: a screen behind it must not also close something.
      event.preventDefault()
      dismissRef.current()
      returnFocusTo?.current?.focus()
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      releasePopover(id)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, returnFocusTo])

  return rootRef
}
