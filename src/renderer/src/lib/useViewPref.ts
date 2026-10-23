import { useCallback } from 'react'

import { DEFAULT_VIEW_PREFS, type ViewPrefKey, type ViewPrefValues } from '@shared/uiPrefs'
import { useSettings } from '@/store/settings'

/**
 * FR-UI-04: one line to remember a screen's layout choice across navigation and restarts.
 *
 * ```ts
 * const [view, setView] = useViewPref('extensionsView') // 'list' | 'grid'
 * ```
 *
 * The value lives in the shared settings store (hydrated from `settings.json` by the shell), so a
 * screen that unmounts and remounts reads the same answer, and the next launch does too. The
 * write goes through `settings:set`; `localStorage` is not involved (NFR-08).
 *
 * Only choices belong here — a typed search, a filter form or a "show more" count is transient
 * and stays in component state.
 */
export function useViewPref<K extends ViewPrefKey>(
  key: K
): [ViewPrefValues[K], (next: ViewPrefValues[K]) => void] {
  const value = useSettings(
    (state) => (state.viewPrefs[key] ?? DEFAULT_VIEW_PREFS[key]) as ViewPrefValues[K]
  )
  const setViewPref = useSettings((state) => state.setViewPref)
  const set = useCallback(
    (next: ViewPrefValues[K]) => void setViewPref(key, next),
    [key, setViewPref]
  )
  return [value, set]
}
