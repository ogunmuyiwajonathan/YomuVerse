/** Which way a Ctrl chord moves the shell (D-71). Exported so the mapping is testable. */
export type ZoomIntent = 'in' | 'out' | 'reset'

/** Ctrl +/=, Ctrl − and Ctrl 0. `code` is checked too, because numpad keys report odd `key`s. */
export function zoomIntentFor(key: string, code: string): ZoomIntent | null {
  if (key === '+' || key === '=' || code === 'NumpadAdd') return 'in'
  if (key === '-' || key === '_' || code === 'NumpadSubtract') return 'out'
  if (key === '0' || code === 'Numpad0') return 'reset'
  return null
}
