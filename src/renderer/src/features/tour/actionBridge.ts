/**
 * Tour action bridge (FR-UI-09): real UI events complete action steps.
 *
 * Screens call `notifyTourAction` after a successful write; the tour store ignores the call
 * unless the active step declares that completion id.
 */
import { useTour } from './tourstore'
import type { TourActionId } from './steps'

/** The real events a step can wait for. Values are the ids used in `steps.ts`. */
export const TOUR_ACTION_STEPS = {
  repoAdded: 'repo-added',
  extensionInstalled: 'extension-installed',
  sourceOpened: 'source-opened',
  openedTitle: 'opened-title',
  libraryAdded: 'library-added',
  chapterDownloaded: 'chapter-downloaded'
} as const satisfies Record<string, TourActionId>

/** Fire-and-forget: safe to call when no tour is running. */
export function notifyTourAction(action: TourActionId): void {
  useTour.getState().completeAction(action)
}
