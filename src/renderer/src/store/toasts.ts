import { create } from 'zustand'

import { useTour } from '@/features/tour/tourstore'

export type ToastTone = 'info' | 'success' | 'error'

export interface ToastAction {
  label: string
  run: () => void
}

export interface Toast {
  id: string
  tone: ToastTone
  title: string
  description?: string
  /** One inline action, e.g. Undo after removing a history row. */
  action?: ToastAction
}

interface ToastState {
  toasts: Toast[]
  push: (toast: Omit<Toast, 'id'>) => void
  dismiss: (id: string) => void
}

const TOAST_TTL_MS = 5000

let counter = 0

/** Non-blocking results — backup created, extension installed (FR-UI-03). */
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => {
    // A tour keeps exactly one card on screen: background toasts wait until it ends.
    if (useTour.getState().activeTour !== null) return
    counter += 1
    const id = `toast-${counter}`
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }))
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
    }, TOAST_TTL_MS)
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}))

// Starting a tour clears anything already on screen, so no stray toast stacks beside the card.
useTour.subscribe((state, previous) => {
  if (state.activeTour !== null && state.activeTour !== previous.activeTour) {
    useToasts.setState({ toasts: [] })
  }
})

export const toast = {
  info: (title: string, description?: string, action?: ToastAction) =>
    useToasts.getState().push({
      tone: 'info',
      title,
      ...(description ? { description } : {}),
      ...(action ? { action } : {})
    }),
  success: (title: string, description?: string, action?: ToastAction) =>
    useToasts.getState().push({
      tone: 'success',
      title,
      ...(description ? { description } : {}),
      ...(action ? { action } : {})
    }),
  error: (title: string, description?: string, action?: ToastAction) =>
    useToasts.getState().push({
      tone: 'error',
      title,
      ...(description ? { description } : {}),
      ...(action ? { action } : {})
    })
}
