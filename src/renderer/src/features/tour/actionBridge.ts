/**
 * Tour action bridge (FR-UI-09 hybrid): real UI events advance action steps.
 *
 * Screens call `notifyTourAction` after a successful write; the tour store ignores
 * the call unless the active step is the matching action step.
 */
import { useTour } from './tourstore'

/** Step ids that only advance on a real user action. */
export const TOUR_ACTION_STEPS = {
  repoAdded: 'add-repo',
  libraryAdded: 'add-library',
  chapterDownloaded: 'download-chapter'
} as const

export type TourActionId = (typeof TOUR_ACTION_STEPS)[keyof typeof TOUR_ACTION_STEPS]

/** Fire-and-forget: safe to call when no tour is running. */
export function notifyTourAction(stepId: TourActionId): void {
  useTour.getState().completeAction(stepId)
}
