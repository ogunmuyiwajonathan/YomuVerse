import { create } from 'zustand'

import { stepsFor, type TourActionId, type TourId, type TourStep } from './steps'

interface TourState {
  /** null when no tour is running. */
  activeTour: TourId | null
  stepIndex: number
  /**
   * true when the tour ended because the user reached the end or chose End tour. A paused tour
   * leaves it false so the next launch resumes instead of treating it as done (FR-UI-09).
   */
  completed: boolean
  /** `fromStep` is the persisted resume point; it is clamped to the current step list. */
  start: (tour: TourId, fromStep?: number) => void
  /** The tour is done on purpose: mark it seen and clear the resume point. */
  finish: () => void
  /** Close for now, keep the resume point, leave `tours` false. */
  pause: () => void
  back: () => void
  /** Advance only when the current step is `info` (or last step → finish). */
  next: () => void
  /** Skip the current step (always allowed). */
  skipStep: () => void
  /**
   * Action steps: advance only if the current step declares this completion id.
   * Screens call this from the real write (repo added, library add, download…).
   */
  completeAction: (action: TourActionId) => void
}

function canAdvance(step: TourStep | undefined): boolean {
  return step !== undefined && step.kind === 'info'
}

export const useTour = create<TourState>((set, get) => ({
  activeTour: null,
  stepIndex: 0,
  completed: false,

  start: (tour, fromStep = 0) => {
    const steps = stepsFor(tour)
    const index = Math.min(Math.max(0, Math.trunc(fromStep)), Math.max(0, steps.length - 1))
    set({ activeTour: tour, stepIndex: index, completed: false })
  },

  finish: () => set({ activeTour: null, stepIndex: 0, completed: true }),
  pause: () => set({ activeTour: null, stepIndex: 0, completed: false }),

  back: () => {
    const { activeTour, stepIndex } = get()
    if (activeTour === null || stepIndex === 0) return
    set({ stepIndex: stepIndex - 1 })
  },

  next: () => {
    const { activeTour, stepIndex } = get()
    if (activeTour === null) return
    const steps = stepsFor(activeTour)
    const step = steps[stepIndex]
    if (!canAdvance(step)) return
    if (stepIndex >= steps.length - 1) {
      get().finish()
      return
    }
    set({ stepIndex: stepIndex + 1 })
  },

  skipStep: () => {
    const { activeTour, stepIndex } = get()
    if (activeTour === null) return
    const steps = stepsFor(activeTour)
    if (stepIndex >= steps.length - 1) {
      get().finish()
      return
    }
    set({ stepIndex: stepIndex + 1 })
  },

  completeAction: (action) => {
    const { activeTour, stepIndex } = get()
    if (activeTour === null) return
    const steps = stepsFor(activeTour)
    const step = steps[stepIndex]
    if (!step || step.completion !== action) return
    if (stepIndex >= steps.length - 1) {
      get().finish()
      return
    }
    set({ stepIndex: stepIndex + 1 })
  }
}))

export function currentTourStep(
  activeTour: TourId | null,
  stepIndex: number
): TourStep | null {
  if (activeTour === null) return null
  const steps = stepsFor(activeTour)
  return steps[stepIndex] ?? null
}
