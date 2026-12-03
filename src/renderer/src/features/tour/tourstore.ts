import { create } from 'zustand'

import { stepsFor, type TourId, type TourStep } from './steps'

interface TourState {
  /** null when no tour is running. */
  activeTour: TourId | null
  stepIndex: number
  start: (tour: TourId) => void
  finish: () => void
  cancel: () => void
  back: () => void
  /** Advance only when the current step is `next` mode (or last step → finish). */
  next: () => void
  /** Skip the current step (always allowed). */
  skipStep: () => void
  /**
   * Action steps: advance only if `stepId` matches the current action step.
   * Hosts call this from the real interaction (repo added, library add, download…).
   */
  completeAction: (stepId: string) => void
}

function canAdvance(step: TourStep | undefined): boolean {
  return step !== undefined && step.mode === 'next'
}

export const useTour = create<TourState>((set, get) => ({
  activeTour: null,
  stepIndex: 0,

  start: (tour) => {
    set({ activeTour: tour, stepIndex: 0 })
  },

  finish: () => set({ activeTour: null, stepIndex: 0 }),
  cancel: () => set({ activeTour: null, stepIndex: 0 }),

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

  completeAction: (stepId) => {
    const { activeTour, stepIndex } = get()
    if (activeTour === null) return
    const steps = stepsFor(activeTour)
    const step = steps[stepIndex]
    if (!step || step.mode !== 'action' || step.id !== stepId) return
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
