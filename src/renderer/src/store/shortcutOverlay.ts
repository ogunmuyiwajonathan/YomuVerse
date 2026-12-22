import { create } from 'zustand'

interface ShortcutOverlayState {
  /** The shell's all-shortcuts overlay is open. */
  open: boolean
  setOpen: (open: boolean) => void
  toggle: () => void
}

/**
 * Shared open state for `AppShortcutOverlay`: the `?` shortcut in the shell toggles it, and the
 * tour's closing card opens it through the same action instead of replaying a synthetic key
 * across the overlay's own keyboard guard.
 */
export const useShortcutOverlay = create<ShortcutOverlayState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggle: () => set((state) => ({ open: !state.open }))
}))
