import type { ReactNode } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'

/**
 * The list screens a reader opens a title *from*. Navigating between one of these and a manga
 * page is the one move in the app that changes the screen's whole job — the list becomes one
 * title with its chapters — and that change deserves to be felt rather than snapped.
 */
const LIST_ROUTES = ['/browse', '/library', '/updates', '/recent']

function isListRoute(pathname: string): boolean {
  return LIST_ROUTES.includes(pathname)
}

/** `/manga/:id` — the engine's numeric id in the URL (D-05), never a `manga_key`. */
function isDetailsRoute(pathname: string): boolean {
  return /^\/manga\/[^/]+$/.test(pathname)
}

/**
 * Wraps the routed screen with the list → details transition (FR-NAV).
 *
 * Deliberately *entry-only*: there is no exit animation, so the outgoing screen is never held on
 * screen for a beat and the incoming one is simply mounted and faded in. That keeps the whole
 * behaviour to "the new screen fades up", with no `AnimatePresence` remount games around the
 * router outlet.
 *
 * The decision is derived, not remembered: a PUSH into a details route is the forward trip, and a
 * POP back onto a list route is the return trip. No ref, no state and no effect — both of those
 * were tried and fail the react-hooks rules for good reason (a ref read in render is invisible to
 * React; setState in an effect costs a cascading render). Every other navigation — sidebar jumps,
 * tabs, Refresh, paging modes — renders instantly.
 *
 * Opacity only — never a transform. `position: fixed` overlays (the confirm dialogs, the visit
 * picker) live *inside* these screens, and an ancestor left holding a transform would silently
 * re-parent them to the content area instead of the window.
 */
export function ScreenTransition({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigationType = useNavigationType()
  const reduceMotion = useReducedMotion()

  const to = location.pathname
  const crossing =
    isDetailsRoute(to) || (navigationType === 'POP' && isListRoute(to))

  return (
    <motion.div
      key={to}
      className="h-full"
      initial={crossing && !reduceMotion ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}
