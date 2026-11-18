/**
 * Global shortcut registry. Stage 0 owns only the shell-level bindings from SRS §9;
 * the full default map with rebinding is wired in Stage 3 and the rebinding UI in Stage 7.
 */

export interface Shortcut {
  readonly id: string
  /** Canonical form shown in the UI, e.g. "Ctrl+B". */
  readonly label: string
  readonly ctrl: boolean
  readonly shift: boolean
  readonly alt: boolean
  readonly key: string
}

export const GLOBAL_SHORTCUTS: readonly Shortcut[] = [
  { id: 'nav.library', label: 'Ctrl+1', ctrl: true, shift: false, alt: false, key: '1' },
  { id: 'nav.browse', label: 'Ctrl+2', ctrl: true, shift: false, alt: false, key: '2' },
  { id: 'nav.updates', label: 'Ctrl+3', ctrl: true, shift: false, alt: false, key: '3' },
  { id: 'nav.recent', label: 'Ctrl+4', ctrl: true, shift: false, alt: false, key: '4' },
  { id: 'nav.downloads', label: 'Ctrl+5', ctrl: true, shift: false, alt: false, key: '5' },
  { id: 'nav.extensions', label: 'Ctrl+6', ctrl: true, shift: false, alt: false, key: '6' },
  { id: 'nav.novels', label: 'Ctrl+7', ctrl: true, shift: false, alt: false, key: '7' },
  { id: 'nav.settings', label: 'Ctrl+,', ctrl: true, shift: false, alt: false, key: ',' },
  { id: 'nav.quickSearch', label: 'Ctrl+K', ctrl: true, shift: false, alt: false, key: 'k' },
  { id: 'nav.toggleSidebar', label: 'Ctrl+B', ctrl: true, shift: false, alt: false, key: 'b' }
]

export function matchesShortcut(e: KeyboardEvent, s: Shortcut): boolean {
  return (
    e.ctrlKey === s.ctrl &&
    e.shiftKey === s.shift &&
    e.altKey === s.alt &&
    e.key.toLowerCase() === s.key.toLowerCase()
  )
}
