/**
 * The launch card (FR-ABOUT-05n/05o): the one prompt that may appear on its own.
 *
 * Two variants share the shell. The normal one announces a waiting update and offers the same
 * actions as the panel; the post-update one says "Updated to X, here's what changed" once after an
 * upgrade and only closes. Both obey `cardBlockedBy` through the shared policy, so the splash, the
 * wizard, a tour, the reader and another popup all suppress the card without any local rule.
 *
 * The card never opens itself: the host schedules `LAUNCH_CARD_DELAY_MS` and calls the store's
 * `openCard(context)`, which applies the same policy. The handlers and class strings live in
 * `./updateLayout`, so this file exports the component only (fast refresh).
 */

import { useEffect, useRef, type ReactElement } from 'react'
import { X } from 'lucide-react'

import {
  shouldShowLaunchCard,
  shouldShowUpdatedCard,
  type LaunchContext
} from '@shared/updater/policy'
import { useUpdaterStore } from '@/store/updater'
import { ReleaseNotes } from './ReleaseNotes'
import {
  CARD_SECONDARY_BUTTON,
  PRIMARY_BUTTON,
  cardActions,
  nextFocusIndex,
  onEscapeKeyDown,
  recordCardShow,
  releaseHeader
} from './updateLayout'

export interface LaunchCardProps {
  /** The host's snapshot of every surface that outranks the card (FR-ABOUT-05n). */
  context: LaunchContext
}

/** The focusable elements the card's Tab loop cycles; disabled controls are skipped. */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function LaunchCard({ context }: LaunchCardProps): ReactElement | null {
  // `shouldShowLaunchCard` already excludes a skipped version, a finished download, the splash, the
  // wizard, a tour, the reader, another popup and the two-show cap; `cardOpen` is the store's own
  // open/closed flag, so a closed card cannot reappear from a policy re-check alone.
  const normal = useUpdaterStore((store) => shouldShowLaunchCard(store, context))
  const updated = useUpdaterStore((store) => shouldShowUpdatedCard(store, context))
  const cardOpen = useUpdaterStore((store) => store.cardOpen)
  const updatedTo = useUpdaterStore((store) => store.updatedTo)
  const release = useUpdaterStore((store) => store.release)
  const closeCard = useUpdaterStore((store) => store.closeCard)
  const dismissUpdatedCard = useUpdaterStore((store) => store.dismissUpdatedCard)

  const showUpdated = updated
  const showNormal = normal && cardOpen
  const visible = showUpdated || showNormal

  const actions = cardActions()
  const cardRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  /** StrictMode mounts effects twice; one appearance must record one show (FR-ABOUT-05o). */
  const recordedShow = useRef(false)

  useEffect(() => {
    if (!showNormal) {
      // A later appearance (a new version, a reset skip) is its own show and must be recorded.
      recordedShow.current = false
      return
    }
    if (recordedShow.current) return
    recordedShow.current = true
    // `openCard` already recorded this appearance; this covers a card that appeared without one,
    // and the store ignores a second record for the same version (FR-ABOUT-05o).
    recordCardShow()
  }, [showNormal])

  useEffect(() => {
    if (!visible) return
    // FR-ABOUT-05n: focus moves to the card's primary action and comes back to whatever had it when
    // the card closes, so dismissing it never drops a keyboard user at the top of the document.
    const previous = typeof document === 'undefined' ? null : document.activeElement
    primaryRef.current?.focus()
    return () => {
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [visible])

  useEffect(() => {
    if (!visible) return
    if (typeof window === 'undefined') return
    const close = showUpdated ? dismissUpdatedCard : closeCard
    const onKeyDown = (event: KeyboardEvent): void => {
      // `aria-modal` plus a real trap: Tab and Shift+Tab cycle the card's own buttons and never
      // escape to the window behind the backdrop (FR-ABOUT-05n).
      if (event.key === 'Tab') {
        const card = cardRef.current
        if (card !== null) {
          const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE))
          if (items.length > 0) {
            event.preventDefault()
            const active = document.activeElement as HTMLElement | null
            const currentIndex = active === null ? -1 : items.indexOf(active)
            const direction: 1 | -1 = event.shiftKey ? -1 : 1
            const index =
              currentIndex < 0 ? (direction === 1 ? -1 : items.length) : currentIndex
            items[nextFocusIndex(direction, index, items.length)].focus()
            return
          }
        }
      }
      onEscapeKeyDown(event, close)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [visible, showUpdated, dismissUpdatedCard, closeCard])

  if (!visible) return null

  const normalRelease = showNormal ? release : null
  const version = showUpdated ? (updatedTo ?? '') : (normalRelease?.version ?? '')
  const header =
    normalRelease === null ? { versionLine: '', meta: '' } : releaseHeader(normalRelease)
  const { versionLine, meta } = header
  const title = showUpdated
    ? `Updated to ${version}, here's what changed`
    : `YomuVerse ${version} is available`
  const close = showUpdated ? dismissUpdatedCard : closeCard

  return (
    <>
      {/* FR-ABOUT-05n: the card is modal, so the dimmed backdrop is part of the shell and keeps the
          window behind it from competing with the one decision the card is asking for. It sits above
          the icon (z-40) and below the card (z-50). */}
      <div
        aria-hidden="true"
        data-testid="updater-card-backdrop"
        className="fixed inset-0 z-[45] bg-black/60"
      />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="updater-launch-card-title"
        data-testid="updater-launch-card"
        className="fixed left-1/2 top-1/2 z-50 w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border bg-surface-raised p-5 shadow-xl"
      >
      <button
        type="button"
        aria-label="Close"
        onClick={close}
        className="hit-target absolute right-3 top-3 grid size-7 cursor-pointer place-items-center rounded-pill text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
      >
        <X aria-hidden="true" className="size-4" />
      </button>

      <h2 id="updater-launch-card-title" className="pr-8 text-base font-semibold">
        {title}
      </h2>

      {normalRelease === null ? (
        <p className="mt-2 text-sm text-text-muted">You're now on v{version}.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-text">{versionLine}</p>
          {meta === '' ? null : <p className="mt-1 text-xs text-text-muted">{meta}</p>}
          <div className="mt-3">
            <ReleaseNotes
              markdown={normalRelease.notes}
              className="max-h-56 overflow-y-auto pr-1"
            />
          </div>
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {showUpdated ? (
          <button
            ref={primaryRef}
            type="button"
            onClick={dismissUpdatedCard}
            className={PRIMARY_BUTTON}
          >
            Close
          </button>
        ) : (
          <>
            <button
              ref={primaryRef}
              type="button"
              onClick={actions.download}
              className={PRIMARY_BUTTON}
            >
              Download
            </button>
            <button type="button" onClick={actions.later} className={CARD_SECONDARY_BUTTON}>
              Later
            </button>
            <button type="button" onClick={actions.skip} className={CARD_SECONDARY_BUTTON}>
              Skip this version
            </button>
          </>
        )}
      </div>
      </div>
    </>
  )
}
